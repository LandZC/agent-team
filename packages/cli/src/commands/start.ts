/**
 * start 命令 — 启动交互式模式
 *
 * 通过 readline 接受用户输入，将任务提交给 Orchestrator 执行，
 * 打印结果后循环等待下一条指令，支持斜杠命令。
 *
 * 斜杠命令：
 *   /agents [list|status|remove]  — Agent 管理
 *   /sessions [list|get]          — 会话管理
 *   /status                       — 编排引擎状态
 *   /help                         — 帮助
 *   /quit / /exit                 — 退出
 */

import * as readline from 'node:readline';
import type { AgenticOsInstance } from '@agentic-os/core';
import type { ExecutionPlan } from '@agentic-os/core';
import { getModelManager } from '@agentic-os/core';
import { agentsCommand } from './agents.js';
import { sessionsCommand } from './sessions.js';
import { statusCommand } from './status.js';
import { modelCommand, formatCurrentModelForPrompt } from './model.js';
import { taskCommand } from './task.js';
import { logsCommand } from './logs.js';
import { resultCommand, recordResult } from './result.js';
import { renderTitleBox, renderSectionHeader } from '../tui/layout.js';

/** 跨命令共享的会话状态（最近执行的计划等） */
interface SessionState {
  lastPlan?: ExecutionPlan;
}

/** CLI 选项（透传自入口解析结果） */
export interface StartOptions {
  projectRoot?: string;
  model?: string;
  provider?: string;
  /** 恢复的 session ID（--resume） */
  resumeSessionId?: string;
  /** 非交互模式的初始提示（-p / --prompt） */
  initialPrompt?: string;
}

// ─── 斜杠命令注册表 ─────────────────────────────────────────────────────────

/** 斜杠命令处理器签名 */
type SlashHandler = (
  agenticOs: AgenticOsInstance,
  args: string[],
  rl: readline.Interface,
  state: SessionState,
) => Promise<boolean>; // 返回 true 表示继续，false 表示退出

/** 已注册的斜杠命令 */
const SLASH_COMMANDS: Record<string, SlashHandler> = {
  agents: async (app, args) => {
    await agentsCommand(app, args);
    return true;
  },

  sessions: async (app, args) => {
    await sessionsCommand(app, args);
    return true;
  },

  status: async (app) => {
    await statusCommand(app);
    return true;
  },

  model: async (_app, args) => {
    await modelCommand(args);
    return true;
  },

  task: async (app, args, _rl, state) => {
    await taskCommand(app, args, state.lastPlan);
    return true;
  },

  logs: async (_app, args) => {
    await logsCommand(args);
    return true;
  },

  result: async (_app, args) => {
    await resultCommand(args);
    return true;
  },

  help: async (_app, _args, rl) => {
    printSlashHelp(rl);
    return true;
  },

  quit: async () => false,
  exit: async () => false,
  q: async () => false,
};

// ─── 帮助文本 ───────────────────────────────────────────────────────────────

