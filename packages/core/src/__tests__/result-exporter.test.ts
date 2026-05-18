/**
 * ResultExporter 测试
 *
 * P1-7: 任务结果展示和导出
 */

import { describe, it, expect } from 'vitest';
import { ResultExporter } from '../orchestration/result-exporter.js';
import type { TaskExecution } from '../types/task.js';

// ─── 测试固件 ─────────────────────────────────────────────────────────────────

function makeExecution(overrides?: Partial<TaskExecution>): TaskExecution {
  const now = Date.now();
  return {
    taskId: 'task-001',
    startTime: now - 1200,
    endTime: now,
    duration: 1200,
    status: 'completed',
    steps: [
      {
        sequence: 1,
        timestamp: now - 1200,
        agentId: 'programmer',
        action: 'read src/server.js',
        output: '234 lines read',
        duration: 100,
        status: 'success',
        context: '了解当前服务器结构',
      },
      {
        sequence: 2,
        timestamp: now - 1100,
        agentId: 'programmer',
        action: 'write src/server-v2.js',
        output: '256 lines written',
        duration: 300,
        status: 'success',
      },
      {
        sequence: 3,
        timestamp: now - 800,
        agentId: 'programmer',
        action: 'bash npm test',
        output: '3/3 tests passed',
        duration: 800,
        status: 'success',
      },
    ],
    output: {
      summary: '写 HTTP 服务器完成',
      details: '代码已优化，测试全部通过。',
      files: [
        { path: 'src/server-v2.js', type: 'text', size: 256, created: now },
        { path: 'src/routes.js', type: 'text', size: 128, created: now },
      ],
      metrics: {
        totalSteps: 3,
        successSteps: 3,
        failedSteps: 0,
        avgStepDuration: 400,
        agentBreakdown: { programmer: 1200 },
      },
    },
    ...overrides,
  };
}

// ─── 测试套件 ─────────────────────────────────────────────────────────────────

