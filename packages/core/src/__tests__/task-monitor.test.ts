/**
 * TaskMonitor 单元测试
 *
 * 覆盖：
 * - 初始状态（stopped）
 * - start() / stop() 控制监听开关
 * - stop 后事件不计入，start 后继续累加
 * - 四类事件各自的计数
 * - successRate 的各种分支（0 / 1 / 中间值，无任务时为 0）
 * - isListening 字段
 * - reset()
 * - dispose() 永久停止，之后 start() 静默无效
 * - 各方法的幂等性
 * - getStats() 返回快照（不持有内部引用）
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { SimpleEventBus } from '../orchestration/event-bus.js';
import { TaskMonitor } from '../orchestration/task-monitor.js';
import type { TaskResult } from '../types/task.js';

// ─── 辅助 ─────────────────────────────────────────────────────────────────────

const OK_RESULT: TaskResult = { success: true, output: 'ok' };

let seq = 0;
const id  = () => `ev-${seq++}`;
const ts  = () => Date.now();

const emitStarted   = (bus: SimpleEventBus, taskId = 't1') =>
  bus.emit({ id: id(), type: 'task:started',    timestamp: ts(), taskId, agentId: 'a1' });
const emitCompleted = (bus: SimpleEventBus, taskId = 't1') =>
  bus.emit({ id: id(), type: 'task:completed',  timestamp: ts(), taskId, result: OK_RESULT });
const emitFailed    = (bus: SimpleEventBus, taskId = 't1') =>
  bus.emit({ id: id(), type: 'task:failed',     timestamp: ts(), taskId, error: 'boom' });
const emitStage     = (bus: SimpleEventBus, stageIndex = 0) =>
  bus.emit({ id: id(), type: 'stage:completed', timestamp: ts(), stageIndex });

// ─── 测试套件 ─────────────────────────────────────────────────────────────────

describe('TaskMonitor', () => {
  let bus: SimpleEventBus;
  let monitor: TaskMonitor;

  beforeEach(() => {
    seq = 0;
    bus = new SimpleEventBus();
    monitor = new TaskMonitor(bus);
  });

  // ─── 初始状态 ──────────────────────────────────────────────────────────────

  it('构造后处于 stopped 状态，计数器全 0，successRate 为 0', () => {
    const s = monitor.getStats();
    expect(s.tasksStarted).toBe(0);
    expect(s.tasksCompleted).toBe(0);
    expect(s.tasksFailed).toBe(0);
    expect(s.stagesCompleted).toBe(0);
    expect(s.successRate).toBe(0);
    expect(s.isListening).toBe(false);
  });

  it('构造后发事件不被计入（未 start）', async () => {
    await emitStarted(bus);
    await emitCompleted(bus);
    expect(monitor.getStats().tasksStarted).toBe(0);
    expect(monitor.getStats().tasksCompleted).toBe(0);
  });

  // ─── start() ──────────────────────────────────────────────────────────────

  it('start() 后事件被计入', async () => {
    monitor.start();
    await emitStarted(bus);
    await emitCompleted(bus);
    expect(monitor.getStats().tasksStarted).toBe(1);
    expect(monitor.getStats().tasksCompleted).toBe(1);
    expect(monitor.getStats().isListening).toBe(true);
  });

  it('start() 幂等：重复调用不重复计数', async () => {
    monitor.start();
    monitor.start();
    await emitStarted(bus);
    expect(monitor.getStats().tasksStarted).toBe(1);
  });

  // ─── stop() ───────────────────────────────────────────────────────────────

  it('stop() 后事件不再被计入', async () => {
    monitor.start();
    await emitStarted(bus, 't1');
    monitor.stop();
    await emitStarted(bus, 't2');    // stop 之后，不应计入
    expect(monitor.getStats().tasksStarted).toBe(1);
    expect(monitor.getStats().isListening).toBe(false);
  });

  it('stop() 不清零已有计数', async () => {
    monitor.start();
    await emitCompleted(bus);
    await emitFailed(bus);
    monitor.stop();
    const s = monitor.getStats();
    expect(s.tasksCompleted).toBe(1);
    expect(s.tasksFailed).toBe(1);
  });

  it('stop() 幂等：重复调用不报错', () => {
    monitor.start();
    monitor.stop();
    expect(() => monitor.stop()).not.toThrow();
  });

  // ─── start → stop → start（重启） ─────────────────────────────────────────

  it('stop 后 start 可继续累加', async () => {
    monitor.start();
    await emitCompleted(bus, 't1');  // count = 1
    monitor.stop();
    await emitCompleted(bus, 't2');  // 不计入
    monitor.start();
    await emitCompleted(bus, 't3');  // count = 2
    expect(monitor.getStats().tasksCompleted).toBe(2);
  });

  it('多次 stop/start 循环计数正确', async () => {
    for (let round = 0; round < 3; round++) {
      monitor.start();
      await emitCompleted(bus, `t-${round}`);
      monitor.stop();
      await emitCompleted(bus, `t-${round}-skipped`);  // 不计入
    }
    expect(monitor.getStats().tasksCompleted).toBe(3);
  });

  // ─── 四类事件 ─────────────────────────────────────────────────────────────

  it('四类事件各自独立计数', async () => {
    monitor.start();
    await emitStarted(bus);
    await emitCompleted(bus);
    await emitFailed(bus);
    await emitStage(bus);
    const s = monitor.getStats();
    expect(s.tasksStarted).toBe(1);
    expect(s.tasksCompleted).toBe(1);
    expect(s.tasksFailed).toBe(1);
    expect(s.stagesCompleted).toBe(1);
  });

  // ─── successRate ──────────────────────────────────────────────────────────

  it('仅有 started，无完成/失败，successRate 为 0', async () => {
    monitor.start();
    await emitStarted(bus);
    expect(monitor.getStats().successRate).toBe(0);
  });

  it('全部成功，successRate = 1', async () => {
    monitor.start();
    await emitCompleted(bus, 't1');
    await emitCompleted(bus, 't2');
    expect(monitor.getStats().successRate).toBe(1);
  });

  it('全部失败，successRate = 0', async () => {
    monitor.start();
    await emitFailed(bus, 't1');
    await emitFailed(bus, 't2');
    expect(monitor.getStats().successRate).toBe(0);
  });

  it('3 成功 1 失败，successRate = 0.75', async () => {
    monitor.start();
    await emitCompleted(bus, 't1');
    await emitCompleted(bus, 't2');
    await emitCompleted(bus, 't3');
    await emitFailed(bus, 't4');
    expect(monitor.getStats().successRate).toBeCloseTo(0.75);
  });

  // ─── reset() ──────────────────────────────────────────────────────────────

  it('reset() 清零计数器，不改变监听状态', async () => {
    monitor.start();
    await emitStarted(bus);
    await emitCompleted(bus);
    await emitFailed(bus);
    await emitStage(bus);
    monitor.reset();

    const s = monitor.getStats();
    expect(s.tasksStarted).toBe(0);
    expect(s.tasksCompleted).toBe(0);
    expect(s.tasksFailed).toBe(0);
    expect(s.stagesCompleted).toBe(0);
    expect(s.successRate).toBe(0);
    expect(s.isListening).toBe(true);  // 监听状态不受影响
  });

  it('reset() 后继续响应新事件', async () => {
    monitor.start();
    await emitCompleted(bus, 't1');
    monitor.reset();
    await emitCompleted(bus, 't2');
    expect(monitor.getStats().tasksCompleted).toBe(1);
  });

  it('stop 状态下 reset() 仍清零', async () => {
    monitor.start();
    await emitCompleted(bus, 't1');
    monitor.stop();
    monitor.reset();
    expect(monitor.getStats().tasksCompleted).toBe(0);
    expect(monitor.getStats().isListening).toBe(false);
  });

  // ─── dispose() ────────────────────────────────────────────────────────────

  it('dispose() 后事件不再被计入', async () => {
    monitor.start();
    monitor.dispose();
    await emitStarted(bus);
    await emitCompleted(bus);
    expect(monitor.getStats().tasksStarted).toBe(0);
    expect(monitor.getStats().isListening).toBe(false);
  });

  it('dispose() 后 start() 静默无效', async () => {
    monitor.start();
    await emitCompleted(bus, 't1');
    monitor.dispose();
    monitor.start();                    // 应被忽略
    await emitCompleted(bus, 't2');
    expect(monitor.getStats().tasksCompleted).toBe(1);
    expect(monitor.getStats().isListening).toBe(false);
  });

  it('dispose() 后 getStats() 保留最后快照', async () => {
    monitor.start();
    await emitCompleted(bus, 't1');
    monitor.dispose();
    expect(monitor.getStats().tasksCompleted).toBe(1);
  });

  it('dispose() 幂等：重复调用不报错', () => {
    monitor.start();
    monitor.dispose();
    expect(() => monitor.dispose()).not.toThrow();
  });

  // ─── getStats() 快照语义 ───────────────────────────────────────────────────

  it('getStats() 返回独立快照，不受后续事件影响', async () => {
    monitor.start();
    const snap = monitor.getStats();
    await emitStarted(bus);
    expect(snap.tasksStarted).toBe(0);
    expect(monitor.getStats().tasksStarted).toBe(1);
  });
});
