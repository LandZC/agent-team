/**
 * 文件读写工具
 *
 * 封装常用的文件系统操作，提供类型安全、容错的接口。
 * 所有函数均为 async，路径参数接受绝对或相对路径。
 */

import {
  readFile,
  writeFile,
  appendFile,
  mkdir,
  readdir,
  stat,
} from 'node:fs/promises';
import { dirname, join, extname } from 'node:path';

// ─── 基础读写 ─────────────────────────────────────────────────

/**
 * 读取文本文件，文件不存在时返回 undefined（不抛异常）
 *
 * @param filePath 目标文件路径
 * @returns 文件内容，或 undefined（文件不存在）
 */
export async function readFileOptional(filePath: string): Promise<string | undefined> {
  try {
    return await readFile(filePath, 'utf-8');
  } catch (err) {
    if (isNotFoundError(err)) return undefined;
    throw err;
  }
}

/**
 * 读取文本文件（文件不存在时抛 Error）
 *
 * @param filePath 目标文件路径
 * @returns 文件内容
 */
export async function readTextFile(filePath: string): Promise<string> {
  return readFile(filePath, 'utf-8');
}

/**
 * 写入文本文件（自动创建父目录）
 *
 * @param filePath 目标文件路径
 * @param content  写入内容
 */
export async function writeTextFile(filePath: string, content: string): Promise<void> {
  await ensureDir(dirname(filePath));
  await writeFile(filePath, content, 'utf-8');
}

/**
 * 写入文件（自动创建父目录）—— writeTextFile 的别名，兼容旧调用
 *
 * @param filePath 目标文件路径
 * @param content  写入内容
 */
export async function writeFileSafe(filePath: string, content: string): Promise<void> {
  return writeTextFile(filePath, content);
}

/**
 * 追加内容到文件末尾（文件不存在则创建，自动创建父目录）
 *
 * @param filePath 目标文件路径
 * @param content  追加内容
 */
export async function appendToFile(filePath: string, content: string): Promise<void> {
  await ensureDir(dirname(filePath));
  await appendFile(filePath, content, 'utf-8');
}

// ─── JSON ─────────────────────────────────────────────────────

/**
 * 读取 JSON 文件并反序列化
 *
 * @param filePath 目标文件路径
 * @returns 反序列化后的对象
 */
export async function readJsonFile<T>(filePath: string): Promise<T> {
  const content = await readTextFile(filePath);
  return JSON.parse(content) as T;
}

/**
 * 将对象序列化为 JSON 并写入文件（自动创建父目录，格式化输出）
 *
 * @param filePath 目标文件路径
 * @param data     要序列化的对象
 */
export async function writeJsonFile(filePath: string, data: unknown): Promise<void> {
  const content = JSON.stringify(data, null, 2) + '\n';
  await writeTextFile(filePath, content);
}

// ─── 目录与路径 ───────────────────────────────────────────────

/**
 * 确保目录存在，不存在则递归创建
 *
 * @param dirPath 目录路径
 */
export async function ensureDir(dirPath: string): Promise<void> {
  await mkdir(dirPath, { recursive: true });
}

/**
 * 检查路径是否存在（文件或目录均可）
 *
 * @param filePath 目标路径
 * @returns true 表示存在
 */
export async function pathExists(filePath: string): Promise<boolean> {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * 检查文件是否存在（别名，向后兼容）
 *
 * @param filePath 目标文件路径
 * @returns true 表示存在
 */
export async function fileExists(filePath: string): Promise<boolean> {
  return pathExists(filePath);
}

/**
 * 列出目录下所有直接子目录的名称
 *
 * @param dirPath 目标目录路径
 * @returns 子目录名称列表（仅名称，不含路径）；目录不存在时返回空数组
 */
export async function listDirectories(dirPath: string): Promise<string[]> {
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory()).map((e) => e.name);
  } catch (err) {
    if (isNotFoundError(err)) return [];
    throw err;
  }
}

/**
 * 列出目录下所有直接子目录的绝对/完整路径
 *
 * @param dirPath 目标目录路径
 * @returns 子目录完整路径列表；目录不存在时返回空数组
 */
export async function listSubDirs(dirPath: string): Promise<string[]> {
  const names = await listDirectories(dirPath);
  return names.map((name) => join(dirPath, name));
}

/**
 * 列出目录下的文件名（可按扩展名过滤）
 *
 * @param dirPath   目标目录路径
 * @param extension 可选：过滤扩展名（含 `.`，如 `".md"`）
 * @returns 文件名列表（仅名称，不含路径）；目录不存在时返回空数组
 */
export async function listFiles(dirPath: string, extension?: string): Promise<string[]> {
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    let files = entries.filter((e) => e.isFile()).map((e) => e.name);
    if (extension) {
      files = files.filter((f) => f.endsWith(extension));
    }
    return files;
  } catch (err) {
    if (isNotFoundError(err)) return [];
    throw err;
  }
}

// ─── Markdown ─────────────────────────────────────────────────

/**
 * 读取目录下所有 .md 文件的内容
 *
 * @param dirPath 目标目录路径
 * @returns 文件名（不含 .md 后缀）与内容的对象数组；目录不存在时返回空数组
 */
export async function readMarkdownFiles(
  dirPath: string,
): Promise<Array<{ name: string; content: string }>> {
  const fileNames = await listFiles(dirPath, '.md');

  const results = await Promise.all(
    fileNames.map(async (fileName) => {
      const filePath = join(dirPath, fileName);
      const content = await readTextFile(filePath);
      // 去掉 .md 后缀作为 name
      const name = fileName.slice(0, -extname(fileName).length);
      return { name, content };
    }),
  );

  return results;
}

// ─── 内部工具 ─────────────────────────────────────────────────

/**
 * 判断错误是否为"文件/目录不存在"
 */
function isNotFoundError(err: unknown): boolean {
  return (
    err instanceof Error &&
    'code' in err &&
    (err as NodeJS.ErrnoException).code === 'ENOENT'
  );
}
