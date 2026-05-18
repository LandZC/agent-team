/**
 * 权限守卫
 *
 * 实现 Pi 的 beforeToolCall 钩子，基于权限矩阵检查工具调用权限。
 * 拦截非法操作并记录审计日志。
 *
 * 权限矩阵（来自 architecture.md 第六节）：
 *
 *              workspace/    .aiworkspace/   项目工作区
 *   secretary   读写          读写            读写
 *   architect   只读          读写            只读
 *   hr          读写          只读            只读
 *   auditor     只读          只读            只读
 *   worker      只读          只读            读写
 */

import { resolve, sep } from 'node:path';
import type { AgentRole } from '../types/agent.js';
import {
  Permission,
  type AgentPermissionConfig,
  type OperationType,
  type PathZone,
  type PermissionCheckRequest,
  type PermissionCheckResult,
  type PermissionMatrix,
  type PermissionRule,
  type AuditLogEntry,
} from '../types/permission.js';
import { createLogger } from '../utils/logger.js';

// ─── 自定义错误 ─────────────────────────────────────────────────────────────────────

export class PermissionDeniedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermissionDeniedError';
  }
}

// ─── 默认权限矩阵 ─────────────────────────────────────────────────────────────

/**
 * 默认权限矩阵，与 architecture.md 第六节保持一致。
 *
 * zone 含义：
 *   'workspace'    → <workspacePath>/ 下的路径（但非 .aiworkspace/）
 *   'aiworkspace'  → 任何 .aiworkspace/ 目录下的路径
 *   'project'      → 项目工作区（非 workspace/ 非 .aiworkspace/ 的路径）
 */
export const DEFAULT_PERMISSION_MATRIX: PermissionMatrix = {
  rules: [
    // 秘书：全局读写 + 执行
    { role: 'secretary', zone: 'workspace',   operations: ['read', 'write', 'execute'] },
    { role: 'secretary', zone: 'aiworkspace', operations: ['read', 'write', 'execute'] },
    { role: 'secretary', zone: 'project',     operations: ['read', 'write', 'execute'] },

    // 架构师：workspace 只读，.aiworkspace 读写，project 只读
    { role: 'architect', zone: 'workspace',   operations: ['read'] },
    { role: 'architect', zone: 'aiworkspace', operations: ['read', 'write'] },
    { role: 'architect', zone: 'project',     operations: ['read'] },

    // HR：workspace 读写，.aiworkspace 只读，project 只读
    { role: 'hr', zone: 'workspace',   operations: ['read', 'write'] },
    { role: 'hr', zone: 'aiworkspace', operations: ['read'] },
    { role: 'hr', zone: 'project',     operations: ['read'] },

    // 评审官：全局只读
    { role: 'auditor', zone: 'workspace',   operations: ['read'] },
    { role: 'auditor', zone: 'aiworkspace', operations: ['read'] },
    { role: 'auditor', zone: 'project',     operations: ['read'] },

    // 程序员：workspace 只读，.aiworkspace 只读，project 读写 + 执行
    { role: 'programmer', zone: 'workspace',   operations: ['read'] },
    { role: 'programmer', zone: 'aiworkspace', operations: ['read'] },
    { role: 'programmer', zone: 'project',     operations: ['read', 'write', 'execute'] },

    // Work agent：workspace 只读，.aiworkspace 只读，project 读写 + 执行
    { role: 'worker', zone: 'workspace',   operations: ['read'] },
    { role: 'worker', zone: 'aiworkspace', operations: ['read'] },
    { role: 'worker', zone: 'project',     operations: ['read', 'write', 'execute'] },
  ],
};

// ─── 工具名 → OperationType 映射 ─────────────────────────────────────────────

/**
 * 将 Pi 工具名映射为操作类型。
 *
 * 执行类：bash, run_command, execute, shell, exec*
 * 写操作类：write_*, edit_*, delete_*, remove_*, create_*, move_*, rename_*, append_*, patch_*
 * 读操作类：其他（默认）
 */
function inferOperationType(toolName: string): OperationType {
  const name = toolName.toLowerCase();

  // 执行类
  if (
    name === 'bash' ||
    name === 'run_command' ||
    name === 'execute' ||
    name === 'shell' ||
    name.startsWith('exec')
  ) {
    return 'execute';
  }

  // 写操作类
  if (
    name.startsWith('write') ||
    name.startsWith('edit') ||
    name.startsWith('delete') ||
    name.startsWith('remove') ||
    name.startsWith('create') ||
    name.startsWith('move') ||
    name.startsWith('rename') ||
    name.startsWith('append') ||
    name === 'patch_file' ||
    name === 'replace_in_file'
  ) {
    return 'write';
  }

  // 默认：读操作
  return 'read';
}

