/**
 * /result 命令 — 任务结果查看与导出
 *
 * P1-7: 任务结果展示和导出
 *
 * 支持的子命令：
 *   /result                  — 显示最近一次任务执行结果
 *   /result show             — 显示最近一次任务执行结果（同上）
 *   /result export <format>  — 导出结果（md/json/html/txt）
 *   /result compare          — 对比最近两次执行结果
 *   /result copy             — 复制结果到剪贴板（如支持）
 *   /result help             — 显示帮助
 */

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import type { OrchestratorResult } from '@agentic-os/core';
import { ResultExporter } from '@agentic-os/core';
import type { TaskExecution, ExecutionStep } from '@agentic-os/core';

// ─── 颜色/符号常量 ─────────────────────────────────────────────────────────────

function bold(s: string): string {
  return `\x1b[1m${s}\x1b[0m`;
}

function green(s: string): string {
  return `\x1b[32m${s}\x1b[0m`;
}

function red(s: string): string {
  return `\x1b[31m${s}\x1b[0m`;
}

function yellow(s: string): string {
  return `\x1b[33m${s}\x1b[0m`;
}

function gray(s: string): string {
  return `\x1b[90m${s}\x1b[0m`;
}

function cyan(s: string): string {
  return `\x1b[36m${s}\x1b[0m`;
}

// ─── 历史记录（内存中，跨命令共享） ──────────────────────────────────────────

/**
 * 最近执行的任务结果历史（最多 10 条）
 * 由外部在 startCommand 中调用 recordResult() 填入
 */
const executionHistory: TaskExecution[] = [];

/**
 * 将 OrchestratorResult 转换为 TaskExecution 并记录到历史
 */
export function recordResult(result: OrchestratorResult, taskDescription: string): void {
  const now = Date.now();
  const startTime = now - result.duration;

  // 将每个子任务 TaskResult 转换为 ExecutionStep
  const steps: ExecutionStep[] = result.taskResults.map((r, idx) => {
    // 从 plan 中尝试找到对应的 task 描述
    const planTask = result.plan.tasks[idx];
    const action = planTask?.description ?? `Task ${idx + 1}`;

    return {
      sequence: idx + 1,
      timestamp: startTime + (r.durationMs ? (startTime - (r.durationMs ?? 0)) : 0),
      agentId: planTask?.agentId ?? 'unknown',
      action,
      output: r.output,
      duration: r.durationMs ?? 0,
      status: r.success ? 'success' : 'failed',
      context: r.error ?? undefined,
    } satisfies ExecutionStep;
  });

  const totalSteps = steps.length;
  const successSteps = steps.filter((s) => s.status === 'success').length;
  const failedSteps = steps.filter((s) => s.status === 'failed').length;
  const avgStepDuration = totalSteps > 0
    ? steps.reduce((sum, s) => sum + s.duration, 0) / totalSteps
    : 0;

  // agentBreakdown：按 agentId 聚合耗时
  const agentBreakdown: Record<string, number> = {};
  for (const step of steps) {
    agentBreakdown[step.agentId] = (agentBreakdown[step.agentId] ?? 0) + step.duration;
  }

  const execution: TaskExecution = {
    taskId: result.plan.id,
    startTime,
    endTime: now,
    duration: result.duration,
    status: result.success ? 'completed' : 'failed',
    steps,
    output: {
      summary: taskDescription,
      details: result.summary,
      metrics: {
        totalSteps,
        successSteps,
        failedSteps,
        avgStepDuration,
        agentBreakdown,
      },
    },
    error: !result.success
      ? {
          type: 'ExecutionError',
          message: result.taskResults.find((r) => !r.success)?.error ?? '部分任务失败',
          stack: '',
        }
      : undefined,
  };

  executionHistory.push(execution);

  // 最多保留 10 条
  if (executionHistory.length > 10) {
    executionHistory.shift();
  }
}

/**
 * 获取最近的执行记录
 */
export function getExecutionHistory(): TaskExecution[] {
  return executionHistory;
}

// ─── 渲染：完整执行结果 ───────────────────────────────────────────────────────

/**
 * 在终端中美观地展示任务执行结果
 */
