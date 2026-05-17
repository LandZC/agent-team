/**
 * Agent 实例工厂
 *
 * 基于 AgentDefinition 创建 Pi Agent 实例。
 * 负责将能力上下文注入到 Pi Agent 的配置中。
 *
 * 直接使用 @earendil-works/pi-agent-core 和 @earendil-works/pi-ai。
 * API key 从环境变量读取,优先级:
 *   DEEPSEEK_API_KEY > CLAW_DEEPSEEK_API_KEY(自动映射)
 *   ANTHROPIC_API_KEY(如果使用 anthropic provider)
 *   OPENAI_API_KEY(如果使用 openai provider)
 */

import { Agent } from '@earendil-works/pi-agent-core';
import type { BeforeToolCallContext, BeforeToolCallResult } from '@earendil-works/pi-agent-core';
import { createCodingTools, createReadOnlyTools } from '@earendil-works/pi-coding-agent';
import { registerBuiltInApiProviders } from '@earendil-works/pi-ai';
import { resolveModel } from '../utils/model-resolver.js';
import { getModelManager, parseQualifiedId } from '../utils/model-manager.js';
import type { AgentDefinition, AgentRole } from '../types/agent.js';
import { PromptBuilder } from './prompt-builder.js';
import { PermissionGuard, DEFAULT_PERMISSION_MATRIX } from './permission-guard.js';
import type { ModuleKnowledge } from '../types/module.js';
import type { TaskResult } from '../types/task.js';
import { createLogger } from '../utils/logger.js';

// ─── 初始化 Pi AI providers ───────────────────────────────────────────────────

// 注册内置 API providers(anthropic、openai-completions、deepseek 等)
registerBuiltInApiProviders();

// 自动映射 CLAW_DEEPSEEK_API_KEY → DEEPSEEK_API_KEY
if (!process.env['DEEPSEEK_API_KEY'] && process.env['CLAW_DEEPSEEK_API_KEY']) {
  process.env['DEEPSEEK_API_KEY'] = process.env['CLAW_DEEPSEEK_API_KEY'];
}

// ─── Pi SDK 类型声明 ──────────────────────────────────────────────────────────



// ─── 公共类型 ─────────────────────────────────────────────────────────────────

/**
 * Agent 实例(Pi Agent 的运行时包装,包含 Pi 句柄)
 *
 * 这是 agent-factory 导出的运行时接口,包含销毁方法。
 * 与 types/agent.ts 中的 AgentInstance(协议/序列化用)不同。
 */
export interface AgentInstance {
  /** Agent 定义 */
  readonly definition: AgentDefinition;

  /** 关联的 session ID */
  readonly sessionId: string;

  /** 底层 Pi Agent 句柄 */
  readonly piAgent: InstanceType<typeof Agent>;

  /** 等待 agent 执行完成 */
  waitForIdle(): Promise<void>;

  /** 销毁实例,中止执行并释放资源 */
  destroy(): Promise<void>;
}

/** Agent 工厂配置 */
export interface AgentFactoryConfig {
  /** 默认 LLM 模型 */
  readonly defaultModel: string;

  /** 默认 LLM 提供商 */
  readonly defaultProvider: string;

  /** 项目根目录(可选,用于权限上下文) */
  readonly projectPath?: string;

  /** workspace 根目录(可选) */
  readonly workspacePath?: string;

  /** 工作目录(工具执行的 cwd) */
  readonly workingDirectory?: string;

  /** 是否启用权限守卫（默认 true） */
  readonly enablePermissionGuard?: boolean;
}

/** Agent 工具描述(用于权限层日志,不与 Pi SDK 的 AgentTool 泛型冲突) */
export interface AgentToolDescriptor {
  /** 工具名称(对应 Pi 工具系统中的 tool name) */
  readonly name: string;

  /** 工具描述 */
  readonly description?: string;
}

// ─── 各角色允许的工具集 ───────────────────────────────────────────────────────

/**
 * 按角色返回 Pi 内置工具集(基于权限矩阵)
 *
 * 权限矩阵:
 *   secretary  → 全部工具(read + write + edit + bash)
 *   architect  → 只读工具
 *   hr         → 只读工具
 *   auditor    → 只读工具
 *   worker     → 全部工具(read + write + edit + bash)
 */
