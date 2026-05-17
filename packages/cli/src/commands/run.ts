/**
 * run 命令 — 单次执行模式
 *
 * 接收一个任务描述，提交给 Orchestrator 执行，
 * 打印结果后退出进程。支持详细日志和 JSON 输出。
 */

import type { AgenticOsInstance } from '@agentic-os/core';

/** run 命令的选项 */
export interface RunOptions {
  projectRoot?: string;
  model?: string;
  /** 以 JSON 格式输出结果（机器可读） */
  jsonOutput?: boolean;
  /** 是否打印详细日志 */
  verbose?: boolean;
}

/**
 * 单次执行命令
 *
 * @param agenticOs 已初始化的应用实例
 * @param task      任务描述字符串
 * @param options   CLI 选项
 */
export async function runCommand(
  agenticOs: AgenticOsInstance,
  task: string,
  options: RunOptions = {},
): Promise<void> {
  const { jsonOutput = false, verbose = false } = options;

  if (!task.trim()) {
    console.error('错误：任务描述不能为空');
    console.error('用法：agentic-os run "<任务描述>"');
    process.exit(1);
  }

  if (!jsonOutput) {
    console.log(`\n⏳ 执行任务: ${task}\n`);
  }

  const startedAt = Date.now();

  try {
    const result = await agenticOs.orchestrator.execute(task);
    const elapsed = Date.now() - startedAt;

    if (jsonOutput) {
      // 机器可读的 JSON 输出
      const output = {
        success: result.success,
        summary: result.summary,
        duration: elapsed,
        taskCount: result.taskResults.length,
        taskResults: result.taskResults.map((r) => ({
          success: r.success,
          output: r.output,
          error: r.error,
          durationMs: r.durationMs,
        })),
      };
      console.log(JSON.stringify(output, null, 2));
    } else {
      // 人类可读输出
      console.log('\n✅ 执行完成');
      console.log('═'.repeat(60));
      console.log(result.summary);
      console.log('═'.repeat(60));
      console.log(`耗时: ${elapsed}ms`);
      console.log(`子任务数: ${result.taskResults.length}`);
      console.log(`全部成功: ${result.success ? '是' : '否'}`);

      // 详细模式：打印各子任务结果
      if (verbose && result.taskResults.length > 0) {
        console.log('\n── 子任务详情 ──');
        result.taskResults.forEach((r, i) => {
          const icon = r.success ? '✅' : '❌';
          console.log(`\n  ${icon} 任务 #${i + 1}`);
          if (r.output) {
            const lines = r.output.split('\n').slice(0, 10); // 最多显示 10 行
            for (const line of lines) {
              console.log(`     ${line}`);
            }
            if (r.output.split('\n').length > 10) {
              console.log('     ...(已截断)');
            }
          }
          if (r.error) {
            console.log(`     错误: ${r.error}`);
          }
        });
      }

      // 如果有失败的任务，打印详情
      const failed = result.taskResults.filter((r) => !r.success);
      if (failed.length > 0) {
        console.log(`\n⚠️  失败任务 (${failed.length}):`);
        for (const f of failed) {
          console.log(`  ❌ 错误: ${f.error ?? '未知错误'}`);
        }
        process.exit(1);
      }
    }
  } catch (err) {
    const elapsed = Date.now() - startedAt;

    if (jsonOutput) {
      console.log(
        JSON.stringify({
          success: false,
          error: err instanceof Error ? err.message : String(err),
          duration: elapsed,
        }),
      );
    } else {
      console.error('\n❌ 执行失败');
      console.error('原因:', err instanceof Error ? err.message : String(err));
      console.error(`耗时: ${elapsed}ms`);

      // 打印错误堆栈（debug 模式）
      if (process.env['AGENTIC_OS_DEBUG'] && err instanceof Error && err.stack) {
        console.error('\nStack trace:');
        console.error(err.stack);
      }
    }

    process.exit(1);
  }
}
