/**
 * agents 子命令 — Agent 管理
 *
 * 支持：
 *   agents list                       — 列出所有 Agent
 *   agents status [agentId]           — 查看指定 Agent 或所有 Agent 的详细状态
 *   agents info <agentId>             — P1-6: 显示 Agent 详情（能力、工具、权限）
 *   agents stats <agentId>            — P1-6: 显示 Agent 统计数据
 *   agents tasks <agentId> [--limit N] — P1-6: 显示最近任务
 *   agents compare <id1> <id2> [id3]  — P1-6: 多 Agent 能力对比
 *   agents remove <agentId>           — 从注册表注销 Agent（仅内存层，不删除文件）
 *
 * 在交互模式中作为斜杠命令使用：
 *   /agents list
 *   /agents info <id>
 *   /agents stats <id>
 *   /agents tasks <id>
 *   /agents compare programmer architect
 */

import type { AgenticOsInstance } from '@agentic-os/core';
import { AgentPanel } from '../tui/agent-panel.js';
import { renderSectionHeader } from '../tui/layout.js';
import type { AgentPanelEntry } from '../tui/agent-panel.js';

// ─── 工具函数 ───────────────────────────────────────────────────────────────

/**
 * 将 AgentDefinition 转换为 AgentPanelEntry
 */
function toEntry(agent: {
  id: string;
  name: string;
  role: string;
  status: string;
  currentTask?: string;
}): AgentPanelEntry {
  return {
    id: agent.id,
    name: agent.name,
    role: agent.role,
    status: agent.status,
    currentTask: agent.currentTask,
  };
}

// ─── 命令处理器 ──────────────────────────────────────────────────────────────

// ─── Agent 工具集映射 ───────────────────────────────────────────────

/** 按角色列出允许的工具 */
const ROLE_TOOLS: Record<string, string[]> = {
  secretary: ['read_file', 'write_file', 'edit_file', 'list_directory', 'bash', 'run_command'],
  programmer: ['read_file', 'write_file', 'edit_file', 'list_directory', 'bash', 'run_command'],
  worker: ['read_file', 'write_file', 'edit_file', 'list_directory', 'bash', 'run_command'],
  architect: ['read_file', 'list_directory'],
  hr: ['read_file', 'write_file', 'list_directory'],
  auditor: ['read_file', 'list_directory'],
};

/** 按角色列出禁用的工具 */
const ROLE_BLOCKED_TOOLS: Record<string, string[]> = {
  secretary: [],
  programmer: [],
  worker: [],
  architect: ['write_file', 'edit_file', 'bash', 'run_command'],
  hr: ['bash', 'run_command'],
  auditor: ['write_file', 'edit_file', 'bash', 'run_command'],
};

/** 按角色列出权限说明 */
const ROLE_PERMISSIONS: Record<string, string[]> = {
  secretary: ['workspace/ 读写', '.aiworkspace/ 读写', '项目工作区 读写', '执行权限'],
  programmer: ['workspace/ 只读', '.aiworkspace/ 只读', '项目工作区 读写+执行'],
  architect: ['workspace/ 只读', '.aiworkspace/ 读写', '项目工作区 只读'],
  hr: ['workspace/ 读写', '.aiworkspace/ 只读', '项目工作区 只读'],
  auditor: ['workspace/ 只读', '.aiworkspace/ 只读', '项目工作区 只读'],
  worker: ['workspace/ 只读', '.aiworkspace/ 只读', '项目工作区 读写+执行'],
};

/**
 * agents list — 列出所有已注册的 Agent
 */
export async function agentsListCommand(agenticOs: AgenticOsInstance): Promise<void> {
  let agents: ReturnType<typeof agenticOs.agentManager.listAll>;

  try {
    agents = agenticOs.agentManager.listAll();
  } catch (err) {
    console.error('❌ 无法获取 Agent 列表:', err instanceof Error ? err.message : String(err));
    return;
  }

  console.log('');
  console.log(renderSectionHeader('Agent 列表', 'single'));
  console.log('');

  if (agents.length === 0) {
    console.log('  （暂无注册的 Agent）');
    console.log('');
    console.log('  提示：Agent 目录为空，或初始化未完成。');
    console.log('  检查 agentsDir 配置，确认目录存在并包含 agent 子目录。');
    console.log('');
    return;
  }

  const panel = new AgentPanel();
  panel.update(agents.map(toEntry));
  console.log(panel.render());
  console.log('');
  console.log(`  共 ${agents.length} 个 Agent`);
  console.log('');
}

