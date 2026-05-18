/**
 * 任务结果导出器（ResultExporter）
 *
 * 将任务执行记录导出为多种格式：Markdown、JSON、HTML、纯文本。
 * P1-7: 任务结果展示和导出
 */

import type { TaskExecution, ExecutionStep } from '../types/task.js';
import { createLogger } from '../utils/logger.js';

const logger = createLogger('ResultExporter');

/** 支持的导出格式 */
export type ExportFormat = 'markdown' | 'json' | 'html' | 'text';

/** 导出选项 */
export interface ExportOptions {
  /** 输出格式（默认 markdown） */
  readonly format?: ExportFormat;
  /** 是否包含执行步骤详情（默认 true） */
  readonly includeSteps?: boolean;
  /** 是否包含性能指标（默认 true） */
  readonly includeMetrics?: boolean;
}

const DEFAULT_OPTIONS: Required<ExportOptions> = {
  format: 'markdown',
  includeSteps: true,
  includeMetrics: true,
};

/**
 * 任务结果导出器
 *
 * 支持将 TaskExecution 导出为：
 * - Markdown：适合 PR 描述、文档、分享
 * - JSON：机器可读，适合进一步处理
 * - HTML：带样式的可视化报告
 * - Text：纯文本，适合终端显示和复制
 */
export class ResultExporter {
  /**
   * 导出单个任务执行记录
   *
   * @param execution 任务执行记录
   * @param options 导出选项
   */
  export(execution: TaskExecution, options?: ExportOptions): string {
    const opts = { ...DEFAULT_OPTIONS, ...options };
    logger.debug(`Exporting task ${execution.taskId} as ${opts.format}`);

    switch (opts.format) {
      case 'json':
        return this.toJson(execution);
      case 'html':
        return this.toHtml(execution, opts);
      case 'text':
        return this.toText(execution, opts);
      case 'markdown':
      default:
        return this.toMarkdown(execution, opts);
    }
  }

  /**
   * 从 TaskResult + 元数据构建 TaskExecution 对象
   *
   * 用于将现有 TaskResult 包装为 TaskExecution 便于导出。
   */
  static fromTaskResult(params: {
    taskId: string;
    taskDescription?: string;
    agentId?: string;
    startTime: number;
    endTime: number;
    success: boolean;
    output: string;
    error?: string;
  }): TaskExecution {
    const duration = params.endTime - params.startTime;

    // 从输出文本中推断步骤（简化版：将输出作为单个步骤）
    const steps: ExecutionStep[] = [
      {
        sequence: 1,
        timestamp: params.startTime,
        agentId: params.agentId ?? 'unknown',
        action: params.taskDescription ?? 'execute task',
        output: params.output,
        duration,
        status: params.success ? 'success' : 'failed',
        context: params.taskDescription,
      },
    ];

    return {
      taskId: params.taskId,
      startTime: params.startTime,
      endTime: params.endTime,
      duration,
      status: params.success ? 'completed' : 'failed',
      steps,
      output: {
        summary: params.success ? '任务成功完成' : `任务失败: ${params.error ?? '未知错误'}`,
        details: params.output,
      },
      error: params.error
        ? { type: 'ExecutionError', message: params.error, stack: '' }
        : undefined,
    };
  }

  // ─── Markdown 格式 ─────────────────────────────────────────────────────────