function buildToolSetForRole(role: AgentRole, cwd?: string): any[] {
  const workDir = cwd || process.cwd();
  switch (role) {
    case 'secretary':
    case 'worker':
    case 'programmer':
      return createCodingTools(workDir); // read + write + edit + bash
    case 'architect':
    case 'hr':
    case 'auditor':
    default:
      return createReadOnlyTools(workDir); // read only
  }
}

// ─── AgentFactory ─────────────────────────────────────────────────────────────

/**
 * Agent 实例工厂
 *
 * 职责:
 * - 根据 AgentDefinition 创建 Pi Agent 实例
 * - 注入能力上下文(SOUL + IDENTITY + Skills)
 * - 注入内容上下文(Module 知识三件套)
 * - 构建角色对应的工具集
 * - 收集执行输出,返回 TaskResult
 * - 通过 PermissionGuard 强制执行权限矩阵
 */
export class AgentFactory {
  private readonly config: AgentFactoryConfig;
  private readonly logger = createLogger('AgentFactory');
  private readonly promptBuilder = new PromptBuilder();
  private readonly permissionGuard: PermissionGuard;

  constructor(config: AgentFactoryConfig) {
    this.config = config;
    // 初始化权限守卫
    const workspacePath = config.workspacePath ?? process.cwd();
    const projectPath = config.projectPath ?? process.cwd();
    this.permissionGuard = new PermissionGuard(workspacePath, projectPath, DEFAULT_PERMISSION_MATRIX);
    this.validateApiKey();
  }

  /**
   * 验证 API key 是否已配置
   */
  private validateApiKey(): void {
    const provider = this.config.defaultProvider;
    const keyMap: Record<string, string[]> = {
      deepseek: ['DEEPSEEK_API_KEY', 'CLAW_DEEPSEEK_API_KEY'],
      anthropic: ['ANTHROPIC_API_KEY', 'ANTHROPIC_OAUTH_TOKEN'],
      openai: ['OPENAI_API_KEY'],
    };

    const envVars = keyMap[provider];
    if (envVars) {
      const hasKey = envVars.some((v) => !!process.env[v]);
      if (!hasKey) {
        this.logger.warn(
          `No API key found for provider "${provider}". ` +
            `Expected one of: ${envVars.join(', ')}`,
        );
      }
    }
  }