/**
 * agents status [agentId] — 查看 Agent 详细状态
 *
 * 不传 agentId 时显示所有 Agent 的详细信息。
 */
export async function agentsStatusCommand(
  agenticOs: AgenticOsInstance,
  agentId?: string,
): Promise<void> {
  console.log('');
  console.log(renderSectionHeader('Agent 状态详情', 'single'));
  console.log('');

  if (agentId) {
    // 查询单个 Agent
    const agent = agenticOs.agentManager.get(agentId);

    if (!agent) {
      // 尝试从文件系统加载
      try {
        const loaded = await agenticOs.agentManager.getDefinition(agentId);
        printAgentDetail(loaded);
      } catch {
        console.error(`  ❌ Agent 不存在: ${agentId}`);
        console.error('  提示：运行 "agents list" 查看所有可用 Agent');
      }
      return;
    }

    printAgentDetail(agent);
  } else {
    // 显示所有 Agent 的详细信息
    let agents: ReturnType<typeof agenticOs.agentManager.listAll>;
    try {
      agents = agenticOs.agentManager.listAll();
    } catch (err) {
      console.error('❌ 无法获取 Agent 列表:', err instanceof Error ? err.message : String(err));
      return;
    }

    if (agents.length === 0) {
      console.log('  （暂无注册的 Agent）');
      console.log('');
      return;
    }

    const panel = new AgentPanel();
    panel.update(agents.map(toEntry));
    console.log(panel.renderDetailed());

    // 运行中的会话
    const running = agenticOs.agentManager.getRunningInstances();
    if (running.length > 0) {
      console.log(renderSectionHeader('运行中的会话', 'single'));
      console.log('');
      for (const session of running) {
        const elapsed = Date.now() - session.startedAt;
        const mins = Math.floor(elapsed / 60_000);
        const secs = Math.floor((elapsed % 60_000) / 1000);
        console.log(`  🔵 [${session.sessionId.slice(0, 8)}] Agent: ${session.agentId}`);
        console.log(`     任务: ${session.taskSummary}`);
        console.log(`     运行时间: ${mins}m ${secs}s`);
      }
      console.log('');
    }
  }
}

/**
 * 打印单个 Agent 的详细信息
 */
function printAgentDetail(agent: {
  id: string;
  name: string;
  role: string;
  status: string;
  memoryDir?: string;
  skills?: ReadonlyArray<{ name: string; description?: string }>;
}): void {
  console.log(`  ID:     ${agent.id}`);
  console.log(`  Name:   ${agent.name}`);
  console.log(`  Role:   ${agent.role}`);
  console.log(`  Status: ${agent.status}`);

  if (agent.memoryDir) {
    console.log(`  Memory: ${agent.memoryDir}`);
  }

  if (agent.skills && agent.skills.length > 0) {
    console.log(`  Skills (${agent.skills.length}):`);
    for (const skill of agent.skills) {
      console.log(`    • ${skill.name}${skill.description ? ` — ${skill.description}` : ''}`);
    }
  }

  console.log('');
}

/**
 * agents info <agentId> — 显示 Agent 的详细信息（角色、能力、权限、工具、历史任务）
 *
 * P1-6: 用户了解 Agent 具体能做什么
 */
