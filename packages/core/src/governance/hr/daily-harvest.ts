/**
 * HR 日采信号（DailyHarvest）
 *
 * 每日收集所有 Agent 的 session 执行记录，提取失败、卡点、边界混淆、洞察等信号。
 * 将聚合后的日采报告写入：workspace/hr/daily-harvest/<date>.json
 *
 * 与架构图对应：
 *   session 记录 → HR 日采 → Memory（跨任务教训）
 */

import { join } from 'node:path';
import {
  readJsonFile,
  writeJsonFile,
  pathExists,
} from '../../utils/file-utils.js';
import type { SessionRecord } from '../../session/session-store.js';
import { SessionStore } from '../../session/session-store.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('daily-harvest');

// ─── 类型定义 ─────────────────────────────────────────────────

/** 单个 agent 信号条目 */
export interface AgentSignal {
  /** 关联的 Agent ID */
  agentId: string;

  /**
   * 信号类型：
   * - failure：session 执行失败
   * - bottleneck：卡点（未完成任务，反复尝试）
   * - boundary_confusion：边界混淆（越权操作或不知道该做什么）
   * - insight：有价值的洞察（成功解决难题）
   * - excellence：表现优秀（超出预期完成）
   */
  type: 'failure' | 'bottleneck' | 'boundary_confusion' | 'insight' | 'excellence';

  /** 信号描述 */
  description: string;

  /** 来源 Session ID */
  sessionId: string;

  /** 信号时间戳（ms） */
  timestamp: number;
}

/** 单个 agent 的当日汇总 */
export interface AgentDailySummary {
  /** Agent ID */
  agentId: string;

  /** 当日 session 总数 */
  totalSessions: number;

  /** 成功完成数 */
  successCount: number;

  /** 失败数 */
  failureCount: number;

  /** 总 token 用量 */
  totalTokens: number;

  /** 当日信号列表 */
  signals: AgentSignal[];
}

/** 日采报告 */
export interface HarvestReport {
  /** 日期（YYYY-MM-DD） */
  date: string;

  /** 所有信号列表（跨所有 agent） */
  signals: AgentSignal[];

  /** 整体摘要文字 */
  summary: string;

  /** 各 agent 的当日汇总（agentId → AgentDailySummary） */
  agentSummaries: Map<string, AgentDailySummary>;
}

// ─── DailyHarvest 类 ──────────────────────────────────────────

/**
 * 日采执行器
 *
 * 使用 SessionStore 检索当日 session，提取信号，生成并持久化日采报告。
 */
export class DailyHarvest {
  /** 日采报告存储目录：workspace/hr/daily-harvest/ */
  private readonly harvestDir: string;

  constructor(
    private readonly sessionStore: SessionStore,
    private readonly workspacePath: string,
  ) {
    this.harvestDir = join(workspacePath, 'hr', 'daily-harvest');
  }

  // ─── 主流程 ─────────────────────────────────────────────────

  /**
   * 执行日采：收集指定日期所有 agent 的 session 信号，生成并保存报告
   *
   * @param date 日期字符串（YYYY-MM-DD），默认今日
   * @returns 日采报告
   */
  async harvest(date?: string): Promise<HarvestReport> {
    const targetDate = date ?? todayString();
    log.info('starting daily harvest', { date: targetDate });

    // 1. 加载当天所有 session
    const sessions = await this.sessionStore.listByDate(targetDate);
    log.info('sessions loaded', { count: sessions.length, date: targetDate });

    // 2. 按 agentId 分组
    const byAgent = groupByAgent(sessions);

    // 3. 对每个 agent 提取信号，建立汇总
    const agentSummaries = new Map<string, AgentDailySummary>();
    const allSignals: AgentSignal[] = [];

    for (const [agentId, agentSessions] of byAgent) {
      const signals = agentSessions.flatMap((s) => this.extractSignals(s));
      allSignals.push(...signals);

      const summary: AgentDailySummary = {
        agentId,
        totalSessions: agentSessions.length,
        successCount: agentSessions.filter((s) => s.status === 'completed').length,
        failureCount: agentSessions.filter((s) => s.status === 'failed' || s.status === 'aborted').length,
        totalTokens: agentSessions.reduce((sum, s) => sum + s.tokenCount, 0),
        signals,
      };

      agentSummaries.set(agentId, summary);
    }

    // 4. 生成整体摘要
    const summary = buildSummaryText(targetDate, agentSummaries, allSignals);

    const report: HarvestReport = {
      date: targetDate,
      signals: allSignals,
      summary,
      agentSummaries,
    };

    // 5. 持久化报告
    await this.saveReport(report);

    log.info('daily harvest completed', {
      date: targetDate,
      agentCount: agentSummaries.size,
      signalCount: allSignals.length,
    });

    return report;
  }

  // ─── 信号提取 ────────────────────────────────────────────────

