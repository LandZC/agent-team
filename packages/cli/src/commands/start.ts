/**
 * start 命令 — 启动交互式模式
 *
 * 通过 readline 接受用户输入，将任务提交给 Orchestrator 执行，
 * 打印结果后循环等待下一条指令，输入 exit/quit 退出。
 */

import * as readline from 'node:readline';
import type { AgenticOsInstance } from '@agentic-os/core';

/** CLI 选项（透传自入口解析结果） */
export interface StartOptions {
  projectRoot?: string;
  model?: string;
  provider?: string;
}

/**
 * 交互式模式命令
 *
 * @param agenticOs 已初始化的应用实例
 * @param _options  CLI 选项（保留供未来扩展）
 */
export async function startCommand(
  agenticOs: AgenticOsInstance,
  _options: StartOptions = {},
): Promise<void> {
  console.log('');
  console.log('╔══════════════════════════════════════════╗');
  console.log('║       agentic-os 交互式模式              ║');
  console.log('╚══════════════════════════════════════════╝');
  console.log('');
  console.log('输入任务描述并按 Enter 执行。');
  console.log('特殊命令：status（查看状态）、exit / quit（退出）');
  console.log('');

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: 'task> ',
  });

  rl.prompt();

  // 包装成 Promise，在 close 事件时 resolve
  await new Promise<void>((resolve) => {
    rl.on('line', async (line) => {
      const input = line.trim();

      if (!input) {
        rl.prompt();
        return;
      }

      // 内置命令
      if (input === 'exit' || input === 'quit') {
        console.log('\n再见！');
        rl.close();
        return;
      }

      if (input === 'status') {
        const status = agenticOs.orchestrator.getStatus();
        console.log('\n=== 当前状态 ===');
        console.log(`运行中: ${status.isRunning}`);
        console.log(`已完成: ${status.completedTasks} / ${status.totalTasks}`);
        if (status.runningTasks.length > 0) {
          console.log('运行中的任务:');
          for (const t of status.runningTasks) {
            console.log(`  - [${t.task.id}] ${t.task.description}`);
          }
        }
        console.log('');
        rl.prompt();
        return;
      }

      if (input === 'help' || input === '?') {
        console.log('\n可用命令：');
        console.log('  status     — 查看编排引擎状态');
        console.log('  exit/quit  — 退出交互式模式');
        console.log('  <任意文本>  — 提交给编排引擎执行');
        console.log('');
        rl.prompt();
        return;
      }

      // 暂停提示符，等待执行完成
      console.log(`\n⏳ 执行中: ${input}\n`);

      try {
        const result = await agenticOs.orchestrator.execute(input);
        console.log('\n✅ 执行完成');
        console.log('─'.repeat(50));
        console.log(result.summary);
        console.log('─'.repeat(50));
        console.log(`耗时: ${result.duration}ms | 子任务: ${result.taskResults.length}`);
        console.log('');
      } catch (err) {
        console.error('\n❌ 执行失败:', err instanceof Error ? err.message : String(err));
        console.log('');
      }

      rl.prompt();
    });

    rl.on('close', () => {
      resolve();
    });

    // Ctrl+C 优雅退出
    rl.on('SIGINT', () => {
      console.log('\n(使用 exit 命令退出)');
      rl.prompt();
    });
  });
}
