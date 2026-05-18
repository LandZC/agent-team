/**
 * /logs 命令 — 日志查看、过滤和导出
 *
 * 支持的子命令：
 *   /logs list [--last <n>] [--level <level>]     — 列出最近日志
 *   /logs filter <field> <value>                  — 按字段过滤日志
 *   /logs search <keyword>                        — 全文搜索日志
 *   /logs export [--format json|csv|md] [--file]  — 导出日志
 *   /logs clear                                   — 清空日志
 *   /logs stats                                   — 日志统计摘要
 *   /logs help                                    — 显示帮助
 *
 * 使用示例：
 *   task> /logs list --last 20 --level warn,error
 *   task> /logs filter agentId programmer
 *   task> /logs search "execution failed"
 *   task> /logs export --format markdown
 */

import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { getLogCollector } from '@agentic-os/core';

// ─── 本地类型定义（不依赖 core 的新枚举，避免 dist d.ts 版本问题） ──────────

type LogLevel = 'debug' | 'info' | 'warn' | 'error';
type LogExportFormat = 'json' | 'csv' | 'markdown';

interface LogEntry {
  timestamp: number;
  level: LogLevel;
  module?: string;
  /** 兼容旧版 prefix 字段 */
  prefix?: string;
  message: string;
  agentId?: string;
  taskId?: string;
  sessionId?: string;
  duration?: number;
  chain?: string;
  context?: Record<string, unknown>;
  args?: unknown[];
  error?: { type: string; message: string; stack?: string };
}

interface LogFilter {
  level?: LogLevel;
  agentId?: string;
  taskId?: string;
  sessionId?: string;
  from?: number;
  to?: number;
  keyword?: string;
  /** 返回最近 N 条 */
  last?: number;
  /** 按 module/prefix 名过滤 */
  module?: string;
}

const LOG_LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

// ─── ANSI 颜色工具 ──────────────────────────────────────────────────────────

function bold(s: string): string   { return `\x1b[1m${s}\x1b[0m`; }
function gray(s: string): string   { return `\x1b[90m${s}\x1b[0m`; }
function green(s: string): string  { return `\x1b[32m${s}\x1b[0m`; }
function yellow(s: string): string { return `\x1b[33m${s}\x1b[0m`; }
function red(s: string): string    { return `\x1b[31m${s}\x1b[0m`; }
function cyan(s: string): string   { return `\x1b[36m${s}\x1b[0m`; }

// ─── 日志级别着色 ────────────────────────────────────────────────────────────

function colorLevel(level: LogLevel): string {
  switch (level) {
    case 'debug': return gray('[debug]');
    case 'info':  return green('[info] ');
    case 'warn':  return yellow('[warn] ');
    case 'error': return red('[error]');
    default: return `[${level}]`;
  }
}

// ─── 辅助工具 ────────────────────────────────────────────────────────────────

/** 从 LogEntry 获取模块名（兼容新 module 和旧 prefix 字段） */
function getModule(entry: LogEntry): string {
  return (entry as any).module ?? (entry as any).prefix ?? '';
}

function formatTimestamp(ts: number): string {
  return new Date(ts).toISOString().slice(11, 23);
}

function formatEntry(entry: LogEntry): string {
  const ts = gray(formatTimestamp(entry.timestamp));
  const level = colorLevel(entry.level);
  const mod = getModule(entry);
  const modulePart = mod ? cyan(`[${mod}]`) : '';
  const agentPart = entry.agentId ? ` <${entry.agentId}>` : '';
  const taskPart = entry.taskId ? ` (${entry.taskId.slice(0, 8)})` : '';
  const errorPart = entry.error
    ? red(`\n    ↳ ${entry.error.type}: ${entry.error.message}`)
    : '';
  const contextData = entry.context ?? {};
  const contextPart = Object.keys(contextData).length > 0
    ? gray(`\n    → ${JSON.stringify(contextData)}`)
    : '';

  return `${ts} ${level} ${modulePart}${agentPart}${taskPart} ${entry.message}${errorPart}${contextPart}`;
}

/** 解析 --key value 形式的参数 */
function parseArgs(args: string[]): { flags: Record<string, string>; positional: string[] } {
  const flags: Record<string, string> = {};
  const positional: string[] = [];
  let i = 0;
  while (i < args.length) {
    const arg = args[i]!;
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = args[i + 1];
      if (next && !next.startsWith('--')) {
        flags[key] = next;
        i += 2;
      } else {
        flags[key] = 'true';
        i++;
      }
    } else {
      positional.push(arg);
      i++;
    }
  }
  return { flags, positional };
}

