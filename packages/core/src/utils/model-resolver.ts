/**
 * 模型解析工具
 *
 * 解决以下问题：
 * 1. 当 ANTHROPIC_BASE_URL 指向代理（如 llm-proxy.tapsvc.com）时，
 *    pi-ai 的 getModel() 返回的 baseUrl 是 https://api.anthropic.com（原始 API），
 *    需要覆盖为代理 URL。
 *
 * 2. 代理服务器可能使用不同的模型 ID 格式（如 claude-sonnet-4-6 而非 claude-sonnet-4-20250514），
 *    需要从 AGENTIC_OS_MODEL_ID 或自动映射规则中获取正确的 ID。
 *
 * 3. 支持通过 AGENTIC_OS_MODEL 环境变量完全覆盖模型（格式：provider/model-id）。
 *
 * 环境变量优先级（Anthropic provider）：
 *   AGENTIC_OS_MODEL_ID → 直接用作 model.id（替换日期后缀版本为代理支持的版本）
 *   ANTHROPIC_BASE_URL  → 覆盖 model.baseUrl
 */

import { getModel, registerBuiltInApiProviders } from '@earendil-works/pi-ai';
import type { Model } from '@earendil-works/pi-ai';
import { createLogger } from './logger.js';

registerBuiltInApiProviders();

const logger = createLogger('ModelResolver');

/**
 * Anthropic 模型 ID 映射表
 *
 * 将带日期后缀的标准 Anthropic 模型 ID 映射到代理服务支持的简短 ID。
 * 代理服务通常使用不带日期后缀的版本号格式。
 */
const ANTHROPIC_MODEL_ID_MAP: Record<string, string> = {
  // Sonnet 4 系列
  'claude-sonnet-4-20250514': 'claude-sonnet-4-6',
  'claude-sonnet-4': 'claude-sonnet-4-6',
  // Opus 4 系列
  'claude-opus-4-20250514': 'claude-opus-4-6',
  'claude-opus-4': 'claude-opus-4-6',
  // Haiku 系列（兼容旧版）
  'claude-3-5-haiku-20241022': 'claude-haiku-4-5',
  'claude-haiku-4-5-20251001': 'claude-haiku-4-5',
  'claude-3-haiku-20240307': 'claude-haiku-4-5',
  // Sonnet 3.5 系列（保留最新的）
  'claude-3-5-sonnet-20241022': 'claude-3-5-sonnet-20241022',
  'claude-3-5-sonnet-20240620': 'claude-3-5-sonnet-20241022',
};

/**
 * DeepSeek model ID mapping
 *
 * Maps legacy/alias IDs to currently supported IDs in pi-ai.
 */
const DEEPSEEK_MODEL_ID_MAP: Record<string, string> = {
  'deepseek-chat': 'deepseek-v4-flash',
  'deepseek-v3': 'deepseek-v4-flash',
  'deepseek-reasoner': 'deepseek-v4-pro',
  'deepseek-r1': 'deepseek-v4-pro',
};

/**
 * 安全获取 Pi 模型定义（绕过强类型约束）
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getModelUnsafe(provider: string, modelId: string): Model<any> | undefined {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (getModel as any)(provider, modelId) as Model<any> | undefined;
}

/**
 * 获取代理兼容的模型 ID
 *
 * 规则：
 * 1. 优先使用环境变量 AGENTIC_OS_MODEL_ID（覆盖所有映射）
 * 2. 如果设置了 ANTHROPIC_BASE_URL（代理模式），尝试从映射表中查找短 ID
 * 3. 否则使用原始 modelId
 *
 * @param provider - LLM provider（如 'anthropic'）
 * @param modelId - 原始模型 ID（如 'claude-sonnet-4-20250514'）
 */
