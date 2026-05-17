/**
 * 模型目录
 *
 * 定义各 provider 支持的所有模型及其元数据。
 * 与 API Key 环境变量绑定，只有配置了对应 Key 的 provider 才会显示。
 *
 * 模型 ID 格式：provider/model-id（标准化格式）
 */

// ─── 模型元数据类型 ────────────────────────────────────────────────────────────

/** 模型速度等级 */
export type ModelSpeed = 'fast' | 'medium' | 'slow';

/** 模型成本等级 */
export type ModelCost = 'low' | 'medium' | 'high' | 'very-high';

/** 单个模型定义 */
export interface ModelInfo {
  /** 唯一标识（与 provider 一起确定模型） */
  readonly id: string;

  /** 显示名称 */
  readonly displayName: string;

  /** provider 名称（anthropic / openai / deepseek） */
  readonly provider: string;

  /** 简短描述 */
  readonly description: string;

  /** 擅长场景 */
  readonly strengths: string;

  /** 速度等级 */
  readonly speed: ModelSpeed;

  /** 成本等级 */
  readonly cost: ModelCost;

  /** 是否推荐（作为默认选项） */
  readonly recommended?: boolean;

  /** 上下文窗口大小（tokens） */
  readonly contextWindow?: number;
}

/** Provider 分组 */
export interface ProviderGroup {
  readonly provider: string;
  readonly displayName: string;
  readonly models: ReadonlyArray<ModelInfo>;
}

// ─── 模型目录定义 ─────────────────────────────────────────────────────────────

/** Anthropic 模型列表 */
const ANTHROPIC_MODELS: ReadonlyArray<ModelInfo> = [
  {
    id: 'claude-opus-4-20250514',
    displayName: 'Claude Opus 4',
    provider: 'anthropic',
    description: '性能最强，推理最深，成本最高',
    strengths: '复杂推理、长文档分析、精密编码',
    speed: 'slow',
    cost: 'very-high',
    contextWindow: 200_000,
  },
  {
    id: 'claude-sonnet-4-20250514',
    displayName: 'Claude Sonnet 4',
    provider: 'anthropic',
    description: '性能与成本的最佳平衡，推荐日常使用',
    strengths: '通用编码、内容生成、任务规划',
    speed: 'medium',
    cost: 'medium',
    recommended: true,
    contextWindow: 200_000,
  },
  {
    id: 'claude-3-5-sonnet-20241022',
    displayName: 'Claude 3.5 Sonnet',
    provider: 'anthropic',
    description: '上一代旗舰，稳定可靠',
    strengths: '代码编写、分析、工具调用',
    speed: 'medium',
    cost: 'medium',
    contextWindow: 200_000,
  },
  {
    id: 'claude-haiku-4-5-20251001',
    displayName: 'Claude Haiku 4.5',
    provider: 'anthropic',
    description: '最快最便宜，适合简单任务',
    strengths: '快速响应、简单分类、短文本处理',
    speed: 'fast',
    cost: 'low',
    contextWindow: 200_000,
  },
  {
    id: 'claude-3-5-haiku-20241022',
    displayName: 'Claude 3.5 Haiku',
    provider: 'anthropic',
    description: '轻量快速，低成本',
    strengths: '实时响应、结构提取、简单问答',
    speed: 'fast',
    cost: 'low',
    contextWindow: 200_000,
  },
];

