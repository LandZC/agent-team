#!/usr/bin/env node

/**
 * agentic-os CLI 入口
 *
 * 解析命令行参数，初始化核心应用，启动对应的命令。
 *
 * 用法：
 *   agentic-os start              — 交互式模式（默认）
 *   agentic-os run "<task>"       — 单次执行
 *   agentic-os status             — 查看编排引擎状态
 *   agentic-os agents list        — 列出所有 Agent
 *   agentic-os agents status [id] — 查看 Agent 状态
 *   agentic-os agents remove <id> — 注销 Agent
 *   agentic-os sessions           — 列出最近会话
 *   agentic-os help               — 显示帮助
 *
 * 选项：
 *   --cwd <path>       工作目录（等同于 --project）
 *   --project <path>   项目根目录
 *   --agents <path>    Agents 目录
 *   --resume [sid]     恢复上次（或指定）会话
 *   -p <prompt>        非交互执行（等同于 run）
 *   --model <model>    LLM 模型
 *   --provider <name>  LLM 提供商
 *   --json             以 JSON 格式输出结果
 *   --verbose/-v       详细日志
 *   --debug            调试模式（打印错误堆栈）
 *   --version          显示版本
 *   --help/-h          显示帮助
 */

import * as path from 'node:path';
import * as os from 'node:os';
import { startCommand } from './commands/start.js';
import { runCommand } from './commands/run.js';
import { statusCommand } from './commands/status.js';
import { agentsCommand } from './commands/agents.js';
import { sessionsCommand } from './commands/sessions.js';
import type { AgenticOsInstance } from '@agentic-os/core';

// ─── 版本信息 ─────────────────────────────────────────────────────────────────

const VERSION = '0.1.0';

// ─── 帮助文本 ─────────────────────────────────────────────────────────────────

function printHelp(): void {
  console.log(`
agentic-os v${VERSION} — Multi-Agent Collaboration System

Usage:
  agentic-os [command] [options]

Commands:
  start                        Start interactive mode (default)
  run <task>                   Run a single task and exit
  status                       Show orchestrator status
  agents list                  List all registered agents
  agents status [id]           Show agent details
  agents remove <id>           Unregister an agent (memory only)
  sessions                     List recent sessions
  sessions get <sid>           Show session details
  help                         Show this help message

Options:
  --cwd <path>                 Working directory (alias: --project)
  --project <path>             Project root path (default: cwd)
  --agents <path>              Agents directory (default: ~/.agentic-os/agents)
  --sessions <path>            Sessions directory (default: ~/.agentic-os/sessions)
  --resume [session-id]        Resume previous session (interactive mode)
  -p, --prompt <text>          Run a prompt non-interactively (alias for run)
  --model <model>              LLM model name (default: auto-detect)
  --provider <name>            LLM provider (default: auto-detect from env)
  --json                       Output results as JSON (for scripting)
  --verbose                    Verbose output
  --debug                      Debug mode (show stack traces)
  --version                    Show version
  --help, -h                   Show this help message

Environment variables:
  AGENTIC_OS_MODEL             Default LLM model
  AGENTIC_OS_PROVIDER          Default LLM provider
  AGENTIC_OS_DEBUG             Enable debug mode (set to '1')
  DEEPSEEK_API_KEY             DeepSeek API key
  CLAW_DEEPSEEK_API_KEY        OpenClaw DeepSeek API key (auto-mapped)
  ANTHROPIC_API_KEY            Anthropic API key
  OPENAI_API_KEY               OpenAI API key

Examples:
  agentic-os start
  agentic-os -p "分析 combat 模块的性能瓶颈"
  agentic-os run "重构 inventory 模块" --cwd /my/project
  agentic-os status
  agentic-os agents list
  agentic-os agents status secretary
  agentic-os sessions
  agentic-os sessions get abc12345
`);
}

// ─── 参数解析 ─────────────────────────────────────────────────────────────────

export interface CliOptions {
  /** 主命令 */
  command: string;

  /** 主命令后的子参数（如 agents 的 subcommand、run 的 task 等） */
  subArgs: string[];

  /** 项目根目录 */
  projectRoot: string;

  /** Agents 目录 */
  agentsDir: string;

  /** Sessions 目录 */
  sessionsDir: string;

