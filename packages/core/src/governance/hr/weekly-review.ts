/**
 * HR 周度考核（WeeklyReview）
 *
 * 综合本周日采信号，对每个 Agent 进行考核评估。
 * 输出考核结论：excellent / good / needs_training / needs_rebuild / archive
 * 并生成对应的行动建议（train / split / archive / recruit）。
 *
 * 考核逻辑：
 * - failure 率 > 50% → needs_rebuild
 * - failure 率 > 30% → needs_training
 * - boundary_confusion > 3 → needs_training（边界定义不清）
 * - excellence 信号 ≥ 2 → excellent
 * - 其余 → good
 *
 * 报告存储：workspace/hr/weekly-review/<weekStart>.json
 */

import { join } from 'node:path';
import {
  writeJsonFile,
  readJsonFile,
  pathExists,
} from '../../utils/file-utils.js';
import type { AgentSignal, AgentDailySummary, HarvestReport } from './daily-harvest.js';
import { DailyHarvest } from './daily-harvest.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('weekly-review');

// ─── 类型定义 ─────────────────────────────────────────────────

/** 单个 Agent 的考核结果 */
export interface AgentAssessment {
  /** Agent ID */
  agentId: string;

  /** 考核等级 */
  rating: 'excellent' | 'good' | 'needs_training' | 'needs_rebuild' | 'archive';

  /** 考核理由 */
  reason: string;

  /** 具体改进建议 */
  recommendations: string[];
}

/** 周度考核报告 */
export interface WeeklyReviewReport {
  /** 周起始日期（YYYY-MM-DD，对应周一） */
  weekStart: string;

  /** 周结束日期（YYYY-MM-DD，对应周日） */
  weekEnd: string;

  /** 各 agent 的考核结果 */
  assessments: AgentAssessment[];

  /** 建议的系统级行动 */
  actions: ReviewAction[];
}

/** 系统级行动 */
export interface ReviewAction {
  /** 行动类型 */
  type: 'train' | 'split' | 'archive' | 'recruit';

  /** 目标 Agent ID */
  agentId: string;

  /** 行动描述 */
  description: string;
}

// ─── WeeklyReview 类 ──────────────────────────────────────────

/**
 * 周度考核执行器
 *
 * 汇总一周（7 天）的日采报告，对每个出现过的 agent 进行考核，
 * 生成结构化考核报告并持久化。
 */
export class WeeklyReview {
  /** 考核报告存储目录：workspace/hr/weekly-review/ */
  private readonly reviewDir: string;

  constructor(
    private readonly dailyHarvest: DailyHarvest,
    private readonly workspacePath: string,
  ) {
    this.reviewDir = join(workspacePath, 'hr', 'weekly-review');
  }

  // ─── 主流程 ─────────────────────────────────────────────────

  /**
   * 执行周度考核
   *
   * 自动以今日为基准，向前推算本周（周一至周日）。
   * 读取该周每天的日采报告，聚合信号后考核所有出现过的 agent。
   *
   * @returns 周度考核报告
   */
  async review(): Promise<WeeklyReviewReport> {
    const { weekStart, weekEnd } = currentWeekRange();
    log.info('starting weekly review', { weekStart, weekEnd });

    // 1. 收集本周所有日采报告
    const weekDates = datesInRange(weekStart, weekEnd);
    const reports: HarvestReport[] = [];

    for (const date of weekDates) {
      const report = await this.dailyHarvest.getReport(date);
      if (report) {
        reports.push(report);
      }
    }

    log.info('daily reports loaded', { count: reports.length });

    // 2. 按 agentId 聚合所有信号
    const agentSignalsMap = new Map<string, AgentSignal[]>();
    const agentSummaryMap = new Map<string, AgentDailySummary[]>();

    for (const report of reports) {
      for (const signal of report.signals) {
        const list = agentSignalsMap.get(signal.agentId) ?? [];
        list.push(signal);
        agentSignalsMap.set(signal.agentId, list);
      }
      for (const [agentId, summary] of report.agentSummaries) {
        const list = agentSummaryMap.get(agentId) ?? [];
        list.push(summary);
        agentSummaryMap.set(agentId, list);
      }
    }

    // 3. 对每个 agent 进行考核
    const assessments: AgentAssessment[] = [];
    for (const agentId of agentSignalsMap.keys()) {
      const signals = agentSignalsMap.get(agentId) ?? [];
      const assessment = await this.assessAgent(agentId, signals);
      assessments.push(assessment);
    }

    // 4. 生成系统级行动建议
    const actions = buildActions(assessments);

    const report: WeeklyReviewReport = {
      weekStart,
      weekEnd,
      assessments,
      actions,
    };

    // 5. 持久化
    await this.saveReport(report);

    log.info('weekly review completed', {
      weekStart,
      agentCount: assessments.length,
      actionCount: actions.length,
    });

    return report;
  }

