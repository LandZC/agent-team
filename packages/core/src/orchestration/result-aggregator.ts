/**
 * 结果聚合器（ResultAggregator）
 *
 * 将多个任务的执行结果合并为一个统一的、人类可读的回复文本。
 * 支持 text / markdown 两种输出格式。
 */

import type { TaskResult, ExecutionPlan } from '../types/task.js';
import { createLogger } from '../utils/logger.js';

const logger = createLogger('ResultAggregator');

/** 聚合选项 */
export interface AggregationOptions {
  /** 是否包含失败任务的详情（默认 true） */
  readonly includeFailures?: boolean;

  /** 输出格式（默认 'markdown'） */
  readonly format?: 'text' | 'markdown' | 'json';
}

/** 默认聚合配置 */
const DEFAULT_OPTIONS: Required<AggregationOptions> = {
  includeFailures: true,
  format: 'markdown',
};

/**
 * 结果聚合器
 *
 * 职责：
 * - 分类结果（成功 / 失败）
 * - 格式化各任务输出
 * - 生成整体摘要
 */
export class ResultAggregator {
  // ─── 核心方法 ──────────────────────────────────────────────────────────────

  /**
   * 聚合所有任务结果为一段文本
   *
   * @param results 任务结果列表
   * @param plan 对应的执行计划（用于获取任务描述）
   * @param options 聚合选项
   */
  aggregate(
    results: ReadonlyArray<TaskResult>,
    plan: ExecutionPlan,
    options?: AggregationOptions,
  ): string {
    const opts = { ...DEFAULT_OPTIONS, ...options };
    logger.debug(`Aggregating ${results.length} results, format=${opts.format}`);

    if (results.length === 0) {
      return opts.format === 'markdown'
        ? '> ⚠️ 没有任务被执行。'
        : '没有任务被执行。';
    }

    switch (opts.format) {
      case 'json':
        return this.formatJson(results, plan);
      case 'text':
        return this.formatText(results, plan, opts);
      case 'markdown':
      default:
        return this.formatMarkdown(results, plan, opts);
    }
  }

  /**
   * 检查是否所有任务都成功
   *
   * @param results 任务结果列表
   */
  allSuccessful(results: ReadonlyArray<TaskResult>): boolean {
    return results.length > 0 && results.every((r) => r.success);
  }

  /**
   * 提取失败的任务结果
   *
   * @param results 任务结果列表
   */
  getFailures(results: ReadonlyArray<TaskResult>): TaskResult[] {
    return results.filter((r) => !r.success);
  }

  /**
   * 格式化结果摘要（简洁版，适合用作 OrchestratorResult.summary）
   *
   * @param results 任务结果列表
   * @param plan 执行计划
   */
  formatSummary(results: ReadonlyArray<TaskResult>, plan: ExecutionPlan): string {
    const total = results.length;
    const succeeded = results.filter((r) => r.success).length;
    const failed = total - succeeded;
    const totalDuration = results.reduce((sum, r) => sum + (r.durationMs ?? 0), 0);

    const parts: string[] = [
      `执行完成：共 ${total} 个任务`,
      `成功 ${succeeded}`,
    ];

    if (failed > 0) {
      parts.push(`失败 ${failed}`);
    }

    if (totalDuration > 0) {
      parts.push(`耗时 ${(totalDuration / 1000).toFixed(1)}s`);
    }

    return parts.join('，') + '。';
  }

  /**
   * 检查结果是否全部成功（旧接口兼容，等同于 allSuccessful）
   */
  allSucceeded(results: ReadonlyArray<TaskResult>): boolean {
    return this.allSuccessful(results);
  }

  /**
   * 计算总耗时
   *
   * @param results 任务结果列表
   */
  getTotalDuration(results: ReadonlyArray<TaskResult>): number {
    return results.reduce((sum, r) => sum + (r.durationMs ?? 0), 0);
  }

  // ─── 格式化实现 ────────────────────────────────────────────────────────────

