/**
 * 事件总线实现
 *
 * SimpleEventBus 是 EventBus 接口的基础实现。
 * 基于内存的发布-订阅模式，支持按事件类型分组监听。
 *
 * 特性：
 * - 按类型分组，高效分发
 * - 异步监听器（emit 等待所有监听器完成）
 * - 监听器异常隔离（单个监听器报错不影响其他监听器）
 * - on() 返回取消订阅函数
 */

import type { EventBus, EventListener, SystemEvent } from '../types/events.js';
import { createLogger } from '../utils/logger.js';

const logger = createLogger('SimpleEventBus');

/**
 * 简单事件总线
 *
 * 生产场景可替换为基于消息队列（Redis、NATS 等）的实现，
 * 只需实现相同的 EventBus 接口即可无缝切换。
 */
export class SimpleEventBus implements EventBus {
  /**
   * 按事件类型分组的监听器映射
   * key: 事件类型字符串
   * value: 该类型的所有监听器
   */
  private readonly listenerMap: Map<string, Set<EventListener<SystemEvent>>> = new Map();

  /**
   * 发布事件
   *
   * 按事件类型找到所有对应监听器，异步顺序执行。
   * 单个监听器异常会被捕获并记录日志，不中断后续监听器执行。
   *
   * @param event 要发布的系统事件
   */
  async emit(event: SystemEvent): Promise<void> {
    const listeners = this.listenerMap.get(event.type);
    if (listeners === undefined || listeners.size === 0) {
      logger.debug(`emit: no listeners for event type "${event.type}"`);
      return;
    }

    logger.debug(`emit: type="${event.type}", listeners=${listeners.size}`);

    // 并发执行所有监听器，单个失败不影响其他
    const promises = Array.from(listeners).map(async (listener) => {
      try {
        await listener(event);
      } catch (err) {
        logger.error(
          `Listener error for event "${event.type}":`,
          err instanceof Error ? err.message : String(err),
        );
      }
    });

    await Promise.all(promises);
  }

  /**
   * 订阅特定类型的事件
   *
   * @param type 要订阅的事件类型
   * @param listener 事件监听回调
   * @returns 取消订阅函数（调用后移除该监听器）
   */
  on<T extends SystemEvent>(type: T['type'], listener: EventListener<T>): () => void {
    let bucket = this.listenerMap.get(type);
    if (bucket === undefined) {
      bucket = new Set();
      this.listenerMap.set(type, bucket);
    }
    // EventListener<T> 与 EventListener<SystemEvent> 在实际调用时是安全的，
    // 因为 emit 只对类型匹配的事件调用该监听器。
    bucket.add(listener as EventListener<SystemEvent>);

    logger.debug(`on: subscribed to "${type}" (total=${bucket.size})`);

    // 返回取消订阅函数
    return () => {
      this.off(type, listener);
    };
  }

  /**
   * 取消订阅
   *
   * @param type 事件类型
   * @param listener 要移除的监听器引用
   */
  off<T extends SystemEvent>(type: T['type'], listener: EventListener<T>): void {
    const bucket = this.listenerMap.get(type);
    if (bucket === undefined) return;

    bucket.delete(listener as EventListener<SystemEvent>);
    logger.debug(`off: unsubscribed from "${type}" (remaining=${bucket.size})`);

    // 清理空桶，避免内存泄漏
    if (bucket.size === 0) {
      this.listenerMap.delete(type);
    }
  }

  /**
   * 移除所有监听器（常用于测试清理）
   */
  removeAll(): void {
    this.listenerMap.clear();
    logger.debug('removeAll: all listeners cleared');
  }

  /**
   * 获取指定事件类型的监听器数量（用于调试/测试）
   */
  listenerCount(type: string): number {
    return this.listenerMap.get(type)?.size ?? 0;
  }
}