  // ─── 单 Agent 考核 ──────────────────────────────────────────

  /**
   * 考核单个 Agent
   *
   * 考核规则（按优先级）：
   * 1. failure 率 > 50% → needs_rebuild（能力严重不足）
   * 2. failure 率 > 30% → needs_training（需要补充能力）
   * 3. boundary_confusion > 3 → needs_training（边界定义不清）
   * 4. excellence 信号 ≥ 2 → excellent（表现优秀）
   * 5. 其余 → good（正常工作）
   *
   * @param agentId      Agent ID
   * @param weeklySignals 本周所有信号
   * @returns 考核结果
   */
  async assessAgent(agentId: string, weeklySignals: AgentSignal[]): Promise<AgentAssessment> {
    const failures = weeklySignals.filter((s) => s.type === 'failure');
    const bottlenecks = weeklySignals.filter((s) => s.type === 'bottleneck');
    const boundaryConfusions = weeklySignals.filter((s) => s.type === 'boundary_confusion');
    const insights = weeklySignals.filter((s) => s.type === 'insight');
    const excellences = weeklySignals.filter((s) => s.type === 'excellence');

    const total = weeklySignals.length;
    const failureRate = total > 0 ? failures.length / total : 0;

    const recommendations: string[] = [];
    let rating: AgentAssessment['rating'];
    let reason: string;

    if (failureRate > 0.5) {
      rating = 'needs_rebuild';
      reason = `High failure rate: ${(failureRate * 100).toFixed(1)}% (${failures.length}/${total} signals). Agent capability is severely lacking.`;
      recommendations.push('Rebuild SOUL.md with clearer capability boundaries');
      recommendations.push('Review and redefine IDENTITY.md constraints');
      recommendations.push('Consider archiving and recruiting a replacement agent');
      if (bottlenecks.length > 0) {
        recommendations.push(`Address ${bottlenecks.length} bottleneck(s): ${bottlenecks.map((b) => b.description).join('; ')}`);
      }
    } else if (failureRate > 0.3) {
      rating = 'needs_training';
      reason = `Elevated failure rate: ${(failureRate * 100).toFixed(1)}% (${failures.length}/${total} signals). Training required.`;
      recommendations.push('Add failure patterns to memory for learning');
      recommendations.push('Consider adding relevant skills to fill capability gaps');
      if (failures.length > 0) {
        recommendations.push(`Key failures: ${failures.slice(0, 3).map((f) => f.description).join('; ')}`);
      }
    } else if (boundaryConfusions.length > 3) {
      rating = 'needs_training';
      reason = `Boundary confusion detected ${boundaryConfusions.length} times. Agent is unclear about its scope.`;
      recommendations.push('Clarify IDENTITY.md with explicit boundary rules');
      recommendations.push('Add boundary examples to skills');
      recommendations.push(`Confusion cases: ${boundaryConfusions.slice(0, 2).map((b) => b.description).join('; ')}`);
    } else if (excellences.length >= 2) {
      rating = 'excellent';
      reason = `Outstanding performance: ${excellences.length} excellence signal(s), ${insights.length} insight(s). Agent is exceeding expectations.`;
      recommendations.push('Promote key insights to skills for reuse');
      recommendations.push('Consider updating SOUL.md to reflect evolved capabilities');
      if (excellences.length > 0) {
        recommendations.push(`Excellence highlights: ${excellences.slice(0, 2).map((e) => e.description).join('; ')}`);
      }
    } else {
      rating = 'good';
      reason = `Normal operation: ${failures.length} failure(s), ${insights.length} insight(s), ${excellences.length} excellence(s).`;
      if (insights.length > 0) {
        recommendations.push('Review insights for potential skill promotion');
      }
      if (bottlenecks.length > 0) {
        recommendations.push(`Monitor ${bottlenecks.length} bottleneck(s) for patterns`);
      }
    }

    return { agentId, rating, reason, recommendations };
  }

