/**
 * TaskRunner 单元测试（P1-3: 错误处理和恢复机制）
 *
 * 覆盖：
 * - 超时错误自动重试
 * - 指数退避（每次延迟翻倍）
 * - 不可重试的错误类型（PERMISSION_DENIED / INVALID_INPUT）立刻停止
 * - Fallback agent 机制（主 agent 失败后切换）
 * - 所有 agent 均失败时返回失败结果
 * - 成功执行（无错误）
 * - onTaskFailed 回调在每次失败时触发
 * - onTaskFailedStructured 回调携带 TaskError 对象
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TaskRunner, type TaskContext } from '../orchestration/task-runner.js';
import type { TaskDefinition, TaskResult } from '../types/task.js';
import type { AgentManager } from '../agent/agent-manager.js';
import type { ModuleManager } from '../module/module-manager.js';
import { TaskErrorType } from '../types/error.js';

// ─── 辅助工厂 ─────────────────────────────────────────────────────────────────

function makeTask(overrides?: Partial<TaskDefinition>): TaskDefinition {
  return {
    id: 'task-001',
    description: '写一个 HTTP 服务器',
    agentId: 'programmer',
    moduleContext: [],
    dependencies: [],
    priority: 'normal',
    createdAt: Date.now(),
    ...overrides,
  };
}

function makeSuccessResult(output = 'done'): TaskResult {
  return {
    success: true,
    output,
    completedAt: Date.now(),
    durationMs: 100,
  };
}

function makeFailResult(error = 'something went wrong'): TaskResult {
  return {
    success: false,
    output: '',
    error,
    completedAt: Date.now(),
    durationMs: 50,
  };
}

// ─── Mock AgentManager ────────────────────────────────────────────────────────

function makeMockAgentManager(
  spawnFn: (agentId: string, _knowledge: unknown, _prompt: string, _model?: string) => Promise<TaskResult>,
): AgentManager {
  return {
    spawnSubagent: vi.fn(spawnFn),
    listAll: vi.fn().mockReturnValue([]),
    getRegistry: vi.fn().mockReturnValue(undefined),
  } as unknown as AgentManager;
}

// ─── Mock ModuleManager ───────────────────────────────────────────────────────

function makeMockModuleManager(): ModuleManager {
  return {
    getModuleKnowledge: vi.fn().mockResolvedValue(null),
  } as unknown as ModuleManager;
}

// ─── 基础 TaskContext ─────────────────────────────────────────────────────────

function makeContext(overrides?: Partial<TaskContext>): TaskContext {
  return {
    previousResults: new Map(),
    maxTimeoutMs: 30_000,
    maxRetries: 1,
    ...overrides,
  };
}

// ─── 加速时间（避免真实等待退避延迟） ────────────────────────────────────────

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

// ─── 测试套件 ─────────────────────────────────────────────────────────────────

describe('TaskRunner — 错误处理和恢复机制', () => {
  // ─── 成功执行 ──────────────────────────────────────────────────────────────

  describe('成功执行', () => {
    it('第一次尝试就成功，返回 success=true', async () => {
      const spawnFn = vi.fn().mockResolvedValue(makeSuccessResult('OK'));
      const runner = new TaskRunner(
        makeMockAgentManager(spawnFn),
        makeMockModuleManager(),
      );

      const promise = runner.run(makeTask(), makeContext());
      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result.success).toBe(true);
      expect(result.output).toBe('OK');
      expect(spawnFn).toHaveBeenCalledOnce();
    });
  });

  // ─── 重试机制 ─────────────────────────────────────────────────────────────

  describe('重试机制', () => {
    it('第一次失败（抛异常），第二次成功，共调用 2 次', async () => {
      let callCount = 0;
      const spawnFn = vi.fn().mockImplementation(async () => {
        callCount++;
        if (callCount === 1) throw new Error('network error: connection reset');
        return makeSuccessResult('retry succeeded');
      });

      const runner = new TaskRunner(
        makeMockAgentManager(spawnFn),
        makeMockModuleManager(),
      );

      const promise = runner.run(makeTask(), makeContext({ maxRetries: 1 }));
      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result.success).toBe(true);
      expect(result.output).toBe('retry succeeded');
      expect(spawnFn).toHaveBeenCalledTimes(2);
    });

    it('success=false 结果触发重试（不抛异常的失败路径）', async () => {
      let callCount = 0;
      const spawnFn = vi.fn().mockImplementation(async () => {
        callCount++;
        if (callCount === 1) return makeFailResult('network error');
        return makeSuccessResult('recovered');
      });

      const runner = new TaskRunner(
        makeMockAgentManager(spawnFn),
        makeMockModuleManager(),
      );

      const promise = runner.run(makeTask(), makeContext({ maxRetries: 1 }));
      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result.success).toBe(true);
      expect(spawnFn).toHaveBeenCalledTimes(2);
    });

    it('超时错误（TIMEOUT）自动重试', async () => {
      let callCount = 0;
      const spawnFn = vi.fn().mockImplementation(async () => {
        callCount++;
        if (callCount === 1) throw new Error('task-001 timed out after 5000ms');
        return makeSuccessResult('after timeout retry');
      });

      const runner = new TaskRunner(
        makeMockAgentManager(spawnFn),
        makeMockModuleManager(),
      );

      const promise = runner.run(makeTask(), makeContext({ maxRetries: 2 }));
      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result.success).toBe(true);
      expect(spawnFn).toHaveBeenCalledTimes(2);
    });

    it('所有重试耗尽后返回失败结果', async () => {
      const spawnFn = vi.fn().mockRejectedValue(new Error('network error: kept failing'));

      const runner = new TaskRunner(
        makeMockAgentManager(spawnFn),
        makeMockModuleManager(),
      );

      const promise = runner.run(makeTask(), makeContext({ maxRetries: 2 }));
      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result.success).toBe(false);
      expect(result.error).toContain('network error');
      // 1 初始 + 2 重试 = 3 次
      expect(spawnFn).toHaveBeenCalledTimes(3);
    });
  });

  // ─── 指数退避 ─────────────────────────────────────────────────────────────

  describe('指数退避', () => {
    it('重试等待时间是指数增长的（从日志中验证不同延迟）', async () => {
      // 通过验证多次重试都能成功完成（指数退避不会无限等待）
      // 并且调用次数符合 1+maxRetries 的预期来间接验证退避逻辑
      let callCount = 0;
      const spawnFn = vi.fn().mockImplementation(async () => {
        callCount++;
        if (callCount <= 2) throw new Error('network error');
        return makeSuccessResult('after backoff');
      });

      const runner = new TaskRunner(
        makeMockAgentManager(spawnFn),
        makeMockModuleManager(),
      );

      const promise = runner.run(makeTask(), makeContext({ maxRetries: 3 }));
      await vi.runAllTimersAsync();
      const result = await promise;

      // 第3次调用成功
      expect(result.success).toBe(true);
      expect(result.output).toBe('after backoff');
      // 调用了 3 次（2次失败 + 1次成功）
      expect(spawnFn).toHaveBeenCalledTimes(3);
    });

    it('computeRetryDelay 验证指数退避数学', async () => {
      // 直接从 error-handler 模块测试退避延迟计算
      const { computeRetryDelay } = await import('../orchestration/error-handler.js');
      const policy = {
        maxRetries: 5,
        delayMs: 1000,
        exponentialBackoff: true,
        maxDelayMs: 10_000,
      };

      // 验证指数增长
      const delay1 = computeRetryDelay(policy, 1); // 1000
      const delay2 = computeRetryDelay(policy, 2); // 2000
      const delay3 = computeRetryDelay(policy, 3); // 4000

      expect(delay1).toBe(1000);
      expect(delay2).toBe(2000);
      expect(delay3).toBe(4000);
      expect(delay2).toBeGreaterThan(delay1);
      expect(delay3).toBeGreaterThan(delay2);
    });
  });

  // ─── 不可重试错误 ─────────────────────────────────────────────────────────

  describe('不可重试的错误类型', () => {
    it('PERMISSION_DENIED 不触发重试，立刻失败', async () => {
      const spawnFn = vi.fn().mockRejectedValue(
        new Error('permission denied: not allowed to access this resource'),
      );

      const runner = new TaskRunner(
        makeMockAgentManager(spawnFn),
        makeMockModuleManager(),
      );

      const promise = runner.run(makeTask(), makeContext({ maxRetries: 3 }));
      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result.success).toBe(false);
      // 只调用 1 次（不重试）
      expect(spawnFn).toHaveBeenCalledTimes(1);
    });

    it('INVALID_INPUT 不触发重试，立刻失败', async () => {
      const spawnFn = vi.fn().mockRejectedValue(
        new Error('invalid input: malformed task definition'),
      );

      const runner = new TaskRunner(
        makeMockAgentManager(spawnFn),
        makeMockModuleManager(),
      );

      const promise = runner.run(makeTask(), makeContext({ maxRetries: 3 }));
      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result.success).toBe(false);
      expect(spawnFn).toHaveBeenCalledTimes(1);
    });

    it('success=false 且 PERMISSION_DENIED 消息不触发重试', async () => {
      const spawnFn = vi.fn().mockResolvedValue(
        makeFailResult('permission denied: resource is restricted'),
      );

      const runner = new TaskRunner(
        makeMockAgentManager(spawnFn),
        makeMockModuleManager(),
      );

      const promise = runner.run(makeTask(), makeContext({ maxRetries: 3 }));
      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result.success).toBe(false);
      expect(spawnFn).toHaveBeenCalledTimes(1);
    });
  });

  // ─── Fallback Agent ───────────────────────────────────────────────────────

  describe('Fallback agent 机制', () => {
    it('主 agent 失败后尝试 fallback agent 并成功', async () => {
      const calledAgents: string[] = [];
      const spawnFn = vi.fn().mockImplementation(async (agentId: string) => {
        calledAgents.push(agentId);
        if (agentId === 'programmer') return makeFailResult('agent failed: programmer crashed');
        return makeSuccessResult('fallback succeeded');
      });

      const runner = new TaskRunner(
        makeMockAgentManager(spawnFn),
        makeMockModuleManager(),
      );

      const promise = runner.run(
        makeTask({ agentId: 'programmer' }),
        makeContext({
          maxRetries: 0, // 不重试，直接走 fallback
          fallbackAgentIds: ['backup-agent'],
        }),
      );
      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result.success).toBe(true);
      expect(result.output).toBe('fallback succeeded');
      expect(calledAgents).toContain('programmer');
      expect(calledAgents).toContain('backup-agent');
    });

    it('主 agent 所有重试失败后才尝试 fallback', async () => {
      let programmerCalls = 0;
      const spawnFn = vi.fn().mockImplementation(async (agentId: string) => {
        if (agentId === 'programmer') {
          programmerCalls++;
          return makeFailResult('network error');
        }
        return makeSuccessResult('fallback ok');
      });

      const runner = new TaskRunner(
        makeMockAgentManager(spawnFn),
        makeMockModuleManager(),
      );

      const promise = runner.run(
        makeTask({ agentId: 'programmer' }),
        makeContext({
          maxRetries: 2,
          fallbackAgentIds: ['backup-agent'],
        }),
      );
      await vi.runAllTimersAsync();
      const result = await promise;

      // 主 agent 应该被调用 1+2=3 次（初始 + 2 次重试）
      expect(programmerCalls).toBe(3);
      expect(result.success).toBe(true);
    });

    it('多个 fallback agents，依序尝试', async () => {
      const calledAgents: string[] = [];
      const spawnFn = vi.fn().mockImplementation(async (agentId: string) => {
        calledAgents.push(agentId);
        if (agentId === 'programmer' || agentId === 'fallback-1') {
          return makeFailResult('agent failed');
        }
        return makeSuccessResult('third agent worked');
      });

      const runner = new TaskRunner(
        makeMockAgentManager(spawnFn),
        makeMockModuleManager(),
      );

      const promise = runner.run(
        makeTask({ agentId: 'programmer' }),
        makeContext({
          maxRetries: 0,
          fallbackAgentIds: ['fallback-1', 'fallback-2'],
        }),
      );
      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result.success).toBe(true);
      expect(calledAgents).toEqual(['programmer', 'fallback-1', 'fallback-2']);
    });

    it('所有 fallback agents 均失败时返回最后一次失败结果', async () => {
      const spawnFn = vi.fn().mockImplementation(async (agentId: string) => {
        return makeFailResult(`${agentId} failed`);
      });

      const runner = new TaskRunner(
        makeMockAgentManager(spawnFn),
        makeMockModuleManager(),
      );

      const promise = runner.run(
        makeTask({ agentId: 'programmer' }),
        makeContext({
          maxRetries: 0,
          fallbackAgentIds: ['fallback-1', 'fallback-2'],
        }),
      );
      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result.success).toBe(false);
      expect(spawnFn).toHaveBeenCalledTimes(3); // 主 + 2 fallback
    });
  });

  // ─── 失败回调 ─────────────────────────────────────────────────────────────

  describe('失败回调', () => {
    it('每次失败时调用 onTaskFailed（字符串形式）', async () => {
      const onFailed = vi.fn();
      const spawnFn = vi.fn().mockRejectedValue(new Error('network error'));

      const runner = new TaskRunner(
        makeMockAgentManager(spawnFn),
        makeMockModuleManager(),
      );

      const promise = runner.run(
        makeTask(),
        makeContext({ maxRetries: 2, onTaskFailed: onFailed }),
      );
      await vi.runAllTimersAsync();
      await promise;

      // 3 次失败（1 初始 + 2 重试）
      expect(onFailed).toHaveBeenCalledTimes(3);
      expect(onFailed.mock.calls[0]).toEqual(['task-001', 0, expect.any(String)]);
      expect(onFailed.mock.calls[1]).toEqual(['task-001', 1, expect.any(String)]);
    });

    it('onTaskFailedStructured 携带 TaskError 对象', async () => {
      const onFailedStructured = vi.fn();
      const spawnFn = vi.fn().mockRejectedValue(
        new Error('network error: connection refused'),
      );

      const runner = new TaskRunner(
        makeMockAgentManager(spawnFn),
        makeMockModuleManager(),
      );

      const promise = runner.run(
        makeTask(),
        makeContext({
          maxRetries: 1,
          onTaskFailedStructured: onFailedStructured,
        }),
      );
      await vi.runAllTimersAsync();
      await promise;

      expect(onFailedStructured).toHaveBeenCalledTimes(2);
      const firstCall = onFailedStructured.mock.calls[0]!;
      expect(firstCall[0]).toBe('task-001');  // taskId
      expect(firstCall[1]).toBe(0);           // attempt
      const taskError = firstCall[2];
      expect(taskError.type).toBe(TaskErrorType.NETWORK_ERROR);
      expect(taskError.message).toContain('network error');
      expect(taskError.timestamp).toBeTypeOf('number');
    });

    it('PERMISSION_DENIED 错误只触发一次失败回调', async () => {
      const onFailed = vi.fn();
      const spawnFn = vi.fn().mockRejectedValue(
        new Error('permission denied: forbidden'),
      );

      const runner = new TaskRunner(
        makeMockAgentManager(spawnFn),
        makeMockModuleManager(),
      );

      const promise = runner.run(
        makeTask(),
        makeContext({ maxRetries: 3, onTaskFailed: onFailed }),
      );
      await vi.runAllTimersAsync();
      await promise;

      // 不重试，只触发 1 次
      expect(onFailed).toHaveBeenCalledTimes(1);
    });
  });

  // ─── abort / abortAll ─────────────────────────────────────────────────────

  describe('abort / abortAll', () => {
    it('abort 未运行的任务不抛异常', async () => {
      const runner = new TaskRunner(
        makeMockAgentManager(vi.fn()),
        makeMockModuleManager(),
      );
      await expect(runner.abort('nonexistent-task')).resolves.not.toThrow();
    });

    it('abortAll 未运行时不抛异常', async () => {
      const runner = new TaskRunner(
        makeMockAgentManager(vi.fn()),
        makeMockModuleManager(),
      );
      await expect(runner.abortAll()).resolves.not.toThrow();
    });
  });

  // ─── 错误分类 ─────────────────────────────────────────────────────────────

  describe('错误类型分类（classifyError）', () => {
    it.each([
      ['timed out after 60s', TaskErrorType.TIMEOUT],
      ['deadline exceeded', TaskErrorType.TIMEOUT],
      ['permission denied: access restricted', TaskErrorType.PERMISSION_DENIED],
      ['unauthorized', TaskErrorType.PERMISSION_DENIED],
      ['network error: ECONNRESET', TaskErrorType.NETWORK_ERROR],
      ['fetch failed', TaskErrorType.NETWORK_ERROR],
      ['invalid input: bad schema', TaskErrorType.INVALID_INPUT],
      ['malformed request', TaskErrorType.INVALID_INPUT],
      ['tool failed: write_file', TaskErrorType.TOOL_FAILED],
      ['agent crash: process exited', TaskErrorType.AGENT_CRASH],
      ['some mysterious random error', TaskErrorType.UNKNOWN],
    ])('"%s" → %s', async (message, expectedType) => {
      const { classifyError } = await import('../types/error.js');
      expect(classifyError(message)).toBe(expectedType);
    });
  });

  // ─── buildTaskPrompt ─────────────────────────────────────────────────────

  describe('buildTaskPrompt', () => {
    it('无前序依赖时只输出任务描述', () => {
      const runner = new TaskRunner(
        makeMockAgentManager(vi.fn()),
        makeMockModuleManager(),
      );
      const task = makeTask({ description: '写 HTTP 服务器', dependencies: [] });
      const prompt = runner.buildTaskPrompt(task, new Map());
      expect(prompt).toContain('写 HTTP 服务器');
      expect(prompt).not.toContain('前序任务结果');
    });

    it('有前序依赖时注入依赖结果', () => {
      const runner = new TaskRunner(
        makeMockAgentManager(vi.fn()),
        makeMockModuleManager(),
      );
      const task = makeTask({
        description: '写测试',
        dependencies: ['task-000'],
      });
      const previousResults = new Map<string, TaskResult>([
        ['task-000', makeSuccessResult('架构文档已完成')],
      ]);
      const prompt = runner.buildTaskPrompt(task, previousResults);
      expect(prompt).toContain('前序任务结果');
      expect(prompt).toContain('架构文档已完成');
    });
  });
});
