/**
 * 模型管理器
 *
 * 根据已配置的 API Key 返回可用的模型列表。
 * 支持运行时动态切换当前模型。
 *
 * 设计原则：
 * - 只有配置了对应 API Key 的 provider 才会出现在可用列表中
 * - 支持 Task 级别 > Agent 默认 > 系统默认 的三级优先级
 * - provider/model-id 是模型的唯一标识格式
 */

import {
  PROVIDER_CATALOG,
  type ModelInfo,
  type ProviderGroup,
  findModelInfo,
  toQualifiedId,
  parseQualifiedId,
  getDefaultModelForProvider,
} from './model-catalog.js';
import { createLogger } from './logger.js';

export type { ModelInfo, ProviderGroup };
export { findModelInfo, toQualifiedId, parseQualifiedId, getDefaultModelForProvider };

const logger = createLogger('ModelManager');

// ─── API Key 环境变量检测 ─────────────────────────────────────────────────────

/** 各 provider 对应的 API Key 环境变量 */
const PROVIDER_API_KEY_ENV: Record<string, string[]> = {
  anthropic: ['ANTHROPIC_API_KEY', 'ANTHROPIC_OAUTH_TOKEN'],
  openai: ['OPENAI_API_KEY'],
  deepseek: ['DEEPSEEK_API_KEY', 'CLAW_DEEPSEEK_API_KEY'],
};

/**
 * 检测指定 provider 是否配置了 API Key
 */
function hasApiKey(provider: string): boolean {
  const envVars = PROVIDER_API_KEY_ENV[provider] ?? [];
  return envVars.some((v) => !!process.env[v]);
}

// ─── ModelManager 类 ──────────────────────────────────────────────────────────

/**
 * 模型管理器
 *
 * 单例模式：整个进程共享一个 ModelManager 实例，维护当前活跃模型的状态。
 */
export class ModelManager {
  /** 当前活跃模型（provider/model-id 格式） */
  private _currentModel: string;

  /** 系统默认模型（来自初始化配置） */
  private readonly _systemDefault: string;

  constructor(systemDefaultQualifiedId: string) {
    this._systemDefault = systemDefaultQualifiedId;
    this._currentModel = systemDefaultQualifiedId;
    logger.info(`ModelManager initialized: default=${systemDefaultQualifiedId}`);
  }

  // ─── 可用模型查询 ──────────────────────────────────────────────────────────

  /**
   * 获取所有可用的 provider 分组（仅返回已配置 API Key 的 provider）
   */
  getAvailableProviders(): ProviderGroup[] {
    return PROVIDER_CATALOG.filter((g) => hasApiKey(g.provider)).map((g) => ({ ...g }));
  }

  /**
   * 获取所有可用的模型列表（扁平化）
   */
  getAvailableModels(): ModelInfo[] {
    return this.getAvailableProviders().flatMap((g) => g.models.map((m) => ({ ...m })));
  }

  /**
   * 判断是否有任何可用的模型（至少一个 API Key 已配置）
   */
  hasAnyAvailable(): boolean {
    return this.getAvailableProviders().length > 0;
  }

  // ─── 当前模型管理 ──────────────────────────────────────────────────────────

  /**
   * 获取当前活跃模型的 qualified ID（provider/model-id）
   */
  get currentModel(): string {
    return this._currentModel;
  }

  /**
   * 获取当前活跃模型的详细信息
   */
  get currentModelInfo(): ModelInfo | undefined {
    return findModelInfo(this._currentModel);
  }

  /**
   * 获取系统默认模型
   */
  get systemDefault(): string {
    return this._systemDefault;
  }

  /**
   * 切换当前模型
   *
   * @param qualifiedId - 目标模型 ID（provider/model-id 格式）
   * @returns 是否切换成功
   */
  setCurrentModel(qualifiedId: string): boolean {
    const parsed = parseQualifiedId(qualifiedId);
    if (!parsed) {
      logger.warn(`Invalid model ID format: ${qualifiedId} (expected provider/model-id)`);
      return false;
    }

    // 验证 provider 是否可用
    if (!hasApiKey(parsed.provider)) {
      logger.warn(`Provider "${parsed.provider}" has no API key configured`);
      return false;
    }

    // 验证模型是否存在于目录中（允许目录外的模型，只警告）
    const modelInfo = findModelInfo(qualifiedId);
    if (!modelInfo) {
      logger.warn(`Model "${qualifiedId}" not found in catalog, but will try to use it`);
    }

    const previous = this._currentModel;
    this._currentModel = qualifiedId;
    logger.info(`Model switched: ${previous} → ${qualifiedId}`);
    return true;
  }

  /**
   * 重置为系统默认模型
   */
  resetToDefault(): void {
    this._currentModel = this._systemDefault;
    logger.info(`Model reset to default: ${this._systemDefault}`);
  }

  // ─── 优先级解析 ────────────────────────────────────────────────────────────

