/**
 * 任务状态面板
 *
 * 显示当前任务队列和执行状态，支持进度条和彩色输出。
 */

/** 任务状态对应的图标 */
const STATUS_ICONS: Record<string, string> = {
  pending: '⏳',
  running: '🔄',
  completed: '✅',
  failed: '❌',
  cancelled: '🚫',
  blocked: '🔒',
};

/** 任务面板条目 */
export interface TaskPanelEntry {
  /** 任务 ID */
  readonly id: string;

  /** 任务描述 */
  readonly description: string;

  /** 任务状态 */
  readonly status: string;

  /** 执行 Agent */
  readonly agentId: string;

  /** 优先级 */
  readonly priority?: string;

  /** 耗时（ms） */
  readonly durationMs?: number;

  /** 开始时间戳 */
  readonly startedAt?: number;

  /** 错误信息（如有） */
  readonly error?: string;

  /** 依赖的任务 ID 列表 */
  readonly dependencies?: string[];
}

/**
 * 格式化耗时为人类可读的字符串
 */
function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ${Math.floor((ms % 60_000) / 1000)}s`;
  return `${Math.floor(ms / 3_600_000)}h ${Math.floor((ms % 3_600_000) / 60_000)}m`;
}

/**
 * 渲染进度条（ASCII art）
 *
 * @param completed 已完成数
 * @param total     总数
 * @param width     进度条宽度
 */
function renderProgressBar(completed: number, total: number, width = 20): string {
  if (total === 0) return `[${'─'.repeat(width)}] N/A`;
  const pct = Math.min(1, completed / total);
  const filled = Math.round(pct * width);
  const bar = '█'.repeat(filled) + '░'.repeat(width - filled);
  return `[${bar}] ${completed}/${total} (${Math.round(pct * 100)}%)`;
}

/**
 * 任务状态面板
 *
 * 渲染一个对齐的任务状态表格，支持进度条和详细模式。
 */
export class TaskPanel {
  private entries: TaskPanelEntry[] = [];

  /** 更新面板数据 */
  update(entries: TaskPanelEntry[]): void {
    this.entries = entries;
  }

  /** 渲染面板（返回终端友好字符串） */
  render(): string {
    if (this.entries.length === 0) {
      return '  （无任务）';
    }

    const lines: string[] = [];

    // 统计
    const completed = this.entries.filter((e) => e.status === 'completed').length;
    const failed = this.entries.filter((e) => e.status === 'failed').length;
    const running = this.entries.filter((e) => e.status === 'running').length;
    const total = this.entries.length;

    // 进度条
    lines.push(`  Progress: ${renderProgressBar(completed, total)}`);
    lines.push(
      `  Running: ${running}  Completed: ${completed}  Failed: ${failed}  Total: ${total}`,
    );
    lines.push('');

    // 计算列宽
    const idWidth = Math.max(6, ...this.entries.map((e) => e.id.length));
    const agentWidth = Math.max(7, ...this.entries.map((e) => e.agentId.length));

    // 表头
    const header = [
      '  ' + 'Task ID'.padEnd(idWidth),
      'Agent'.padEnd(agentWidth),
      'Status'.padEnd(12),
      'Duration'.padEnd(10),
      'Description',
    ].join('  ');
    lines.push(header);
    lines.push('  ' + '─'.repeat(header.length - 2));

    // 各任务行（按状态分组：running → pending → completed → failed）
    const order = ['running', 'pending', 'blocked', 'completed', 'failed', 'cancelled'];
    const sorted = [...this.entries].sort(
      (a, b) => order.indexOf(a.status) - order.indexOf(b.status),
    );

    for (const entry of sorted) {
      const icon = STATUS_ICONS[entry.status] ?? '❓';

      let duration = '—';
      if (entry.durationMs !== undefined) {
        duration = formatDuration(entry.durationMs);
      } else if (entry.startedAt && entry.status === 'running') {
        duration = formatDuration(Date.now() - entry.startedAt) + ' ↑';
      }

      const desc =
        entry.description.length > 50
          ? entry.description.slice(0, 47) + '...'
          : entry.description;

      const row = [
        '  ' + entry.id.padEnd(idWidth),
        entry.agentId.padEnd(agentWidth),
        `${icon} ${entry.status}`.padEnd(14),
        duration.padEnd(10),
        desc,
      ].join('  ');

      lines.push(row);

      if (entry.error) {
        lines.push(`    ⚠️  ${entry.error}`);
      }
    }

    return lines.join('\n');
  }

  /**
   * 渲染紧凑单行格式（适合状态栏）
   */
  renderCompact(): string {
    const completed = this.entries.filter((e) => e.status === 'completed').length;
    const total = this.entries.length;
    const running = this.entries.filter((e) => e.status === 'running').length;
    return `Tasks: ${running} running, ${completed}/${total} done`;
  }

  /**
   * 渲染进度摘要
   */
  renderSummary(): string {
    const completed = this.entries.filter((e) => e.status === 'completed').length;
    const failed = this.entries.filter((e) => e.status === 'failed').length;
    const running = this.entries.filter((e) => e.status === 'running').length;
    const total = this.entries.length;

    return renderProgressBar(completed, total) + ` | Running: ${running} | Failed: ${failed}`;
  }

  /**
   * 渲染失败任务详情
   */
  renderFailures(): string {
    const failed = this.entries.filter((e) => e.status === 'failed');
    if (failed.length === 0) return '';

    const lines = [`  失败任务 (${failed.length}):`];
    for (const entry of failed) {
      lines.push(`  ❌ [${entry.id}] ${entry.description}`);
      if (entry.error) {
        lines.push(`     原因: ${entry.error}`);
      }
    }
    return lines.join('\n');
  }
}
