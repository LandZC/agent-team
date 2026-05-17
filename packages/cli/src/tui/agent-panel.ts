/**
 * Agent 状态面板
 *
 * 显示当前活跃的 Agent 列表及其状态，支持彩色终端输出。
 */

/** Agent 状态对应的图标 */
const STATUS_ICONS: Record<string, string> = {
  active: '🟢',
  idle: '⚪',
  suspended: '🟡',
  archived: '🔴',
  running: '🔵',
  error: '❌',
};

/** Agent 面板条目 */
export interface AgentPanelEntry {
  /** Agent ID */
  readonly id: string;

  /** Agent 名称 */
  readonly name: string;

  /** 当前状态 */
  readonly status: string;

  /** Agent 角色 */
  readonly role?: string;

  /** 当前任务（如有） */
  readonly currentTask?: string;

  /** 已完成任务数 */
  readonly completedTasks?: number;

  /** 错误信息（如有） */
  readonly error?: string;
}

/**
 * Agent 状态面板
 *
 * 渲染一个对齐的 Agent 状态表格，适合终端输出。
 */
export class AgentPanel {
  private entries: AgentPanelEntry[] = [];

  /** 更新面板数据 */
  update(entries: AgentPanelEntry[]): void {
    this.entries = entries;
  }

  /** 渲染面板（返回终端友好字符串） */
  render(): string {
    if (this.entries.length === 0) {
      return '  （无 Agent）';
    }

    const lines: string[] = [];

    // 计算列宽
    const idWidth = Math.max(8, ...this.entries.map((e) => e.id.length));
    const nameWidth = Math.max(10, ...this.entries.map((e) => e.name.length));
    const roleWidth = Math.max(8, ...this.entries.map((e) => (e.role ?? '').length));

    // 表头
    const header = [
      '  ' + 'ID'.padEnd(idWidth),
      'Name'.padEnd(nameWidth),
      'Role'.padEnd(roleWidth),
      'Status',
      'Current Task',
    ].join('  ');
    lines.push(header);
    lines.push('  ' + '─'.repeat(header.length - 2));

    // 各 Agent 行
    for (const entry of this.entries) {
      const icon = STATUS_ICONS[entry.status] ?? '❓';
      const taskDisplay = entry.currentTask
        ? entry.currentTask.length > 40
          ? entry.currentTask.slice(0, 37) + '...'
          : entry.currentTask
        : '—';

      const row = [
        '  ' + entry.id.padEnd(idWidth),
        entry.name.padEnd(nameWidth),
        (entry.role ?? '').padEnd(roleWidth),
        `${icon} ${entry.status.padEnd(10)}`,
        taskDisplay,
      ].join('  ');

      lines.push(row);

      // 如果有错误，显示在下一行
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
    const active = this.entries.filter((e) => e.status === 'active' || e.status === 'running');
    const total = this.entries.length;
    return `Agents: ${active.length}/${total} active`;
  }

  /**
   * 渲染详细视图（包含更多信息）
   */
  renderDetailed(): string {
    if (this.entries.length === 0) {
      return '  （无 Agent）';
    }

    const lines: string[] = [];

    for (const entry of this.entries) {
      const icon = STATUS_ICONS[entry.status] ?? '❓';
      lines.push(`  ┌─ [${icon}] ${entry.name} (${entry.id})`);
      lines.push(`  │  Role: ${entry.role ?? 'unknown'}`);
      lines.push(`  │  Status: ${entry.status}`);
      if (entry.currentTask) {
        lines.push(`  │  Task: ${entry.currentTask}`);
      }
      if (entry.completedTasks !== undefined) {
        lines.push(`  │  Completed: ${entry.completedTasks} tasks`);
      }
      if (entry.error) {
        lines.push(`  │  Error: ${entry.error}`);
      }
      lines.push(`  └${'─'.repeat(50)}`);
      lines.push('');
    }

    return lines.join('\n');
  }
}
