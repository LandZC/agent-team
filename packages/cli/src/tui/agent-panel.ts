/**
 * Agent 状态面板
 *
 * 显示当前活跃的 Agent 列表及其状态。
 */

/** Agent 面板条目 */
export interface AgentPanelEntry {
  /** Agent ID */
  readonly id: string;

  /** Agent 名称 */
  readonly name: string;

  /** 当前状态 */
  readonly status: string;

  /** 当前任务（如有） */
  readonly currentTask?: string;
}

/**
 * Agent 状态面板
 */
export class AgentPanel {
  private entries: AgentPanelEntry[] = [];

  /** 更新面板数据 */
  update(entries: AgentPanelEntry[]): void {
    // TODO: implement
    this.entries = entries;
  }

  /** 渲染面板 */
  render(): string {
    // TODO: implement
    // 格式化 Agent 列表为终端友好的表格
    return this.entries
      .map((e) => `[${e.status}] ${e.name} (${e.id})${e.currentTask ? ` → ${e.currentTask}` : ''}`)
      .join('\n');
  }
}
