/**
 * agents 子命令 — Agent 管理
 *
 * 支持：
 *   agents list               — 列出所有 Agent
 *   agents status [agentId]   — 查看指定 Agent 或所有 Agent 的详细状态
 *   agents remove <agentId>   — 从注册表注销 Agent（仅内存层，不删除文件）
 *
 * 在交互模式中作为斜杠命令使用：
 *   /agents list
 *   /agents status <id>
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
      console.log('  可用子命令：list | status [id] | info <id> | remove <id>');
  }
}