export async function agentsInfoCommand(
  agenticOs: AgenticOsInstance,
  agentId: string,
): Promise<void> {
  if (!agentId) {
    console.error('  ❌ 用法: agent info <agent-id>');
    return;
  }

  console.log('');
  console.log(renderSectionHeader(`Agent 详情: ${agentId}`, 'single'));
  console.log('');

  let agent: {
    id: string; name: string; role: string; status: string;
    memoryDir?: string; skills?: ReadonlyArray<{ name: string; description?: string }>;
  } | undefined;

  try {
    agent = agenticOs.agentManager.get(agentId) ?? await agenticOs.agentManager.getDefinition(agentId);
  } catch {
    console.error(`  ❌ Agent 不存在: ${agentId}`);
    console.error('  运行 “agents list” 查看所有可用 Agent');
    return;
  }

  if (!agent) {
    console.error(`  ❌ Agent 不存在: ${agentId}`);
    return;
  }

  const statusIcon = agent.status === 'active' ? '🟢' : agent.status === 'archived' ? '🟡' : '🔴';

  console.log(`  ID:     ${agent.id}`);
  console.log(`  Name:   ${agent.name}`);
  console.log(`  Role:   ${agent.role}`);
  console.log(`  Status: ${statusIcon} ${agent.status}`);

  // 权限信息
  const permissions = ROLE_PERMISSIONS[agent.role];
  if (permissions) {
    console.log('');
    console.log('  🔒 权限:');
    for (const perm of permissions) {
      console.log(`    • ${perm}`);
    }
  }

  // 允许的工具
  const allowedTools = ROLE_TOOLS[agent.role];
  if (allowedTools && allowedTools.length > 0) {
    console.log('');
    console.log('  🔧 允许的工具:');
    for (const tool of allowedTools) {
      console.log(`    ✓ ${tool}`);
    }
  }

  // 禁用的工具
  const blockedTools = ROLE_BLOCKED_TOOLS[agent.role];
  if (blockedTools && blockedTools.length > 0) {
    console.log('');
    console.log('  🚫 禁用的工具:');
    for (const tool of blockedTools) {
      console.log(`    ✗ ${tool}`);
    }
  }

  // Skills
  if (agent.skills && agent.skills.length > 0) {
    console.log('');
    console.log(`  📚 Skills (${agent.skills.length}): `);
    for (const skill of agent.skills) {
      console.log(`    • ${skill.name}${skill.description ? ` — ${skill.description}` : ''}`);
    }
  }

  // 历史任务统计（通过 session 数据统计）
  if (agenticOs.sessionStore) {
    try {
      const sessions = await agenticOs.sessionStore.listByAgent(agentId, 100);
      const total = sessions.length;
      const completed = sessions.filter((s: any) => s.status === 'completed').length;
      const failed = sessions.filter((s: any) => s.status === 'failed').length;
      const running = sessions.filter((s: any) => s.status === 'running').length;
      const successRate = total > 0 ? Math.round((completed / total) * 100) : 0;

      console.log('');
      console.log('  📊 历史任务:');
      console.log(`    总计: ${total} 个会话`);
      console.log(`    成功: ${completed} | 失败: ${failed} | 运行中: ${running}`);
      console.log(`    成功率: ${successRate}%`);

      if (sessions.length > 0) {
        const lastSession: any = sessions[0];
        const ts = new Date(lastSession.startedAt);
        const pad = (n: number) => String(n).padStart(2, '0');
        const timeStr = `${ts.getFullYear()}-${pad(ts.getMonth() + 1)}-${pad(ts.getDate())} ${pad(ts.getHours())}:${pad(ts.getMinutes())}`;
        console.log(`    最近执行: ${timeStr} (${lastSession.status})`);
      }
    } catch {
      // sessionStore 不可用时静默失败
    }
  }

  console.log('');
}

// ─── ANSI 工具函数 ────────────────────────────────────────────────────────

function bold(s: string): string { return `\x1b[1m${s}\x1b[0m`; }
function cyan(s: string): string { return `\x1b[36m${s}\x1b[0m`; }
function green(s: string): string { return `\x1b[32m${s}\x1b[0m`; }
function yellow(s: string): string { return `\x1b[33m${s}\x1b[0m`; }
function gray(s: string): string { return `\x1b[90m${s}\x1b[0m`; }
function red(s: string): string { return `\x1b[31m${s}\x1b[0m`; }