describe('ResultExporter', () => {
  const exporter = new ResultExporter();

  // ── Markdown 导出 ──────────────────────────────────────────────────────────

  describe('export (markdown)', () => {
    it('应该包含任务 ID', () => {
      const exec = makeExecution();
      const md = exporter.export(exec, { format: 'markdown' });
      expect(md).toContain('task-001');
    });

    it('应该包含执行步骤表格', () => {
      const exec = makeExecution();
      const md = exporter.export(exec, { format: 'markdown' });
      expect(md).toContain('| 步骤 | Agent |');
      expect(md).toContain('read src/server.js');
      expect(md).toContain('bash npm test');
    });

    it('应该包含生成的文件列表', () => {
      const exec = makeExecution();
      const md = exporter.export(exec, { format: 'markdown' });
      expect(md).toContain('src/server-v2.js');
      expect(md).toContain('src/routes.js');
    });

    it('应该包含性能指标', () => {
      const exec = makeExecution();
      const md = exporter.export(exec, { format: 'markdown' });
      expect(md).toContain('总步骤数');
      expect(md).toContain('成功步骤');
    });

    it('includeSteps=false 时跳过步骤', () => {
      const exec = makeExecution();
      const md = exporter.export(exec, { format: 'markdown', includeSteps: false });
      expect(md).not.toContain('| 步骤 | Agent |');
    });

    it('includeMetrics=false 时跳过指标', () => {
      const exec = makeExecution();
      const md = exporter.export(exec, { format: 'markdown', includeMetrics: false });
      expect(md).not.toContain('总步骤数');
    });

    it('失败任务应该包含错误信息', () => {
      const exec = makeExecution({
        status: 'failed',
        error: { type: 'RuntimeError', message: '连接超时', stack: 'Error: 连接超时\n  at ...' },
      });
      const md = exporter.export(exec, { format: 'markdown' });
      expect(md).toContain('连接超时');
      expect(md).toContain('RuntimeError');
    });
  });

  // ── JSON 导出 ──────────────────────────────────────────────────────────────

  describe('export (json)', () => {
    it('应该生成有效的 JSON', () => {
      const exec = makeExecution();
      const json = exporter.export(exec, { format: 'json' });
      expect(() => JSON.parse(json)).not.toThrow();
    });

    it('应该包含完整的 taskId 和 steps', () => {
      const exec = makeExecution();
      const parsed = JSON.parse(exporter.export(exec, { format: 'json' }));
      expect(parsed.taskId).toBe('task-001');
      expect(parsed.steps).toHaveLength(3);
      expect(parsed.status).toBe('completed');
    });
  });

  // ── HTML 导出 ──────────────────────────────────────────────────────────────

  describe('export (html)', () => {
    it('应该生成有效的 HTML', () => {
      const exec = makeExecution();
      const html = exporter.export(exec, { format: 'html' });
      expect(html).toContain('<!DOCTYPE html>');
      expect(html).toContain('<html lang="zh-CN">');
    });

    it('应该包含任务信息', () => {
      const exec = makeExecution();
      const html = exporter.export(exec, { format: 'html' });
      expect(html).toContain('task-001');
    });

    it('应该包含步骤表格', () => {
      const exec = makeExecution();
      const html = exporter.export(exec, { format: 'html' });
      expect(html).toContain('read src/server.js');
    });
  });

  // ── 纯文本导出 ────────────────────────────────────────────────────────────

  describe('export (text)', () => {
    it('应该包含分隔符和步骤编号', () => {
      const exec = makeExecution();
      const text = exporter.export(exec, { format: 'text' });
      expect(text).toContain('执行完成');
      expect(text).toContain('执行过程：');
    });

    it('应该包含导出选项提示', () => {
      const exec = makeExecution();
      const text = exporter.export(exec, { format: 'text' });
      expect(text).toContain('导出选项：');
      expect(text).toContain(':result export');
    });
  });

  // ── fromTaskResult ─────────────────────────────────────────────────────────

  describe('fromTaskResult', () => {
    it('应该从 TaskResult 构建 TaskExecution', () => {
      const now = Date.now();
      const exec = ResultExporter.fromTaskResult({
        taskId: 'task-abc',
        taskDescription: '写 HTTP 服务器',
        agentId: 'programmer',
        startTime: now - 500,
        endTime: now,
        success: true,
        output: '服务器写完了',
      });

      expect(exec.taskId).toBe('task-abc');
      expect(exec.status).toBe('completed');
      expect(exec.steps).toHaveLength(1);
      expect(exec.steps[0]!.agentId).toBe('programmer');
      expect(exec.error).toBeUndefined();
    });

    it('失败时应该设置 error 字段', () => {
      const now = Date.now();
      const exec = ResultExporter.fromTaskResult({
        taskId: 'task-fail',
        startTime: now - 200,
        endTime: now,
        success: false,
        output: '',
        error: '连接失败',
      });

      expect(exec.status).toBe('failed');
      expect(exec.error).toBeDefined();
      expect(exec.error!.message).toBe('连接失败');
    });
  });

  // ── compare ───────────────────────────────────────────────────────────────

  describe('compare', () => {
    it('应该生成对比报告', () => {
      const execA = makeExecution({ taskId: 'task-001', duration: 1200 });
      const execB = makeExecution({ taskId: 'task-002', duration: 900 });
      const report = exporter.compare(execA, execB);
      expect(report).toContain('结果对比');
      expect(report).toContain('耗时');
      expect(report).toContain('推荐');
    });

    it('应该正确识别更优的任务', () => {
      const faster = makeExecution({ duration: 800 });
      const slower = makeExecution({ duration: 1500 });
      // faster vs slower
      const report1 = exporter.compare(faster, slower);
      expect(report1).toContain('任务 A');

      // slower vs faster
      const report2 = exporter.compare(slower, faster);
      expect(report2).toContain('任务 B');
    });
  });
});
