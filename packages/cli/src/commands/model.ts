/**
 * model 命令 — 模型选择与切换
 *
 * 在 CLI 交互窗中通过冒号前缀命令管理模型：
 *
 *   :model list               — 列出所有可用模型（按 provider 分组）
 *   :model set <model-id>     — 切换当前会话使用的模型
 *   :model info [model-id]    — 查看模型详情（默认查看当前模型）
 *   :model reset              — 重置为系统默认模型
 *
 * 模型 ID 格式：provider/model-id
 * 例如：anthropic/claude-sonnet-4-20250514 / deepseek/deepseek-chat
 */

import { getModelManager } from '@agentic-os/core';

// ─── 命令处理器 ───────────────────────────────────────────────────────────────

/**
 * 处理 :model 系列命令
 *
 * @param args - `:model` 后面的参数数组
 * @returns 是否继续（总是 true，不退出 REPL）
 */
export async function modelCommand(args: string[]): Promise<boolean> {
  const subCmd = args[0]?.toLowerCase() ?? 'list';

  switch (subCmd) {
    case 'list':
    case 'ls':
      await handleModelList();
      break;

    case 'set':
    case 'use': {
      const modelId = args[1];
      if (!modelId) {
        console.error('❌ 用法：:model set <model-id>');
        console.error('  例如：:model set anthropic/claude-opus-4-20250514');
        break;
      }
      await handleModelSet(modelId);
      break;
    }

    case 'info': {
      const modelId = args[1];
      await handleModelInfo(modelId);
      break;
    }

    case 'reset':
    case 'default':
      await handleModelReset();
      break;

    case 'help':
    default:
      printModelHelp();
      break;
  }

  return true; // 继续 REPL 循环
}

// ─── 子命令实现 ───────────────────────────────────────────────────────────────

/** :model list — 显示所有可用模型 */
async function handleModelList(): Promise<void> {
  const manager = getModelManager();
  const output = manager.formatAvailableModels();
  console.log('');
  console.log(output);
  console.log('');
  console.log(`  当前模型: ${manager.currentModel}`);
  console.log('');
  console.log('  使用 :model set <model-id> 切换模型');
  console.log('  使用 :model info <model-id> 查看详情');
  console.log('');
}

/** :model set <model-id> — 切换当前模型 */
async function handleModelSet(qualifiedId: string): Promise<void> {
  const manager = getModelManager();
  const previous = manager.currentModel;

  // 支持不带 provider 前缀的简写（模糊匹配）
  const resolvedId = resolveModelId(qualifiedId, manager);
  if (!resolvedId) {
    console.error(`❌ 找不到模型: ${qualifiedId}`);
    console.error('   运行 :model list 查看可用模型');
    return;
  }

  const success = manager.setCurrentModel(resolvedId);

  if (success) {
    const info = manager.currentModelInfo;
    console.log('');
    if (resolvedId !== qualifiedId) {
      console.log(`✅ 已切换至 ${resolvedId} (从 "${qualifiedId}" 解析)`);
    } else {
      console.log(`✅ 已切换至 ${resolvedId}`);
    }
    if (info) {
      console.log(`   ${info.description}`);
    }
    console.log(`   (之前: ${previous})`);
    console.log('');
  } else {
    console.error(`❌ 切换失败: ${resolvedId}`);
    console.error('   请检查 API Key 是否已配置，或运行 :model list 查看可用模型');
  }
}

/** :model info [model-id] — 查看模型详情 */
async function handleModelInfo(modelId?: string): Promise<void> {
  const manager = getModelManager();
  const targetId = modelId
    ? resolveModelId(modelId, manager) ?? modelId
    : manager.currentModel;

  const output = manager.formatModelInfo(targetId);
  console.log('');
  console.log(output);
  console.log('');
}

/** :model reset — 重置为系统默认 */
async function handleModelReset(): Promise<void> {
  const manager = getModelManager();
  const previous = manager.currentModel;
  manager.resetToDefault();
  console.log('');
  console.log(`✅ 已重置为系统默认模型: ${manager.currentModel}`);
  console.log(`   (之前: ${previous})`);
  console.log('');
}

/** 帮助文本 */
function printModelHelp(): void {
  console.log('');
  console.log('模型管理命令：');
  console.log('');
  console.log('  :model list                  列出所有可用模型（按 provider 分组）');
  console.log('  :model set <model-id>        切换当前会话的模型');
  console.log('  :model info [model-id]       查看模型详情（默认显示当前模型）');
  console.log('  :model reset                 重置为系统默认模型');
  console.log('');
  console.log('模型 ID 格式：provider/model-id');
  console.log('例如：');
  console.log('  :model set anthropic/claude-opus-4-20250514');
  console.log('  :model set deepseek/deepseek-chat');
  console.log('  :model set claude-sonnet    (模糊匹配，自动补全 provider)');
  console.log('');
}

// ─── 工具函数 ─────────────────────────────────────────────────────────────────

/**
 * 解析模型 ID（支持模糊匹配）
 *
 * 规则：
 * 1. 如果已是 provider/model-id 格式，直接验证
 * 2. 否则，在可用模型中模糊匹配（包含该字符串的第一个模型）
 *
 * @param input - 用户输入的模型 ID（可能是简写）
 * @param manager - ModelManager 实例
 * @returns 完整的 qualified ID，找不到则返回 undefined
 */
function resolveModelId(
  input: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  manager: any,
): string | undefined {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const available: any[] = manager.getAvailableModels();

  // 1. 精确匹配 qualified ID
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const exactMatch = available.find((m: any) => `${m.provider}/${m.id}` === input);
  if (exactMatch) return `${exactMatch.provider}/${exactMatch.id}`;

  // 2. 精确匹配 model.id（不带 provider）
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const idMatch = available.find((m: any) => m.id === input);
  if (idMatch) return `${idMatch.provider}/${idMatch.id}`;

  // 3. 模糊匹配：包含输入字符串
  const fuzzyMatch = available.find(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (m: any) =>
      m.id.includes(input) ||
      m.displayName.toLowerCase().includes(input.toLowerCase()) ||
      `${m.provider}/${m.id}`.includes(input),
  );
  if (fuzzyMatch) return `${fuzzyMatch.provider}/${fuzzyMatch.id}`;

  // 4. 如果输入包含 / 且格式可能是 provider/model，尝试验证 provider 可用
  if (input.includes('/')) {
    const [provider] = input.split('/');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const providerAvailable = manager.getAvailableProviders().some((g: any) => g.provider === provider);
    if (providerAvailable) {
      // provider 有 API Key，允许使用（即使 model 不在目录中）
      return input;
    }
  }

  return undefined;
}

// ─── 命令注册帮助 ─────────────────────────────────────────────────────────────

/**
 * 格式化当前模型显示（用于 REPL 提示符）
 */
export function formatCurrentModelForPrompt(): string {
  try {
    const manager = getModelManager();
    const info = manager.currentModelInfo;
    if (info) {
      return `[${info.displayName}]`;
    }
    // 简化显示 provider/model-id 的最后一段
    const parts = manager.currentModel.split('/');
    return `[${parts[parts.length - 1] ?? manager.currentModel}]`;
  } catch {
    return '';
  }
}