/**
 * 从工具调用参数中提取目标路径。
 *
 * 尝试常见路径参数名：path, file_path, dir, directory, target, source, destination …
 * 返回 null 表示无法提取路径（如 bash 命令）。
 */
function extractTargetPath(args: Record<string, unknown>): string | null {
  const candidates = [
    'path',
    'file_path',
    'filePath',
    'dir',
    'directory',
    'target',
    'target_path',
    'targetPath',
    'source',
    'destination',
    'dest',
  ];

  for (const key of candidates) {
    const val = args[key];
    if (typeof val === 'string' && val.length > 0) {
      return val;
    }
  }

  return null;
}

// ─── PermissionGuard ─────────────────────────────────────────────────────────

/**
 * 权限守卫
 *
 * 基于权限矩阵检查工具调用权限，记录审计日志。
 * 通过 createGuard() 方法暴露 Pi beforeToolCall 钩子。
 */
export class PermissionGuard {
  /** 权限矩阵 */
  private readonly matrix: PermissionMatrix;

  /** workspace 根目录（绝对路径，用于 zone 分类） */
  private readonly workspacePath: string;

  /** 项目根目录（绝对路径，bash 命令的默认路径假设） */
  private readonly projectPath: string;

  /** 审计日志（内存存储，可扩展为持久化） */
  private readonly auditLog: AuditLogEntry[] = [];

  /** 细粒度权限配置（可选） */
  private readonly permissionConfig?: AgentPermissionConfig;

  private readonly logger = createLogger('PermissionGuard');

  constructor(
    workspacePath: string,
    projectPath: string,
    matrix?: PermissionMatrix,
    permissionConfig?: AgentPermissionConfig,
  ) {
    this.workspacePath = resolve(workspacePath);
    this.projectPath = resolve(projectPath);
    this.matrix = matrix ?? DEFAULT_PERMISSION_MATRIX;
    this.permissionConfig = permissionConfig;
  }

  // ─── 核心：权限检查 ──────────────────────────────────────────────────────────

  /**
   * 检查某个操作是否允许
   *
   * @param request - 包含角色、操作类型、目标路径、工具名的请求
   * @returns 检查结果（allowed + reason + matchedRule）
   */
  check(request: PermissionCheckRequest): PermissionCheckResult {
    const zone = this.classifyPath(request.targetPath);

    // 从矩阵中找到匹配角色 + zone 的规则
    const matchedRule = this.matrix.rules.find(
      (rule: PermissionRule) => rule.role === request.role && rule.zone === zone,
    );

    if (!matchedRule) {
      const result: PermissionCheckResult = {
        allowed: false,
        reason: `No permission rule for role="${request.role}" zone="${zone}"`,
      };
      this.recordAudit(request, result);
      return result;
    }

    const allowed = (matchedRule.operations as ReadonlyArray<string>).includes(request.operation);
    const ruleLabel = `${request.role}/${zone}:[${matchedRule.operations.join(',')}]`;

    const result: PermissionCheckResult = allowed
      ? { allowed: true, matchedRule: ruleLabel }
      : {
          allowed: false,
          reason: `Role "${request.role}" cannot "${request.operation}" in zone "${zone}" (path: ${request.targetPath})`,
          matchedRule: ruleLabel,
        };

    this.recordAudit(request, result);

    if (!allowed) {
      this.logger.warn(result.reason!);
    } else {
      this.logger.debug(
        `ALLOWED: ${request.role} → ${request.operation} @ ${request.targetPath} [${zone}]`,
      );
    }

    return result;
  }

  /**
   * 判断路径属于哪个 zone
   *
   * 分类逻辑（优先级从高到低）：
   *   1. 包含 /.aiworkspace/ 或以 .aiworkspace 结尾 → 'aiworkspace'
   *   2. 在 workspacePath 下 → 'workspace'
   *   3. 其他（项目工作区） → 'project'
   */
  classifyPath(targetPath: string): PathZone {
    if (!targetPath) return 'project';

    const normalized = resolve(targetPath).split(sep).join('/');
    const workspaceNorm = this.workspacePath.split(sep).join('/');

    // aiworkspace 优先（即使在 workspace 子目录下也可能有 .aiworkspace）
    if (
      normalized.includes('/.aiworkspace/') ||
      normalized.endsWith('/.aiworkspace')
    ) {
      return 'aiworkspace';
    }

    // workspace 判断
    if (normalized.startsWith(workspaceNorm + '/') || normalized === workspaceNorm) {
      return 'workspace';
    }

    return 'project';
  }