  // ─── 持久化 ──────────────────────────────────────────────────

  /**
   * 保存周度考核报告
   *
   * 路径：workspace/hr/weekly-review/<weekStart>.json
   *
   * @param report 考核报告
   */
  async saveReport(report: WeeklyReviewReport): Promise<void> {
    const filePath = join(this.reviewDir, `${report.weekStart}.json`);
    await writeJsonFile(filePath, report);
    log.info('weekly review report saved', { path: filePath });
  }
}

// ─── 内部工具函数 ─────────────────────────────────────────────

/**
 * 计算当前周的起止日期（周一为起始，周日为结束）
 *
 * @returns { weekStart: "YYYY-MM-DD", weekEnd: "YYYY-MM-DD" }
 */
function currentWeekRange(): { weekStart: string; weekEnd: string } {
  const now = new Date();
  const dayOfWeek = now.getUTCDay(); // 0=Sunday, 1=Monday, ...
  // 调整为周一为起始
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

  const monday = new Date(now);
  monday.setUTCDate(now.getUTCDate() + diffToMonday);
  monday.setUTCHours(0, 0, 0, 0);

  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  return {
    weekStart: monday.toISOString().slice(0, 10),
    weekEnd: sunday.toISOString().slice(0, 10),
  };
}

/**
 * 枚举从 from 到 to（含）的所有日期字符串
 *
 * @param from 起始日期（YYYY-MM-DD）
 * @param to   结束日期（YYYY-MM-DD）
 * @returns 日期字符串数组
 */
function datesInRange(from: string, to: string): string[] {
  const dates: string[] = [];
  const current = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(`${to}T00:00:00.000Z`);

  while (current <= end) {
    dates.push(current.toISOString().slice(0, 10));
    current.setUTCDate(current.getUTCDate() + 1);
  }

  return dates;
}

/**
 * 根据考核结果生成系统级行动列表
 *
 * @param assessments 所有 agent 考核结果
 * @returns 行动列表
 */
function buildActions(assessments: AgentAssessment[]): ReviewAction[] {
  const actions: ReviewAction[] = [];

  for (const a of assessments) {
    switch (a.rating) {
      case 'needs_training':
        actions.push({
          type: 'train',
          agentId: a.agentId,
          description: `Training required: ${a.reason}`,
        });
        break;

      case 'needs_rebuild':
        actions.push({
          type: 'archive',
          agentId: a.agentId,
          description: `Archive and rebuild agent: ${a.reason}`,
        });
        actions.push({
          type: 'recruit',
          agentId: a.agentId,
          description: `Recruit replacement for ${a.agentId} with improved capability definition`,
        });
        break;

      case 'archive':
        actions.push({
          type: 'archive',
          agentId: a.agentId,
          description: `Archive agent: ${a.reason}`,
        });
        break;

      default:
        // excellent / good 无需系统级行动
        break;
    }
  }

  return actions;
}

// --- Backward-compat aliases (index.ts uses AssessmentVerdict, AssessmentResult) ---
export type AssessmentVerdict = AgentAssessment['rating'];
export type AssessmentResult = AgentAssessment;