  /**
   * Markdown 格式输出
   */
  private formatMarkdown(
    results: ReadonlyArray<TaskResult>,
    plan: ExecutionPlan,
    opts: Required<AggregationOptions>,
  ): string {
    const sections: string[] = [];

    // 摘要行
    const summary = this.formatSummary(results, plan);
    const allOk = this.allSuccessful(results);
    const statusIcon = allOk ? '✅' : '⚠️';
    sections.push(`## ${statusIcon} 执行摘要\n\n${summary}`);

    // 成功结果
    const successes = results.filter((r) => r.success);
    if (successes.length > 0) {
      sections.push('## ✅ 成功任务\n');
      for (let i = 0; i < successes.length; i++) {
        const result = successes[i]!;
        const taskDesc = this.findTaskDescription(result, plan, i);
        sections.push(`### ${i + 1}. ${taskDesc}\n`);
        if (result.output.length > 0) {
          sections.push(result.output);
        } else {
          sections.push('_（无输出）_');
        }
        if (result.durationMs !== undefined) {
          sections.push(`\n_耗时：${(result.durationMs / 1000).toFixed(1)}s_`);
        }
        sections.push('');
      }
    }

    // 失败结果（可选）
    if (opts.includeFailures) {
      const failures = this.getFailures(results);
      if (failures.length > 0) {
        sections.push('## ❌ 失败任务\n');
        for (let i = 0; i < failures.length; i++) {
          const result = failures[i]!;
          const taskDesc = this.findTaskDescription(result, plan, successes.length + i);
          sections.push(`### ${i + 1}. ${taskDesc}\n`);
          sections.push(`**错误**：${result.error ?? '未知错误'}`);
          if (result.durationMs !== undefined) {
            sections.push(`\n_耗时：${(result.durationMs / 1000).toFixed(1)}s_`);
          }
          sections.push('');
        }
      }
    }

    return sections.join('\n');
  }

  /**
   * 纯文本格式输出
   */
  private formatText(
    results: ReadonlyArray<TaskResult>,
    plan: ExecutionPlan,
    opts: Required<AggregationOptions>,
  ): string {
    const lines: string[] = [];

    lines.push(this.formatSummary(results, plan));
    lines.push('');

    // 成功
    const successes = results.filter((r) => r.success);
    if (successes.length > 0) {
      lines.push('成功任务：');
      for (let i = 0; i < successes.length; i++) {
        const result = successes[i]!;
        const taskDesc = this.findTaskDescription(result, plan, i);
        lines.push(`  [${i + 1}] ${taskDesc}`);
        if (result.output.length > 0) {
          // 缩进输出
          const indented = result.output
            .split('\n')
            .map((line) => `      ${line}`)
            .join('\n');
          lines.push(indented);
        }
      }
      lines.push('');
    }

    // 失败（可选）
    if (opts.includeFailures) {
      const failures = this.getFailures(results);
      if (failures.length > 0) {
        lines.push('失败任务：');
        for (let i = 0; i < failures.length; i++) {
          const result = failures[i]!;
          const taskDesc = this.findTaskDescription(result, plan, successes.length + i);
          lines.push(`  [${i + 1}] ${taskDesc}`);
          lines.push(`      错误：${result.error ?? '未知错误'}`);
        }
      }
    }

    return lines.join('\n');
  }

  /**
   * JSON 格式输出
   */
  private formatJson(
    results: ReadonlyArray<TaskResult>,
    plan: ExecutionPlan,
  ): string {
    const output = {
      planId: plan.id,
      summary: this.formatSummary(results, plan),
      totalTasks: results.length,
      succeededTasks: results.filter((r) => r.success).length,
      failedTasks: this.getFailures(results).length,
      totalDurationMs: this.getTotalDuration(results),
      results: results.map((r) => ({
        success: r.success,
        output: r.output,
        error: r.error,
        sessionId: r.sessionId,
        durationMs: r.durationMs,
        completedAt: r.completedAt,
      })),
    };

    try {
      return JSON.stringify(output, null, 2);
    } catch {
      return '{"error":"Failed to serialize results"}';
    }
  }

  /**
   * 尝试从执行计划中找到对应的任务描述
   *
   * TaskResult 没有直接存 taskId，通过 sessionId 或位置回溯。
   * 降级：直接使用序号或 sessionId。
   *
   * @param result 任务结果
   * @param plan 执行计划
   * @param fallbackIndex 降级序号
   */
  private findTaskDescription(
    result: TaskResult,
    plan: ExecutionPlan,
    fallbackIndex: number,
  ): string {
    // 简化实现：TaskResult 无 taskId 字段，通过 sessionId 前缀匹配
    if (result.sessionId !== undefined) {
      // sessionId 格式：<agentId>-<timestamp>-<random>
      // 尝试从 plan.tasks 中找 agentId 前缀匹配（粗略）
      for (const task of plan.tasks) {
        if (result.sessionId.startsWith(task.agentId)) {
          return task.description.slice(0, 80);
        }
      }
    }

    // 降级：按位置
    const task = plan.tasks[fallbackIndex];
    if (task !== undefined) {
      return task.description.slice(0, 80);
    }

    return `任务 ${fallbackIndex + 1}`;
  }
}