  /** LLM 模型名 */
  model: string;

  /** LLM 提供商 */
  provider: string;

  /** 恢复的 session ID（--resume 后跟的 ID，或 true 表示恢复最近一次） */
  resumeSessionId?: string;

  /** 非交互模式提示（-p / --prompt） */
  prompt?: string;

  /** 是否以 JSON 格式输出 */
  jsonOutput: boolean;

  /** 是否显示详细日志 */
  verbose: boolean;

  /** 是否启用调试模式 */
  debug: boolean;
}

/**
 * 解析命令行参数
 */
export function parseArgs(argv: string[]): CliOptions {
  const args = argv.slice(2); // 去掉 node + script

  // 默认配置目录
  const defaultConfigDir = path.join(os.homedir(), '.agentic-os');

  // 自动映射 CLAW_DEEPSEEK_API_KEY → DEEPSEEK_API_KEY
  if (!process.env['DEEPSEEK_API_KEY'] && process.env['CLAW_DEEPSEEK_API_KEY']) {
    process.env['DEEPSEEK_API_KEY'] = process.env['CLAW_DEEPSEEK_API_KEY'];
  }

  // 默认 provider/model 优先级：环境变量 > 硬编码默认值
  const defaultProvider = process.env['AGENTIC_OS_PROVIDER']
    ?? (process.env['DEEPSEEK_API_KEY']
      ? 'deepseek'
      : process.env['ANTHROPIC_API_KEY']
        ? 'anthropic'
        : 'openai');

  const defaultModel = process.env['AGENTIC_OS_MODEL']
    ?? (defaultProvider === 'deepseek'
      ? 'deepseek-chat'           // deepseek-v3 的正式模型 ID
      : defaultProvider === 'anthropic'
        ? 'claude-sonnet-4-6'     // 代理兼容的简短 ID（标准 Anthropic 接口用 claude-sonnet-4-20250514）
        : 'gpt-4o-mini');

  const opts: CliOptions = {
    command: 'start',
    subArgs: [],
    projectRoot: process.cwd(),
    agentsDir: path.join(defaultConfigDir, 'agents'),
    sessionsDir: path.join(defaultConfigDir, 'sessions'),
    model: defaultModel,
    provider: defaultProvider,
    resumeSessionId: undefined,
    prompt: undefined,
    jsonOutput: false,
    verbose: false,
    debug: process.env['AGENTIC_OS_DEBUG'] === '1',
  };

  // 已知的命令词
  const KNOWN_COMMANDS = new Set([
    'start', 'run', 'status', 'help',
    'agents', 'sessions',
  ]);

  let i = 0;
  while (i < args.length) {
    const arg = args[i] ?? '';

    if (KNOWN_COMMANDS.has(arg) && opts.subArgs.length === 0) {
      // 如果已经设置了 command，后续的 known command 可能是子命令
      if (opts.command === 'start' && arg !== 'start') {
        opts.command = arg;
      } else if (opts.command !== arg) {
        // 第一个已知命令词设为 command
        opts.command = arg;
      }
    }
    // ── 路径选项 ──────────────────────────────────────────────
    else if ((arg === '--cwd' || arg === '--project') && args[i + 1]) {
      opts.projectRoot = path.resolve(args[++i] ?? '');
    } else if (arg === '--agents' && args[i + 1]) {
      opts.agentsDir = path.resolve(args[++i] ?? '');
    } else if (arg === '--sessions' && args[i + 1]) {
      opts.sessionsDir = path.resolve(args[++i] ?? '');
    }
    // ── 恢复会话 ──────────────────────────────────────────────
    else if (arg === '--resume') {
      // --resume 后可跟 session ID，也可以不跟（恢复最近一次）
      const nextArg = args[i + 1];
      if (nextArg && !nextArg.startsWith('-')) {
        opts.resumeSessionId = args[++i];
      } else {
        opts.resumeSessionId = 'latest';
      }
    }
    // ── 非交互 prompt ────────────────────────────────────────
    else if ((arg === '-p' || arg === '--prompt') && args[i + 1]) {
      opts.prompt = args[++i];
      // -p 隐式设置命令为 start（非交互执行），不覆盖已设的 run
      if (opts.command === 'start') {
        // 保持 start，在 startCommand 中处理 initialPrompt
      }
    }
    // ── LLM 选项 ─────────────────────────────────────────────
    else if (arg === '--model' && args[i + 1]) {
      opts.model = args[++i] ?? opts.model;
    } else if (arg === '--provider' && args[i + 1]) {
      opts.provider = args[++i] ?? opts.provider;
    }
    // ── 输出格式 ─────────────────────────────────────────────
    else if (arg === '--json') {
      opts.jsonOutput = true;
    } else if (arg === '--verbose') {
      opts.verbose = true;
    } else if (arg === '--debug') {
      opts.debug = true;
      process.env['AGENTIC_OS_DEBUG'] = '1';
    }
    // ── 版本 / 帮助 ──────────────────────────────────────────
    else if (arg === '--version') {
      console.log(`agentic-os v${VERSION}`);
      process.exit(0);
    } else if (arg === '--help' || arg === '-h') {
      opts.command = 'help';
    }
    // ── 子命令参数 / 任务描述 ────────────────────────────────
    else if (!arg.startsWith('-')) {
      // 第一个非 flag、非已知命令词的参数：
      // - 如果 command 还是 start，设为 command
      // - 否则追加到 subArgs
      if (opts.command === 'start' && KNOWN_COMMANDS.has(arg)) {
        opts.command = arg;
      } else {
        opts.subArgs.push(arg);
      }
    }

    i++;
  }

  // 调试模式时打印解析结果
  if (opts.debug) {
    process.stderr.write(
      `[debug] parsed args: ${JSON.stringify({ ...opts, subArgs: opts.subArgs }, null, 2)}\n`,
    );
  }

  return opts;
}

