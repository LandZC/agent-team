/**
 * 路径解析工具
 *
 * 处理 workspace、.aiworkspace、项目路径的解析和拼接。
 * 所有函数均为同步，路径操作基于 node:path（跨平台）。
 */

import { join, resolve, relative, sep, normalize } from 'node:path';
import type { PathZone } from '../types/permission.js';

// ─── 常量 ─────────────────────────────────────────────────────

/** .aiworkspace 目录名 */
export const AIWORKSPACE_DIR = '.aiworkspace';

/** 知识三件套文件名 */
export const MODULE_JSON = 'module.json';
export const ARCHITECTURE_MD = 'architecture.md';
export const CONTRACT_MD = 'contract.md';
export const INDEX_MD = 'index.md';
export const CHANGELOGS_DIR = 'changelogs';
export const WORKFLOWS_DIR = 'workflows';

// ─── .aiworkspace 路径工具 ────────────────────────────────────

/**
 * 获取模块的 .aiworkspace 目录路径
 *
 * @param modulePath 模块根目录路径
 */
export function getAiWorkspacePath(modulePath: string): string {
  return join(modulePath, AIWORKSPACE_DIR);
}

/**
 * 获取模块的 module.json 路径
 *
 * @param modulePath 模块根目录路径
 */
export function getModuleJsonPath(modulePath: string): string {
  return join(modulePath, AIWORKSPACE_DIR, MODULE_JSON);
}

/**
 * 获取模块的 architecture.md 路径
 *
 * @param modulePath 模块根目录路径
 */
export function getArchitecturePath(modulePath: string): string {
  return join(modulePath, AIWORKSPACE_DIR, ARCHITECTURE_MD);
}

/**
 * 获取模块的 contract.md 路径
 *
 * @param modulePath 模块根目录路径
 */
export function getContractPath(modulePath: string): string {
  return join(modulePath, AIWORKSPACE_DIR, CONTRACT_MD);
}

/**
 * 获取模块的 changelogs/ 目录路径
 *
 * @param modulePath 模块根目录路径
 */
export function getChangelogsPath(modulePath: string): string {
  return join(modulePath, AIWORKSPACE_DIR, CHANGELOGS_DIR);
}

/**
 * 获取模块的 workflows/ 目录路径
 *
 * @param modulePath 模块根目录路径
 */
export function getWorkflowsPath(modulePath: string): string {
  return join(modulePath, AIWORKSPACE_DIR, WORKFLOWS_DIR);
}

/**
 * 获取根模块的 index.md 路径
 *
 * @param projectPath 项目根目录路径
 */
export function getIndexPath(projectPath: string): string {
  return join(projectPath, AIWORKSPACE_DIR, INDEX_MD);
}

// ─── 路径判断 ─────────────────────────────────────────────────

/**
 * 判断路径是否在 .aiworkspace 内
 *
 * @param targetPath 待检查路径
 */
export function isAiWorkspacePath(targetPath: string): boolean {
  const normalized = normalizePath(targetPath);
  return (
    normalized.includes(`/${AIWORKSPACE_DIR}/`) ||
    normalized.endsWith(`/${AIWORKSPACE_DIR}`)
  );
}

/**
 * 判断路径是否在指定 workspace 目录内
 *
 * @param targetPath    待检查路径
 * @param workspacePath workspace 根目录路径
 */
export function isWorkspacePath(targetPath: string, workspacePath: string): boolean {
  const resolvedTarget = resolve(targetPath);
  const resolvedWorkspace = resolve(workspacePath);
  return resolvedTarget.startsWith(resolvedWorkspace + sep) || resolvedTarget === resolvedWorkspace;
}

/**
 * 判断路径属于哪个 PathZone
 *
 * 判断逻辑（优先级从高到低）：
 * 1. 若路径包含 .aiworkspace 段 → 'aiworkspace'
 * 2. 若路径在 workspacePath 之下 → 'workspace'
 * 3. 其他（项目工作区） → 'project'
 *
 * @param targetPath    待分类路径
 * @param workspacePath workspace 根目录路径（agent 能力目录）
 * @param projectPath   项目根目录路径（用于区分 project，可选）
 */
export function classifyPath(
  targetPath: string,
  workspacePath: string,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _projectPath?: string,
): PathZone {
  if (isAiWorkspacePath(targetPath)) return 'aiworkspace';
  if (isWorkspacePath(targetPath, workspacePath)) return 'workspace';
  return 'project';
}

// ─── 模块路径 ─────────────────────────────────────────────────

/**
 * 解析模块路径为绝对路径
 *
 * @param projectRoot 项目根目录绝对路径
 * @param modulePath  模块相对路径（或已是绝对路径）
 */
export function resolveModulePath(projectRoot: string, modulePath: string): string {
  return resolve(projectRoot, modulePath);
}

/**
 * 获取模块相对于项目根目录的相对路径
 *
 * @param modulePath  模块绝对路径
 * @param projectPath 项目根目录绝对路径
 * @returns 相对路径，模块就是根时返回 '.'
 */
export function getModuleRelativePath(modulePath: string, projectPath: string): string {
  return relative(projectPath, modulePath) || '.';
}

// ─── 规范化 ───────────────────────────────────────────────────

/**
 * 规范化路径：使用 node:path 进行跨平台规范化，
 * 并将所有分隔符统一为正斜杠（便于字符串匹配）。
 *
 * @param p 原始路径
 */
export function normalizePath(p: string): string {
  return normalize(p).split(sep).join('/');
}
