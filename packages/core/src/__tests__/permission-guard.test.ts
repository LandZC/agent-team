/**
 * PermissionGuard 单元测试
 *
 * 覆盖：
 * - classifyPath：workspace / aiworkspace / project 分类
 * - check：各角色在各 zone 的允许/拒绝矩阵
 * - createGuard：beforeToolCall 钩子的阻断与放行
 * - 审计日志记录
 * - 边界：没有路径参数的工具、execute 工具
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { PermissionGuard, DEFAULT_PERMISSION_MATRIX } from '../agent/permission-guard.js';
import type { AgentRole } from '../types/agent.js';

const WORKSPACE_PATH = '/workspace';
const PROJECT_PATH = '/project';

function makeGuard(matrix = DEFAULT_PERMISSION_MATRIX): PermissionGuard {
  return new PermissionGuard(WORKSPACE_PATH, PROJECT_PATH, matrix);
}

// ── 测试套件 ──────────────────────────────────────────────────────────────────

describe('PermissionGuard', () => {
  let guard: PermissionGuard;

  beforeEach(() => {
    guard = makeGuard();
    guard.clearAuditLog();
  });

  // ─── classifyPath ─────────────────────────────────────────────────────────

  describe('classifyPath()', () => {
    it('/workspace/x.md 属于 workspace', () => {
      expect(guard.classifyPath('/workspace/x.md')).toBe('workspace');
    });

    it('/workspace 本身属于 workspace', () => {
      expect(guard.classifyPath('/workspace')).toBe('workspace');
    });

    it('/workspace/.aiworkspace/file 属于 aiworkspace（优先）', () => {
      expect(guard.classifyPath('/workspace/.aiworkspace/file')).toBe('aiworkspace');
    });

    it('任意路径含 /.aiworkspace/ 属于 aiworkspace', () => {
      expect(guard.classifyPath('/project/.aiworkspace/x')).toBe('aiworkspace');
    });

    it('/project/src/main.ts 属于 project', () => {
      expect(guard.classifyPath('/project/src/main.ts')).toBe('project');
    });

    it('/some/other/path 属于 project', () => {
      expect(guard.classifyPath('/some/other/path')).toBe('project');
    });

    it('空路径默认为 project', () => {
      expect(guard.classifyPath('')).toBe('project');
    });
  });

  // ─── check() - 权限矩阵验证 ───────────────────────────────────────────────

  describe('check()', () => {
    // 秘书：全局读写+执行
    describe('secretary', () => {
      const role: AgentRole = 'secretary';

      it('workspace read → allowed', () => {
        const r = guard.check({ role, agentId: 'sec', operation: 'read', targetPath: '/workspace/file', toolName: 'read_file' });
        expect(r.allowed).toBe(true);
      });

      it('workspace write → allowed', () => {
        const r = guard.check({ role, agentId: 'sec', operation: 'write', targetPath: '/workspace/file', toolName: 'write_file' });
        expect(r.allowed).toBe(true);
      });

      it('aiworkspace write → allowed', () => {
        const r = guard.check({ role, agentId: 'sec', operation: 'write', targetPath: '/project/.aiworkspace/x', toolName: 'write_file' });
        expect(r.allowed).toBe(true);
      });

      it('project execute → allowed', () => {
        const r = guard.check({ role, agentId: 'sec', operation: 'execute', targetPath: '/project/src', toolName: 'bash' });
        expect(r.allowed).toBe(true);
      });
    });

    // 架构师：workspace 只读，aiworkspace 读写，project 只读
    describe('architect', () => {
      const role: AgentRole = 'architect';

      it('workspace read → allowed', () => {
        const r = guard.check({ role, agentId: 'arch', operation: 'read', targetPath: '/workspace/file', toolName: 'read_file' });
        expect(r.allowed).toBe(true);
      });

      it('workspace write → denied', () => {
        const r = guard.check({ role, agentId: 'arch', operation: 'write', targetPath: '/workspace/file', toolName: 'write_file' });
        expect(r.allowed).toBe(false);
        expect(r.reason).toContain('architect');
      });

      it('aiworkspace write → allowed', () => {
        const r = guard.check({ role, agentId: 'arch', operation: 'write', targetPath: '/project/.aiworkspace/blueprint', toolName: 'write_file' });
        expect(r.allowed).toBe(true);
      });

      it('project write → denied', () => {
        const r = guard.check({ role, agentId: 'arch', operation: 'write', targetPath: '/project/src/main.ts', toolName: 'write_file' });
        expect(r.allowed).toBe(false);
      });
    });

    // HR：workspace 读写，aiworkspace 只读，project 只读
    describe('hr', () => {
      const role: AgentRole = 'hr';

      it('workspace write → allowed', () => {
        const r = guard.check({ role, agentId: 'hr', operation: 'write', targetPath: '/workspace/agent-profile', toolName: 'write_file' });
        expect(r.allowed).toBe(true);
      });

      it('aiworkspace write → denied', () => {
        const r = guard.check({ role, agentId: 'hr', operation: 'write', targetPath: '/project/.aiworkspace/x', toolName: 'write_file' });
        expect(r.allowed).toBe(false);
      });

      it('project write → denied', () => {
        const r = guard.check({ role, agentId: 'hr', operation: 'write', targetPath: '/project/code.ts', toolName: 'write_file' });
        expect(r.allowed).toBe(false);
      });
    });

    // 评审官：全局只读
    describe('auditor', () => {
      const role: AgentRole = 'auditor';

      it('workspace read → allowed', () => {
        const r = guard.check({ role, agentId: 'aud', operation: 'read', targetPath: '/workspace/file', toolName: 'read_file' });
        expect(r.allowed).toBe(true);
      });

      it('workspace write → denied', () => {
        const r = guard.check({ role, agentId: 'aud', operation: 'write', targetPath: '/workspace/file', toolName: 'write_file' });
        expect(r.allowed).toBe(false);
      });

      it('project execute → denied', () => {
        const r = guard.check({ role, agentId: 'aud', operation: 'execute', targetPath: '/project/src', toolName: 'bash' });
        expect(r.allowed).toBe(false);
      });
    });

    // Worker：workspace/aiworkspace 只读，project 读写+执行
    describe('worker', () => {
      const role: AgentRole = 'worker';

      it('workspace write → denied', () => {
        const r = guard.check({ role, agentId: 'wrk', operation: 'write', targetPath: '/workspace/file', toolName: 'write_file' });
        expect(r.allowed).toBe(false);
      });

      it('project write → allowed', () => {
        const r = guard.check({ role, agentId: 'wrk', operation: 'write', targetPath: '/project/code.ts', toolName: 'write_file' });
        expect(r.allowed).toBe(true);
      });

      it('project execute → allowed', () => {
        const r = guard.check({ role, agentId: 'wrk', operation: 'execute', targetPath: '/project', toolName: 'bash' });
        expect(r.allowed).toBe(true);
      });
    });

    it('无对应规则时 denied（返回 reason）', () => {
      // 使用空矩阵
      const g = new PermissionGuard(WORKSPACE_PATH, PROJECT_PATH, { rules: [] });
      const r = g.check({ role: 'programmer', agentId: 'prog', operation: 'read', targetPath: '/project/x', toolName: 'read_file' });
      expect(r.allowed).toBe(false);
      expect(r.reason).toContain('No permission rule');
    });
  });

  // ─── createGuard - beforeToolCall 钩子 ────────────────────────────────────

  describe('createGuard()', () => {
    it('auditor 使用 write 工具时返回 block', async () => {
      const hookFn = guard.createGuard('auditor', 'aud-1');
      const result = await hookFn({
        toolCall: { name: 'write_file' },
        args: { path: '/project/src/x.ts' },
      });
      expect(result).toBeDefined();
      expect((result as any).block).toBe(true);
    });

    it('worker 使用 write 工具在 project 区域时放行', async () => {
      const hookFn = guard.createGuard('worker', 'wrk-1');
      const result = await hookFn({
        toolCall: { name: 'write_file' },
        args: { path: '/project/src/main.ts' },
      });
      expect(result).toBeUndefined();
    });

    it('没有 path 参数的只读工具直接放行', async () => {
      const hookFn = guard.createGuard('auditor', 'aud-1');
      const result = await hookFn({
        toolCall: { name: 'search' },
        args: { query: 'something' },
      });
      expect(result).toBeUndefined();
    });

    it('bash（execute）工具 - auditor 被阻断', async () => {
      const hookFn = guard.createGuard('auditor', 'aud-1');
      const result = await hookFn({
        toolCall: { name: 'bash' },
        args: { command: 'ls' },
      });
      expect((result as any)?.block).toBe(true);
    });

    it('bash（execute）工具 - worker 放行（project zone）', async () => {
      const hookFn = guard.createGuard('worker', 'wrk-1');
      const result = await hookFn({
        toolCall: { name: 'bash' },
        args: { command: 'ls' },
      });
      expect(result).toBeUndefined();
    });

    it('architect 在 project 执行 write → 被阻断', async () => {
      const hookFn = guard.createGuard('architect', 'arch-1');
      const result = await hookFn({
        toolCall: { name: 'write_file' },
        args: { path: '/project/src/impl.ts' },
      });
      expect((result as any)?.block).toBe(true);
    });
  });

  // ─── 审计日志 ─────────────────────────────────────────────────────────────

  describe('auditLog', () => {
    it('每次 check 都追加审计日志', () => {
      guard.check({ role: 'auditor', agentId: 'aud', operation: 'read', targetPath: '/project/x', toolName: 'read_file' });
      guard.check({ role: 'auditor', agentId: 'aud', operation: 'write', targetPath: '/project/x', toolName: 'write_file' });

      const log = guard.getAuditLog();
      expect(log).toHaveLength(2);
    });

    it('clearAuditLog 后日志为空', () => {
      guard.check({ role: 'auditor', agentId: 'aud', operation: 'read', targetPath: '/project/x', toolName: 'read_file' });
      guard.clearAuditLog();
      expect(guard.getAuditLog()).toHaveLength(0);
    });

    it('审计日志包含 role/agentId/allowed 字段', () => {
      guard.check({ role: 'auditor', agentId: 'aud-007', operation: 'write', targetPath: '/project/x', toolName: 'write_file' });

      const entry = guard.getAuditLog()[0]!;
      expect(entry.role).toBe('auditor');
      expect(entry.agentId).toBe('aud-007');
      expect(entry.allowed).toBe(false);
      expect(entry.timestamp).toBeGreaterThan(0);
    });
  });
});