  /**
   * 创建一个 subagent 会话句柄
   *
   * @param definition - Agent 能力定义
   * @param moduleKnowledge - 模块知识三件套(内容上下文),null 表示无内容上下文
   * @param task - 具体任务描述
   */
  async createSubagent(
    definition: AgentDefinition,
    moduleKnowledge: ModuleKnowledge | null,
    task: string,
  ): Promise<AgentInstance> {
    const systemPrompt = this.buildSystemPrompt(definition, moduleKnowledge);
    const sessionId = `${definition.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    this.logger.info(
      `Creating subagent: id=${definition.id}, role=${definition.role}, ` +
        `provider=${this.config.defaultProvider}, model=${this.config.defaultModel}, ` +
        `sessionId=${sessionId}`,
    );

    // 获取 Pi 模型定义
    const model = resolveModel(this.config.defaultProvider, this.config.defaultModel);
    if (!model) {
      throw new Error(
        `Model not found: ${this.config.defaultProvider}/${this.config.defaultModel}. ` +
          `Use getProviders() and getModels(provider) to list available models.`,
      );
    }

    // 构建角色对应的工具集
    const tools = this.buildToolSet(definition.role);
    this.logger.info(`Tools for ${definition.id}: [${tools.map((t: any) => t.name).join(', ')}]`);

    // 创建 Pi Agent 实例
    const piAgent = new Agent({
      initialState: {
        systemPrompt,
        model,
        thinkingLevel: 'off',
        tools,
        messages: [],
      },
    });

    // 设置 beforeToolCall 钩子(权限控制)
    piAgent.beforeToolCall = async (context: BeforeToolCallContext): Promise<BeforeToolCallResult | undefined> => {
      return this.defaultToolCallGuard(definition.role, definition.id, context);
    };

    this.logger.info(`Pi Agent created for ${definition.id}, sending task prompt`);

    // 发送初始任务消息,启动 agent loop
    await piAgent.prompt(task);

    const instance: AgentInstance = {
      definition,
      sessionId,
      piAgent,
      async waitForIdle() {
        await piAgent.waitForIdle();
      },
      async destroy() {
        piAgent.abort();
      },
    };

    return instance;
  }

  /**
   * 从 Pi Agent 状态的 messages 中提取所有 assistant 文本内容。
   *
   * 用于在 text_delta 流式收集失败或为空时的兜底提取。
   * AssistantMessage 的 content 是 (TextContent | ThinkingContent | ToolCall)[],
   * 只提取 type==='text' 的部分。
   */
  private extractTextFromMessages(piAgent: InstanceType<typeof Agent>): string {
    const parts: string[] = [];
    for (const msg of piAgent.state.messages) {
      if ((msg as any).role !== 'assistant') continue;
      const content = (msg as any).content;
      if (!Array.isArray(content)) continue;
      for (const block of content) {
        if ((block as any).type === 'text' && typeof (block as any).text === 'string') {
          parts.push((block as any).text);
        }
      }
    }
    return parts.join('\n\n').trim();
  }

  /**
   * 运行一个 subagent 并等待完成，返回 TaskResult。
   *
   * 高层封装，适合一次性“fire and collect”任务场景。
   * 订阅事件流，收集完整文本输出；若流式收集为空，则从最终 messages 提取。
   *
   * @param definition - Agent 能力定义
   * @param moduleKnowledge - 模块知识三件套（内容上下文），null 表示无内容上下文
   * @param task - 具体任务描述
   * @param modelOverride - 可选：Task 指定的模型（qualified ID: provider/model-id），优先级最高
   */
  async runSubagent(
    definition: AgentDefinition,
    moduleKnowledge: ModuleKnowledge | null,
    task: string,
    modelOverride?: string,
  ): Promise<TaskResult> {
    const startedAt = Date.now();
    let instance: AgentInstance | null = null;

    try {
      const systemPrompt = this.buildSystemPrompt(definition, moduleKnowledge);
      const sessionId = `${definition.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      // 解析最终要使用的模型（优先级：Task 指定 > ModelManager 当前 > 系统默认）
      let resolvedProvider = this.config.defaultProvider;
      let resolvedModelId = this.config.defaultModel;

      if (modelOverride) {
        // Task 指定了模型（最高优先级）
        const parsed = parseQualifiedId(modelOverride);
        if (parsed) {
          resolvedProvider = parsed.provider;
          resolvedModelId = parsed.modelId;
          this.logger.info(`Using task-level model override: ${modelOverride}`);
        }
      } else {
        // 使用 ModelManager 当前模型（包含会话内手动切换的状态）
        try {
          const manager = getModelManager();
          const parsed = parseQualifiedId(manager.currentModel);
          if (parsed) {
            resolvedProvider = parsed.provider;
            resolvedModelId = parsed.modelId;
          }
        } catch {
          // ModelManager 未初始化，使用 config 默认值
        }
      }

      this.logger.info(
        `Running subagent: id=${definition.id}, role=${definition.role}, ` +
          `provider=${resolvedProvider}, model=${resolvedModelId}`,
      );

      // 获取 Pi 模型定义
      const model = resolveModel(resolvedProvider, resolvedModelId);
      if (!model) {
        throw new Error(
          `Model not found: ${resolvedProvider}/${resolvedModelId}. ` +
            `Available providers: deepseek, anthropic, openai, etc.`,
        );
      }

      // 构建角色对应的工具集
      const tools = this.buildToolSet(definition.role);
      this.logger.info(`Tools for ${definition.id}: [${tools.map((t: any) => t.name).join(', ')}]`);

      // 创建 Pi Agent 实例
      const piAgent = new Agent({
        initialState: {
          systemPrompt,
          model,
          thinkingLevel: 'off',
          tools,
          messages: [],
        },
      });

      // 设置 beforeToolCall 钩子(权限控制) — 使用 PermissionGuard 强制执行权限矩阵
      const enableGuard = this.config.enablePermissionGuard !== false;
      piAgent.beforeToolCall = async (context: BeforeToolCallContext): Promise<BeforeToolCallResult | undefined> => {
        if (enableGuard) {
          // 先用 PermissionGuard 检查（权限矩阵）
          const guardFn = this.permissionGuard.createGuard(definition.role as any, definition.id);
          const guardResult = await guardFn({ toolCall: context.toolCall, args: context.args as Record<string, unknown> });
          if (guardResult && guardResult.block) {
            this.logger.warn(`[PermissionGuard] BLOCKED: ${definition.id}(${definition.role}) → ${context.toolCall.name}: ${guardResult.reason}`);
            return { block: true, reason: guardResult.reason };
          }
        }
        // 再用默认守卫（auditor 角色限制等）
        return this.defaultToolCallGuard(definition.role, definition.id, context);
      };

      // 订阅事件,收集输出文本
      // 通过 text_delta 流式收集(主路径)
      // 通过 agent_end 从最终 messages 提取文本(兜底路径)
      let outputText = '';
      const errors: string[] = [];
      let finalMessages: any[] = [];

      piAgent.subscribe((event) => {
        if (
          event.type === 'message_update' &&
          event.assistantMessageEvent?.type === 'text_delta'
        ) {
          // text_delta 直接带 delta 字段(AssistantMessageEvent 的结构)
          const ame = event.assistantMessageEvent as any;
          if (typeof ame.delta === 'string' && ame.delta) {
            outputText += ame.delta;
          }
        } else if (event.type === 'agent_end') {
          // 保存最终 messages,供兜底提取使用
          finalMessages = (event as any).messages ?? [];
        } else if (event.type === 'message_end') {
          // 每条消息结束时也可尝试从 message.content 提取(兜底)
          const msg = (event as any).message;
          if (msg?.role === 'assistant' && outputText.length === 0) {
            if (Array.isArray(msg.content)) {
              for (const block of msg.content) {
                if (block?.type === 'text' && typeof block.text === 'string') {
                  outputText += block.text;
                }
              }
            }
          }
        }
      });

      // 发送任务 prompt
      await piAgent.prompt(task);

      // 创建 instance 供 finally 销毁
      instance = {
        definition,
        sessionId,
        piAgent,
        async waitForIdle() { await piAgent.waitForIdle(); },
        async destroy() { piAgent.abort(); },
      };

      // 等待执行完成
      await piAgent.waitForIdle();

      // 兜底:若流式事件未能收集到任何文本,从最终 messages 或 piAgent.state.messages 中提取
      if (outputText.length === 0) {
        this.logger.warn(
          `Subagent ${definition.id}: streaming text_delta collected 0 chars, ` +
            `falling back to messages extraction`,
        );
        // 优先从 agent_end 的 messages 提取
        if (finalMessages.length > 0) {
          for (const msg of finalMessages) {
            if (msg?.role === 'assistant' && Array.isArray(msg.content)) {
              for (const block of msg.content) {
                if (block?.type === 'text' && typeof block.text === 'string' && block.text) {
                  outputText += (outputText ? '\n\n' : '') + block.text;
                }
              }
            }
          }
        }
        // 如果仍为空,从 piAgent.state.messages 提取
        if (outputText.length === 0) {
          outputText = this.extractTextFromMessages(piAgent);
        }
        if (outputText.length > 0) {
          this.logger.info(
            `Subagent ${definition.id}: fallback extraction succeeded, ` +
              `output length=${outputText.length}`,
          );
        } else {
          this.logger.warn(`Subagent ${definition.id}: output is empty after all extraction attempts`);
        }
      }

      const durationMs = Date.now() - startedAt;

      if (errors.length > 0) {
        // 有错误事件,但可能也有部分输出
        this.logger.warn(
          `Subagent ${definition.id} finished with errors (${errors.length}), ` +
            `output length=${outputText.length}`,
        );
        return {
          success: outputText.length > 0,
          output: outputText,
          error: errors.join('; '),
          sessionId,
          completedAt: Date.now(),
          durationMs,
        };
      }

      this.logger.info(
        `Subagent ${definition.id} completed in ${durationMs}ms, ` +
          `output length=${outputText.length} (session=${sessionId})`,
      );

      return {
        success: true,
        output: outputText,
        sessionId,
        completedAt: Date.now(),
        durationMs,
      };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.logger.error(`Subagent ${definition.id} failed: ${error}`);
      return {
        success: false,
        output: '',
        error,
        sessionId: instance?.sessionId,
        completedAt: Date.now(),
        durationMs: Date.now() - startedAt,
      };
    } finally {
      await instance?.destroy();
    }
  }

