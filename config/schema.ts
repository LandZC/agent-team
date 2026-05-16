/**
 * 配置 Schema — TypeScript 类型定义
 *
 * 对应 default.toml 中的所有配置项。
 */

/** LLM 配置 */
export interface LlmConfig {
  /** 提供商（anthropic, openai, google, deepseek 等） */
  readonly provider: string;

  /** 模型名称 */
  readonly model: string;

  /** API Key（建议通过环境变量设置） */
  readonly apiKey?: string;

  /** 备选 LLM 配置 */
  readonly fallback?: {
    readonly provider: string;
    readonly model: string;
    readonly apiKey?: string;
  };
}

/** Workspace 配置 */
export interface WorkspaceConfig {
  /** Agent 能力定义目录路径 */
  readonly path: string;
}

/** 项目配置 */
export interface ProjectConfig {
  /** 项目根目录路径 */
  readonly path?: string;
}

/** 编排配置 */
export interface OrchestrationConfig {
  /** 最大并行任务数 */
  readonly maxConcurrency: number;

  /** 单任务超时时间（秒） */
  readonly taskTimeout: number;

  /** 编排请求超时时间（秒） */
  readonly requestTimeout: number;
}

/** Agent 默认参数 */
export interface AgentDefaultsConfig {
  /** 最大轮次 */
  readonly maxTurns: number;

  /** 最大 token 数 */
  readonly maxTokens: number;

  /** 温度参数 */
  readonly temperature: number;
}

/** 单个 Agent 配置覆盖 */
export interface AgentOverrideConfig {
  /** 模型覆盖 */
  readonly model?: string;

  /** 最大轮次覆盖 */
  readonly maxTurns?: number;

  /** 最大 token 数覆盖 */
  readonly maxTokens?: number;
}

/** Agent 配置 */
export interface AgentConfig {
  /** 默认参数 */
  readonly defaults: AgentDefaultsConfig;

  /** 秘书配置 */
  readonly secretary?: AgentOverrideConfig;

  /** 架构师配置 */
  readonly architect?: AgentOverrideConfig;

  /** HR 配置 */
  readonly hr?: AgentOverrideConfig;

  /** 评审官配置 */
  readonly auditor?: AgentOverrideConfig;
}

/** 日志配置 */
export interface LoggingConfig {
  /** 日志级别 */
  readonly level: 'debug' | 'info' | 'warn' | 'error';

  /** 日志输出目录 */
  readonly dir?: string;
}

/** 会话配置 */
export interface SessionConfig {
  /** 会话持久化目录 */
  readonly storagePath: string;

  /** 会话历史保留天数 */
  readonly retentionDays: number;
}

/** 完整配置 */
export interface AppConfig {
  readonly llm: LlmConfig;
  readonly workspace: WorkspaceConfig;
  readonly project: ProjectConfig;
  readonly orchestration: OrchestrationConfig;
  readonly agent: AgentConfig;
  readonly logging: LoggingConfig;
  readonly session: SessionConfig;
}