function printSlashHelp(_rl: readline.Interface): void {
  console.log('');
  console.log(renderSectionHeader('可用命令', 'single'));
  console.log('');
  console.log('  斜杠命令（在 task> 提示符下输入）：');
  console.log('');
  console.log('  /agents list              列出所有已注册的 Agent');
  console.log('  /agents status [id]       查看 Agent 详细状态');
  console.log('  /agents info <id>         查看 Agent 能力、权限、工具和历史任务');
  console.log('  /agents remove <id>       从注册表注销 Agent');
  console.log('');
  console.log('  /sessions                 列出最近会话记录');
  console.log('  /sessions --agent <id>    过滤指定 Agent 的会话');
  console.log('  /sessions get <sid>       查看单个会话详情');
  console.log('  /sessions resume <sid>    恢复历史会话，查看上次内容和状态');
  console.log('  /sessions export          导出会话列表 [--format json|csv|markdown]');
  console.log('');
  console.log('  /model list               列出所有可用模型');
  console.log('  /model set <model-id>     切换当前模型');
  console.log('  /model info [model-id]    查看模型详情');
  console.log('  /model reset              重置为系统默认模型');
  console.log('');
  console.log('  /task tree                显示任务依赖关系图（DAG）');
  console.log('  /task parallel            显示可并行执行的任务组');
  console.log('');
  console.log('  /result                   显示最近一次任务的完整执行过程和输出');
  console.log('  /result export <format>   导出结果（md/json/html/txt）');
  console.log('  /result compare           对比最近两次执行结果');
  console.log('  /result list              列出执行历史');
  console.log('  /result copy              复制结果到剪贴板');
  console.log('');
  console.log('  /logs list [--last N] [--level warn,error]   列出日志');
  console.log('  /logs filter <field> <value>                 过滤日志');
  console.log('  /logs search <keyword>                       搜索日志');
  console.log('  /logs export [--format json|csv|md]          导出日志');
  console.log('  /logs stats                                  日志统计');
  console.log('  /logs clear                                  清空日志');
  console.log('');
  console.log('  /status                   查看编排引擎状态');
  console.log('  /help                     显示此帮助');
  console.log('  /quit / /exit             退出交互式模式');
  console.log('');
  console.log('  普通任务（直接输入）：');
  console.log('  <任意文本>                提交给编排引擎执行');
  console.log('');
}

// ─── 斜杠命令解析 ────────────────────────────────────────────────────────────

/**
 * 尝试解析并执行斜杠命令
 *
 * @returns true 表示继续，false 表示退出，undefined 表示不是斜杠命令
 */
async function tryHandleSlashCommand(
  input: string,
  agenticOs: AgenticOsInstance,
  rl: readline.Interface,
  state: SessionState,
): Promise<boolean | undefined> {
  if (!input.startsWith('/')) return undefined;

  const parts = input.slice(1).trim().split(/\s+/);
  const cmd = (parts[0] ?? '').toLowerCase();
  const args = parts.slice(1);

  const handler = SLASH_COMMANDS[cmd];
  if (!handler) {
    console.error(`  ❌ 未知斜杠命令: /${cmd}`);
    console.error('  运行 /help 查看可用命令');
    return true; // 继续循环
  }

  try {
    return await handler(agenticOs, args, rl, state);
  } catch (err) {
    console.error(
      `  ❌ 命令执行出错: ${err instanceof Error ? err.message : String(err)}`,
    );
    return true;
  }
}

// ─── 内置命令（向后兼容旧版不带 / 的命令）────────────────────────────────────

async function tryHandleLegacyCommand(
  input: string,
  agenticOs: AgenticOsInstance,
): Promise<boolean | undefined> {
  switch (input.toLowerCase()) {
    case 'status': {
      await statusCommand(agenticOs);
      return true;
    }

    case 'help':
    case '?': {
      console.log('\n提示：现在请使用斜杠命令，例如 /help、/status、/agents');
      console.log('');
      return true;
    }

    case 'exit':
    case 'quit': {
      return false;
    }

    default:
      return undefined;
  }
}

// ─── 主命令 ──────────────────────────────────────────────────────────────────

/**
 * 交互式模式命令
 *
 * @param agenticOs 已初始化的应用实例
 * @param options   CLI 选项
 */
