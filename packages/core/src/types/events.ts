/**
 * 事件类型
 *
 * 编排层事件总线的事件定义。
 * 用于 Agent 间通信、任务状态跟踪、审计日志等。
 */

import type { TaskStatus, TaskResult, ExecutionPlan, TaskAssignment } from './task.js';

/** 事件基础接口 */
export interface BaseEvent {
  /** 事件唯一 ID */
  readonly id: string;

  /** 事件类型 */
  readonly type: string;

  /** 事件时间戳（ms） */
  readonly timestamp: number;

  /** 来源 Agent ID */
  readonly sourceAgentId?: string;
}

/** 任务状态变更事件 */
export interface TaskStatusEvent extends BaseEvent {
  readonly type: 'task:status';

  /** 任务 ID */
  readonly taskId: string;

  /** 新状态 */
  readonly status: TaskStatus;

  /** 旧状态 */
  readonly previousStatus?: TaskStatus;
}

/** Agent 生命周期事件 */
export interface AgentLifecycleEvent extends BaseEvent {
  readonly type: 'agent:created' | 'agent:archived' | 'agent:suspended' | 'agent:activated';

  /** Agent ID */
  readonly agentId: string;
}

/** 模块变更事件 */
export interface ModuleChangeEvent extends BaseEvent {
  readonly type: 'module:created' | 'module:updated' | 'module:deprecated' | 'module:split';

  /** 模块路径 */
  readonly modulePath: string;

  /** 变更描述 */
  readonly changeDescription: string;
}

/** 权限违规事件 */
export interface PermissionViolationEvent extends BaseEvent {
  readonly type: 'permission:violation';

  /** Agent ID */
  readonly agentId: string;

  /** 被拒绝的操作 */
  readonly operation: string;

  /** 目标路径 */
  readonly targetPath: string;

  /** 拒绝原因 */
  readonly reason: string;
}

/** 执行计划创建事件 */
export interface PlanCreatedEvent extends BaseEvent {
  readonly type: 'plan:created';

  /** 创建的执行计划 */
  readonly plan: ExecutionPlan;
}

/** 任务分配事件 */
export interface TaskAssignedEvent extends BaseEvent {
  readonly type: 'task:assigned';

  /** 任务分配信息 */
  readonly assignment: TaskAssignment;
}

/** 任务开始执行事件 */
export interface TaskStartedEvent extends BaseEvent {
  readonly type: 'task:started';

  /** 任务 ID */
  readonly taskId: string;

  /** 执行此任务的 Agent ID */
  readonly agentId: string;
}

/** 任务完成事件 */
export interface TaskCompletedEvent extends BaseEvent {
  readonly type: 'task:completed';

  /** 任务 ID */
  readonly taskId: string;

  /** 执行结果 */
  readonly result: TaskResult;
}

/** 任务失败事件 */
export interface TaskFailedEvent extends BaseEvent {
  readonly type: 'task:failed';

  /** 任务 ID */
  readonly taskId: string;

  /** 错误信息 */
  readonly error: string;
}

/** 执行阶段完成事件 */
export interface StageCompletedEvent extends BaseEvent {
  readonly type: 'stage:completed';

  /** 完成的阶段索引 */
  readonly stageIndex: number;
}

/** 执行计划完成事件 */
export interface PlanCompletedEvent extends BaseEvent {
  readonly type: 'plan:completed';

  /** 执行计划 ID */
  readonly planId: string;

  /** 所有任务的执行结果 */
  readonly results: ReadonlyArray<TaskResult>;
}

/** Agent 招募事件 */
export interface AgentRecruitedEvent extends BaseEvent {
  readonly type: 'agent:recruited';

  /** 新招募的 Agent ID */
  readonly agentId: string;
}

/** 所有事件类型的联合 */
export type SystemEvent =
  | TaskStatusEvent
  | AgentLifecycleEvent
  | ModuleChangeEvent
  | PermissionViolationEvent
  | PlanCreatedEvent
  | TaskAssignedEvent
  | TaskStartedEvent
  | TaskCompletedEvent
  | TaskFailedEvent
  | StageCompletedEvent
  | PlanCompletedEvent
  | AgentRecruitedEvent;

/** 事件监听器 */
export type EventListener<T extends BaseEvent = BaseEvent> = (event: T) => void | Promise<void>;

/** 事件总线接口 */
export interface EventBus {
  /** 发布事件 */
  emit(event: SystemEvent): Promise<void>;

  /** 订阅特定类型的事件，返回取消订阅函数 */
  on<T extends SystemEvent>(type: T['type'], listener: EventListener<T>): () => void;

  /** 取消订阅 */
  off<T extends SystemEvent>(type: T['type'], listener: EventListener<T>): void;
}