function bar(pct: number, width = 12): string {
  const filled = Math.round((pct / 100) * width);
  const empty = width - filled;
  return '\u2588'.repeat(filled) + '\u2591'.repeat(empty);
}

function fmtDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function fmtTimeAgo(ts: number): string {
  const diffMs = Date.now() - ts;
  const h = Math.floor(diffMs / 3_600_000);
  const m = Math.floor((diffMs % 3_600_000) / 60_000);
  if (h > 24) return `${Math.floor(h / 24)}d ago`;
  if (h > 0) return `${h}h ago`;
  if (m > 0) return `${m}m ago`;
  return 'just now';
}

/** 获取 Agent 近期会话统计（从 sessionStore 拉取） */
async function fetchAgentStats(
  agenticOs: AgenticOsInstance,
  agentId: string,
  limit = 100,
): Promise<{
  total: number;
  successRate: number;
  avgDurationMs: number;
  recentTasks: Array<{ summary: string; status: string; durationMs: number; completedAt: number }>;
  daily: { counts: number[]; success: number[] };
}> {
  if (!agenticOs.sessionStore) {
    return { total: 0, successRate: 0, avgDurationMs: 0, recentTasks: [], daily: { counts: [], success: [] } };
  }

  try {
    const sessions = await agenticOs.sessionStore.listByAgent(agentId, limit);
    const total = sessions.length;
    const completed = sessions.filter((s: any) => s.status === 'completed').length;
    const successRate = total > 0 ? Math.round((completed / total) * 100) : 0;

    // 平均耗时
    const withDuration = sessions.filter((s: any) => s.durationMs && s.durationMs > 0);
    const avgDurationMs = withDuration.length > 0
      ? Math.round(withDuration.reduce((sum: number, s: any) => sum + (s.durationMs ?? 0), 0) / withDuration.length)
      : 0;

    // 最近任务
    const recentTasks = sessions.slice(0, 10).map((s: any) => ({
      summary: (s.taskSummary ?? s.title ?? '未知任务').slice(0, 50),
      status: s.status ?? 'unknown',
      durationMs: s.durationMs ?? 0,
      completedAt: s.completedAt ?? s.startedAt ?? Date.now(),
    }));

    // 最近 7 天统计
    const counts = new Array(7).fill(0);
    const success = new Array(7).fill(0);
    const now = Date.now();
    for (const s of sessions) {
      const dayIdx = Math.floor((now - (s.startedAt ?? now)) / 86_400_000);
      if (dayIdx >= 0 && dayIdx < 7) {
        counts[6 - dayIdx]++;
        if (s.status === 'completed') success[6 - dayIdx]++;
      }
    }

    return { total, successRate, avgDurationMs, recentTasks, daily: { counts, success } };
  } catch {
    return { total: 0, successRate: 0, avgDurationMs: 0, recentTasks: [], daily: { counts: [], success: [] } };
  }
}

/**
 * agents stats <agentId> — P1-6: 显示近 7 天统计数据
 */
