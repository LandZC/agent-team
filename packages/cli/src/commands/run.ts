/**
 * run 命令 — 单次执行模式
 *
 * 接收一个任务描述，提交给 Orchestrator 执行，
 * 打印结果后退出进程。
 */

import type { AgenticOsInstance } from '@agentic-os/core';

/** run 命令的选项 */
export interface RunOptions {
  projectRoot?: string;
  model?: string;
}

/**
 * 单次执行命令
 *
 * @param agenticOs 已初始化的应用实例
 * @param task      任务描述字符串
 * @param _options  CLI 选项（保留供未来扩展）
 */
export async function runCommand(
  agenticOs: AgenticOsInstance,
  task: string,
  _options: RunOptions = {},
): Promise<void> {
  if (!task.trim()) {
    console.error('错误：任务描述不能为空');
    console.error('用法：agentic-os run "<任务描述>"');
    process.exit(1);
  }

  console.log(`\n⏳ 执行任务: ${task}\n`);

  const startedAt = Date.now();

  try {
    const result = await agenticOs.orchestrator.execute(task);
    const elapsed = Date.now() - startedAt;

    console.log('\n✅ 执行完成');
    console.log('═'.repeat(60));
    console.log(result.summary);
    console.log('═'.repeat(60));
    console.log(`耗时: ${elapsed}ms`);
    console.log(`子任务数: ${result.taskResults.length}`);
    console.log(`全部成功: ${result.success ? '是' : '否'}`);

    // 如果有失败的任务，打印详情
    const failed = result.taskResults.filter((r) => !r.success);
    if (failed.length > 0) {
      console.log(`\n⚠️  失败任务 (${failed.length}):`);
      for (const f of failed) {
        console.log(`  - 错误: ${f.error ?? '未知错误'}`);
      }
      process.exit(1);
    }
  } catch (err) {
    const elapsed = Date.now() - startedAt;
    console.error('\n❌ 执行失败');
    console.error('原因:', err instanceof Error ? err.message : String(err));
    console.error(`耗时: ${elapsed}ms`);
    process.exit(1);
  }
}