  // ─── beforeToolCall 钩子 ──────────────────────────────────────────────────────

  /**
   * 创建 Pi beforeToolCall 钩子函数
   *
   * 钩子逻辑：
   * 1. 从工具名推断操作类型（read / write / execute）
   * 2. 从工具参数提取目标路径
   * 3. 构造 PermissionCheckRequest 并调用 check()
   * 4. 若不允许，返回 { block: true, reason }
   * 5. 若允许，返回 void（不阻断）
   *
   * @param role - 当前 Agent 的角色
   * @param agentId - 当前 Agent 的 ID（用于审计日志）
   */
  createGuard(
    role: AgentRole,
    agentId: string,
  ): (context: {
    toolCall: { name: string };
    args: Record<string, unknown>;
  }) => Promise<{ block?: boolean; reason?: string } | void> {
    return async (context) => {
      const toolName = context.toolCall.name;
      const operation = inferOperationType(toolName);
      const rawPath = extractTargetPath(context.args);

      // bash/execute 命令没有明确路径：
      // 只要角色有 execute 权限（在 project zone）就放行，否则阻断
      if (rawPath === null && operation === 'execute') {
        const request: PermissionCheckRequest = {
          role,
          agentId,
          operation: 'execute',
          targetPath: this.projectPath,
          toolName,
        };
        const result = this.check(request);
        if (!result.allowed) {
          return { block: true, reason: result.reason };
        }
        return;
      }

      // 没有路径参数的只读工具（如纯 search 操作），直接放行
      if (rawPath === null) {
        this.logger.debug(
          `Tool "${toolName}" has no extractable path, allowing (operation=${operation})`,
        );
        return;
      }

      // 有路径参数：完整权限检查
      const request: PermissionCheckRequest = {
        role,
        agentId,
        operation,
        targetPath: rawPath,
        toolName,
      };

      const result = this.check(request);
      if (!result.allowed) {
        return { block: true, reason: result.reason };
      }
    };
  }

  // ─── 细粒度权限检查 API ───────────────────────────────────────────────────────────

  /**
   * 检查 Permission 枚举级别的权限
   *
   * 如果没有配置 permissionConfig 就跳过检查（向后兼容）。
   * denied 优先级高于 allowed。
   *
   * @throws PermissionDeniedError 当权限被拒绝时
   */
  async checkPermission(permission: Permission): Promise<void> {
    if (!this.permissionConfig) return;

    const cfg = this.permissionConfig;
    const isDenied  = cfg.denied.includes(permission);
    const isAllowed = cfg.allowed.includes(permission);

    this.logPermissionCheck(permission, !isDenied && isAllowed);

    if (isDenied || !isAllowed) {
      throw new PermissionDeniedError(
        `Agent ${cfg.agentId} is not allowed to: ${permission}`,
      );
    }
  }

  /**
   * 检查文件访问路径白名单
   *
   * 如果控件配置了 fileReadPaths/fileWritePaths，则路径必须匹配其中之一前缀。
   *
   * @throws PermissionDeniedError 路径不在白名单时
   */
  async checkFileAccess(path: string, operation: 'read' | 'write' | 'delete'): Promise<void> {
    if (!this.permissionConfig) return;

    const cfg = this.permissionConfig;
    const normalizedPath = resolve(path).split(sep).join('/');

    if (operation === 'read') {
      const paths = cfg.fileReadPaths;
      if (paths && paths.length > 0) {
        const ok = paths.some((p) => normalizedPath.startsWith(resolve(p).split(sep).join('/')));
        if (!ok) {
          throw new PermissionDeniedError(
            `Agent ${cfg.agentId} cannot read: ${path} (not in fileReadPaths whitelist)`,
          );
        }
      }
    } else {
      // write 和 delete 都检查 fileWritePaths
      const paths = cfg.fileWritePaths;
      if (paths && paths.length > 0) {
        const ok = paths.some((p) => normalizedPath.startsWith(resolve(p).split(sep).join('/')));
        if (!ok) {
          throw new PermissionDeniedError(
            `Agent ${cfg.agentId} cannot ${operation}: ${path} (not in fileWritePaths whitelist)`,
          );
        }
      }
    }
  }

  /**
   * 检查 bash 命令黑名单
   *
   * 如果命令包含任何黑名单子串，抛出错误。
   *
   * @throws PermissionDeniedError 命令匹配黑名单时
   */
  async checkBashCommand(command: string): Promise<void> {
    if (!this.permissionConfig) return;

    const forbidden = this.permissionConfig.bashCommands ?? [];
    const matched = forbidden.find((cmd) => command.includes(cmd));

    if (matched !== undefined) {
      this.logPermissionCheck(Permission.BASH_EXECUTE, false);
      throw new PermissionDeniedError(
        `Agent ${this.permissionConfig.agentId} cannot execute: ${command} (forbidden command: "${matched}")`,
      );
    }
  }

