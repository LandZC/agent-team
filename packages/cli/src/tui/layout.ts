/**
 * TUI 布局
 *
 * 定义终端界面的整体布局结构，提供分隔线和标题渲染工具函数。
 */

/** 布局区域 */
export interface LayoutRegion {
  /** 区域名称 */
  readonly name: string;

  /** 行数占比（0.0 ~ 1.0） */
  readonly heightRatio: number;
}

/** TUI 布局配置 */
export interface LayoutConfig {
  /** 布局区域列表 */
  readonly regions: ReadonlyArray<LayoutRegion>;

  /** 终端宽度（可选，默认 80） */
  readonly termWidth?: number;
}

/** 分隔线样式 */
export type DividerStyle = 'single' | 'double' | 'thick' | 'dashed';

const DIVIDER_CHARS: Record<DividerStyle, string> = {
  single: '─',
  double: '═',
  thick: '━',
  dashed: '┄',
};

/**
 * 获取终端宽度（动态检测）
 */
function getTermWidth(): number {
  return process.stdout.columns ?? 80;
}

/**
 * 渲染带标题的分隔线
 *
 * 示例：  ─── Agent 面板 ────────────────────────────────────
 */
export function renderSectionHeader(title: string, style: DividerStyle = 'single'): string {
  const width = getTermWidth();
  const char = DIVIDER_CHARS[style];
  const prefix = char.repeat(3) + ' ';
  const suffix = ' ' + char.repeat(Math.max(0, width - prefix.length - title.length - 3));
  return prefix + title + suffix;
}

/**
 * 渲染纯分隔线（无标题）
 */
export function renderDivider(style: DividerStyle = 'single'): string {
  const width = getTermWidth();
  return DIVIDER_CHARS[style].repeat(width);
}

/**
 * 渲染带边框的标题框
 *
 * 示例：
 * ╔══════════════════════════════╗
 * ║        agentic-os TUI        ║
 * ╚══════════════════════════════╝
 */
export function renderTitleBox(title: string, subtitle?: string): string {
  const width = getTermWidth();
  const innerWidth = Math.min(width - 4, 60);

  const pad = (str: string): string => {
    const leftPad = Math.floor((innerWidth - str.length) / 2);
    const rightPad = innerWidth - str.length - leftPad;
    return ' '.repeat(leftPad) + str + ' '.repeat(rightPad);
  };

  const lines = [
    '╔' + '═'.repeat(innerWidth + 2) + '╗',
    '║ ' + pad(title) + ' ║',
  ];

  if (subtitle) {
    lines.push('║ ' + pad(subtitle) + ' ║');
  }

  lines.push('╚' + '═'.repeat(innerWidth + 2) + '╝');

  return lines.join('\n');
}

/**
 * 渲染状态栏（底部信息行）
 *
 * @param items 键值对，如 { '状态': '运行中', '时间': '12:00' }
 */
export function renderStatusBar(items: Record<string, string>): string {
  const parts = Object.entries(items).map(([key, value]) => `${key}: ${value}`);
  return parts.join('  |  ');
}

/**
 * TUI 布局管理器
 *
 * 负责清屏、分区渲染、刷新等布局操作。
 */
export class Layout {
  private readonly config: LayoutConfig;
  private _termWidth: number;
  private _isInitialized = false;

  constructor(config: LayoutConfig) {
    this.config = config;
    this._termWidth = config.termWidth ?? getTermWidth();
  }

  /** 当前终端宽度 */
  get termWidth(): number {
    return this._termWidth;
  }

  /** 初始化布局（设置原始模式、监听 resize 等） */
  init(): void {
    this._isInitialized = true;

    // 监听终端 resize 事件
    if (process.stdout.on) {
      process.stdout.on('resize', () => {
        this._termWidth = process.stdout.columns ?? this._termWidth;
      });
    }
  }

  /** 清屏 */
  clear(): void {
    if (process.stdout.write) {
      process.stdout.write('\x1b[2J\x1b[0f');
    }
  }

  /**
   * 渲染一个命名区域的内容
   *
   * @param name    区域名称
   * @param content 区域内容字符串
   */
  renderRegion(name: string, content: string): void {
    console.log('');
    console.log(renderSectionHeader(name));
    console.log(content);
  }

  /** 刷新布局（重新渲染所有区域） */
  refresh(): void {
    if (!this._isInitialized) return;
    this._termWidth = getTermWidth();
  }

  /** 销毁布局（恢复终端状态） */
  destroy(): void {
    this._isInitialized = false;
  }

  /**
   * 渲染完整 TUI 界面（带标题、分区）
   *
   * @param sections 各区域的名称和内容
   */
  renderFull(sections: Array<{ name: string; content: string }>): void {
    for (const section of sections) {
      this.renderRegion(section.name, section.content);
    }
  }
}
