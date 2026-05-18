/**
 * /task 命令 — 任务依赖关系查看
 *
 * 支持的子命令：
 *   /task tree    — 显示任务依赖树（DAG ASCII 图）
 *   /task parallel — 显示可并行执行的任务组
 *
 * 对应原始设计文档中的 `:task tree` / `:task parallel` 命令
 * （在斜杠命令体系中统一用 /task 前缀）
 */

import type { AgenticOsInstance } from '@agentic-os/core';
import type { ExecutionPlan, TaskDefinition, TaskStage } from '@agentic-os/core';

// ─── 颜色/符号常量 ─────────────────────────────────────────────────────────────

const SYMBOLS = {
  treeRoot: '┌',
  treeMid: '├',
  treeLast: '└',
  treeLine: '│',
  treeArrow: '→',
  stageSep: '─',
  parallel: '‖',
  bullet: '·',
};

// ─── 状态颜色（ANSI） ──────────────────────────────────────────────────────────

function bold(s: string): string {
  return `\x1b[1m${s}\x1b[0m`;
}

function cyan(s: string): string {
  return `\x1b[36m${s}\x1b[0m`;
}

function yellow(s: string): string {
  return `\x1b[33m${s}\x1b[0m`;
}

function green(s: string): string {
  return `\x1b[32m${s}\x1b[0m`;
}

function gray(s: string): string {
  return `\x1b[90m${s}\x1b[0m`;
}

// ─── 工具函数 ─────────────────────────────────────────────────────────────────

/**
 * 将长文本截断到指定长度
 */
function truncate(s: string, max = 50): string {
  return s.length <= max ? s : s.slice(0, max - 3) + '...';
}

/**
 * 按 stage 将任务分组
 */
function groupByStage(plan: ExecutionPlan): Map<number, TaskDefinition[]> {
  const taskMap = new Map<string, TaskDefinition>();
  for (const task of plan.tasks) {
    taskMap.set(task.id, task);
  }

  const stageGroups = new Map<number, TaskDefinition[]>();

  for (const stage of plan.stages) {
    const stageTasks: TaskDefinition[] = [];
    for (const taskId of stage.taskIds) {
      const task = taskMap.get(taskId);
      if (task) stageTasks.push(task);
    }
    stageGroups.set(stage.stageIndex, stageTasks);
  }

  return stageGroups;
}

/**
 * 识别可并行执行的任务组（同一 stage 且 stage 内有多个任务）
 */
function findParallelGroups(plan: ExecutionPlan): Array<{
  stageIndex: number;
  tasks: TaskDefinition[];
}> {
  const stageGroups = groupByStage(plan);
  const parallel: Array<{ stageIndex: number; tasks: TaskDefinition[] }> = [];

  for (const [stageIndex, tasks] of stageGroups) {
    if (tasks.length > 1) {
      parallel.push({ stageIndex, tasks });
    }
  }

  return parallel.sort((a, b) => a.stageIndex - b.stageIndex);
}

// ─── 渲染：任务依赖树 ─────────────────────────────────────────────────────────

/**
 * 渲染任务依赖树（ASCII DAG 图）
 *
 * 格式示例：
 * ```
 * Task Flow (DAG)  ─── 4 tasks, 3 stages
 *
 * Stage 1 [串行起点]
 *   └─ task-001  architect  "设计系统架构"
 *         │
 * Stage 2 [并行 ‖ 2 tasks]
 *   ├─ task-002  programmer  "编写核心模块"    ← depends on: task-001
 *   └─ task-003  auditor     "编写测试用例"    ← depends on: task-001
 *         │
 * Stage 3 [串行]
 *   └─ task-004  auditor     "集成测试"        ← depends on: task-002, task-003
 * ```
 */