  /**
   * 从单个 session 中提取信号列表
   *
   * 提取规则：
   * - status=failed → failure 信号
   * - status=aborted → bottleneck 信号（说明卡住了）
   * - metadata.boundaryConfusion → boundary_confusion 信号
   * - metadata.insight → insight 信号
   * - status=completed 且 metadata.excellence → excellence 信号
   *
   * @param session SessionRecord
   * @returns 信号列表
   */
  extractSignals(session: SessionRecord): AgentSignal[] {
    const signals: AgentSignal[] = [];
    const ts = session.endedAt ?? session.startedAt;

    // 失败信号
    if (session.status === 'failed') {
      signals.push({
        agentId: session.agentId,
        type: 'failure',
        description: session.result
          ? `Session failed: ${session.result}`
          : 'Session failed without result',
        sessionId: session.id,
        timestamp: ts,
      });
    }

    // 卡点信号（aborted 通常意味着任务未完成而被中止）
    if (session.status === 'aborted') {
      signals.push({
        agentId: session.agentId,
        type: 'bottleneck',
        description: session.result
          ? `Session aborted: ${session.result}`
          : 'Session aborted before completion',
        sessionId: session.id,
        timestamp: ts,
      });
    }

    // 边界混淆信号（由 session 元数据注入）
    if (session.metadata.boundaryConfusion) {
      signals.push({
        agentId: session.agentId,
        type: 'boundary_confusion',
        description: String(session.metadata.boundaryConfusion),
        sessionId: session.id,
        timestamp: ts,
      });
    }

    // 洞察信号
    if (session.metadata.insight) {
      signals.push({
        agentId: session.agentId,
        type: 'insight',
        description: String(session.metadata.insight),
        sessionId: session.id,
        timestamp: ts,
      });
    }

    // 优秀信号
    if (session.status === 'completed' && session.metadata.excellence) {
      signals.push({
        agentId: session.agentId,
        type: 'excellence',
        description: String(session.metadata.excellence),
        sessionId: session.id,
        timestamp: ts,
      });
    }

    return signals;
  }

  // ─── 持久化 ──────────────────────────────────────────────────

  /**
   * 将日采报告写入文件
   *
   * 路径：workspace/hr/daily-harvest/<date>.json
   * Map 类型转换为普通对象再序列化。
   *
   * @param report 日采报告
   */
  async saveReport(report: HarvestReport): Promise<void> {
    const filePath = join(this.harvestDir, `${report.date}.json`);

    // Map 无法直接 JSON.stringify，转换为对象
    const serializable = {
      date: report.date,
      signals: report.signals,
      summary: report.summary,
      agentSummaries: Object.fromEntries(report.agentSummaries),
    };

    await writeJsonFile(filePath, serializable);
    log.info('harvest report saved', { path: filePath });
  }

  /**
   * 读取历史日采报告
   *
   * @param date 日期字符串（YYYY-MM-DD）
   * @returns 日采报告，或 undefined（文件不存在）
   */
  async getReport(date: string): Promise<HarvestReport | undefined> {
    const filePath = join(this.harvestDir, `${date}.json`);
    if (!(await pathExists(filePath))) return undefined;

    try {
      const raw = await readJsonFile<{
        date: string;
        signals: AgentSignal[];
        summary: string;
        agentSummaries: Record<string, AgentDailySummary>;
      }>(filePath);

      return {
        date: raw.date,
        signals: raw.signals,
        summary: raw.summary,
        agentSummaries: new Map(Object.entries(raw.agentSummaries)),
      };
    } catch (err) {
      log.warn('failed to read harvest report', { date, err });
      return undefined;
    }
  }
}

// ─── 内部工具函数 ─────────────────────────────────────────────

/** 返回今日日期字符串（UTC，YYYY-MM-DD） */
function todayString(): string {
  return new Date().toISOString().slice(0, 10);
}

/** 按 agentId 分组 session 列表 */
function groupByAgent(sessions: SessionRecord[]): Map<string, SessionRecord[]> {
  const map = new Map<string, SessionRecord[]>();
  for (const s of sessions) {
    const list = map.get(s.agentId) ?? [];
    list.push(s);
    map.set(s.agentId, list);
  }
  return map;
}

/**
 * 构建整体摘要文字
 *
 * @param date          日期
 * @param agentSummaries 各 agent 汇总
 * @param allSignals    全部信号
 */
function buildSummaryText(
  date: string,
  agentSummaries: Map<string, AgentDailySummary>,
  allSignals: AgentSignal[],
): string {
  const agentCount = agentSummaries.size;
  let totalSessions = 0;
  let totalSuccess = 0;
  let totalFailure = 0;

  for (const s of agentSummaries.values()) {
    totalSessions += s.totalSessions;
    totalSuccess += s.successCount;
    totalFailure += s.failureCount;
  }

  const failureSignals = allSignals.filter((s) => s.type === 'failure').length;
  const bottleneckSignals = allSignals.filter((s) => s.type === 'bottleneck').length;
  const insightSignals = allSignals.filter((s) => s.type === 'insight').length;

  return (
    `Daily Harvest Report [${date}]\n` +
    `Agents active: ${agentCount}\n` +
    `Total sessions: ${totalSessions} (success: ${totalSuccess}, failure: ${totalFailure})\n` +
    `Signals: failures=${failureSignals}, bottlenecks=${bottleneckSignals}, insights=${insightSignals}`
  );
}

// --- Backward-compat alias (index.ts uses DailySignals) ---
export interface DailySignals {
  agentId: string;
  date: string;
  failures: ReadonlyArray<string>;
  bottlenecks: ReadonlyArray<string>;
  boundaryConfusion: ReadonlyArray<string>;
  insights: ReadonlyArray<string>;
}