export async function agentsStatsCommand(
  agenticOs: AgenticOsInstance,
  agentId: string,
): Promise<void> {
  if (!agentId) {
    console.error('  \u274c 用法: agents stats <agent-id>');
    return;
  }

  console.log('');
  console.log(renderSectionHeader(`Agent 统计: ${agentId}`, 'single'));
  console.log('');

  const agent = agenticOs.agentManager.get(agentId);
  if (!agent) {
    console.error(`  \u274c Agent 不存在: ${agentId}`);
    return;
  }

  const stats = await fetchAgentStats(agenticOs, agentId);

  // 概要行
  console.log(`  ${bold(agent.name)}  (${gray(agent.role)})`);
  console.log('');

  // 7 天日期表头
  const now = new Date();
  const dayLabels: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    dayLabels.push(`${d.getMonth() + 1}\u6708${d.getDate()}\u65e5`);
  }

  console.log(`  ${cyan('\u6700\u8fd1 7 \u5929\u7edf\u8ba1:')}`)
  console.log('');

  const header = '  ' + '日期　　　'.padEnd(10) + '任务数'.padEnd(8) + '成功'.padEnd(6) + '失败'.padEnd(6);
  console.log(gray(header));
  console.log(gray('  ' + '─'.repeat(36)));

  for (let i = 0; i < 7; i++) {
    const label = dayLabels[i]!;
    const cnt = stats.daily.counts[i] ?? 0;
    const suc = stats.daily.success[i] ?? 0;
    const fail = cnt - suc;
    const sucStr = suc > 0 ? green(String(suc)) : gray(String(suc));
    const failStr = fail > 0 ? red(String(fail)) : gray(String(fail));
    console.log(`  ${label.padEnd(10)}${String(cnt).padEnd(8)}${sucStr.padEnd(6 + 9)}${failStr}`);
  }

  console.log(gray('  ' + '─'.repeat(36)));

  const totalSuc = stats.daily.success.reduce((a, b) => a + b, 0);
  const totalCnt = stats.daily.counts.reduce((a, b) => a + b, 0);
  const avgRate = totalCnt > 0 ? Math.round((totalSuc / totalCnt) * 100) : 0;
  console.log(`  ${gray('7 \u5929\u6c47\u603b:')} 共 ${bold(String(totalCnt))} 个任务，平均成功率 ${green(avgRate + '%')}，平均耗时 ${yellow(fmtDuration(stats.avgDurationMs))}`);
  console.log('');

  // 能力评分
  const skillCount = agent.skills?.length ?? 0;
  const reliability = Math.round(stats.successRate);
  const avgMs = stats.avgDurationMs;
  const perfRaw = avgMs === 0 ? 100 : Math.max(0, 100 - (avgMs / 2000) * 50);
  const performance = Math.round(Math.min(100, perfRaw));
  const coverage = Math.round(Math.min(100, (skillCount / 10) * 100));
  const overall = Math.round(reliability * 0.4 + performance * 0.3 + coverage * 0.3);

  console.log(`  ${cyan('\u80fd\u529b\u8bc4\u5206:')}`);
  console.log(`    \u53ef\u9760\u6027   ${bar(reliability)} ${green(reliability + '%')}`);
  console.log(`    \u6027\u80fd\u5206   ${bar(performance)} ${yellow(performance + '%')}  (avg ${fmtDuration(avgMs)})`);
  console.log(`    \u8986\u76d6\u9762   ${bar(coverage)} ${cyan(coverage + '%')}  (${skillCount} skills)`);
  console.log(`    ${bold('\u603b\u4f53\u8bc4\u5206')}  ${bar(overall)} ${bold(overall + '/100')}`);
  console.log('');
}

/**
 * agents tasks <agentId> [--limit N] — P1-6: 显示 Agent 的最近任务
 */
export async function agentsTasksCommand(
  agenticOs: AgenticOsInstance,
  agentId: string,
  limit = 5,
): Promise<void> {
  if (!agentId) {
    console.error('  \u274c 用法: agents tasks <agent-id> [--limit N]');
    return;
  }

  console.log('');
  console.log(renderSectionHeader(`Agent 最近任务: ${agentId}`, 'single'));
  console.log('');

  const agent = agenticOs.agentManager.get(agentId);
  if (!agent) {
    console.error(`  \u274c Agent 不存在: ${agentId}`);
    return;
  }

  const stats = await fetchAgentStats(agenticOs, agentId, limit * 2);

  if (stats.recentTasks.length === 0) {
    console.log(gray('  （暂无历史任务记录）'));
    console.log('');
    return;
  }

  const tasks = stats.recentTasks.slice(0, limit);
  console.log(`  ${bold(agent.name)} 最近 ${tasks.length} 个任务：`);
  console.log('');

  tasks.forEach((task, i) => {
    const idx = String(i + 1).padStart(2);
    const icon = task.status === 'completed' ? green('\u2713') : red('\u2717');
    const ago = fmtTimeAgo(task.completedAt);
    const dur = fmtDuration(task.durationMs);
    const statusTag = task.status === 'completed' ? green('[PASS]') : red('[FAIL]');
    console.log(`  ${idx}. ${icon} ${statusTag} ${task.summary.padEnd(40)} ${gray(ago.padEnd(10))} ${yellow(dur)}`);
  });

  console.log('');
  console.log(gray(`  共 ${stats.total} 个历史任务，成功率 ${stats.successRate}%`));
  console.log('');
}