function renderTaskTree(plan: ExecutionPlan): string {
  const lines: string[] = [];
  const taskMap = new Map<string, TaskDefinition>();
  for (const task of plan.tasks) {
    taskMap.set(task.id, task);
  }

  const stageGroups = groupByStage(plan);
  const sortedStages = Array.from(stageGroups.entries()).sort(([a], [b]) => a - b);

  // 标题
  lines.push('');
  lines.push(
    bold('Task Flow (DAG)') +
      gray(`  ─── ${plan.tasks.length} task(s), ${plan.stages.length} stage(s)`),
  );
  lines.push('');

  if (plan.tasks.length === 0) {
    lines.push(gray('  （无任务）'));
    lines.push('');
    return lines.join('\n');
  }

  for (let si = 0; si < sortedStages.length; si++) {
    const [stageIndex, stageTasks] = sortedStages[si]!;
    const isParallel = stageTasks.length > 1;
    const isLast = si === sortedStages.length - 1;

    // Stage 头部
    const stageLabel = isParallel
      ? yellow(`${SYMBOLS.parallel} parallel · ${stageTasks.length} tasks`)
      : gray('serial');
    lines.push(
      cyan(`Stage ${stageIndex + 1}`) + gray(' [') + stageLabel + gray(']'),
    );

    // 任务列表
    for (let ti = 0; ti < stageTasks.length; ti++) {
      const task = stageTasks[ti]!;
      const isTaskLast = ti === stageTasks.length - 1;
      const prefix = isTaskLast ? `  ${SYMBOLS.treeLast}─` : `  ${SYMBOLS.treeMid}─`;

      // 依赖信息
      const depNames = task.dependencies
        .map((depId) => {
          const depTask = taskMap.get(depId);
          return depTask ? truncate(depTask.description, 25) : depId;
        });
      const depSuffix = depNames.length > 0
        ? gray(`  ← after: ${depNames.map(d => `"${d}"`).join(', ')}`)
        : '';

      // 短 ID（前 8 字符）
      const shortId = gray(task.id.slice(0, 12));
      const agentLabel = green(task.agentId.padEnd(12));
      const desc = bold(truncate(task.description, 40));

      lines.push(`${prefix} ${shortId}  ${agentLabel}  ${desc}${depSuffix}`);
    }

    // Stage 间的连接箭头（非最后一个 stage）
    if (!isLast) {
      lines.push(gray(`        ${SYMBOLS.treeArrow}`));
    }
    lines.push('');
  }

  return lines.join('\n');
}

// ─── 渲染：可并行任务组 ────────────────────────────────────────────────────────

/**
 * 渲染可并行执行的任务组
 *
 * 格式示例：
 * ```
 * 可并行执行的任务组  ─── 2 parallel group(s)
 *
 * Group 1  (Stage 2)  ─── 2 tasks can run simultaneously
 *   ‖  task-002  programmer  "编写核心模块"
 *   ‖  task-003  auditor     "编写测试用例"
 *
 * 串行任务（无并行机会）：
 *   · Stage 1: task-001 (architect)
 *   · Stage 3: task-004 (auditor)
 * ```
 */
