/**
 * Task 定义接口
 *
 * Task 是编排层的执行单元，由秘书拆解用户需求后生成。
 * 每个 Task = Agent（能力上下文）× Module（内容上下文）× 具体任务描述。
 */

/** 任务状态 */
export type TaskStatus =
  | 'pending'    // 已创建，等待被分配
  | 'assigned'   // 已分配给 agent，等待开始执行
  | 'running'    // 正在执行中
  | 'done'       // 执行完成（成功）
  | 'failed'     // 执行失败
  | 'cancelled'; // 已取消

/** 任务优先级 */
export type TaskPriority = 'low' | 'normal' | 'high' | 'critical';

/** 任务定义（秘书拆解用户需求后生成） */
export interface TaskDefinition {
  /** 任务唯一标识 */
  readonly id: string;

  /** 任务描述（清晰、具体、可验收） */
  readonly description: string;

  /** 目标 Agent ID（执行此任务的 agent） */
  readonly agentId: string;

  /** 需要什么能力（用于动态招募 agent） */
  readonly requiredCapability?: string;

  /** 需要哪些模块的知识上下文（模块路径列表） */
  readonly moduleContext: ReadonlyArray<string>;

  /** 目标模块路径（内容上下文，向后兼容单模块场景） */
  readonly modulePath?: string;

  /** 依赖的前置任务 ID 列表（这些任务完成后才能开始） */
  readonly dependencies: ReadonlyArray<string>;

  /** 任务优先级 */
  readonly priority: TaskPriority;

  /** 任务创建时间戳（ms） */
  readonly createdAt: number;

  /**
   * Task 指定的模型（优先级最高）
   * 格式：provider/model-id，如 anthropic/claude-opus-4-20250514
   * 优先级：Task 指定 > Agent 默认 > 系统默认
   */
  readonly model?: string;
}

/** 任务分配（派发给具体 agent 后的记录） */
export interface TaskAssignment {
  /** 任务定义 */
  readonly task: TaskDefinition;

  /** 分配到的 Agent ID */
  readonly agentId: string;

  /** 对应的 session ID（spawn 后填入） */
  sessionId?: string;

  /** 当前任务状态 */
  status: TaskStatus;

  /** 任务执行结果（完成后填入） */
  result?: TaskResult;

  /** 分配时间戳（ms） */
  readonly assignedAt: number;

  /** 完成时间戳（ms，完成后填入） */
  completedAt?: number;
}

/** 任务执行结果 */
export interface TaskResult {
  /** 是否成功 */
  readonly success: boolean;

  /** 执行输出（成功时） */
  readonly output: string;

  /** 产出的文件路径列表 */
  readonly artifacts?: ReadonlyArray<string>;

  /** 错误信息（失败时） */
  readonly error?: string;

  /** 关联的 session ID */
  readonly sessionId?: string;

  /** 完成时间戳（ms） */
  readonly completedAt?: number;

  /** 执行耗时（ms） */
  readonly durationMs?: number;
}

/** 任务执行上下文（注入给 agent 的完整上下文） */
export interface TaskContext {
  /** 任务定义 */
  readonly task: TaskDefinition;

  /** Agent 能力上下文（SOUL + IDENTITY + Skills 的拼接文本） */
  readonly agentContext: string;

  /** 模块内容上下文（知识三件套的拼接文本） */
  readonly moduleContext?: string;

  /** 父任务 ID（如有） */
  readonly parentTaskId?: string;
}

/** 执行计划（多个任务的编排） */
export interface ExecutionPlan {
  /** 计划唯一标识 */
  readonly id: string;

  /** 所有任务定义 */
  readonly tasks: ReadonlyArray<TaskDefinition>;

  /** 按依赖关系分组的执行阶段（同一阶段内的任务可并行） */
  readonly stages: ReadonlyArray<TaskStage>;

  /** 计划创建时间戳（ms） */
  readonly createdAt: number;
}

/** 执行阶段（同一阶段内的任务可并行执行） */
export interface TaskStage {
  /** 阶段索引（从 0 开始） */
  readonly stageIndex: number;

  /** 此阶段包含的任务 ID 列表 */
  readonly taskIds: ReadonlyArray<string>;
}