export async function startCommand(
  agenticOs: AgenticOsInstance,
  options: StartOptions = {},
): Promise<void> {
  // 初始化 ModelManager（使用 CLI 传入的 model/provider）
  if (options.model && options.provider) {
    try {
      const { toQualifiedId } = await import('@agentic-os/core');
      const manager = getModelManager(`${options.provider}/${options.model}`);
      // 如果系统已有单例但配置不同，更新当前模型
      const qualifiedId = toQualifiedId(options.provider, options.model);
      manager.setCurrentModel(qualifiedId);
    } catch {
      // 忽略初始化错误，继续使用默认模型
    }
  }

  // 打印欢迎界面
  const modelLabel = formatCurrentModelForPrompt();
  console.log('');
  console.log(renderTitleBox('agentic-os 交互式模式', `输入任务或 /help 查看命令  ${modelLabel}`));
  console.log('');

  // 恢复会话提示
  if (options.resumeSessionId) {
    console.log(`  🔄 恢复会话: ${options.resumeSessionId}`);
    console.log('');
  }

  // 非交互模式（-p / --prompt）：直接执行后退出
  if (options.initialPrompt) {
    const task = options.initialPrompt.trim();
    if (task) {
      const taskResult = await executeTask(agenticOs, task);
      if (taskResult) {
        recordResult(taskResult, task);
      }
    }
    return;
  }

  // 动态生成包含当前模型的提示符
  const getPrompt = () => {
    const modelLabel = formatCurrentModelForPrompt();
    return modelLabel ? `task ${modelLabel}> ` : 'task> ';
  };

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: getPrompt(),
  });

  rl.prompt();

  // 会话状态（跨命令共享）
  const sessionState: SessionState = {};

  // 包装成 Promise，在 close 事件时 resolve
  await new Promise<void>((resolve) => {
    rl.on('line', async (line) => {
      const input = line.trim();

      if (!input) {
        rl.prompt();
        return;
      }

      // 1. 先尝试斜杠命令
      const slashResult = await tryHandleSlashCommand(input, agenticOs, rl, sessionState);
      if (slashResult === false) {
        console.log('\n再见！');
        rl.close();
        return;
      }
      if (slashResult === true) {
        // 切换模型后更新提示符
        rl.setPrompt(getPrompt());
        rl.prompt();
        return;
      }

      // 2. 尝试旧版不带斜杠的命令（向后兼容）
      const legacyResult = await tryHandleLegacyCommand(input, agenticOs);
      if (legacyResult === false) {
        console.log('\n再见！');
        rl.close();
        return;
      }
      if (legacyResult === true) {
        rl.prompt();
        return;
      }

      // 3. 普通任务：提交给编排引擎，并保存执行计划
      const taskResult = await executeTask(agenticOs, input);
      if (taskResult) {
        sessionState.lastPlan = taskResult.plan;
        // P1-7: 记录任务执行结果到历史
        recordResult(taskResult, input);
      }
      rl.prompt();
    });

    rl.on('close', () => {
      resolve();
    });

    // Ctrl+C 优雅退出
    rl.on('SIGINT', () => {
      console.log('\n（使用 /quit 命令退出，或再次按 Ctrl+C 强制退出）');
      rl.prompt();
    });
  });
}

// ─── 任务执行 ────────────────────────────────────────────────────────────────

/**
 * 执行单个任务并打印结果
 *
 * @returns 完整 OrchestratorResult（包含计划），失败时返回 undefined
 */
async function executeTask(agenticOs: AgenticOsInstance, task: string): Promise<import('@agentic-os/core').OrchestratorResult | undefined> {
  console.log(`\n⏳ 执行中: ${task}\n`);

  try {
    const result = await agenticOs.orchestrator.execute(task);

    console.log('\n✅ 执行完成');
    console.log('─'.repeat(60));
    console.log(result.summary);
    console.log('─'.repeat(60));
    console.log(`耗时: ${result.duration}ms | 子任务: ${result.taskResults.length}`);

    // 如果有失败的任务，打印摘要
    const failed = result.taskResults.filter((r) => !r.success);
    if (failed.length > 0) {
      console.log(`\n⚠️  失败任务 (${failed.length}):`);
      for (const f of failed) {
        console.log(`  ❌ ${f.error ?? '未知错误'}`);
      }
    }

    console.log('');
    console.log('\x1b[90m  提示: 使用 /result 查看完整执行过程和输出\x1b[0m');
    console.log('');

    return result;
  } catch (err) {
    console.error('\n❌ 执行失败:', err instanceof Error ? err.message : String(err));
    console.log('');

    // 打印错误堆栈（如果是 debug 模式）
    if (process.env['AGENTIC_OS_DEBUG'] && err instanceof Error && err.stack) {
      console.error('Stack trace:');
      console.error(err.stack);
    }
    return undefined;
  }
}
