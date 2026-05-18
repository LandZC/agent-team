/**
 * ErrorHandler & RecoveryStrategy 单元测试（P1-3）
 *
 * 覆盖：
 * - classifyError：各种消息模式正确分类
 * - isRetryableErrorType：可重试性判断
 * - shouldUseFallback：fallback 触发判断
 * - toTaskError：从原始错误构造 TaskError
 * - computeRetryDelay：指数退避计算
 * - RecoveryStrategy.decide：恢复动作决策
 * - ErrorHandler.handle：日志 + 回调 + 动作
 */

import { describe, it, expect, vi } from 'vitest';
import {
  classifyError,
  isRetryableErrorType,
  shouldUseFallback,
  toTaskError,
  TaskErrorType,
} from '../types/error.js';
import {
  computeRetryDelay,
  isRetryable,
  RecoveryStrategy,
  ErrorHandler,
  createErrorHandler,
  DEFAULT_RETRY_POLICY,
  type FallbackPolicy,
  type RetryPolicy,
} from '../orchestration/error-handler.js';

// ─── classifyError ────────────────────────────────────────────────────────────

describe('classifyError', () => {
  it.each([
    ['task timed out after 60s', TaskErrorType.TIMEOUT],
    ['request timeout exceeded', TaskErrorType.TIMEOUT],
    ['deadline exceeded', TaskErrorType.TIMEOUT],
    ['permission denied', TaskErrorType.PERMISSION_DENIED],
    ['unauthorized access', TaskErrorType.PERMISSION_DENIED],
    ['forbidden', TaskErrorType.PERMISSION_DENIED],
    ['access denied', TaskErrorType.PERMISSION_DENIED],
    ['not allowed', TaskErrorType.PERMISSION_DENIED],
    ['network error: ECONNRESET', TaskErrorType.NETWORK_ERROR],
    ['ECONNREFUSED', TaskErrorType.NETWORK_ERROR],
    ['fetch failed: ENOTFOUND', TaskErrorType.NETWORK_ERROR],
    ['socket hang up', TaskErrorType.NETWORK_ERROR],
    ['ETIMEDOUT', TaskErrorType.NETWORK_ERROR],
    ['invalid input data', TaskErrorType.INVALID_INPUT],
    ['malformed JSON', TaskErrorType.INVALID_INPUT],
    ['bad input provided', TaskErrorType.INVALID_INPUT],
    ['validation failed', TaskErrorType.INVALID_INPUT],
    ['schema mismatch', TaskErrorType.INVALID_INPUT],
    ['tool failed to execute', TaskErrorType.TOOL_FAILED],
    ['function call failed', TaskErrorType.TOOL_FAILED],
    ['tool_use error', TaskErrorType.TOOL_FAILED],
    ['agent crash detected', TaskErrorType.AGENT_CRASH],
    ['process exited with code 1', TaskErrorType.AGENT_CRASH],
    ['spawn failed', TaskErrorType.AGENT_CRASH],
    ['unknown mysterious error', TaskErrorType.UNKNOWN],
    ['', TaskErrorType.UNKNOWN],
  ])('"%s" → %s', (message, expected) => {
    expect(classifyError(message)).toBe(expected);
  });
});

// ─── isRetryableErrorType ─────────────────────────────────────────────────────

describe('isRetryableErrorType', () => {
  it.each([
    [TaskErrorType.TIMEOUT, true],
    [TaskErrorType.NETWORK_ERROR, true],
    [TaskErrorType.AGENT_CRASH, true],
    [TaskErrorType.TOOL_FAILED, true],
    [TaskErrorType.UNKNOWN, true],
    [TaskErrorType.PERMISSION_DENIED, false],
    [TaskErrorType.INVALID_INPUT, false],
  ])('%s → %s', (type, expected) => {
    expect(isRetryableErrorType(type)).toBe(expected);
  });
});

// ─── shouldUseFallback ────────────────────────────────────────────────────────

describe('shouldUseFallback', () => {
  it.each([
    [TaskErrorType.AGENT_CRASH, true],
    [TaskErrorType.TOOL_FAILED, true],
    [TaskErrorType.TIMEOUT, false],
    [TaskErrorType.NETWORK_ERROR, false],
    [TaskErrorType.PERMISSION_DENIED, false],
    [TaskErrorType.UNKNOWN, false],
  ])('%s → %s', (type, expected) => {
    expect(shouldUseFallback(type)).toBe(expected);
  });
});

