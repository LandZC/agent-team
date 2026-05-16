#!/usr/bin/env node

/**
 * agentic-os CLI 入口
 *
 * 解析命令行参数，初始化核心应用，启动对应的命令。
 *
 * 用法：
 *   agentic-os start              — 交互式模式
 *   agentic-os run "<task>"       — 单次执行
 *   agentic-os status             — 查看状态
 *   agentic-os help               — 显示帮助
 */

import * as path from 'node:path';
import * as os from 'node:os';
import { startCommand } from './commands/start.js';
import { runCommand } from './commands/run.js';
import { statusCommand } from './commands/status.js';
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
  start              Start interactive mode (default)
  run <task>         Run a single task and exit
  status             Show current orchestrator status
  help               Show this help message

Options:
  --project <path>   Project root path (default: current directory)
  --agents <path>    Agents directory (default: ~/.agentic-os/agents)
  --sessions <path>  Sessions directory (default: ~/.agentic-os/sessions)
  --model <model>    LLM model name (default: gpt-4o-mini)
  --provider <name>  LLM provider (default: openai)
  --version          Show version

Examples:
  agentic-os start
  agentic-os run "分析 combat 模块的性能瓶颈"
  agentic-os run "重构 inventory 模块" --project /my/project
  agentic-os status
`);
}

// ─── 参数解析 ─────────────────────────────────────────────────────────────────

interface CliOptions {
  command: string;
  taskArgs: string[];
  projectRoot: string;
  agentsDir: string;
  sessionsDir: string;
  model: string;
  provider: string;
}

function parseArgs(argv: string[]): CliOptions {
  const args = argv.slice(2); // 去掉 node + script

  // 默认配置目录
  const defaultConfigDir = path.join(os.homedir(), '.agentic-os');

  // 自动映射 CLAW_DEEPSEEK_API_KEY → DEEPSEEK_API_KEY
  if (!process.env['DEEPSEEK_API_KEY'] && process.env['CLAW_DEEPSEEK_API_KEY']) {
    process.env['DEEPSEEK_API_KEY'] = process.env['CLAW_DEEPSEEK_API_KEY'];
  }

  // 默认 provider/model 优先级：环境变量 > 硬编码默认值
  // 优先使用 DeepSeek（如果有 key），否则用 openai
  const defaultProvider = process.env['DEEPSEEK_API_KEY']
    ? 'deepseek'
    : process.env['ANTHROPIC_API_KEY']
      ? 'anthropic'
      : 'openai';
  const defaultModel = defaultProvider === 'deepseek'
    ? 'deepseek-v4-flash'
    : defaultProvider === 'anthropic'
      ? 'claude-3-5-haiku-20241022'
      : 'gpt-4o-mini';

  const opts: CliOptions = {
    command: 'start',
    taskArgs: [],
    projectRoot: process.cwd(),
    agentsDir: path.join(defaultConfigDir, 'agents'),
    sessionsDir: path.join(defaultConfigDir, 'sessions'),
    model: process.env['AGENTIC_OS_MODEL'] ?? defaultModel,
    provider: process.env['AGENTIC_OS_PROVIDER'] ?? defaultProvider,
  };

  let i = 0;
  while (i < args.length) {
    const arg = args[i];

    if (arg === 'start' || arg === 'run' || arg === 'status' || arg === 'help') {
      opts.command = arg;
    } else if (arg === '--project' && args[i + 1]) {
      opts.projectRoot = path.resolve(args[++i] ?? '');
    } else if (arg === '--agents' && args[i + 1]) {
      opts.agentsDir = path.resolve(args[++i] ?? '');
    } else if (arg === '--sessions' && args[i + 1]) {
      opts.sessionsDir = path.resolve(args[++i] ?? '');
    } else if (arg === '--model' && args[i + 1]) {
      opts.model = args[++i] ?? opts.model;
    } else if (arg === '--provider' && args[i + 1]) {
      opts.provider = args[++i] ?? opts.provider;
    } else if (arg === '--version' || arg === '-v') {
      console.log(`agentic-os v${VERSION}`);
      process.exit(0);
    } else if (arg === '--help' || arg === '-h') {
      opts.command = 'help';
    } else if (!arg.startsWith('--')) {
      // 如果已设置 command=run，后续非 flag 参数是任务描述
      if (opts.command === 'run') {
        opts.taskArgs.push(arg);
      } else if (opts.command === 'start' || opts.command === 'status') {
        // ignore extra positional args for start/status
      } else {
        // 第一个非 flag、非已知命令的参数作为命令
        opts.command = arg;
      }
    }

    i++;
  }

  return opts;
}

// ─── 初始化核心应用 ──────────────────────────────────────────────────────────

async function createApp(opts: CliOptions) {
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
    console.error('初始化失败:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  }

  switch (opts.command) {
    case 'start':
      await startCommand(agenticOs, opts);
      break;

    case 'run': {
      const task = opts.taskArgs.join(' ').trim();
      if (!task) {
        console.error('请提供任务描述：agentic-os run "你的任务"');
        process.exit(1);
      }
      await runCommand(agenticOs, task, opts);
      break;
    }

    case 'status':
      await statusCommand(agenticOs);
      break;

    default:
      console.error(`未知命令: ${opts.command}`);
      console.error('运行 agentic-os help 查看可用命令');
      process.exit(1);
  }
}

main().catch((err) => {
  console.error('致命错误:', err);
  process.exit(1);
});