function renderExecutionResult(execution: TaskExecution): string {
  const lines: string[] = [];
  const sep = gray('─'.repeat(60));
  const durationLabel = formatDuration(execution.duration);
  const startDate = new Date(execution.startTime).toLocaleString('zh-CN');

  // 标题行
  const statusIcon = execution.status === 'completed' ? green('✅ 执行完成') : red('❌ 执行失败');
  lines.push('');
  lines.push(statusIcon);
  lines.push(sep);

  // 任务摘要
  lines.push(`${bold('任务')}:  ${execution.output.summary}`);
  lines.push(`${bold('状态')}:  ${statusLabel(execution.status)}`);
  lines.push(`${bold('时间')}:  ${startDate}`);
  lines.push(`${bold('耗时')}:  ${durationLabel}`);
  lines.push('');

  // 执行过程
  if (execution.steps.length > 0) {
    lines.push(bold('执行过程：'));
    for (const step of execution.steps) {
      const stepIcon = step.status === 'success' ? green('✓') : step.status === 'failed' ? red('✗') : yellow('~');
      const stepDuration = formatDuration(step.duration);
      const agentLabel = cyan(step.agentId);

      lines.push('');
      lines.push(`  ${bold(String(step.sequence))}. ${gray(`[${stepDuration}]`)} ${step.action}`);
      lines.push(`     ${gray('→ 执行者：')}${agentLabel}`);

      if (step.context) {
        lines.push(`     ${gray('→ 上下文：')}${step.context}`);
      }

      // 输出预览（最多 3 行）
      if (step.output && typeof step.output === 'string' && step.output.trim()) {
        const outputLines = step.output.trim().split('\n').slice(0, 3);
        for (const line of outputLines) {
          lines.push(`     ${gray('│')} ${gray(line.slice(0, 80))}`);
        }
        if (step.output.split('\n').length > 3) {
          lines.push(`     ${gray('│ ...(已截断)')}`);
        }
      }

      lines.push(`     ${stepIcon} ${step.status === 'success' ? green('成功') : step.status === 'failed' ? red('失败') : yellow('部分')}`);
    }
    lines.push('');
  }

  lines.push(sep);
  lines.push('');

  // 最终输出
  lines.push(bold('## 最终输出'));
  lines.push('');

  if (execution.output.details && execution.output.details !== execution.output.summary) {
    // 最多显示 20 行
    const detailLines = execution.output.details.split('\n');
    const preview = detailLines.slice(0, 20);
    for (const line of preview) {
      lines.push(line);
    }
    if (detailLines.length > 20) {
      lines.push(gray(`\n...(还有 ${detailLines.length - 20} 行，使用 /result export 查看完整内容)`));
    }
    lines.push('');
  }

  // 生成的文件
  if (execution.output.files && execution.output.files.length > 0) {
    lines.push(bold('### 生成的文件'));
    for (const file of execution.output.files) {
      const sizeLabel = formatFileSize(file.size);
      lines.push(`${green('✓')} ${file.path} ${gray(`(${sizeLabel})`)}`);
    }
    lines.push('');
  }

  // 性能指标
  if (execution.output.metrics) {
    const m = execution.output.metrics;
    lines.push(bold('### 性能指标'));
    lines.push(`${gray('- ')}步骤总数: ${m.totalSteps}`);
    lines.push(`${gray('- ')}成功步骤: ${green(String(m.successSteps))}`);
    if (m.failedSteps > 0) {
      lines.push(`${gray('- ')}失败步骤: ${red(String(m.failedSteps))}`);
    }
    lines.push(`${gray('- ')}平均耗时: ${formatDuration(Math.round(m.avgStepDuration))}`);
    if (Object.keys(m.agentBreakdown).length > 0) {
      lines.push('');
      lines.push(gray('各 Agent 耗时:'));
      for (const [agentId, dur] of Object.entries(m.agentBreakdown)) {
        lines.push(`  ${cyan(agentId)}: ${formatDuration(dur)}`);
      }
    }
    lines.push('');
  }

  // 错误信息
  if (execution.error) {
    lines.push(sep);
    lines.push('');
    lines.push(`${red('❌ 错误信息')}`);
    lines.push(`${bold('类型')}: ${execution.error.type}`);
    lines.push(`${bold('消息')}: ${execution.error.message}`);
    lines.push('');
  }

  lines.push(sep);
  lines.push('');
  lines.push(gray('导出选项：'));
  lines.push(gray('  /result export md    — 导出为 Markdown'));
  lines.push(gray('  /result export json  — 导出为 JSON'));
  lines.push(gray('  /result export html  — 导出为 HTML 报告'));
  lines.push(gray('  /result export txt   — 导出为纯文本'));
  lines.push('');

  return lines.join('\n');
}

// ─── 渲染：帮助 ───────────────────────────────────────────────────────────────

function renderResultHelp(): string {
  const lines: string[] = [
    '',
    bold('/result 命令 — 任务结果查看与导出'),
    '',
    '  /result              显示最近一次任务执行结果',
    '  /result show         同上',
    '  /result list         列出最近的执行记录',
    '  /result export md    导出为 Markdown（保存到文件）',
    '  /result export json  导出为 JSON',
    '  /result export html  导出为 HTML 可视化报告',
    '  /result export txt   导出为纯文本',
    '  /result compare      对比最近两次执行结果',
    '  /result copy         将结果文本复制到剪贴板（如支持）',
    '  /result help         显示此帮助',
    '',
    '提示：先提交任务，完成后使用 /result 查看详细执行过程。',
    '',
  ];
  return lines.join('\n');
}

// ─── 主命令 ───────────────────────────────────────────────────────────────────

/**
 * 处理 /result 命令
 *
 * @param args 子命令参数列表
 */