/**
 * agents compare <id1> <id2> [...] — P1-6: 多 Agent 能力对比
 */
export async function agentsCompareCommand(
  agenticOs: AgenticOsInstance,
  agentIds: string[],
): Promise<void> {
  if (agentIds.length < 2) {
    console.error('  \u274c 用法: agents compare <id1> <id2> [id3...]');
    return;
  }

  console.log('');
  console.log(renderSectionHeader(`Agent 能力对比`, 'single'));
  console.log('');

  // 获取所有 Agent 定义 + 统计
  const rows: Array<{
    id: string;
    name: string;
    role: string;
    reliability: number;
    avgDurationMs: number;
    skillCount: number;
    overallScore: number;
  }> = [];

  for (const agentId of agentIds) {
    const agent = agenticOs.agentManager.get(agentId);
    if (!agent) {
      console.warn(`  \u26a0\ufe0f  跳过未找到的 Agent: ${agentId}`);
      continue;
    }

    const stats = await fetchAgentStats(agenticOs, agentId);
    const skillCount = agent.skills?.length ?? 0;
    const avgMs = stats.avgDurationMs;
    const perfRaw = avgMs === 0 ? 100 : Math.max(0, 100 - (avgMs / 2000) * 50);
    const performance = Math.round(Math.min(100, perfRaw));
    const coverage = Math.round(Math.min(100, (skillCount / 10) * 100));
    const reliability = Math.round(stats.successRate);
    const overall = Math.round(reliability * 0.4 + performance * 0.3 + coverage * 0.3);

    rows.push({
      id: agentId,
      name: agent.name,
      role: agent.role,
      reliability,
      avgDurationMs: avgMs,
      skillCount,
      overallScore: overall,
    });
  }

  if (rows.length === 0) {
    console.error('  \u274c 没有有效的 Agent');
    return;
  }

  // 表头
  const colW = 14;
  let header = '  ' + '输入项'.padEnd(12);
  for (const r of rows) {
    header += r.name.slice(0, colW - 2).padEnd(colW);
  }
  console.log(cyan(header));
  console.log(gray('  ' + '─'.repeat(12 + rows.length * colW)));

  // 可靠性
  let line = '  ' + '可靠性'.padEnd(12);
  for (const r of rows) {
    line += green(r.reliability + '%').padEnd(colW + 9);
  }
  console.log(line);

  // 性能（平均耗时）
  let line2 = '  ' + '平均耗时'.padEnd(12);
  for (const r of rows) {
    line2 += yellow(fmtDuration(r.avgDurationMs)).padEnd(colW + 9);
  }
  console.log(line2);

  // 技能数
  let line3 = '  ' + '技能数'.padEnd(12);
  for (const r of rows) {
    line3 += cyan(r.skillCount + ' skills').padEnd(colW + 9);
  }
  console.log(line3);

  // 总体评分
  let line4 = '  ' + bold('总体评分').padEnd(12);
  for (const r of rows) {
    line4 += bold(r.overallScore + '/100').padEnd(colW + 9);
  }
  console.log(line4);

  console.log(gray('  ' + '─'.repeat(12 + rows.length * colW)));

  // 推荐用途
  console.log('');
  console.log(gray('  推荐用途：'));
  const byScore = [...rows].sort((a, b) => b.overallScore - a.overallScore);
  for (const r of byScore) {
    const rec = r.reliability >= 90 ? '高可靠性，适合关键任务'
      : r.reliability >= 70 ? '良好可靠性，适合常规任务'
      : '需关注，建议检查失败原因';
    console.log(`    \u2022 ${bold(r.name)} (${r.role}): ${rec}`);
  }
  console.log('');
}

