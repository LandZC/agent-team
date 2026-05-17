/**
 * sessions 子命令 — 会话管理
 *
 * 支持：
 *   sessions list [--agent <id>] [--limit <n>]  — 列出会话记录
 *   sessions get <session-id>                   — 查看单个会话详情
 *
 * 在交互模式中作为斜杠命令：
 *   /sessions
 *   /sessions --agent secretary
 */

import type { AgenticOsInstance } from '@agentic-os/core';
import type { SessionMetadata } from '@agentic-os/core';
import { renderSectionHeader } from '../tui/layout.js';

// ─── 工具函数 ───────────────────────────────────────────────────────────────

/**
 * 格式化时间戳为可读字符串
 */
function formatTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  );
}

/**
 * 格式化耗时（ms → 可读字符串）
 */
function formatDuration(startedAt: number, endedAt?: number): string {
  const ms = (endedAt ?? Date.now()) - startedAt;
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ${Math.floor((ms % 60_000) / 1000)}s`;
  return `${Math.floor(ms / 3_600_000)}h ${Math.floor((ms % 3_600_000) / 60_000)}m`;
}

/** 状态对应的图标 */
const STATUS_ICONS: Record<string, string> = {
  running: '🔄',
  completed: '✅',
  failed: '❌',
  aborted: '🚫',
};

// ─── 命令处理器 ──────────────────────────────────────────────────────────────

/**
 * sessions list — 列出会话记录
 */
export async function sessionsListCommand(
  agenticOs: AgenticOsInstance,
  opts: { agentId?: string; limit?: number } = {},
): Promise<void> {
  const limit = opts.limit ?? 20;

  console.log('');
  console.log(renderSectionHeader('会话记录', 'single'));
  console.log('');

  let sessions: SessionMetadata[];

  try {
    if (opts.agentId) {
      sessions = await agenticOs.sessionStore.listByAgent(opts.agentId, limit);
    } else {
      sessions = await agenticOs.sessionStore.listRecent(limit);
    }
  } catch (err) {
    console.error('  ❌ 无法获取会话列表:', err instanceof Error ? err.message : String(err));
    return;
  }

  if (sessions.length === 0) {
    console.log('  （暂无会话记录）');
    if (opts.agentId) {
      console.log(`  Agent "${opts.agentId}" 没有历史会话。`);
    }
    console.log('');
    return;
  }

  // 计算列宽
  const idWidth = 10; // 显示前 8 位 + 2 空格
  const agentWidth = Math.max(7, ...sessions.map((s) => s.agentId.length));
  const timeWidth = 19; // "YYYY-MM-DD HH:MM:SS"
  const durWidth = 10;

  // 表头
  const header = [
    '  ' + 'Session ID'.padEnd(idWidth),
    'Agent'.padEnd(agentWidth),
    'Status'.padEnd(12),
    'Started'.padEnd(timeWidth),
    'Duration'.padEnd(durWidth),
    'Result',
  ].join('  ');
  console.log(header);
  console.log('  ' + '─'.repeat(header.length - 2));

  for (const session of sessions) {
    const icon = STATUS_ICONS[session.status] ?? '❓';
    const shortId = session.id.slice(0, 8);
    const result =
      session.result && session.result.length > 40
        ? session.result.slice(0, 37) + '...'
        : (session.result ?? '—');

    const row = [
      '  ' + shortId.padEnd(idWidth),
      session.agentId.padEnd(agentWidth),
      `${icon} ${session.status}`.padEnd(14),
      formatTime(session.startedAt).padEnd(timeWidth),
      formatDuration(session.startedAt, session.endedAt).padEnd(durWidth),
      result,
    ].join('  ');

    console.log(row);
  }

  console.log('');
  console.log(`  共显示 ${sessions.length} 条记录（最多 ${limit} 条）`);
  if (!opts.agentId) {
    console.log('  提示：使用 "sessions --agent <id>" 过滤特定 Agent 的会话');
  }
  console.log('');
}

/**
 * sessions get <sessionId> — 查看单个会话详情
 */
export async function sessionsGetCommand(
  agenticOs: AgenticOsInstance,
  sessionId: string,
): Promise<void> {
  if (!sessionId) {
    console.error('  ❌ 用法: sessions get <session-id>');
    return;
  }

  console.log('');
  console.log(renderSectionHeader(`会话详情: ${sessionId.slice(0, 8)}...`, 'single'));
  console.log('');

  let session: SessionMetadata | undefined;

  try {
    // 支持前缀匹配（完整 ID 或前几位）
    if (sessionId.length < 36) {
      const recent = await agenticOs.sessionStore.listRecent(200);
      session = (recent as SessionMetadata[]).find((s) => s.id.startsWith(sessionId));
      if (!session) {
        console.error(`  ❌ 未找到以 "${sessionId}" 开头的会话`);
        return;
      }
    } else {
      session = await agenticOs.sessionStore.get(sessionId);
    }
  } catch (err) {
    console.error('  ❌ 无法查询会话:', err instanceof Error ? err.message : String(err));
    return;
  }

  if (!session) {
    console.error(`  ❌ 会话不存在: ${sessionId}`);
    return;
  }

  const icon = STATUS_ICONS[session.status] ?? '❓';

  console.log(`  ID:        ${session.id}`);
  console.log(`  Agent:     ${session.agentId}`);
  console.log(`  Status:    ${icon} ${session.status}`);
  console.log(`  Started:   ${formatTime(session.startedAt)}`);

  if (session.endedAt) {
    console.log(`  Ended:     ${formatTime(session.endedAt)}`);
    console.log(`  Duration:  ${formatDuration(session.startedAt, session.endedAt)}`);
  } else {
    console.log(`  Duration:  ${formatDuration(session.startedAt)} (ongoing)`);
  }

  if (session.taskId) {
    console.log(`  Task ID:   ${session.taskId}`);
  }

  if (session.planId) {
    console.log(`  Plan ID:   ${session.planId}`);
  }

  console.log(`  Messages:  ${session.messageCount}`);
  console.log(`  Tokens:    ${session.tokenCount}`);

  if (session.result) {
    console.log('');
    console.log('  Result:');
    // 每行缩进 4 个空格
    for (const line of session.result.split('\n')) {
      console.log(`    ${line}`);
    }
  }

  if (Object.keys(session.metadata).length > 0) {
    console.log('');
    console.log('  Metadata:');
    for (const [key, val] of Object.entries(session.metadata)) {
      console.log(`    ${key}: ${JSON.stringify(val)}`);
    }
  }

  console.log('');
}

// ─── 新增：会话恢复和导出命令 ────────────────────────────────────────────────

/**
 * sessions resume <sessionId> — 恢复一个历史会话（打印上下文以便继续工作）
 */
export async function sessionsResumeCommand(
  agenticOs: AgenticOsInstance,
  sessionId: string,
): Promise<SessionMetadata | undefined> {
  if (!sessionId) {
    console.error('  ❌ 用法: sessions resume <session-id>');
    return undefined;
  }

  console.log('');
  console.log(renderSectionHeader(`恢复会话: ${sessionId.slice(0, 8)}...`, 'single'));
  console.log('');

  let session: SessionMetadata | undefined;

  try {
    if (sessionId.length < 36) {
      const recent = await agenticOs.sessionStore.listRecent(200);
      session = (recent as SessionMetadata[]).find((s) => s.id.startsWith(sessionId));
      if (!session) {
        console.error(`  ❌ 未找到以 "${sessionId}" 开头的会话`);
        return undefined;
      }
    } else {
      session = await agenticOs.sessionStore.get(sessionId);
    }
  } catch (err) {
    console.error('  ❌ 无法查询会话:', err instanceof Error ? err.message : String(err));
    return undefined;
  }

  if (!session) {
    console.error(`  ❌ 会话不存在: ${sessionId}`);
    return undefined;
  }

  const icon = STATUS_ICONS[session.status] ?? '❓';
  console.log(`  ID:      ${session.id}`);
  console.log(`  Agent:   ${session.agentId}`);
  console.log(`  Status:  ${icon} ${session.status}`);
  console.log(`  Started: ${formatTime(session.startedAt)}`);
  if (session.endedAt) {
    console.log(`  Ended:   ${formatTime(session.endedAt)}`);
    console.log(`  Duration: ${formatDuration(session.startedAt, session.endedAt)}`);
  }
  if (session.taskId) console.log(`  Task:    ${session.taskId}`);
  console.log('');

  if (session.result) {
    console.log('  上次输出:');
    const lines = session.result.split('\n').slice(0, 20);
    for (const line of lines) {
      console.log(`    ${line}`);
    }
    if (session.result.split('\n').length > 20) {
      console.log(`    ... (共 ${session.result.split('\n').length} 行，上方显示前 20 行)`);
    }
    console.log('');
  }

  // 恢复建议
  if (session.status === 'failed' || session.status === 'aborted') {
    console.log('  💡 建议：该会话失败或被中止。');
    if (session.taskId) {
      console.log(`     关联任务 ID: ${session.taskId}`);
    }
    console.log('  直接输入新任务描述即可重新执行类似工作。');
  } else if (session.status === 'completed') {
    console.log('  ✅ 该会话已完成。可以基于上次结果继续提交新任务。');
  } else if (session.status === 'running') {
    console.log('  ⚠️  该会话仍处于 running 状态（可能是意外中断）。');
  }

  console.log('');
  return session;
}

/**
 * sessions export — 导出会话列表（JSON / CSV / Markdown）
 */
export async function sessionsExportCommand(
  agenticOs: AgenticOsInstance,
  opts: { format?: 'json' | 'markdown' | 'csv'; agentId?: string; limit?: number } = {},
): Promise<void> {
  const format = opts.format ?? 'json';
  const limit = opts.limit ?? 50;

  let sessions: SessionMetadata[];
  try {
    if (opts.agentId) {
      sessions = await agenticOs.sessionStore.listByAgent(opts.agentId, limit);
    } else {
      sessions = await agenticOs.sessionStore.listRecent(limit);
    }
  } catch (err) {
    console.error('  ❌ 无法获取会话列表:', err instanceof Error ? err.message : String(err));
    return;
  }

  if (format === 'json') {
    console.log(JSON.stringify(sessions, null, 2));
  } else if (format === 'csv') {
    const header = 'id,agentId,status,startedAt,endedAt,taskId,result';
    const rows = sessions.map((s: SessionMetadata) =>
      `"${s.id}","${s.agentId}","${s.status}","${new Date(s.startedAt).toISOString()}","${(s as any).endedAt ? new Date((s as any).endedAt).toISOString() : ''}","${(s as any).taskId ?? ''}","${(s.result ?? '').replace(/"/g, '""')}"`
    );
    console.log([header, ...rows].join('\n'));
  } else {
    // markdown
    console.log('# Session Export');
    console.log('');
    console.log(`**Count:** ${sessions.length}`);
    console.log(`**Exported:** ${new Date().toISOString()}`);
    console.log('');
    console.log('| ID | Agent | Status | Started | Result |');
    console.log('|----|-------|--------|---------|--------|');
    for (const s of sessions) {
      const ts = new Date(s.startedAt).toISOString().slice(0, 19);
      const result = (s.result ?? '').slice(0, 60).replace(/\|/g, '\\|');
      console.log(`| ${s.id.slice(0, 8)} | ${s.agentId} | ${s.status} | ${ts} | ${result} |`);
    }
  }
}

