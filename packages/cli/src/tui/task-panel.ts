/**
 * 任务状态面板
 *
 * 显示当前任务队列和执行状态。
 */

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

  /** 耗时 */
  readonly duration?: string;
}

/**
 * 任务状态面板
 */
export class TaskPanel {
  private entries: TaskPanelEntry[] = [];

  /** 更新面板数据 */
  update(entries: TaskPanelEntry[]): void {
    // TODO: implement
    this.entries = entries;
  }

  /** 渲染面板 */
  render(): string {
    // TODO: implement
    // 格式化任务列表为终端友好的表格
    return this.entries
      .map((e) => `[${e.status}] ${e.description} → ${e.agentId}${e.duration ? ` (${e.duration})` : ''}`)
      .join('\n');
  }
}