/**
 * agents remove <agentId> — 从内存注册表注销 Agent
 *
 * 注意：仅从内存层注销，不会删除文件系统上的 Agent 目录。
 * 重新初始化后 Agent 会重新加载。
 */
export async function agentsRemoveCommand(
  agenticOs: AgenticOsInstance,
  agentId: string,
): Promise<void> {
  if (!agentId) {
    console.error('  ❌ 用法: agents remove <agent-id>');
    return;
  }

  // 检查 Agent 是否存在
  const agent = agenticOs.agentManager.get(agentId);
  if (!agent) {
    console.error(`  ❌ Agent 不存在: ${agentId}`);
    console.error('  提示：运行 "agents list" 查看所有可用 Agent');
    return;
  }

  // 检查是否为核心 Agent（防止误删）
  const isCoreAgent = agenticOs.agentManager.isCoreAgent(agentId);
  if (isCoreAgent) {
    console.error(`  ⚠️  警告：${agentId} 是核心 Agent，不建议注销。`);
    console.error('  如需继续，请手动使用 agentManager.unregister() API。');
    return;
  }

  try {
    await agenticOs.agentManager.unregister(agentId);
    console.log(`  ✅ Agent 已从注册表中注销: ${agentId}`);
    console.log('  注意：这仅影响内存注册表，不会删除文件系统中的 Agent 配置。');
    console.log('  重新启动后，Agent 将自动重新加载。');
  } catch (err) {
    console.error(`  ❌ 注销失败: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * 主命令分发器
 *
 * 解析 "agents <subcommand> [args]" 并路由到对应处理器。
 *
 * @param agenticOs  应用实例
 * @param subArgs    "agents" 后面的参数列表
 */
export async function agentsCommand(
  agenticOs: AgenticOsInstance,
  subArgs: string[],
): Promise<void> {
  const subCmd = subArgs[0] ?? 'list';

  switch (subCmd) {
    case 'list':
    case 'ls':
      await agentsListCommand(agenticOs);
      break;

    case 'status': {
      const agentId = subArgs[1];
      await agentsStatusCommand(agenticOs, agentId);
      break;
    }

    case 'info': {
      const agentId = subArgs[1];
      if (!agentId) {
        // 无 ID 就列出所有
        await agentsListCommand(agenticOs);
      } else {
        await agentsInfoCommand(agenticOs, agentId);
      }
      break;
    }

    case 'stats': {
      const agentId = subArgs[1];
      if (!agentId) {
        console.error('  ❌ 用法: agents stats <agent-id>');
        return;
      }
      await agentsStatsCommand(agenticOs, agentId);
      break;
    }

    case 'tasks': {
      const agentId = subArgs[1];
      if (!agentId) {
        console.error('  ❌ 用法: agents tasks <agent-id> [--limit N]');
        return;
      }
      let limit = 5;
      const limitIdx = subArgs.indexOf('--limit');
      if (limitIdx !== -1 && subArgs[limitIdx + 1]) {
        limit = parseInt(subArgs[limitIdx + 1]!, 10) || 5;
      }
      await agentsTasksCommand(agenticOs, agentId, limit);
      break;
    }

    case 'compare': {
      const ids = subArgs.slice(1).filter((s) => !s.startsWith('-'));
      if (ids.length < 2) {
        console.error('  ❌ 用法: agents compare <id1> <id2> [id3...]');
        return;
      }
      await agentsCompareCommand(agenticOs, ids);
      break;
    }

    case 'remove':
    case 'rm':
    case 'unregister': {
      const agentId = subArgs[1];
      if (!agentId) {
        console.error('  ❌ 用法: agents remove <agent-id>');
        return;
      }
      await agentsRemoveCommand(agenticOs, agentId);
      break;
    }

    default:
      console.error(`  ❌ 未知的 agents 子命令: ${subCmd}`);
      console.log('  可用子命令：list | status [id] | info <id> | stats <id> | tasks <id> | compare <id...> | remove <id>');
  }
}