  /**
   * 默认工具调用守卫(权限控制)
   *
   * 在 PermissionGuard 之后运行的补充检查。
   * PermissionGuard 已处理路径级别的权限；这里处理工具级别的额外约束。
   */
  private async defaultToolCallGuard(
    role: AgentRole,
    agentId: string,
    context: BeforeToolCallContext,
  ): Promise<BeforeToolCallResult | undefined> {
    const toolName = context.toolCall.name;
    this.logger.debug(`beforeToolCall: role=${role}, agentId=${agentId}, tool=${toolName}`);

    // auditor 角色不允许任何执行类工具（PermissionGuard 不处理 bash/run_command 的无路径情况）
    if (role === 'auditor') {
      const execTools = ['bash', 'run_command', 'execute', 'shell'];
      if (execTools.includes(toolName.toLowerCase())) {
        return { block: true, reason: `Auditor role cannot execute shell commands: ${toolName}` };
      }
    }

    // architect 角色不允许 bash 执行（只读权限）
    if (role === 'architect') {
      const execTools = ['bash', 'run_command', 'execute', 'shell'];
      if (execTools.includes(toolName.toLowerCase())) {
        return { block: true, reason: `Architect role cannot execute shell commands: ${toolName}` };
      }
    }

    // hr 角色不允许 bash 执行（工作区读写，但不能执行代码）
    if (role === 'hr') {
      const execTools = ['bash', 'run_command', 'execute', 'shell'];
      if (execTools.includes(toolName.toLowerCase())) {
        return { block: true, reason: `HR role cannot execute shell commands: ${toolName}` };
      }
    }

    return undefined; // 允许
  }