  /**
   * 解析任务最终使用的模型 ID（三级优先级）
   *
   * 优先级：Task 指定 > Agent 默认 > 系统当前（Manager 状态）
   *
   * @param taskModel - Task 指定的模型（可选）
   * @param agentDefaultModel - Agent 的默认模型（可选）
   * @returns 最终要使用的 provider 和 modelId
   */
  resolveTaskModel(
    taskModel?: string,
    agentDefaultModel?: string,
  ): { provider: string; modelId: string } {
    const qualifiedId = taskModel ?? agentDefaultModel ?? this._currentModel;
    const parsed = parseQualifiedId(qualifiedId);

    if (parsed) {
      return parsed;
    }

    // 兜底：如果格式不含 /，尝试用当前 provider 补全
    const currentParsed = parseQualifiedId(this._currentModel);
    if (currentParsed) {
      logger.debug(`Model ID "${qualifiedId}" has no provider prefix, using current provider: ${currentParsed.provider}`);
      return { provider: currentParsed.provider, modelId: qualifiedId };
    }

    // 最终兜底
    logger.warn(`Cannot parse model ID: ${qualifiedId}, falling back to anthropic/claude-sonnet-4-20250514`);
    return { provider: 'anthropic', modelId: 'claude-sonnet-4-20250514' };
  }

  // ─── 信息展示 ──────────────────────────────────────────────────────────────

  /**
   * 生成可用模型列表的格式化文本（CLI 展示用）
   */
  formatAvailableModels(currentModel?: string): string {
    const activeModel = currentModel ?? this._currentModel;
    const providers = this.getAvailableProviders();

    if (providers.length === 0) {
      return '❌ 未检测到任何 API Key，请配置 ANTHROPIC_API_KEY、OPENAI_API_KEY 或 DEEPSEEK_API_KEY';
    }

    const lines: string[] = ['可用模型：'];
    for (const group of providers) {
      lines.push(`\n${group.displayName}:`);
      for (const model of group.models) {
        const qualId = toQualifiedId(model.provider, model.id);
        const isCurrent = qualId === activeModel;
        const isDefault = model.recommended;
        const markers: string[] = [];
        if (isCurrent) markers.push('当前');
        if (isDefault) markers.push('推荐');
        const markerStr = markers.length > 0 ? ` (${markers.join(', ')})` : '';
        const prefix = isCurrent ? '▶ ' : '  ';
        lines.push(`${prefix}- ${qualId}${markerStr}`);
        lines.push(`      ${model.description}`);
      }
    }

    return lines.join('\n');
  }

  /**
   * 生成模型详情文本（CLI :model info 命令用）
   */
  formatModelInfo(qualifiedId: string): string {
    const info = findModelInfo(qualifiedId);
    if (!info) {
      return `❌ 模型 "${qualifiedId}" 不在目录中`;
    }

    const lines = [
      `📦 ${info.displayName} (${qualifiedId})`,
      ``,
      `描述：${info.description}`,
      `擅长：${info.strengths}`,
      `速度：${info.speed === 'fast' ? '🚀 快速' : info.speed === 'medium' ? '⚡ 中速' : '🐢 较慢'}`,
      `成本：${info.cost === 'low' ? '💚 低' : info.cost === 'medium' ? '💛 中等' : info.cost === 'high' ? '🟠 较贵' : '🔴 最贵'}`,
    ];

    if (info.contextWindow) {
      lines.push(`上下文：${(info.contextWindow / 1000).toFixed(0)}K tokens`);
    }

    return lines.join('\n');
  }
}

// ─── 全局单例 ─────────────────────────────────────────────────────────────────

let _globalModelManager: ModelManager | undefined;

/**
 * 获取全局 ModelManager 单例
 *
 * 如果未初始化，使用系统环境变量构建默认配置。
 */
export function getModelManager(systemDefault?: string): ModelManager {
  if (!_globalModelManager) {
    const defaultQualified = systemDefault ?? resolveSystemDefault();
    _globalModelManager = new ModelManager(defaultQualified);
  }
  return _globalModelManager;
}

/**
 * 重置全局 ModelManager（测试用）
 */
export function resetModelManager(): void {
  _globalModelManager = undefined;
}

/**
 * 从环境变量推断系统默认模型
 */
function resolveSystemDefault(): string {
  // AGENTIC_OS_MODEL 环境变量最高优先级（如果已是 qualified 格式则直接用）
  const envModel = process.env['AGENTIC_OS_MODEL'];
  if (envModel && envModel.includes('/')) {
    return envModel;
  }

  // 按 API Key 配置决定默认 provider
  if (process.env['ANTHROPIC_API_KEY'] || process.env['ANTHROPIC_OAUTH_TOKEN']) {
    const modelId = envModel ?? 'claude-sonnet-4-20250514';
    return toQualifiedId('anthropic', modelId);
  }
  if (process.env['DEEPSEEK_API_KEY'] || process.env['CLAW_DEEPSEEK_API_KEY']) {
    const modelId = envModel ?? 'deepseek-chat';
    return toQualifiedId('deepseek', modelId);
  }
  if (process.env['OPENAI_API_KEY']) {
    const modelId = envModel ?? 'gpt-4o';
    return toQualifiedId('openai', modelId);
  }

  // 最终兜底
  return 'anthropic/claude-sonnet-4-20250514';
}