// ─── toTaskError ──────────────────────────────────────────────────────────────

describe('toTaskError', () => {
  it('从 Error 对象构造（含 stack）', () => {
    const err = new Error('network error: connection reset');
    const taskError = toTaskError(err);
    expect(taskError.type).toBe(TaskErrorType.NETWORK_ERROR);
    expect(taskError.message).toBe('network error: connection reset');
    expect(taskError.stack).toBeDefined();
    expect(taskError.timestamp).toBeTypeOf('number');
  });

  it('从字符串构造（无 stack）', () => {
    const taskError = toTaskError('permission denied');
    expect(taskError.type).toBe(TaskErrorType.PERMISSION_DENIED);
    expect(taskError.message).toBe('permission denied');
    expect(taskError.stack).toBeUndefined();
  });

  it('附加 context 被保留', () => {
    const err = new Error('timeout');
    const context = { taskId: 'task-001', attempt: 2 };
    const taskError = toTaskError(err, context);
    expect(taskError.context).toEqual(context);
  });
});

// ─── computeRetryDelay ────────────────────────────────────────────────────────

describe('computeRetryDelay', () => {
  const policy: RetryPolicy = {
    ...DEFAULT_RETRY_POLICY,
    delayMs: 1000,
    maxDelayMs: 10_000,
    exponentialBackoff: true,
  };

  it.each([
    [1, 1000],
    [2, 2000],
    [3, 4000],
    [4, 8000],
    [5, 10_000],  // 上限
    [10, 10_000], // 上限
  ])('第 %d 次重试延迟 = %d ms', (attempt, expectedMs) => {
    expect(computeRetryDelay(policy, attempt)).toBe(expectedMs);
  });

  it('不使用指数退避时延迟固定', () => {
    const flatPolicy: RetryPolicy = { ...policy, exponentialBackoff: false };
    expect(computeRetryDelay(flatPolicy, 1)).toBe(1000);
    expect(computeRetryDelay(flatPolicy, 5)).toBe(1000);
  });
});

// ─── isRetryable（策略版） ────────────────────────────────────────────────────

describe('isRetryable（结合 RetryPolicy）', () => {
  it('自定义 retryableErrors 白名单生效', () => {
    const policy: RetryPolicy = {
      ...DEFAULT_RETRY_POLICY,
      retryableErrors: [TaskErrorType.TIMEOUT],
    };
    expect(isRetryable(TaskErrorType.TIMEOUT, policy)).toBe(true);
    expect(isRetryable(TaskErrorType.NETWORK_ERROR, policy)).toBe(false);
    expect(isRetryable(TaskErrorType.PERMISSION_DENIED, policy)).toBe(false);
  });

  it('无白名单时使用默认可重试判断', () => {
    const policy: RetryPolicy = { ...DEFAULT_RETRY_POLICY };
    expect(isRetryable(TaskErrorType.TIMEOUT, policy)).toBe(true);
    expect(isRetryable(TaskErrorType.PERMISSION_DENIED, policy)).toBe(false);
  });
});

// ─── RecoveryStrategy ─────────────────────────────────────────────────────────