  /**
   * 构建 Agent 的 system prompt
   *
   * 委托给 PromptBuilder,保留此方法供外部和测试使用。
   *
   * 结构(由 PromptBuilder 定义):
   * 1. 能力上下文(SOUL + IDENTITY + Skills)
   * 2. 通用工作原则(工作步骤 + 工具规范 + 输出要求)
   * 3. 内容上下文(Module 知识三件套,可选)
   */
  buildSystemPrompt(
    definition: AgentDefinition,
    moduleKnowledge: ModuleKnowledge | null,
  ): string {
    return this.promptBuilder.buildSystemPrompt(definition, moduleKnowledge);
  }

  /**
   * 构建基于角色权限过滤后的工具集
   *
   * @param role - Agent 角色
   * @returns 该角色允许使用的工具列表
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  buildToolSet(role: AgentRole, cwd?: string): any[] {
    return buildToolSetForRole(role, cwd || this.config.workingDirectory);
  }

  /**
   * 创建一个适配 Pi beforeToolCall 签名的守卫包装器
   *
   * @param role - Agent 角色(用于日志)
   * @param agentId - Agent ID(用于日志)
   * @param guard - 实际的权限检查函数
   */
  createToolCallGuard(
    role: AgentRole,
    agentId: string,
    guard: (context: {
      toolCall: { name: string };
      args: Record<string, unknown>;
    }) => Promise<{ block?: boolean; reason?: string } | void>,
  ) {
    return async (context: {
      toolCall: { name: string };
      args: Record<string, unknown>;
    }): Promise<{ block?: boolean; reason?: string } | void> => {
      this.logger.debug(
        `beforeToolCall: role=${role}, agentId=${agentId}, tool=${context.toolCall.name}`,
      );
      return guard(context);
    };
  }
}