/** 解析日志级别（支持逗号分隔，取最低） */
function parseLevel(levelStr: string | undefined): LogLevel | undefined {
  if (!levelStr) return undefined;
  const levels = levelStr.split(',').map((l) => l.trim().toLowerCase() as LogLevel);
  let minPriority = Number.MAX_SAFE_INTEGER;
  let minLevel: LogLevel = 'debug';
  for (const l of levels) {
    const p = LOG_LEVEL_PRIORITY[l];
    if (p !== undefined && p < minPriority) {
      minPriority = p;
      minLevel = l;
    }
  }
  return minPriority === Number.MAX_SAFE_INTEGER ? undefined : minLevel;
}

/** 将 LogCollector 的通用 query 结果强转为 LogEntry[] */
function queryEntries(filter?: LogFilter): LogEntry[] {
  const collector = getLogCollector();

  // 使用 collector.query 获取基础过滤结果（level/agentId/keyword/from/to/prefix）
  // 然后在本地做额外过滤（module、taskId、sessionId、last）
  const baseFilter: Record<string, unknown> = {};
  if (filter?.level) baseFilter['level'] = filter.level;
  if (filter?.agentId) baseFilter['agentId'] = filter.agentId;
  if (filter?.keyword) baseFilter['keyword'] = filter.keyword;
  if (filter?.from) baseFilter['from'] = filter.from;
  if (filter?.to) baseFilter['to'] = filter.to;

  let entries = (collector.query as (f?: Record<string, unknown>) => LogEntry[])(baseFilter);

  // 额外过滤
  if (filter?.taskId) {
    entries = entries.filter((e) => e.taskId === filter.taskId);
  }
  if (filter?.sessionId) {
    entries = entries.filter((e) => e.sessionId === filter.sessionId);
  }
  if (filter?.module) {
    const m = filter.module.toLowerCase();
    entries = entries.filter((e) => getModule(e).toLowerCase().includes(m));
  }
  if (filter?.last && filter.last > 0) {
    entries = entries.slice(-filter.last);
  }

  return entries;
}

// ─── 导出工具 ────────────────────────────────────────────────────────────────