/**
 * 主命令分发器
 *
 * @param agenticOs  应用实例
 * @param subArgs    "sessions" 后面的参数列表
 */
export async function sessionsCommand(
  agenticOs: AgenticOsInstance,
  subArgs: string[],
): Promise<void> {
  // 解析参数
  let subCmd = 'list';
  let agentId: string | undefined;
  let sessionId: string | undefined;
  let limit = 20;
  let exportFormat: 'json' | 'markdown' | 'csv' = 'json';

  let i = 0;
  while (i < subArgs.length) {
    const arg = subArgs[i]!;
    if (arg === 'list' || arg === 'ls') {
      subCmd = 'list';
    } else if (arg === 'get' || arg === 'show') {
      subCmd = 'get';
      sessionId = subArgs[++i];
    } else if (arg === 'resume' || arg === 'restore') {
      subCmd = 'resume';
      sessionId = subArgs[++i];
    } else if (arg === 'export') {
      subCmd = 'export';
    } else if ((arg === '--agent' || arg === '-a') && subArgs[i + 1]) {
      agentId = subArgs[++i];
    } else if ((arg === '--limit' || arg === '-n') && subArgs[i + 1]) {
      limit = parseInt(subArgs[++i] ?? '20', 10);
    } else if ((arg === '--format' || arg === '-f') && subArgs[i + 1]) {
      const fmt = subArgs[++i];
      if (fmt === 'json' || fmt === 'csv' || fmt === 'markdown') {
        exportFormat = fmt;
      }
    } else if (!arg.startsWith('-') && subCmd !== 'get' && subCmd !== 'resume') {
      // 裸字符串且没有显式 get/resume 命令 → 当作 session ID 查看
      subCmd = 'get';
      sessionId = arg;
    }
    i++;
  }

  switch (subCmd) {
    case 'list':
      await sessionsListCommand(agenticOs, { agentId, limit });
      break;

    case 'get':
      if (!sessionId) {
        console.error('  ❌ 用法: sessions get <session-id>');
        return;
      }
      await sessionsGetCommand(agenticOs, sessionId);
      break;

    case 'resume':
      if (!sessionId) {
        console.error('  ❌ 用法: sessions resume <session-id>');
        return;
      }
      await sessionsResumeCommand(agenticOs, sessionId);
      break;

    case 'export':
      await sessionsExportCommand(agenticOs, { format: exportFormat, agentId, limit });
      break;

    default:
      console.error(`  ❌ 未知的 sessions 子命令: ${subCmd}`);
      console.log('  可用子命令：list | get <id> | resume <id> | export [--format json|csv|markdown]');
  }
}
