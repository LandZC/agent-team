/**
 * status 命令 — 查看系统状态
 *
 * 显示编排引擎当前的运行状态，包括：
 * - 是否正在运行
 * - 已完成 / 总任务数
 * - 当前执行计划（如果有）
 * - 正在运行的任务列表
 */

import type { AgenticOsInstance } from '@agentic-os/core';

/**
 * 状态查询命令
 *
 * @param agenticOs 已初始化的应用实例
 */
export async function statusCommand(agenticOs: AgenticOsInstance): Promise<void> {
  const status = agenticOs.orchestrator.getStatus();

  console.log('\n╔══════════════════════════════════╗');
  console.log('║       agentic-os 系统状态        ║');
  console.log('╚══════════════════════════════════╝\n');

  // 运行状态
  const runningLabel = status.isRunning ? '🟢 运行中' : '⚪ 空闲';
  console.log(`状态：${runningLabel}`);

  // 任务进度
  if (status.totalTasks > 0) {
    const pct = Math.round((status.completedTasks / status.totalTasks) * 100);
    console.log(`进度：${status.completedTasks} / ${status.totalTasks} (${pct}%)`);
  } else {
    console.log('进度：无任务');
  }

  // 当前执行计划
  if (status.currentPlan) {
    const plan = status.currentPlan;
    console.log(`\n当前计划：[${plan.id}]`);
    console.log(`  阶段数：${plan.stages.length}`);
    console.log(`  总任务：${plan.tasks.length}`);
  }

  // 正在运行的任务
  if (status.runningTasks.length > 0) {
    console.log(`\n运行中的任务 (${status.runningTasks.length}):`);
    for (const assignment of status.runningTasks) {
      const task = assignment.task;
      const agentId = assignment.agentId ?? '未分配';
      console.log(`  ▸ [${task.id}] ${task.description}`);
      console.log(`    Agent: ${agentId} | 优先级: ${task.priority ?? 'normal'}`);
    }
  } else if (status.isRunning) {
    console.log('\n暂无运行中的任务（等待调度）');
  }

  // Module 统计
  try {
    const modules = agenticOs.moduleManager.listModules();
    console.log(`\n模块索引：${modules.length} 个模块已加载`);
  } catch {
    console.log('\n模块索引：不可用');
  }

  console.log('');
}
