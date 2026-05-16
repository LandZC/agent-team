/**
 * TUI 布局
 *
 * 定义终端界面的整体布局结构。
 */

/** 布局区域 */
export interface LayoutRegion {
  /** 区域名称 */
  readonly name: string;

  /** 行数占比 */
  readonly heightRatio: number;
}

/** TUI 布局配置 */
export interface LayoutConfig {
  /** 布局区域列表 */
  readonly regions: ReadonlyArray<LayoutRegion>;
}

/**
 * TUI 布局管理器
 */
export class Layout {
  private readonly config: LayoutConfig;

  constructor(config: LayoutConfig) {
    this.config = config;
  }

  /** 初始化布局 */
  init(): void {
    // TODO: implement
    // 基于 Pi 的 TUI 能力或 blessed/ink 初始化终端布局
  }

  /** 刷新布局 */
  refresh(): void {
    // TODO: implement
  }

  /** 销毁布局 */
  destroy(): void {
    // TODO: implement
  }
}
