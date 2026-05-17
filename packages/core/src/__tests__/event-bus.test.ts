/**
 * SimpleEventBus 单元测试
 *
 * 覆盖：
 * - emit：无监听器时静默忽略、有监听器时调用
 * - on：订阅并返回取消函数
 * - off：显式取消订阅
 * - removeAll：清除所有监听器
 * - 监听器异常隔离（单个监听器报错不影响其他）
 * - 并发 emit：所有监听器并行执行
 * - listenerCount：调试辅助
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SimpleEventBus } from '../orchestration/event-bus.js';
import type { SystemEvent, TaskStatusEvent, PlanCreatedEvent } from '../types/events.js';
import type { ExecutionPlan } from '../types/task.js';

// ── 辅助：构造测试事件 ────────────────────────────────────────────────────────

function makeTaskStatusEvent(taskId = 'task-1'): TaskStatusEvent {
  return {
    id: `evt-${taskId}`,
    type: 'task:status',
    timestamp: Date.now(),
    taskId,
    status: 'running',
  };
}

function makePlanCreatedEvent(): PlanCreatedEvent {
  const plan: ExecutionPlan = {
    id: 'plan-1',
    tasks: [],
    stages: [],
    createdAt: Date.now(),
  };
  return {
    id: 'evt-plan-1',
    type: 'plan:created',
    timestamp: Date.now(),
    plan,
  };
}

// ── 测试套件 ──────────────────────────────────────────────────────────────────

describe('SimpleEventBus', () => {
  let bus: SimpleEventBus;

  beforeEach(() => {
    bus = new SimpleEventBus();
  });

  // ─── emit ─────────────────────────────────────────────────────────────────

  describe('emit()', () => {
    it('无监听器时 emit 不抛异常', async () => {
      await expect(bus.emit(makeTaskStatusEvent())).resolves.not.toThrow();
    });

    it('emit 调用匹配类型的监听器', async () => {
      const listener = vi.fn();
      bus.on('task:status', listener);

      const evt = makeTaskStatusEvent();
      await bus.emit(evt);

      expect(listener).toHaveBeenCalledOnce();
      expect(listener).toHaveBeenCalledWith(evt);
    });

    it('emit 不调用不同类型的监听器', async () => {
      const taskListener = vi.fn();
      const planListener = vi.fn();
      bus.on('task:status', taskListener);
      bus.on('plan:created', planListener);

      await bus.emit(makeTaskStatusEvent());

      expect(taskListener).toHaveBeenCalledOnce();
      expect(planListener).not.toHaveBeenCalled();
    });

    it('多个监听器都被调用', async () => {
      const listenerA = vi.fn();
      const listenerB = vi.fn();
      bus.on('task:status', listenerA);
      bus.on('task:status', listenerB);

      await bus.emit(makeTaskStatusEvent());

      expect(listenerA).toHaveBeenCalledOnce();
      expect(listenerB).toHaveBeenCalledOnce();
    });

    it('单个监听器抛出异常时不影响其他监听器执行', async () => {
      const badListener = vi.fn().mockRejectedValue(new Error('listener crash'));
      const goodListener = vi.fn();
      bus.on('task:status', badListener);
      bus.on('task:status', goodListener);

      // 整体不抛出
      await expect(bus.emit(makeTaskStatusEvent())).resolves.not.toThrow();

      expect(goodListener).toHaveBeenCalledOnce();
    });

    it('emit 等待 async 监听器完成', async () => {
      const log: string[] = [];
      bus.on('task:status', async () => {
        await new Promise((r) => setTimeout(r, 10));
        log.push('done');
      });

      await bus.emit(makeTaskStatusEvent());

      expect(log).toContain('done');
    });
  });

  // ─── on / off ─────────────────────────────────────────────────────────────

  describe('on() / off()', () => {
    it('on() 返回的取消函数有效', async () => {
      const listener = vi.fn();
      const unsubscribe = bus.on('task:status', listener);

      unsubscribe(); // 取消订阅

      await bus.emit(makeTaskStatusEvent());

      expect(listener).not.toHaveBeenCalled();
    });

    it('off() 显式移除后不再调用', async () => {
      const listener = vi.fn();
      bus.on('task:status', listener);
      bus.off('task:status', listener);

      await bus.emit(makeTaskStatusEvent());

      expect(listener).not.toHaveBeenCalled();
    });

    it('off() 针对不存在的 type 不抛异常', () => {
      expect(() => bus.off('task:status', vi.fn())).not.toThrow();
    });

    it('重复 off() 同一监听器不抛异常', () => {
      const listener = vi.fn();
      bus.on('task:status', listener);
      bus.off('task:status', listener);
      expect(() => bus.off('task:status', listener)).not.toThrow();
    });

    it('取消一个监听器后其他监听器仍可用', async () => {
      const listenerA = vi.fn();
      const listenerB = vi.fn();
      bus.on('task:status', listenerA);
      const unsubB = bus.on('task:status', listenerB);

      unsubB();
      await bus.emit(makeTaskStatusEvent());

      expect(listenerA).toHaveBeenCalledOnce();
      expect(listenerB).not.toHaveBeenCalled();
    });
  });

  // ─── removeAll ────────────────────────────────────────────────────────────

  describe('removeAll()', () => {
    it('removeAll 后 emit 不再触发任何监听器', async () => {
      const listenerA = vi.fn();
      const listenerB = vi.fn();
      bus.on('task:status', listenerA);
      bus.on('plan:created', listenerB);

      bus.removeAll();

      await bus.emit(makeTaskStatusEvent());
      await bus.emit(makePlanCreatedEvent());

      expect(listenerA).not.toHaveBeenCalled();
      expect(listenerB).not.toHaveBeenCalled();
    });

    it('removeAll 后 listenerCount 为 0', () => {
      bus.on('task:status', vi.fn());
      bus.removeAll();
      expect(bus.listenerCount('task:status')).toBe(0);
    });
  });

  // ─── listenerCount ───────────────────────────────────────────────────────

  describe('listenerCount()', () => {
    it('无监听器时为 0', () => {
      expect(bus.listenerCount('task:status')).toBe(0);
    });

    it('订阅后计数增加', () => {
      bus.on('task:status', vi.fn());
      bus.on('task:status', vi.fn());
      expect(bus.listenerCount('task:status')).toBe(2);
    });

    it('取消订阅后计数减少', () => {
      const unsub = bus.on('task:status', vi.fn());
      bus.on('task:status', vi.fn());
      unsub();
      expect(bus.listenerCount('task:status')).toBe(1);
    });

    it('不同 type 计数独立', () => {
      bus.on('task:status', vi.fn());
      bus.on('plan:created', vi.fn());
      bus.on('plan:created', vi.fn());
      expect(bus.listenerCount('task:status')).toBe(1);
      expect(bus.listenerCount('plan:created')).toBe(2);
    });
  });

  // ─── 边界：同一监听器注册多次 ─────────────────────────────────────────────

  describe('同一监听器注册多次', () => {
    it('Set 去重：相同引用只注册一次', async () => {
      const listener = vi.fn();
      bus.on('task:status', listener);
      bus.on('task:status', listener); // 重复注册

      await bus.emit(makeTaskStatusEvent());

      // Set 去重，只调用一次
      expect(listener).toHaveBeenCalledOnce();
    });
  });

  // ─── 多事件类型并发 ───────────────────────────────────────────────────────

  describe('多事件类型并发 emit', () => {
    it('多种 event 类型并发 emit，各监听器互不干扰', async () => {
      const taskCalls: string[] = [];
      const planCalls: string[] = [];

      bus.on('task:status', (e) => { taskCalls.push((e as TaskStatusEvent).taskId); });
      bus.on('plan:created', () => { planCalls.push('plan'); });

      await Promise.all([
        bus.emit(makeTaskStatusEvent('t-1')),
        bus.emit(makeTaskStatusEvent('t-2')),
        bus.emit(makePlanCreatedEvent()),
      ]);

      expect(taskCalls).toContain('t-1');
      expect(taskCalls).toContain('t-2');
      expect(planCalls).toContain('plan');
    });
  });
});
