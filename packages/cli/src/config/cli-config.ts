/**
 * CLI 配置
 *
 * CLI 运行时的配置定义和加载逻辑。
 */

/** CLI 配置 */
export interface CliConfig {
  /** 项目根目录 */
  readonly projectPath: string;

  /** workspace 路径 */
  readonly workspacePath: string;

  /** LLM 配置 */
  readonly llm: LlmConfig;

  /** 日志级别 */
  readonly logLevel: 'debug' | 'info' | 'warn' | 'error';
}

/** LLM 配置 */
export interface LlmConfig {
  /** 提供商 */
  readonly provider: string;

  /** 模型名 */
  readonly model: string;

  /** API Key */
  readonly apiKey?: string;
}

/**
 * 加载 CLI 配置
 *
 * 按优先级加载：命令行参数 > 环境变量 > 配置文件 > 默认值
 */
export async function loadCliConfig(_args: string[]): Promise<CliConfig> {
  // TODO: implement
  // 1. 解析命令行参数
  // 2. 读取环境变量
  // 3. 读取 config/default.toml
  // 4. 合并并返回
  return {
    projectPath: process.cwd(),
    workspacePath: '',
    llm: {
      provider: 'anthropic',
      model: 'claude-sonnet-4-20250514',
    },
    logLevel: 'info',
  };
}