  private toMarkdown(execution: TaskExecution, opts: Required<ExportOptions>): string {
    const lines: string[] = [];
    const startDate = new Date(execution.startTime).toLocaleString('zh-CN');
    const durationLabel = this.formatDuration(execution.duration);
    const statusIcon = this.statusIcon(execution.status);

    lines.push(`# 任务执行报告`);
    lines.push('');
    lines.push(`## 任务信息`);
    lines.push('');
    lines.push(`- **任务 ID**: \`${execution.taskId}\``);
    lines.push(`- **创建时间**: ${startDate}`);
    lines.push(`- **执行耗时**: ${durationLabel}`);
    lines.push(`- **状态**: ${statusIcon} ${this.statusLabel(execution.status)}`);
    lines.push('');

    // 执行步骤
    if (opts.includeSteps && execution.steps.length > 0) {
      lines.push(`## 执行过程`);
      lines.push('');
      lines.push(`| 步骤 | Agent | 动作 | 耗时 | 结果 |`);
      lines.push(`|------|-------|------|------|------|`);
      for (const step of execution.steps) {
        const stepStatus = step.status === 'success' ? '✓' : step.status === 'failed' ? '✗' : '~';
        const stepDuration = this.formatDuration(step.duration);
        const action = step.action.length > 50 ? step.action.slice(0, 47) + '...' : step.action;
        lines.push(`| ${step.sequence} | ${step.agentId} | ${action} | ${stepDuration} | ${stepStatus} |`);
      }
      lines.push('');

      // 详细步骤
      lines.push(`### 步骤详情`);
      lines.push('');
      for (const step of execution.steps) {
        const stepStatus = step.status === 'success' ? '✅' : step.status === 'failed' ? '❌' : '⚠️';
        lines.push(`**Step ${step.sequence}** ${stepStatus} ${step.action} (${this.formatDuration(step.duration)})`);
        if (step.context) {
          lines.push(`> ${step.context}`);
        }
        if (step.output && typeof step.output === 'string' && step.output.length > 0) {
          const preview = step.output.length > 200 ? step.output.slice(0, 200) + '...' : step.output;
          lines.push('');
          lines.push('```');
          lines.push(preview);
          lines.push('```');
        }
        lines.push('');
      }
    }

    // 输出结果
    lines.push(`## 输出结果`);
    lines.push('');

    if (execution.output.summary) {
      lines.push(`### 摘要`);
      lines.push('');
      lines.push(execution.output.summary);
      lines.push('');
    }

    if (execution.output.details && execution.output.details !== execution.output.summary) {
      lines.push(`### 详细输出`);
      lines.push('');
      lines.push(execution.output.details);
      lines.push('');
    }

    // 生成的文件
    if (execution.output.files && execution.output.files.length > 0) {
      lines.push(`### 生成的文件`);
      lines.push('');
      for (const file of execution.output.files) {
        const sizeLabel = this.formatFileSize(file.size);
        lines.push(`- \`${file.path}\` (${sizeLabel})`);
      }
      lines.push('');
    }

    // 性能指标
    if (opts.includeMetrics && execution.output.metrics) {
      const m = execution.output.metrics;
      lines.push(`### 性能指标`);
      lines.push('');
      lines.push(`| 指标 | 值 |`);
      lines.push(`|------|-----|`);
      lines.push(`| 总步骤数 | ${m.totalSteps} |`);
      lines.push(`| 成功步骤 | ${m.successSteps} |`);
      lines.push(`| 失败步骤 | ${m.failedSteps} |`);
      lines.push(`| 平均步骤耗时 | ${this.formatDuration(m.avgStepDuration)} |`);
      if (Object.keys(m.agentBreakdown).length > 0) {
        lines.push('');
        lines.push('**各 Agent 耗时：**');
        lines.push('');
        for (const [agentId, duration] of Object.entries(m.agentBreakdown)) {
          lines.push(`- ${agentId}: ${this.formatDuration(duration)}`);
        }
      }
      lines.push('');
    }

    // 错误信息
    if (execution.error) {
      lines.push(`## 错误信息`);
      lines.push('');
      lines.push(`**类型**: ${execution.error.type}`);
      lines.push('');
      lines.push(`**消息**: ${execution.error.message}`);
      lines.push('');
      if (execution.error.stack) {
        lines.push('```');
        lines.push(execution.error.stack);
        lines.push('```');
        lines.push('');
      }
    }

    // 结论
    lines.push(`## 结论`);
    lines.push('');
    if (execution.status === 'completed') {
      lines.push(`任务成功完成，总耗时 ${durationLabel}。`);
    } else if (execution.status === 'failed') {
      lines.push(`任务执行失败，错误原因：${execution.error?.message ?? '未知错误'}。`);
    } else {
      lines.push(`任务状态：${this.statusLabel(execution.status)}。`);
    }
    lines.push('');

    return lines.join('\n');
  }

  // ─── JSON 格式 ────────────────────────────────────────────────────────────

  private toJson(execution: TaskExecution): string {
    try {
      return JSON.stringify(execution, null, 2);
    } catch {
      return JSON.stringify({ error: 'Failed to serialize execution record' });
    }
  }

  // ─── HTML 格式 ────────────────────────────────────────────────────────────

