/**
 * Agent 实例工厂
 *
 * 基于 AgentDefinition 创建 Pi Agent 实例。
 * 负责将能力上下文注入到 Pi Agent 的配置中。
 *
 * 直接使用 @earendil-works/pi-agent-core 和 @earendil-works/pi-ai。
 * API key 从环境变量读取，优先级：
 *   DEEPSEEK_API_KEY > CLAW_DEEPSEEK_API_KEY（自动映射）
 *   ANTHROPIC_API_KEY（如果使用 anthropic provider）
 *   OPENAI_API_KEY（如果使用 openai provider）
 */

import { Agent } from '@earendil-works/pi-agent-core';
import type { BeforeToolCallContext, BeforeToolCallResult } from '@earendil-works/pi-agent-core';
import { createCodingTools, createReadOnlyTools } from '@earendil-works/pi-coding-agent';
import { getModel, registerBuiltInApiProviders } from '@earendil-works/pi-ai';
import type { Model } from '@earendil-works/pi-ai';

/**
 * 安全获取 Pi 模型定义（绕过强类型约束）
 *
 * getModel 的第二参数需要是具体 provider 对应的模型 ID，
 * 但我们在运行时才知道 provider 和 model，所以通过这个辅助函数绕过类型派发。
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function resolveModel(provider: string, modelId: string): Model<any> | undefined {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (getModel as any)(provider, modelId) as Model<any> | undefined;
}
import type { AgentDefinition, AgentRole, SkillDefinition } from '../types/agent.js';
import type { ModuleKnowledge } from '../types/module.js';
import type { TaskResult } from '../types/task.js';
import { createLogger } from '../utils/logger.js';

// ─── 初始化 Pi AI providers ───────────────────────────────────────────────────

// 注册内置 API providers（anthropic、openai-completions、deepseek 等）
registerBuiltInApiProviders();

// 自动映射 CLAW_DEEPSEEK_API_KEY → DEEPSEEK_API_KEY
if (!process.env['DEEPSEEK_API_KEY'] && process.env['CLAW_DEEPSEEK_API_KEY']) {
  process.env['DEEPSEEK_API_KEY'] = process.env['CLAW_DEEPSEEK_API_KEY'];
}

// ─── Pi SDK 类型声明 ──────────────────────────────────────────────────────────



// ─── 公共类型 ─────────────────────────────────────────────────────────────────

/**
 * Agent 实例（Pi Agent 的运行时包装，包含 Pi 句柄）
 *
 * 这是 agent-factory 导出的运行时接口，包含销毁方法。
 * 与 types/agent.ts 中的 AgentInstance（协议/序列化用）不同。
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

  /** 销毁实例，中止执行并释放资源 */
  destroy(): Promise<void>;
}

/** Agent 工厂配置 */
export interface AgentFactoryConfig {
  /** 默认 LLM 模型 */
  readonly defaultModel: string;

  /** 默认 LLM 提供商 */
  readonly defaultProvider: string;

  /** 项目根目录（可选，用于权限上下文） */
  readonly projectPath?: string;

  /** workspace 根目录（可选） */
  readonly workspacePath?: string;

  /** 工作目录（工具执行的 cwd） */
  readonly workingDirectory?: string;
}

/** Agent 工具描述（用于权限层日志，不与 Pi SDK 的 AgentTool 泛型冲突） */
export interface AgentToolDescriptor {
  /** 工具名称（对应 Pi 工具系统中的 tool name） */
  readonly name: string;

  /** 工具描述 */
  readonly description?: string;
}

// ─── 各角色允许的工具集 ───────────────────────────────────────────────────────

/**
 * 按角色返回 Pi 内置工具集（基于权限矩阵）
 *
 * 权限矩阵：
 *   secretary  → 全部工具（read + write + edit + bash）
 *   architect  → 只读工具
 *   hr         → 只读工具
 *   auditor    → 只读工具
 *   worker     → 全部工具（read + write + edit + bash）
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
 * 职责：
 * - 根据 AgentDefinition 创建 Pi Agent 实例
 * - 注入能力上下文（SOUL + IDENTITY + Skills）
 * - 注入内容上下文（Module 知识三件套）
 * - 构建角色对应的工具集
 * - 收集执行输出，返回 TaskResult
 */
export class AgentFactory {
  private readonly config: AgentFactoryConfig;
  private readonly logger = createLogger('AgentFactory');

