/**
 * P1-4 权限守卫增强测试
 *
 * 验证：
 * - Permission 枚举 + AgentPermissionConfig 接口
 * - checkPermission()：枚举级别的允许/拒绝检查（denied 优先）
 * - checkFileAccess()：文件路径白名单（read/write/delete）
 * - checkBashCommand()：危险命令黑名单
 * - wrapToolCall()：集成检查流程
 * - formatAuditLog()：审计日志格式化
 * - 五个角色的默认权限配置符合设计规范
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { PermissionGuard, PermissionDeniedError } from '../agent/permission-guard.js';
import { Permission, type AgentPermissionConfig } from '../types/permission.js';

const WORKSPACE_PATH = '/workspace';
const PROJECT_PATH = '/project';

// ─── 辅助：构造带 fineGrained 配置的 PermissionGuard ──────────────────────────

function makeGuardWithConfig(config: AgentPermissionConfig): PermissionGuard {
  return new PermissionGuard(WORKSPACE_PATH, PROJECT_PATH, undefined, config);
}

// 程序员默认权限配置（对应 agents/programmer/config.yaml）
const programmerConfig: AgentPermissionConfig = {
  agentId: 'programmer-1',
  allowed: [Permission.FILE_READ, Permission.FILE_WRITE, Permission.BASH_EXECUTE, Permission.BASH_KILL],
  denied: [Permission.FILE_DELETE, Permission.NETWORK_REQUEST, Permission.NETWORK_UPLOAD, Permission.MODULE_DELETE, Permission.AGENT_SPAWN],
  fileReadPaths: ['./src', './docs', './package.json'],
  fileWritePaths: ['./src', './output'],
  bashCommands: ['rm -rf', 'sudo', 'reboot'],
};

// 秘书权限配置
const secretaryConfig: AgentPermissionConfig = {
  agentId: 'secretary-1',
  allowed: [Permission.FILE_READ, Permission.FILE_WRITE, Permission.NETWORK_REQUEST, Permission.NETWORK_UPLOAD, Permission.AGENT_SPAWN, Permission.MODULE_CREATE],
  denied: [Permission.FILE_DELETE, Permission.BASH_EXECUTE],
};

// 架构师权限配置
const architectConfig: AgentPermissionConfig = {
  agentId: 'architect-1',
  allowed: [Permission.FILE_READ, Permission.FILE_WRITE, Permission.MODULE_CREATE, Permission.MODULE_DELETE],
  denied: [Permission.FILE_DELETE, Permission.BASH_EXECUTE, Permission.BASH_KILL, Permission.NETWORK_REQUEST, Permission.NETWORK_UPLOAD, Permission.AGENT_SPAWN],
  fileWritePaths: ['./.aiworkspace'],
};

// HR 权限配置
const hrConfig: AgentPermissionConfig = {
  agentId: 'hr-1',
  allowed: [Permission.FILE_READ, Permission.FILE_WRITE, Permission.MODULE_CREATE],
  denied: [Permission.FILE_DELETE, Permission.BASH_EXECUTE, Permission.BASH_KILL, Permission.NETWORK_REQUEST, Permission.MODULE_DELETE, Permission.AGENT_SPAWN],
  fileWritePaths: ['./workspace/'],
};

// 评审官权限配置
const auditorConfig: AgentPermissionConfig = {
  agentId: 'auditor-1',
  allowed: [Permission.FILE_READ],
  denied: [Permission.FILE_WRITE, Permission.FILE_DELETE, Permission.BASH_EXECUTE, Permission.BASH_KILL, Permission.NETWORK_REQUEST, Permission.NETWORK_UPLOAD, Permission.MODULE_CREATE, Permission.MODULE_DELETE, Permission.AGENT_SPAWN],
};

// ─── 测试套件 ─────────────────────────────────────────────────────────────────

describe('P1-4 PermissionGuard 增强', () => {

  // ─── Permission 枚举值验证 ──────────────────────────────────────────────────

  describe('Permission 枚举', () => {
    it('枚举值格式正确（namespace:action）', () => {
      expect(Permission.FILE_READ).toBe('file:read');
      expect(Permission.FILE_WRITE).toBe('file:write');
      expect(Permission.FILE_DELETE).toBe('file:delete');
      expect(Permission.BASH_EXECUTE).toBe('bash:execute');
      expect(Permission.BASH_KILL).toBe('bash:kill');
      expect(Permission.NETWORK_REQUEST).toBe('network:request');
      expect(Permission.NETWORK_UPLOAD).toBe('network:upload');
      expect(Permission.MODULE_CREATE).toBe('module:create');
      expect(Permission.MODULE_DELETE).toBe('module:delete');
      expect(Permission.AGENT_SPAWN).toBe('agent:spawn');
    });
  });

  // ─── checkPermission ─────────────────────────────────────────────────────────

  describe('checkPermission()', () => {
    it('allowed 中的权限通过', async () => {
      const guard = makeGuardWithConfig(programmerConfig);
      await expect(guard.checkPermission(Permission.FILE_READ)).resolves.toBeUndefined();
      await expect(guard.checkPermission(Permission.FILE_WRITE)).resolves.toBeUndefined();
      await expect(guard.checkPermission(Permission.BASH_EXECUTE)).resolves.toBeUndefined();
    });

    it('denied 中的权限被拒绝（即使 allowed 中也有）', async () => {
      const guard = makeGuardWithConfig({
        agentId: 'test',
        allowed: [Permission.FILE_DELETE],
        denied: [Permission.FILE_DELETE], // denied 优先
      });
      await expect(guard.checkPermission(Permission.FILE_DELETE)).rejects.toThrow(PermissionDeniedError);
    });

    it('不在 allowed 中的权限被拒绝', async () => {
      const guard = makeGuardWithConfig(programmerConfig);
      await expect(guard.checkPermission(Permission.FILE_DELETE)).rejects.toThrow(PermissionDeniedError);
      await expect(guard.checkPermission(Permission.NETWORK_REQUEST)).rejects.toThrow(PermissionDeniedError);
      await expect(guard.checkPermission(Permission.AGENT_SPAWN)).rejects.toThrow(PermissionDeniedError);
    });

    it('拒绝错误信息包含 agentId 和 permission', async () => {
      const guard = makeGuardWithConfig(programmerConfig);
      await expect(guard.checkPermission(Permission.FILE_DELETE)).rejects.toThrow(
        /programmer-1.*file:delete/,
      );
    });

    it('无 permissionConfig 时直接通过（向后兼容）', async () => {
      const guard = new PermissionGuard(WORKSPACE_PATH, PROJECT_PATH);
      await expect(guard.checkPermission(Permission.BASH_EXECUTE)).resolves.toBeUndefined();
    });
  });

  // ─── checkFileAccess ─────────────────────────────────────────────────────────

  describe('checkFileAccess()', () => {
    it('路径在 fileReadPaths 白名单内 → 通过', async () => {
      const guard = makeGuardWithConfig(programmerConfig);
      await expect(guard.checkFileAccess('./src/main.ts', 'read')).resolves.toBeUndefined();
      await expect(guard.checkFileAccess('./docs/api.md', 'read')).resolves.toBeUndefined();
    });

    it('路径不在 fileReadPaths 白名单 → 拒绝', async () => {
      const guard = makeGuardWithConfig(programmerConfig);
      await expect(guard.checkFileAccess('./secret/config.env', 'read')).rejects.toThrow(PermissionDeniedError);
      await expect(guard.checkFileAccess('./tests/test.ts', 'read')).rejects.toThrow(PermissionDeniedError);
    });

    it('路径在 fileWritePaths 白名单内 → write 通过', async () => {
      const guard = makeGuardWithConfig(programmerConfig);
      await expect(guard.checkFileAccess('./src/index.ts', 'write')).resolves.toBeUndefined();
      await expect(guard.checkFileAccess('./output/bundle.js', 'write')).resolves.toBeUndefined();
    });

    it('路径不在 fileWritePaths 白名单 → write 拒绝', async () => {
      const guard = makeGuardWithConfig(programmerConfig);
      await expect(guard.checkFileAccess('./docs/readme.md', 'write')).rejects.toThrow(PermissionDeniedError);
    });

    it('delete 操作遵循 fileWritePaths 白名单', async () => {
      const guard = makeGuardWithConfig(programmerConfig);
      await expect(guard.checkFileAccess('./src/old.ts', 'delete')).resolves.toBeUndefined();
      await expect(guard.checkFileAccess('./docs/old.md', 'delete')).rejects.toThrow(PermissionDeniedError);
    });

    it('无路径白名单时所有路径通过', async () => {
      const guard = makeGuardWithConfig({
        agentId: 'sec',
        allowed: [Permission.FILE_READ, Permission.FILE_WRITE],
        denied: [],
        // 无 fileReadPaths / fileWritePaths
      });
      await expect(guard.checkFileAccess('/any/path/file.txt', 'read')).resolves.toBeUndefined();
      await expect(guard.checkFileAccess('/any/path/file.txt', 'write')).resolves.toBeUndefined();
    });

    it('错误信息包含 agentId 和路径', async () => {
      const guard = makeGuardWithConfig(programmerConfig);
      await expect(guard.checkFileAccess('./secret/key.pem', 'read')).rejects.toThrow(/programmer-1.*secret\/key.pem/);
    });
  });

  // ─── checkBashCommand ────────────────────────────────────────────────────────

  describe('checkBashCommand()', () => {
    it('安全命令通过', async () => {
      const guard = makeGuardWithConfig(programmerConfig);
      await expect(guard.checkBashCommand('ls -la')).resolves.toBeUndefined();
      await expect(guard.checkBashCommand('npm test')).resolves.toBeUndefined();
      await expect(guard.checkBashCommand('git status')).resolves.toBeUndefined();
    });

    it('危险命令被拦截（rm -rf）', async () => {
      const guard = makeGuardWithConfig(programmerConfig);
      await expect(guard.checkBashCommand('rm -rf /')).rejects.toThrow(PermissionDeniedError);
      await expect(guard.checkBashCommand('rm -rf /tmp/dir')).rejects.toThrow(PermissionDeniedError);
    });

    it('危险命令被拦截（sudo）', async () => {
      const guard = makeGuardWithConfig(programmerConfig);
      await expect(guard.checkBashCommand('sudo systemctl restart nginx')).rejects.toThrow(PermissionDeniedError);
    });

    it('危险命令被拦截（reboot）', async () => {
      const guard = makeGuardWithConfig(programmerConfig);
      await expect(guard.checkBashCommand('reboot')).rejects.toThrow(PermissionDeniedError);
      await expect(guard.checkBashCommand('echo reboot pending')).rejects.toThrow(PermissionDeniedError);
    });

    it('无 bashCommands 黑名单时所有命令通过', async () => {
      const guard = makeGuardWithConfig({
        agentId: 'sec',
        allowed: [Permission.BASH_EXECUTE],
        denied: [],
      });
      await expect(guard.checkBashCommand('rm -rf /')).resolves.toBeUndefined();
    });

    it('错误信息包含被拦截的命令和原因', async () => {
      const guard = makeGuardWithConfig(programmerConfig);
      await expect(guard.checkBashCommand('sudo su')).rejects.toThrow(/sudo/);
    });
  });

  // ─── wrapToolCall ────────────────────────────────────────────────────────────

  describe('wrapToolCall()', () => {
    it('合法工具调用执行并返回结果', async () => {
      const guard = makeGuardWithConfig(programmerConfig);
      const result = await guard.wrapToolCall(
        'read',
        { path: './src/index.ts' },
        'programmer-1',
        async () => 'file-content',
      );
      expect(result).toBe('file-content');
    });

    it('权限被拒绝时抛出 PermissionDeniedError', async () => {
      const guard = makeGuardWithConfig(programmerConfig);
      await expect(
        guard.wrapToolCall(
          'bash',
          { command: 'rm -rf /' },
          'programmer-1',
          async () => 'result',
        ),
      ).rejects.toThrow(PermissionDeniedError);
    });

    it('executor 抛出的错误正确传播', async () => {
      const guard = makeGuardWithConfig(programmerConfig);
      await expect(
        guard.wrapToolCall(
          'read',
          { path: './src/index.ts' },
          'programmer-1',
          async () => { throw new Error('disk error'); },
        ),
      ).rejects.toThrow('disk error');
    });

    it('auditor 无法调用 write 工具', async () => {
      const guard = makeGuardWithConfig(auditorConfig);
      await expect(
        guard.wrapToolCall('write', { path: '/project/x.ts' }, 'auditor-1', async () => 'ok'),
      ).rejects.toThrow(PermissionDeniedError);
    });
  });

  // ─── formatAuditLog ──────────────────────────────────────────────────────────

  describe('formatAuditLog()', () => {
    it('格式化结果包含关键字段', () => {
      const guard = new PermissionGuard(WORKSPACE_PATH, PROJECT_PATH);
      guard.check({
        role: 'auditor',
        agentId: 'aud-007',
        operation: 'write',
        targetPath: '/project/x.ts',
        toolName: 'write_file',
      });

      const log = guard.formatAuditLog();
      expect(log).toContain('aud-007');
      expect(log).toContain('DENIED');
      expect(log).toContain('write_file');
    });

    it('空日志返回空字符串', () => {
      const guard = new PermissionGuard(WORKSPACE_PATH, PROJECT_PATH);
      expect(guard.formatAuditLog()).toBe('');
    });

    it('多条日志换行分隔', () => {
      const guard = new PermissionGuard(WORKSPACE_PATH, PROJECT_PATH);
      guard.check({ role: 'worker', agentId: 'w1', operation: 'read', targetPath: '/project/a', toolName: 'read' });
      guard.check({ role: 'worker', agentId: 'w1', operation: 'write', targetPath: '/project/b', toolName: 'write' });
      const lines = guard.formatAuditLog().split('\n');
      expect(lines).toHaveLength(2);
    });
  });

  // ─── 五个角色权限规范验证 ─────────────────────────────────────────────────────

  describe('角色权限规范', () => {
    // 秘书
    describe('secretary', () => {
      it('允许：file:read, file:write, network:request, agent:spawn', async () => {
        const guard = makeGuardWithConfig(secretaryConfig);
        await expect(guard.checkPermission(Permission.FILE_READ)).resolves.toBeUndefined();
        await expect(guard.checkPermission(Permission.FILE_WRITE)).resolves.toBeUndefined();
        await expect(guard.checkPermission(Permission.NETWORK_REQUEST)).resolves.toBeUndefined();
        await expect(guard.checkPermission(Permission.AGENT_SPAWN)).resolves.toBeUndefined();
      });

      it('拒绝：bash:execute', async () => {
        const guard = makeGuardWithConfig(secretaryConfig);
        await expect(guard.checkPermission(Permission.BASH_EXECUTE)).rejects.toThrow(PermissionDeniedError);
      });
    });

    // 架构师
    describe('architect', () => {
      it('允许：file:read, file:write（仅限 .aiworkspace）', async () => {
        const guard = makeGuardWithConfig(architectConfig);
        await expect(guard.checkPermission(Permission.FILE_READ)).resolves.toBeUndefined();
        await expect(guard.checkPermission(Permission.FILE_WRITE)).resolves.toBeUndefined();
      });

      it('拒绝：bash:execute, network:request, agent:spawn', async () => {
        const guard = makeGuardWithConfig(architectConfig);
        await expect(guard.checkPermission(Permission.BASH_EXECUTE)).rejects.toThrow(PermissionDeniedError);
        await expect(guard.checkPermission(Permission.NETWORK_REQUEST)).rejects.toThrow(PermissionDeniedError);
        await expect(guard.checkPermission(Permission.AGENT_SPAWN)).rejects.toThrow(PermissionDeniedError);
      });

      it('write 路径限制为 .aiworkspace', async () => {
        const guard = makeGuardWithConfig(architectConfig);
        await expect(guard.checkFileAccess('./.aiworkspace/blueprint.md', 'write')).resolves.toBeUndefined();
        await expect(guard.checkFileAccess('./src/main.ts', 'write')).rejects.toThrow(PermissionDeniedError);
      });
    });

    // HR
    describe('hr', () => {
      it('允许：file:read, file:write（限 workspace）', async () => {
        const guard = makeGuardWithConfig(hrConfig);
        await expect(guard.checkPermission(Permission.FILE_READ)).resolves.toBeUndefined();
        await expect(guard.checkPermission(Permission.FILE_WRITE)).resolves.toBeUndefined();
      });

      it('拒绝：bash:execute, module:delete', async () => {
        const guard = makeGuardWithConfig(hrConfig);
        await expect(guard.checkPermission(Permission.BASH_EXECUTE)).rejects.toThrow(PermissionDeniedError);
        await expect(guard.checkPermission(Permission.MODULE_DELETE)).rejects.toThrow(PermissionDeniedError);
      });
    });

    // 评审官
    describe('auditor', () => {
      it('只允许 file:read', async () => {
        const guard = makeGuardWithConfig(auditorConfig);
        await expect(guard.checkPermission(Permission.FILE_READ)).resolves.toBeUndefined();
      });

      it('拒绝所有写/执行操作', async () => {
        const guard = makeGuardWithConfig(auditorConfig);
        await expect(guard.checkPermission(Permission.FILE_WRITE)).rejects.toThrow(PermissionDeniedError);
        await expect(guard.checkPermission(Permission.BASH_EXECUTE)).rejects.toThrow(PermissionDeniedError);
        await expect(guard.checkPermission(Permission.MODULE_CREATE)).rejects.toThrow(PermissionDeniedError);
        await expect(guard.checkPermission(Permission.AGENT_SPAWN)).rejects.toThrow(PermissionDeniedError);
      });
    });

    // 程序员
    describe('programmer', () => {
      it('允许：file:read, file:write, bash:execute', async () => {
        const guard = makeGuardWithConfig(programmerConfig);
        await expect(guard.checkPermission(Permission.FILE_READ)).resolves.toBeUndefined();
        await expect(guard.checkPermission(Permission.FILE_WRITE)).resolves.toBeUndefined();
        await expect(guard.checkPermission(Permission.BASH_EXECUTE)).resolves.toBeUndefined();
      });

      it('拒绝：file:delete, network:request', async () => {
        const guard = makeGuardWithConfig(programmerConfig);
        await expect(guard.checkPermission(Permission.FILE_DELETE)).rejects.toThrow(PermissionDeniedError);
        await expect(guard.checkPermission(Permission.NETWORK_REQUEST)).rejects.toThrow(PermissionDeniedError);
      });

      it('危险命令被拦截', async () => {
        const guard = makeGuardWithConfig(programmerConfig);
        await expect(guard.checkBashCommand('rm -rf /')).rejects.toThrow(PermissionDeniedError);
        await expect(guard.checkBashCommand('sudo apt install')).rejects.toThrow(PermissionDeniedError);
        await expect(guard.checkBashCommand('reboot -f')).rejects.toThrow(PermissionDeniedError);
      });

      it('合法命令通过', async () => {
        const guard = makeGuardWithConfig(programmerConfig);
        await expect(guard.checkBashCommand('npm run build')).resolves.toBeUndefined();
        await expect(guard.checkBashCommand('tsc --noEmit')).resolves.toBeUndefined();
      });
    });
  });

  // ─── PermissionDeniedError ───────────────────────────────────────────────────

  describe('PermissionDeniedError', () => {
    it('是 Error 的实例', () => {
      const err = new PermissionDeniedError('test');
      expect(err).toBeInstanceOf(Error);
    });

    it('name 为 PermissionDeniedError', () => {
      const err = new PermissionDeniedError('test');
      expect(err.name).toBe('PermissionDeniedError');
    });

    it('message 正确传递', () => {
      const err = new PermissionDeniedError('access denied for bash:execute');
      expect(err.message).toBe('access denied for bash:execute');
    });
  });
});