function resolveModelId(provider: string, modelId: string): string {
  // 环境变量覆盖：AGENTIC_OS_MODEL_ID
  const envModelId = process.env['AGENTIC_OS_MODEL_ID'];
  if (envModelId) {
    return envModelId;
  }

  // DeepSeek: always apply alias mapping (deepseek-chat → deepseek-v4-flash etc.)
  if (provider === 'deepseek') {
    const mapped = DEEPSEEK_MODEL_ID_MAP[modelId];
    if (mapped) {
      logger.debug(`DeepSeek model ID mapped: ${modelId} → ${mapped}`);
      return mapped;
    }
  }

  // Anthropic proxy mode: apply model ID mapping when ANTHROPIC_BASE_URL is set
  if (provider === 'anthropic' && process.env['ANTHROPIC_BASE_URL']) {
    const mapped = ANTHROPIC_MODEL_ID_MAP[modelId];
    if (mapped) {
      logger.debug(`Model ID mapped: ${modelId} → ${mapped} (proxy mode)`);
      return mapped;
    }
    // If no mapping found but proxy is set, use the ID as-is (proxy may support it)
    logger.debug(`No model ID mapping for ${modelId}, using as-is with proxy`);
  }

  return modelId;
}

/**
 * 解析并返回适配当前环境的 Pi Model 对象
 *
 * 这是整个 agentic-os 中唯一应该调用 getModel 的地方。
 * 它会自动处理代理 URL 和模型 ID 的环境适配问题。
 *
 * @param provider - LLM provider（如 'anthropic'、'deepseek'）
 * @param modelId - 原始模型 ID（可以是带日期后缀的标准 ID）
 * @returns 适配当前环境的 Pi Model 对象，找不到时返回 undefined
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function resolveModel(provider: string, modelId: string): Model<any> | undefined {
  // 1. 解析最终要使用的模型 ID（可能被映射或被环境变量覆盖）
  const resolvedId = resolveModelId(provider, modelId);

  // 2. 获取基础模型定义（尝试原始 ID，失败则找最近的可用模型）
  let model = getModelUnsafe(provider, resolvedId);

  if (!model) {
    // 如果直接 ID 找不到，尝试原始 ID（pi-ai registry 里有，但映射 ID 没有）
    model = getModelUnsafe(provider, modelId);
    if (!model) {
      logger.warn(`Model not found in pi-ai registry: ${provider}/${resolvedId} (also tried ${modelId})`);
      logger.warn(`Attempting to create a synthetic model definition for proxy mode`);

      // 最后手段：从任意 anthropic 模型创建一个基础定义，然后修改 id
      const fallbackModel = getModelUnsafe(provider, 'claude-3-5-sonnet-20241022')
        ?? getModelUnsafe(provider, 'claude-3-haiku-20240307');

      if (!fallbackModel) {
        logger.error(`Cannot resolve model: no fallback anthropic model found in pi-ai registry`);
        return undefined;
      }

      model = fallbackModel;
    }
  }

  // 3. 构建最终模型对象（覆盖 id 和 baseUrl）
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const finalModel: Model<any> = { ...model };

  // 3a. 覆盖模型 ID（如果解析后的 ID 与原始不同）
  if (resolvedId !== model.id) {
    (finalModel as any).id = resolvedId;
    logger.debug(`Model ID override: ${model.id} → ${resolvedId}`);
  }

  // 3b. 覆盖 baseUrl（如果 ANTHROPIC_BASE_URL 已设置）
  if (provider === 'anthropic' && process.env['ANTHROPIC_BASE_URL']) {
    const proxyUrl = process.env['ANTHROPIC_BASE_URL'];
    if (proxyUrl && (finalModel as any).baseUrl !== proxyUrl) {
      (finalModel as any).baseUrl = proxyUrl;
      logger.debug(`Model baseUrl override: ${model.baseUrl} → ${proxyUrl}`);
    }
  }

  logger.info(`Resolved model: ${provider}/${(finalModel as any).id} @ ${(finalModel as any).baseUrl}`);

  return finalModel;
}