function exportEntries(entries: LogEntry[], format: LogExportFormat): string {
  if (format === 'json') {
    return JSON.stringify(entries, null, 2);
  }

  if (format === 'csv') {
    const header = 'timestamp,level,module,agentId,taskId,sessionId,duration,message,error';
    const rows = entries.map((e) => {
      const ts = new Date(e.timestamp).toISOString();
      const mod = getModule(e).replace(/"/g, '""');
      const msg = e.message.replace(/"/g, '""');
      const errStr = e.error ? `${e.error.type}: ${e.error.message}`.replace(/"/g, '""') : '';
      return [
        `"${ts}"`, `"${e.level}"`, `"${mod}"`,
        `"${e.agentId ?? ''}"`, `"${e.taskId ?? ''}"`, `"${e.sessionId ?? ''}"`,
        `"${e.duration ?? ''}"`, `"${msg}"`, `"${errStr}"`,
      ].join(',');
    });
    return [header, ...rows].join('\n');
  }

  // markdown
  const lines: string[] = [
    '# Log Export',
    '',
    `**Total entries:** ${entries.length}`,
    `**Exported at:** ${new Date().toISOString()}`,
    '',
    '| Time | Level | Module | Agent | Task | Message |',
    '|------|-------|--------|-------|------|---------|',
  ];
  for (const e of entries) {
    const ts = new Date(e.timestamp).toISOString().slice(11, 23);
    const emoji = e.level === 'error' ? '❌' : e.level === 'warn' ? '⚠️' : e.level === 'info' ? 'ℹ️' : '🔍';
    const msg = e.message.replace(/\|/g, '\\|').slice(0, 120);
    const errNote = e.error ? ` *(${e.error.type}: ${e.error.message.slice(0, 60)})*` : '';
    lines.push(`| ${ts} | ${emoji} ${e.level} | ${getModule(e)} | ${e.agentId ?? ''} | ${(e.taskId ?? '').slice(0, 8)} | ${msg}${errNote} |`);
  }
  return lines.join('\n');
}

// ─── 子命令实现 ──────────────────────────────────────────────────────────────

function logsListCommand(args: string[]): void {
  const { flags } = parseArgs(args);
  const filter: LogFilter = {};

  const lastN = flags['last'] ? parseInt(flags['last'], 10) : 50;
  if (!isNaN(lastN) && lastN > 0) filter.last = lastN;
  if (flags['level']) filter.level = parseLevel(flags['level']);
  if (flags['module']) filter.module = flags['module'];
  if (flags['agent']) filter.agentId = flags['agent'];
  if (flags['task']) filter.taskId = flags['task'];

  const entries = queryEntries(filter);
  const total = getLogCollector().size();

  console.log('');
  console.log(bold('日志列表') + gray(` ─── 显示 ${entries.length} / ${total} 条`));

  if (entries.length === 0) {
    console.log(gray('  （暂无日志匹配过滤条件）'));
    console.log('');
    return;
  }

  console.log('');
  for (const entry of entries) {
    console.log('  ' + formatEntry(entry));
  }
  console.log('');
}

function logsFilterCommand(args: string[]): void {
  if (args.length < 2) {
    console.log('');
    console.error(red('  ❌ 用法: /logs filter <field> <value>'));
    console.log(gray('  支持的字段: level, module, agentId, taskId, sessionId'));
    console.log('');
    return;
  }

  const field = args[0]!.toLowerCase();
  const value = args.slice(1).join(' ');
  const filter: LogFilter = {};
  let fieldLabel = '';

  switch (field) {
    case 'level':
      filter.level = parseLevel(value);
      fieldLabel = `级别 ≥ ${value}`;
      break;
    case 'module':
      filter.module = value;
      fieldLabel = `模块包含 "${value}"`;
      break;
    case 'agentid':
    case 'agent':
      filter.agentId = value;
      fieldLabel = `Agent = ${value}`;
      break;
    case 'taskid':
    case 'task':
      filter.taskId = value;
      fieldLabel = `Task = ${value}`;
      break;
    case 'sessionid':
    case 'session':
      filter.sessionId = value;
      fieldLabel = `Session = ${value}`;
      break;
    default:
      console.log('');
      console.error(red(`  ❌ 不支持的字段: ${field}`));
      console.log(gray('  支持的字段: level, module, agentId, taskId, sessionId'));
      console.log('');
      return;
  }

  const entries = queryEntries(filter);

  console.log('');
  console.log(bold('过滤结果') + gray(` ─── ${fieldLabel} ─── ${entries.length} 条`));

  if (entries.length === 0) {
    console.log(gray('  （无匹配日志）'));
    console.log('');
    return;
  }

  console.log('');
  for (const entry of entries) {
    console.log('  ' + formatEntry(entry));
  }
  console.log('');
}

function logsSearchCommand(args: string[]): void {
  if (args.length === 0) {
    console.log('');
    console.error(red('  ❌ 用法: /logs search <keyword>'));
    console.log('');
    return;
  }

  const keyword = args.join(' ');
  const entries = queryEntries({ keyword });

  console.log('');
  console.log(bold('搜索结果') + gray(` ─── 关键词 "${keyword}" ─── ${entries.length} 条`));

  if (entries.length === 0) {
    console.log(gray('  （无匹配日志）'));
    console.log('');
    return;
  }

  console.log('');
  for (const entry of entries) {
    const line = formatEntry(entry);
    const highlighted = line.replace(
      new RegExp(keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'),
      (m) => bold(yellow(m)),
    );
    console.log('  ' + highlighted);
  }
  console.log('');
}

async function logsExportCommand(args: string[]): Promise<void> {
  const { flags } = parseArgs(args);

  const formatStr = flags['format'] ?? 'json';
  const format: LogExportFormat =
    formatStr === 'csv' ? 'csv' :
    formatStr === 'md' || formatStr === 'markdown' ? 'markdown' :
    'json';

  const filter: LogFilter = {};
  if (flags['last']) {
    const n = parseInt(flags['last'], 10);
    if (!isNaN(n) && n > 0) filter.last = n;
  }
  if (flags['level']) filter.level = parseLevel(flags['level']);

  const entries = queryEntries(filter);
  const content = exportEntries(entries, format);

  const ext = format === 'csv' ? 'csv' : format === 'markdown' ? 'md' : 'json';
  const dateStr = new Date().toISOString().slice(0, 10);
  const defaultName = `logs-${dateStr}.${ext}`;
  const logsDir = join(homedir(), '.agentic-os', 'logs');

  const filePath = flags['file']
    ? (flags['file'].includes('/') || flags['file'].includes('\\')
        ? flags['file']
        : join(logsDir, flags['file']))
    : join(logsDir, defaultName);

  await mkdir(logsDir, { recursive: true });
  await writeFile(filePath, content, 'utf-8');

  console.log('');
  console.log(green(`  ✅ 已导出 ${entries.length} 条日志`));
  console.log(gray(`  文件: ${filePath}`));
  console.log(gray(`  格式: ${format}`));
  console.log('');
}

function logsClearCommand(): void {
  const collector = getLogCollector();
  const count = collector.size();
  collector.clear();
  console.log('');
  console.log(green(`  ✅ 已清空 ${count} 条日志`));
  console.log('');
}

function logsStatsCommand(): void {
  const entries = queryEntries();

  if (entries.length === 0) {
    console.log('');
    console.log(gray('  （暂无日志）'));
    console.log('');
    return;
  }

  const byLevel: Record<string, number> = { debug: 0, info: 0, warn: 0, error: 0 };
  const byModule: Record<string, number> = {};
  const byAgent: Record<string, number> = {};

  for (const e of entries) {
    byLevel[e.level] = (byLevel[e.level] ?? 0) + 1;
    const mod = getModule(e) || '(unknown)';
    byModule[mod] = (byModule[mod] ?? 0) + 1;
    if (e.agentId) byAgent[e.agentId] = (byAgent[e.agentId] ?? 0) + 1;
  }

  const oldest = entries[0]!;
  const newest = entries[entries.length - 1]!;
  const spanMs = newest.timestamp - oldest.timestamp;
  const spanLabel = spanMs < 60_000
    ? `${(spanMs / 1000).toFixed(1)}s`
    : spanMs < 3_600_000
      ? `${Math.floor(spanMs / 60_000)}m`
      : `${(spanMs / 3_600_000).toFixed(1)}h`;

  console.log('');
  console.log(bold('日志统计') + gray(` ─── 共 ${entries.length} 条`));
  console.log('');

  console.log(gray('  时间范围：'));
  console.log(`    ${gray(new Date(oldest.timestamp).toISOString())} ─ ${gray(new Date(newest.timestamp).toISOString())} (${cyan(spanLabel)})`);
  console.log('');

  console.log(gray('  按级别：'));
  for (const [level, count] of Object.entries(byLevel)) {
    if (count === 0) continue;
    const bar = '█'.repeat(Math.min(Math.ceil(count / (entries.length / 20)), 20));
    console.log(`    ${colorLevel(level as LogLevel)}  ${String(count).padStart(5)}  ${cyan(bar)}`);
  }
  console.log('');

  const topModules = Object.entries(byModule).sort((a, b) => b[1] - a[1]).slice(0, 10);
  console.log(gray('  按模块（Top 10）：'));
  for (const [mod, count] of topModules) {
    console.log(`    ${cyan(mod.padEnd(25))}  ${String(count).padStart(5)}`);
  }
  console.log('');

  if (Object.keys(byAgent).length > 0) {
    const topAgents = Object.entries(byAgent).sort((a, b) => b[1] - a[1]).slice(0, 5);
    console.log(gray('  按 Agent：'));
    for (const [agent, count] of topAgents) {
      console.log(`    ${green(agent.padEnd(20))}  ${String(count).padStart(5)}`);
    }
    console.log('');
  }
}

function logsHelp(): void {
  console.log('');
  console.log(bold('/logs 命令 — 日志查看与分析'));
  console.log('');
  console.log('  子命令：');
  console.log('');
  console.log(`  ${cyan('/logs list')} [--last <n>] [--level <level>] [--module <m>] [--agent <id>]`);
  console.log(`           列出最近日志（默认显示最近 50 条）`);
  console.log('');
  console.log(`  ${cyan('/logs filter')} <field> <value>`);
  console.log(`           按字段过滤  |  field: level / module / agentId / taskId / sessionId`);
  console.log('');
  console.log(`  ${cyan('/logs search')} <keyword>`);
  console.log(`           全文搜索日志`);
  console.log('');
  console.log(`  ${cyan('/logs export')} [--format json|csv|md] [--file <path>] [--last <n>]`);
  console.log(`           导出日志到文件（默认保存到 ~/.agentic-os/logs/logs-<date>.json）`);
  console.log('');
  console.log(`  ${cyan('/logs stats')}   日志统计摘要（按级别、模块、Agent）`);
  console.log(`  ${cyan('/logs clear')}   清空所有日志`);
  console.log(`  ${cyan('/logs help')}    显示此帮助`);
  console.log('');
  console.log('  示例：');
  console.log(gray('    /logs list --last 20 --level warn'));
  console.log(gray('    /logs filter agentId programmer'));
  console.log(gray('    /logs search "execution failed"'));
  console.log(gray('    /logs export --format markdown'));
  console.log('');
}

// ─── 主命令 ──────────────────────────────────────────────────────────────────

export async function logsCommand(args: string[]): Promise<void> {
  const sub = (args[0] ?? 'list').toLowerCase();
  const rest = args.slice(1);

  switch (sub) {
    case 'list':   logsListCommand(rest); break;
    case 'filter': logsFilterCommand(rest); break;
    case 'search': logsSearchCommand(rest); break;
    case 'export': await logsExportCommand(rest); break;
    case 'clear':  logsClearCommand(); break;
    case 'stats':  logsStatsCommand(); break;
    case 'help':
    case '--help':
    case '-h':     logsHelp(); break;
    default:
      console.log('');
      console.error(red(`  ❌ 未知子命令: /logs ${sub}`));
      logsHelp();
  }
}