/** OpenAI 模型列表 */
const OPENAI_MODELS: ReadonlyArray<ModelInfo> = [
  {
    id: 'gpt-4o',
    displayName: 'GPT-4o',
    provider: 'openai',
    description: '多模态旗舰，性能卓越',
    strengths: '多模态、编码、推理、工具调用',
    speed: 'medium',
    cost: 'high',
    recommended: true,
    contextWindow: 128_000,
  },
  {
    id: 'gpt-4o-mini',
    displayName: 'GPT-4o Mini',
    provider: 'openai',
    description: '轻量版 GPT-4o，高性价比',
    strengths: '日常任务、快速响应、低成本场景',
    speed: 'fast',
    cost: 'low',
    contextWindow: 128_000,
  },
  {
    id: 'o3',
    displayName: 'o3',
    provider: 'openai',
    description: '最强推理模型，适合极复杂任务',
    strengths: '数学推理、科学分析、复杂逻辑',
    speed: 'slow',
    cost: 'very-high',
    contextWindow: 200_000,
  },
  {
    id: 'o4-mini',
    displayName: 'o4-mini',
    provider: 'openai',
    description: '快速推理模型，性价比高',
    strengths: '推理任务、代码生成、快速分析',
    speed: 'medium',
    cost: 'medium',
    contextWindow: 200_000,
  },
];

/** DeepSeek 模型列表 */
const DEEPSEEK_MODELS: ReadonlyArray<ModelInfo> = [
  {
    id: 'deepseek-chat',
    displayName: 'DeepSeek V3',
    provider: 'deepseek',
    description: '强大的通用模型，成本极低',
    strengths: '代码生成、中文处理、通用任务',
    speed: 'medium',
    cost: 'low',
    recommended: true,
    contextWindow: 64_000,
  },
  {
    id: 'deepseek-reasoner',
    displayName: 'DeepSeek R1',
    provider: 'deepseek',
    description: '推理增强型，适合复杂逻辑',
    strengths: '数学推理、代码调试、逻辑分析',
    speed: 'slow',
    cost: 'medium',
    contextWindow: 64_000,
  },
];

/** 完整的 Provider 目录（按优先级排序） */
export const PROVIDER_CATALOG: ReadonlyArray<ProviderGroup> = [
  {
    provider: 'anthropic',
    displayName: 'Anthropic',
    models: ANTHROPIC_MODELS,
  },
  {
    provider: 'openai',
    displayName: 'OpenAI',
    models: OPENAI_MODELS,
  },
  {
    provider: 'deepseek',
    displayName: 'DeepSeek',
    models: DEEPSEEK_MODELS,
  },
];

// ─── 工具函数 ─────────────────────────────────────────────────────────────────

/**
 * 按 "provider/model-id" 格式查找模型信息
 */
export function findModelInfo(qualifiedId: string): ModelInfo | undefined {
  const [provider, ...rest] = qualifiedId.split('/');
  const modelId = rest.join('/');

  for (const group of PROVIDER_CATALOG) {
    if (group.provider === provider) {
      return group.models.find((m) => m.id === modelId);
    }
  }
  return undefined;
}

/**
 * 获取 provider 的推荐默认模型
 */
export function getDefaultModelForProvider(provider: string): ModelInfo | undefined {
  const group = PROVIDER_CATALOG.find((g) => g.provider === provider);
  if (!group) return undefined;
  return group.models.find((m) => m.recommended) ?? group.models[0];
}

/**
 * 将 provider + modelId 转为 qualified ID（provider/model-id）
 */
export function toQualifiedId(provider: string, modelId: string): string {
  return `${provider}/${modelId}`;
}

/**
 * 从 qualified ID 中解析出 provider 和 modelId
 */
export function parseQualifiedId(qualifiedId: string): { provider: string; modelId: string } | undefined {
  const slashIdx = qualifiedId.indexOf('/');
  if (slashIdx === -1) return undefined;
  return {
    provider: qualifiedId.slice(0, slashIdx),
    modelId: qualifiedId.slice(slashIdx + 1),
  };
}

/**
 * 成本等级的中文描述
 */
export function costLabel(cost: ModelCost): string {
  switch (cost) {
    case 'low': return '低成本';
    case 'medium': return '中等';
    case 'high': return '较贵';
    case 'very-high': return '最贵';
  }
}

/**
 * 速度等级的中文描述
 */
export function speedLabel(speed: ModelSpeed): string {
  switch (speed) {
    case 'fast': return '快速';
    case 'medium': return '中速';
    case 'slow': return '慢';
  }
}