  constructor(config: AgentFactoryConfig) {
    this.config = config;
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
   * @param moduleKnowledge - 模块知识三件套（内容上下文），null 表示无内容上下文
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

    // 设置 beforeToolCall 钩子（权限控制）
    piAgent.beforeToolCall = async (context: BeforeToolCallContext): Promise<BeforeToolCallResult | undefined> => {
      return this.defaultToolCallGuard(definition.role, definition.id, context);
    };

    this.logger.info(`Pi Agent created for ${definition.id}, sending task prompt`);

    // 发送初始任务消息，启动 agent loop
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
   * 运行一个 subagent 并等待完成，返回 TaskResult。
   *
   * 高层封装，适合一次性"fire and collect"任务场景。
   * 订阅事件流，收集完整文本输出。
   */
  async runSubagent(
    definition: AgentDefinition,
    moduleKnowledge: ModuleKnowledge | null,
    task: string,
  ): Promise<TaskResult> {
    const startedAt = Date.now();
    let instance: AgentInstance | null = null;

    try {
      const systemPrompt = this.buildSystemPrompt(definition, moduleKnowledge);
      const sessionId = `${definition.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      this.logger.info(
        `Running subagent: id=${definition.id}, role=${definition.role}, ` +
          `provider=${this.config.defaultProvider}, model=${this.config.defaultModel}`,
      );

      // 获取 Pi 模型定义
      const model = resolveModel(this.config.defaultProvider, this.config.defaultModel);
      if (!model) {
        throw new Error(
          `Model not found: ${this.config.defaultProvider}/${this.config.defaultModel}. ` +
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

      // 设置 beforeToolCall 钩子（权限控制）
      piAgent.beforeToolCall = async (context: BeforeToolCallContext): Promise<BeforeToolCallResult | undefined> => {
        return this.defaultToolCallGuard(definition.role, definition.id, context);
      };

      // 订阅事件，收集输出文本
      let outputText = '';
      const errors: string[] = [];

      piAgent.subscribe((event) => {
        if (
          event.type === 'message_update' &&
          event.assistantMessageEvent?.type === 'text_delta'
        ) {
          const delta = (event.assistantMessageEvent as { type: string; delta?: string }).delta;
          if (delta) outputText += delta;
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

      const durationMs = Date.now() - startedAt;

      if (errors.length > 0) {
        // 有错误事件，但可能也有部分输出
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
   * 默认工具调用守卫（权限控制）
   *
   * 基于角色的简单权限检查，防止越权操作。
   */
  private async defaultToolCallGuard(
    role: AgentRole,
    agentId: string,
    context: BeforeToolCallContext,
  ): Promise<BeforeToolCallResult | undefined> {
    const toolName = context.toolCall.name;
    this.logger.debug(`beforeToolCall: role=${role}, agentId=${agentId}, tool=${toolName}`);

    // auditor 角色不允许任何写操作
    if (role === 'auditor') {
      const writingTools = ['write_file', 'edit_file', 'delete_file', 'create_directory', 'bash', 'run_command'];
      if (writingTools.includes(toolName)) {
        return { block: true, reason: `Auditor role cannot use tool: ${toolName}` };
      }
    }

    // 所有角色不允许访问 .aiworkspace 目录（只有 architect 有权限，但通过其他机制控制）
    const args = context.args as Record<string, unknown>;
    const pathArg = (args['path'] as string | undefined) ?? (args['file'] as string | undefined);
    if (pathArg && pathArg.includes('.aiworkspace') && role !== 'architect') {
      return { block: true, reason: `Role ${role} cannot access .aiworkspace directory` };
    }

    return undefined; // 允许
  }

  /**
   * 构建 Agent 的 system prompt
   *
   * 结构：
   * 1. 能力上下文（SOUL + IDENTITY + Skills）
   * 2. 内容上下文（Module 知识三件套，可选）
   */
  buildSystemPrompt(
    definition: AgentDefinition,
    moduleKnowledge: ModuleKnowledge | null,
  ): string {
    const sections: string[] = [];

    // ── 能力上下文 ──────────────────────────────────────────
    sections.push('# 能力上下文\n');
    sections.push(`## SOUL\n\n${definition.soul}`);
    sections.push(`## IDENTITY\n\n${definition.identity}`);

    if (definition.skills.length > 0) {
      const skillsText = definition.skills
        .map((s: SkillDefinition) => `### ${s.name}\n\n${s.description}\n\n${s.content}`)
        .join('\n\n---\n\n');
      sections.push(`## Skills\n\n${skillsText}`);
    }

    // ── 内容上下文 ──────────────────────────────────────────
    if (moduleKnowledge !== null) {
      sections.push('\n---\n\n# 内容上下文\n');

      sections.push(
        `## 模块元数据\n\n` +
          `- **名称**: ${moduleKnowledge.metadata.name}\n` +
          `- **描述**: ${moduleKnowledge.metadata.description ?? '（无）'}\n` +
          `- **关键词**: ${moduleKnowledge.metadata.keywords?.join(', ') ?? '（无）'}\n` +
          `- **依赖**: ${moduleKnowledge.metadata.dependencies?.join(', ') ?? '（无）'}`,
      );

      sections.push(`## 模块架构\n\n${moduleKnowledge.architecture}`);
      sections.push(`## 模块接口契约\n\n${moduleKnowledge.contract}`);

      if (moduleKnowledge.changelogs.length > 0) {
        sections.push(`## Changelogs\n\n${moduleKnowledge.changelogs.join('\n\n---\n\n')}`);
      }

      if (moduleKnowledge.workflows.length > 0) {
        const workflowsText = moduleKnowledge.workflows
          .map((w) => `### Workflow: ${w.name}\n\n${w.content}`)
          .join('\n\n---\n\n');
        sections.push(`## Workflows\n\n${workflowsText}`);
      }
    }

    return sections.join('\n\n');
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
   * @param role - Agent 角色（用于日志）
   * @param agentId - Agent ID（用于日志）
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