// ─── 初始化核心应用 ──────────────────────────────────────────────────────────

async function createApp(opts: CliOptions): Promise<AgenticOsInstance> {
  // 动态导入，避免在 help/version 时触发初始化
  const { createAgenticOs } = await import('@agentic-os/core');

  return createAgenticOs({
    projectRoot: opts.projectRoot,
    agentsDir: opts.agentsDir,
    sessionsDir: opts.sessionsDir,
    agentConfig: {
      model: opts.model,
      provider: opts.provider,
      maxTurns: 10,
    },
  });
}

// ─── 主入口 ───────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const opts = parseArgs(process.argv);

  if (opts.command === 'help') {
    printHelp();
    return;
  }

  let agenticOs: AgenticOsInstance;

  try {
    agenticOs = await createApp(opts);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('❌ 初始化失败:', msg);

    if (opts.debug && err instanceof Error && err.stack) {
      console.error('\nStack trace:');
      console.error(err.stack);
    }

    process.exit(1);
  }

  switch (opts.command) {
    case 'start':
      await startCommand(agenticOs, {
        projectRoot: opts.projectRoot,
        model: opts.model,
        provider: opts.provider,
        resumeSessionId: opts.resumeSessionId,
        initialPrompt: opts.prompt,
      });
      break;

    case 'run': {
      // run 命令：subArgs 是任务描述，加上 prompt（如果有）
      const taskParts = [...opts.subArgs];
      if (opts.prompt) taskParts.push(opts.prompt);
      const task = taskParts.join(' ').trim();

      if (!task) {
        console.error('请提供任务描述：agentic-os run "你的任务"');
        process.exit(1);
      }

      await runCommand(agenticOs, task, {
        projectRoot: opts.projectRoot,
        model: opts.model,
        jsonOutput: opts.jsonOutput,
        verbose: opts.verbose,
      });
      break;
    }

    case 'status':
      await statusCommand(agenticOs);
      break;

    case 'agents':
      await agentsCommand(agenticOs, opts.subArgs);
      break;

    case 'sessions':
      await sessionsCommand(agenticOs, opts.subArgs);
      break;

    default:
      console.error(`未知命令: ${opts.command}`);
      console.error('运行 agentic-os help 查看可用命令');
      process.exit(1);
  }
}

main().catch((err) => {
  console.error('致命错误:', err instanceof Error ? err.message : String(err));
  if (process.env['AGENTIC_OS_DEBUG'] && err instanceof Error && err.stack) {
    console.error(err.stack);
  }
  process.exit(1);
});