  /**
   * 包装工具调用：权限检查 + 审计日志 + 执行
   *
   * 提供标准化的工具包装层，与任务规范中 wrapTool 描述一致。
   */
  async wrapToolCall<T>(
    toolName: string,
    input: Record<string, unknown>,
    agentId: string,
    executor: () => Promise<T>,
  ): Promise<T> {
    const toolPermission = toolNameToPermission(toolName);

    // 1. 枚举级权限检查
    if (toolPermission) {
      await this.checkPermission(toolPermission);
    }

    // 2. 细粒度路径 & 命令检查
    const path = extractTargetPath(input);
    if (path) {
      const name = toolName.toLowerCase();
      if (name.startsWith('write') || name.startsWith('edit') || name.startsWith('append')) {
        await this.checkFileAccess(path, 'write');
      } else if (name.startsWith('delete') || name.startsWith('remove')) {
        await this.checkFileAccess(path, 'delete');
      } else {
        await this.checkFileAccess(path, 'read');
      }
    }

    const command = input['command'] as string | undefined;
    if (command && (toolName === 'bash' || toolName === 'execute' || toolName === 'shell')) {
      await this.checkBashCommand(command);
    }

    // 3. 审计日志
    this.logger.info(
      `[AUDIT] Agent ${agentId} executing tool: ${toolName}(${JSON.stringify(input)})`,
    );

    // 4. 执行
    try {
      const result = await executor();
      this.logger.info(`[AUDIT] Tool succeeded: ${toolName}`);
      return result;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(`[AUDIT] Tool failed: ${toolName}, error: ${msg}`);
      throw error;
    }
  }

  // ─── 审计日志 ─────────────────────────────────────────────────────────────────

  /**
   * 获取审计日志（只读快照）
   */
  getAuditLog(): ReadonlyArray<AuditLogEntry> {
    return this.auditLog;
  }

  /**
   * 将审计日志格式化为可读字符串（便于查询和导出）
   */
  formatAuditLog(): string {
    return this.auditLog
      .map((entry) => {
        const ts = new Date(entry.timestamp).toISOString();
        const args = JSON.stringify(entry.sanitizedArgs);
        const status = entry.allowed ? 'ALLOWED' : 'DENIED';
        const suffix = entry.reason ? ` (${entry.reason})` : '';
        return `[${ts}] AUDIT [${entry.toolName}] agent=${entry.agentId}, role=${entry.role}, args=${args}, result=${status}${suffix}`;
      })
      .join('\n');
  }

  /**
   * 清空审计日志（测试或日志轮转时使用）
   */
  clearAuditLog(): void {
    this.auditLog.length = 0;
  }

  // ─── 私有辅助 ─────────────────────────────────────────────────────────────────

  /** 记录权限枚举检查结果到日志（轻量，不写审计日志条目） */
  private logPermissionCheck(permission: Permission, allowed: boolean): void {
    const agentId = this.permissionConfig?.agentId ?? 'unknown';
    const status = allowed ? 'OK' : 'DENIED';
    this.logger.info(
      `Permission check: ${agentId} → ${permission} [${status}]`,
    );
  }

  private recordAudit(
    request: PermissionCheckRequest,
    result: PermissionCheckResult,
  ): void {
    const entry: AuditLogEntry = {
      timestamp: Date.now(),
      role: request.role,
      agentId: request.agentId,
      toolName: request.toolName,
      sanitizedArgs: {
        targetPath: request.targetPath,
        operation: request.operation,
      },
      allowed: result.allowed,
      reason: result.reason,
    };
    this.auditLog.push(entry);
  }
}

// ─── 辅助：工具名 → Permission 映射 ───────────────────────────────────────────

/**
 * 将工具名映射为对应的 Permission 枚举值（用于 wrapToolCall）。
 */
function toolNameToPermission(toolName: string): Permission | null {
  const name = toolName.toLowerCase();
  if (name === 'bash' || name === 'execute' || name === 'shell' || name.startsWith('exec')) {
    return Permission.BASH_EXECUTE;
  }
  if (name.startsWith('write') || name.startsWith('edit') || name.startsWith('append') || name.startsWith('patch')) {
    return Permission.FILE_WRITE;
  }
  if (name.startsWith('delete') || name.startsWith('remove')) {
    return Permission.FILE_DELETE;
  }
  if (name.startsWith('read') || name.startsWith('list') || name.startsWith('search')) {
    return Permission.FILE_READ;
  }
  return null;
}