function renderParallelGroups(plan: ExecutionPlan): string {
  const lines: string[] = [];
  const parallelGroups = findParallelGroups(plan);
  const stageGroups = groupByStage(plan);

  lines.push('');
  lines.push(
    bold('Parallel Execution Groups') +
      gray(`  ─── ${parallelGroups.length} parallel group(s)`),
  );
  lines.push('');

  if (plan.tasks.length === 0) {
    lines.push(gray('  （无任务）'));
    lines.push('');
    return lines.join('\n');
  }

  if (parallelGroups.length === 0) {
    lines.push(yellow('  ℹ️  所有任务都是串行执行，没有可并行的任务组'));
    lines.push('');
  } else {
    // 并行组详情
    for (let gi = 0; gi < parallelGroups.length; gi++) {
      const { stageIndex, tasks } = parallelGroups[gi]!;
      lines.push(
        cyan(`Parallel Group ${gi + 1}`) +
          gray(`  (Stage ${stageIndex + 1})`) +
          gray(`  ─── ${tasks.length} tasks run simultaneously`),
      );

      for (const task of tasks) {
        const agentLabel = green(task.agentId.padEnd(12));
        const desc = truncate(task.description, 45);
        const shortId = gray(task.id.slice(0, 12));
        lines.push(
          `  ${yellow(SYMBOLS.parallel)}  ${shortId}  ${agentLabel}  ${bold(desc)}`,
        );
      }
      lines.push('');
    }
  }

  // 串行任务摘要
  const serialStages = Array.from(stageGroups.entries())
    .filter(([, tasks]) => tasks.length === 1)
    .sort(([a], [b]) => a - b);

  if (serialStages.length > 0) {
    lines.push(gray('串行任务（单任务 stage）：'));
    for (const [stageIndex, tasks] of serialStages) {
      const task = tasks[0]!;
      lines.push(
        gray(`  ${SYMBOLS.bullet}  Stage ${stageIndex + 1}: `) +
          truncate(task.description, 35) +
          gray(` (${task.agentId})`),
      );
    }
    lines.push('');
  }

  // 性能估算（若有并行组）
  if (parallelGroups.length > 0) {
    const totalTasks = plan.tasks.length;
    const stageCount = plan.stages.length;
    lines.push(gray('性能估算（假设每任务耗时相同）：'));
    lines.push(gray(`  串行: ${totalTasks}x  →  并行调度: ${stageCount}x stage(s)`));
    if (stageCount < totalTasks) {
      const saving = Math.round((1 - stageCount / totalTasks) * 100);
      lines.push(green(`  ↑ 节省约 ${saving}% 的总耗时`));
    }
    lines.push('');
  }

  return lines.join('\n');
}

// ─── 渲染：帮助 ───────────────────────────────────────────────────────────────

function renderTaskHelp(): string {
  const lines: string[] = [
    '',
    bold('/task 命令 — 任务依赖关系查看'),
    '',
    '  /task tree      显示任务依赖关系图（DAG ASCII 图）',
    '  /task parallel  显示可并行执行的任务组',
    '  /task help      显示此帮助',
    '',
    '提示：先用自然语言提交任务，然后用 /task tree 查看编排计划。',
    '',
  ];
  return lines.join('\n');
}

// ─── 主命令 ───────────────────────────────────────────────────────────────────

/**
 * 处理 /task 命令
 *
 * @param agenticOs 应用实例
 * @param args 子命令参数列表
 * @param lastPlan 最近一次执行计划（由外部注入；如果为空则输出提示）
 */
export async function taskCommand(
  agenticOs: AgenticOsInstance,
  args: string[],
  lastPlan?: ExecutionPlan,
): Promise<void> {
  const sub = (args[0] ?? 'help').toLowerCase();

  if (sub === 'help' || sub === '--help' || sub === '-h') {
    console.log(renderTaskHelp());
    return;
  }

  // 检查是否有计划可用
  if (!lastPlan) {
    // 尝试从 orchestrator 当前状态获取
    const status = agenticOs.orchestrator.getStatus();
    if (status.currentPlan) {
      lastPlan = status.currentPlan;
    } else {
      console.log('');
      console.log(yellow('  ℹ️  暂无执行计划。'));
      console.log(gray('  请先提交任务，然后使用 /task tree 或 /task parallel 查看编排结果。'));
      console.log('');
      return;
    }
  }

  switch (sub) {
    case 'tree':
      console.log(renderTaskTree(lastPlan));
      break;

    case 'parallel':
      console.log(renderParallelGroups(lastPlan));
      break;

    default:
      console.log('');
      console.error(`  ❌ 未知子命令: /task ${sub}`);
      console.log(renderTaskHelp());
  }
}

// ─── 导出渲染函数（供测试和外部使用） ────────────────────────────────────────

export { renderTaskTree, renderParallelGroups, findParallelGroups, groupByStage };