export async function resultCommand(args: string[]): Promise<void> {
  const sub = (args[0] ?? 'show').toLowerCase();

  if (sub === 'help' || sub === '--help' || sub === '-h') {
    console.log(renderResultHelp());
    return;
  }

  // 检查是否有执行历史
  if (executionHistory.length === 0) {
    console.log('');
    console.log(yellow('  ℹ️  暂无执行记录。'));
    console.log(gray('  请先提交任务，完成后使用 /result 查看执行结果。'));
    console.log('');
    return;
  }

  switch (sub) {
    case 'show':
    case 'view': {
      const latest = executionHistory[executionHistory.length - 1]!;
      console.log(renderExecutionResult(latest));
      break;
    }

    case 'list': {
      console.log('');
      console.log(bold('最近执行记录：'));
      console.log('');
      executionHistory.slice().reverse().forEach((exec, idx) => {
        const statusIcon = exec.status === 'completed' ? green('✅') : red('❌');
        const durationLabel = formatDuration(exec.duration);
        const timeLabel = new Date(exec.startTime).toLocaleTimeString('zh-CN');
        console.log(
          `  ${bold(String(idx + 1))}. ${statusIcon}  ${timeLabel}  ${gray(durationLabel)}  ${exec.output.summary.slice(0, 40)}`,
        );
      });
      console.log('');
      break;
    }

    case 'export': {
      const formatArg = (args[1] ?? 'md').toLowerCase();
      const formatMap: Record<string, string> = {
        md: 'markdown',
        markdown: 'markdown',
        json: 'json',
        html: 'html',
        txt: 'text',
        text: 'text',
      };
      const format = formatMap[formatArg];

      if (!format) {
        console.error(`  ❌ 未知格式: ${formatArg}`);
        console.error('  支持的格式: md, json, html, txt');
        return;
      }

      const latest = executionHistory[executionHistory.length - 1]!;
      const exporter = new ResultExporter();
      const content = exporter.export(latest, { format: format as 'markdown' | 'json' | 'html' | 'text' });

      // 生成文件名
      const ext = format === 'markdown' ? 'md' : format === 'text' ? 'txt' : format;
      const timestamp = new Date(latest.startTime).toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const filename = `task-result-${latest.taskId.slice(0, 8)}-${timestamp}.${ext}`;
      const outputPath = path.join(os.homedir(), filename);

      try {
        await fs.writeFile(outputPath, content, 'utf-8');
        console.log('');
        console.log(`${green('✅')} 结果已导出`);
        console.log(`${bold('文件')}: ${outputPath}`);
        console.log(`${bold('格式')}: ${format}`);
        console.log(`${bold('大小')}: ${formatFileSize(Buffer.byteLength(content, 'utf-8'))}`);
        console.log('');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`  ❌ 导出失败: ${msg}`);
      }
      break;
    }

    case 'compare': {
      if (executionHistory.length < 2) {
        console.log('');
        console.log(yellow('  ℹ️  需要至少两次执行记录才能对比。'));
        console.log('');
        return;
      }
      const a = executionHistory[executionHistory.length - 2]!;
      const b = executionHistory[executionHistory.length - 1]!;
      const exporter = new ResultExporter();
      console.log(exporter.compare(a, b));
      break;
    }

    case 'copy': {
      const latest = executionHistory[executionHistory.length - 1]!;
      const exporter = new ResultExporter();
      const text = exporter.export(latest, { format: 'text' });

      // 尝试通过 xclip / pbcopy / clip 复制
      try {
        const { exec } = await import('node:child_process');
        const { promisify } = await import('node:util');
        const execAsync = promisify(exec);

        const platform = process.platform;
        let cmd: string;

        if (platform === 'darwin') {
          cmd = 'pbcopy';
        } else if (platform === 'win32') {
          cmd = 'clip';
        } else {
          cmd = 'xclip -selection clipboard';
        }

        const child = exec(cmd);
        child.stdin?.write(text);
        child.stdin?.end();

        await new Promise<void>((resolve, reject) => {
          child.on('exit', (code) => {
            if (code === 0) resolve();
            else reject(new Error(`Exit code: ${code}`));
          });
        });

        console.log('');
        console.log(green('✅ 结果已复制到剪贴板'));
        console.log('');
      } catch (err) {
        // 如果剪贴板不可用，打印到 stdout
        console.log('');
        console.log(yellow('  ℹ️  无法访问剪贴板，请手动复制以下内容：'));
        console.log('');
        console.log(text);
      }
      break;
    }

    default: {
      // 默认：show
      const latest = executionHistory[executionHistory.length - 1]!;
      console.log(renderExecutionResult(latest));
    }
  }
}

// ─── 辅助函数 ────────────────────────────────────────────────────────────────

function statusLabel(status: TaskExecution['status']): string {
  const labels: Record<string, string> = {
    completed: green('完成'),
    failed: red('失败'),
    running: yellow('运行中'),
    pending: gray('等待中'),
    cancelled: gray('已取消'),
  };
  return labels[status] ?? status;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  return `${minutes}m ${seconds}s`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