  private toHtml(execution: TaskExecution, opts: Required<ExportOptions>): string {
    const startDate = new Date(execution.startTime).toLocaleString('zh-CN');
    const durationLabel = this.formatDuration(execution.duration);
    const statusIcon = this.statusIcon(execution.status);
    const statusLabel = this.statusLabel(execution.status);
    const statusColor = execution.status === 'completed' ? '#10b981' : execution.status === 'failed' ? '#ef4444' : '#f59e0b';

    const stepsHtml = opts.includeSteps && execution.steps.length > 0
      ? `
      <section>
        <h2>执行过程</h2>
        <table>
          <thead>
            <tr><th>步骤</th><th>Agent</th><th>动作</th><th>耗时</th><th>结果</th></tr>
          </thead>
          <tbody>
            ${execution.steps.map((step) => {
              const stepStatus = step.status === 'success' ? '✓' : step.status === 'failed' ? '✗' : '~';
              const stepColor = step.status === 'success' ? '#10b981' : step.status === 'failed' ? '#ef4444' : '#f59e0b';
              return `<tr>
                <td>${step.sequence}</td>
                <td><code>${step.agentId}</code></td>
                <td>${this.escapeHtml(step.action)}</td>
                <td>${this.formatDuration(step.duration)}</td>
                <td style="color:${stepColor};font-weight:bold">${stepStatus}</td>
              </tr>`;
            }).join('\n')}
          </tbody>
        </table>
      </section>`
      : '';

    const filesHtml = execution.output.files && execution.output.files.length > 0
      ? `<section>
        <h3>生成的文件</h3>
        <ul>
          ${execution.output.files.map((f) => `<li><code>${this.escapeHtml(f.path)}</code> (${this.formatFileSize(f.size)})</li>`).join('\n')}
        </ul>
      </section>`
      : '';

    const metricsHtml = opts.includeMetrics && execution.output.metrics
      ? (() => {
          const m = execution.output.metrics;
          return `<section>
            <h3>性能指标</h3>
            <table>
              <tr><th>指标</th><th>值</th></tr>
              <tr><td>总步骤数</td><td>${m.totalSteps}</td></tr>
              <tr><td>成功步骤</td><td style="color:#10b981">${m.successSteps}</td></tr>
              <tr><td>失败步骤</td><td style="color:#ef4444">${m.failedSteps}</td></tr>
              <tr><td>平均步骤耗时</td><td>${this.formatDuration(m.avgStepDuration)}</td></tr>
            </table>
          </section>`;
        })()
      : '';

    const errorHtml = execution.error
      ? `<section class="error-section">
          <h2>错误信息</h2>
          <p><strong>类型：</strong>${this.escapeHtml(execution.error.type)}</p>
          <p><strong>消息：</strong>${this.escapeHtml(execution.error.message)}</p>
          ${execution.error.stack ? `<pre>${this.escapeHtml(execution.error.stack)}</pre>` : ''}
        </section>`
      : '';

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>任务执行报告 — ${execution.taskId}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; padding: 2rem; }
    h1 { color: #f8fafc; font-size: 1.75rem; margin-bottom: 0.5rem; }
    h2 { color: #94a3b8; font-size: 1.1rem; border-bottom: 1px solid #1e293b; padding-bottom: 0.5rem; margin-top: 2rem; }
    h3 { color: #94a3b8; font-size: 1rem; margin-top: 1.5rem; }
    .header { background: #1e293b; border-radius: 12px; padding: 1.5rem; margin-bottom: 2rem; }
    .status-badge { display: inline-block; padding: 0.25rem 0.75rem; border-radius: 9999px; font-size: 0.875rem; font-weight: 600; background: ${statusColor}22; color: ${statusColor}; border: 1px solid ${statusColor}44; }
    .meta { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem; margin-top: 1rem; }
    .meta-item { background: #0f172a; border-radius: 8px; padding: 0.75rem 1rem; }
    .meta-label { font-size: 0.75rem; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em; }
    .meta-value { font-size: 1rem; color: #e2e8f0; font-weight: 500; margin-top: 0.25rem; }
    table { width: 100%; border-collapse: collapse; margin-top: 1rem; background: #1e293b; border-radius: 8px; overflow: hidden; }
    th { background: #0f172a; padding: 0.75rem 1rem; text-align: left; font-size: 0.8rem; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em; }
    td { padding: 0.75rem 1rem; border-top: 1px solid #0f172a; font-size: 0.875rem; }
    tr:hover td { background: #263045; }
    code { background: #0f172a; padding: 0.125rem 0.375rem; border-radius: 4px; font-family: 'JetBrains Mono', 'Fira Code', monospace; font-size: 0.85em; color: #7dd3fc; }
    pre { background: #0f172a; padding: 1rem; border-radius: 8px; overflow-x: auto; font-size: 0.85rem; color: #94a3b8; }
    section { margin-bottom: 2rem; }
    ul { list-style: none; padding: 0; }
    ul li { padding: 0.375rem 0; border-bottom: 1px solid #1e293b; }
    ul li:last-child { border-bottom: none; }
    .output-block { background: #1e293b; border-radius: 8px; padding: 1.25rem; margin-top: 0.75rem; }
    .error-section { background: #1e0a0a; border: 1px solid #7f1d1d; border-radius: 8px; padding: 1.25rem; }
    .error-section h2 { color: #ef4444; border-color: #7f1d1d; }
  </style>
</head>
<body>
  <h1>📋 任务执行报告</h1>

  <div class="header">
    <div class="status-badge">${statusIcon} ${statusLabel}</div>
    <div class="meta">
      <div class="meta-item">
        <div class="meta-label">任务 ID</div>
        <div class="meta-value"><code>${execution.taskId}</code></div>
      </div>
      <div class="meta-item">
        <div class="meta-label">开始时间</div>
        <div class="meta-value">${startDate}</div>
      </div>
      <div class="meta-item">
        <div class="meta-label">总耗时</div>
        <div class="meta-value">${durationLabel}</div>
      </div>
      <div class="meta-item">
        <div class="meta-label">执行步骤</div>
        <div class="meta-value">${execution.steps.length}</div>
      </div>
    </div>
  </div>

  ${stepsHtml}

  <section>
    <h2>输出结果</h2>
    ${execution.output.summary ? `<h3>摘要</h3><div class="output-block">${this.escapeHtml(execution.output.summary)}</div>` : ''}
    ${execution.output.details && execution.output.details !== execution.output.summary
      ? `<h3>详细输出</h3><div class="output-block"><pre>${this.escapeHtml(execution.output.details)}</pre></div>`
      : ''}
    ${filesHtml}
    ${metricsHtml}
  </section>

  ${errorHtml}

  <footer style="margin-top: 3rem; padding-top: 1rem; border-top: 1px solid #1e293b; color: #475569; font-size: 0.8rem;">
    Generated by agentic-os ResultExporter · ${new Date().toISOString()}
  </footer>
</body>
</html>`;
  }

  // ─── 纯文本格式 ───────────────────────────────────────────────────────────

  private toText(execution: TaskExecution, opts: Required<ExportOptions>): string {
    const lines: string[] = [];
    const startDate = new Date(execution.startTime).toLocaleString('zh-CN');
    const durationLabel = this.formatDuration(execution.duration);
    const sep = '─'.repeat(60);

    const statusIcon = execution.status === 'completed' ? '✅' : execution.status === 'failed' ? '❌' : '⏳';

    lines.push(`${statusIcon} 执行完成`);
    lines.push(sep);
    lines.push(`状态: ${this.statusLabel(execution.status)}`);
    lines.push(`任务 ID: ${execution.taskId}`);
    lines.push(`开始时间: ${startDate}`);
    lines.push(`总耗时: ${durationLabel}`);
    lines.push(sep);
    lines.push('');

    if (opts.includeSteps && execution.steps.length > 0) {
      lines.push('执行过程：');
      for (const step of execution.steps) {
        const stepStatus = step.status === 'success' ? '✓' : step.status === 'failed' ? '✗' : '~';
        lines.push(`  ${step.sequence}. [${this.formatDuration(step.duration)}] ${step.action}`);
        if (step.context) {
          lines.push(`     → ${step.context}`);
        }
        lines.push(`     ${stepStatus} ${step.status === 'success' ? '成功' : step.status === 'failed' ? '失败' : '部分'}`);
      }
      lines.push('');
      lines.push(sep);
      lines.push('');
    }

    lines.push('最终输出');
    lines.push('');

    if (execution.output.summary) {
      lines.push('摘要：');
      lines.push(execution.output.summary);
      lines.push('');
    }

    if (execution.output.details && execution.output.details !== execution.output.summary) {
      lines.push('详细输出：');
      lines.push(execution.output.details);
      lines.push('');
    }

    if (execution.output.files && execution.output.files.length > 0) {
      lines.push('生成的文件：');
      for (const file of execution.output.files) {
        lines.push(`  ✓ ${file.path} (${this.formatFileSize(file.size)})`);
      }
      lines.push('');
    }

    if (opts.includeMetrics && execution.output.metrics) {
      const m = execution.output.metrics;
      lines.push('性能指标：');
      lines.push(`  - 总步骤数: ${m.totalSteps}`);
      lines.push(`  - 成功步骤: ${m.successSteps}`);
      lines.push(`  - 失败步骤: ${m.failedSteps}`);
      lines.push(`  - 平均步骤耗时: ${this.formatDuration(m.avgStepDuration)}`);
      lines.push('');
    }

    if (execution.error) {
      lines.push(sep);
      lines.push('');
      lines.push('错误信息：');
      lines.push(`  类型: ${execution.error.type}`);
      lines.push(`  消息: ${execution.error.message}`);
      lines.push('');
    }

    lines.push(sep);
    lines.push('');
    lines.push('导出选项：');
    lines.push('  :result export <format>');
    lines.push('    - markdown (md)');
    lines.push('    - json');
    lines.push('    - text (txt)');
    lines.push('    - html');
    lines.push('');

    return lines.join('\n');
  }

  // ─── 对比报告 ─────────────────────────────────────────────────────────────

  /**
   * 生成两次执行记录的对比报告
   */
  compare(a: TaskExecution, b: TaskExecution): string {
    const lines: string[] = [];
    const sep = '─'.repeat(50);

    lines.push('');
    lines.push('┌─ 结果对比 ' + '─'.repeat(38) + '┐');
    lines.push('');

    const durationA = this.formatDuration(a.duration);
    const durationB = this.formatDuration(b.duration);
    const successRateA = this.getSuccessRate(a);
    const successRateB = this.getSuccessRate(b);
    const filesA = a.output.files?.length ?? 0;
    const filesB = b.output.files?.length ?? 0;

    const rows: Array<[string, string, string]> = [
      ['耗时', durationA, durationB],
      ['成功率', `${successRateA}%`, `${successRateB}%`],
      ['文件生成', String(filesA), String(filesB)],
      ['步骤数', String(a.steps.length), String(b.steps.length)],
    ];

    const labelW = 14;
    const cellW = 12;
    lines.push(`  ${'指标'.padEnd(labelW)} | ${'任务 A'.padEnd(cellW)} | ${'任务 B'.padEnd(cellW)}`);
    lines.push(`  ${sep}`);

    for (const [label, valA, valB] of rows) {
      lines.push(`  ${label.padEnd(labelW)} | ${valA.padEnd(cellW)} | ${valB.padEnd(cellW)}`);
    }

    lines.push('');

    // 推荐
    const better = a.duration < b.duration
      ? `推荐 任务 A（耗时更短：${durationA} vs ${durationB}）`
      : b.duration < a.duration
        ? `推荐 任务 B（耗时更短：${durationB} vs ${durationA}）`
        : '两次执行耗时相同';

    lines.push(`  ✨ ${better}`);
    lines.push('');
    lines.push('└' + '─'.repeat(49) + '┘');
    lines.push('');

    return lines.join('\n');
  }

  // ─── 辅助方法 ─────────────────────────────────────────────────────────────

  private statusIcon(status: TaskExecution['status']): string {
    const icons: Record<string, string> = {
      completed: '✅',
      failed: '❌',
      running: '⏳',
      pending: '⏸️',
      cancelled: '🚫',
    };
    return icons[status] ?? '❓';
  }

  private statusLabel(status: TaskExecution['status']): string {
    const labels: Record<string, string> = {
      completed: '完成',
      failed: '失败',
      running: '运行中',
      pending: '等待中',
      cancelled: '已取消',
    };
    return labels[status] ?? status;
  }

  private formatDuration(ms: number): string {
    if (ms < 1000) return `${ms}ms`;
    if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
    const minutes = Math.floor(ms / 60000);
    const seconds = Math.floor((ms % 60000) / 1000);
    return `${minutes}m ${seconds}s`;
  }

  private formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  private getSuccessRate(execution: TaskExecution): number {
    if (execution.steps.length === 0) return execution.status === 'completed' ? 100 : 0;
    const succeeded = execution.steps.filter((s) => s.status === 'success').length;
    return Math.round((succeeded / execution.steps.length) * 100);
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}