describe('RecoveryStrategy', () => {
  const makeError = (message: string) => toTaskError(new Error(message));

  describe('无 fallback', () => {
    const strategy = new RecoveryStrategy();

    it('可重试错误 + 未耗尽次数 → retry', () => {
      const action = strategy.decide(
        makeError('network error'),
        0,       // attempt
        ['programmer'],
      );
      expect(action.kind).toBe('retry');
      if (action.kind === 'retry') {
        expect(action.delayMs).toBeGreaterThan(0);
      }
    });

    it('可重试错误 + 耗尽次数 → fail', () => {
      const action = strategy.decide(
        makeError('network error'),
        DEFAULT_RETRY_POLICY.maxRetries, // 已到上限
        ['programmer'],
      );
      expect(action.kind).toBe('fail');
    });

    it('PERMISSION_DENIED → fail（立刻）', () => {
      const action = strategy.decide(
        makeError('permission denied'),
        0,
        ['programmer'],
      );
      expect(action.kind).toBe('fail');
    });

    it('INVALID_INPUT → fail（立刻）', () => {
      const action = strategy.decide(
        makeError('invalid input'),
        0,
        ['programmer'],
      );
      expect(action.kind).toBe('fail');
    });
  });

  describe('有 fallback', () => {
    const fallbackPolicy: FallbackPolicy = {
      primary: 'programmer',
      fallbacks: ['backup-1', 'backup-2'],
    };
    const strategy = new RecoveryStrategy(DEFAULT_RETRY_POLICY, fallbackPolicy);

    it('AGENT_CRASH + 有未尝试的 fallback → fallback', () => {
      const action = strategy.decide(
        makeError('agent crash: process exited'),
        0,
        ['programmer'],
      );
      expect(action.kind).toBe('fallback');
      if (action.kind === 'fallback') {
        expect(action.agentId).toBe('backup-1');
      }
    });

    it('AGENT_CRASH + 所有 fallback 已尝试 → retry（如有余量）', () => {
      const action = strategy.decide(
        makeError('agent crash: process exited'),
        0,
        ['programmer', 'backup-1', 'backup-2'], // 所有都尝试过了
      );
      // fallback 耗尽，回退到 retry
      expect(action.kind).toBe('retry');
    });

    it('TOOL_FAILED → 优先 fallback', () => {
      const action = strategy.decide(
        makeError('tool failed to execute'),
        0,
        ['programmer'],
      );
      expect(action.kind).toBe('fallback');
    });

    it('TIMEOUT → 不走 fallback，走 retry', () => {
      const action = strategy.decide(
        makeError('timed out after 60s'),
        0,
        ['programmer'],
      );
      expect(action.kind).toBe('retry');
    });
  });
});

// ─── ErrorHandler ─────────────────────────────────────────────────────────────

describe('ErrorHandler', () => {
  it('handle 返回恢复动作', () => {
    const handler = createErrorHandler('task-001', 'programmer');
    const action = handler.handle(new Error('network error'), 0, ['programmer']);
    expect(action.kind).toBe('retry');
  });

  it('handle 触发 onFailed 回调', () => {
    const onFailed = vi.fn();
    const handler = createErrorHandler('task-001', 'programmer', { onFailed });
    handler.handle(new Error('network error'), 0, ['programmer']);
    expect(onFailed).toHaveBeenCalledOnce();
    expect(onFailed.mock.calls[0]![0]).toBe('task-001');
    expect(onFailed.mock.calls[0]![1]).toBe(0);
    const taskError = onFailed.mock.calls[0]![2];
    expect(taskError.type).toBe(TaskErrorType.NETWORK_ERROR);
  });

  it('handle PERMISSION_DENIED → fail 动作 + 一次回调', () => {
    const onFailed = vi.fn();
    const handler = createErrorHandler('task-001', 'programmer', { onFailed });
    const action = handler.handle(new Error('permission denied'), 0, ['programmer']);
    expect(action.kind).toBe('fail');
    expect(onFailed).toHaveBeenCalledOnce();
  });

  it('classify 只分类不触发回调', () => {
    const onFailed = vi.fn();
    const handler = createErrorHandler('task-001', 'programmer', { onFailed });
    const err = handler.classify(new Error('timeout'));
    expect(err.type).toBe(TaskErrorType.TIMEOUT);
    expect(onFailed).not.toHaveBeenCalled();
  });

  it('自定义 retryPolicy 被传递到 RecoveryStrategy', () => {
    const handler = createErrorHandler('t', 'a', {
      retryPolicy: {
        maxRetries: 0,  // 不重试
        delayMs: 500,
        exponentialBackoff: false,
        maxDelayMs: 500,
      },
    });
    const action = handler.handle(new Error('network error'), 0, ['a']);
    // maxRetries=0，第 0 次就是最后一次，应该 fail
    expect(action.kind).toBe('fail');
  });

  it('fallback policy 被传递到 RecoveryStrategy', () => {
    const handler = createErrorHandler('task-001', 'programmer', {
      fallbackPolicy: {
        primary: 'programmer',
        fallbacks: ['backup-1'],
      },
    });
    const action = handler.handle(
      new Error('agent crash: process exited'),
      0,
      ['programmer'],
    );
    expect(action.kind).toBe('fallback');
    if (action.kind === 'fallback') {
      expect(action.agentId).toBe('backup-1');
    }
  });
});
