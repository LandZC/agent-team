/**
 * Module 定义接口
 *
 * Module 是内容维度的基本单元，由 .aiworkspace/ 下的知识三件套组成。
 * 每个 Module 承载独立的项目知识，可被多个 Agent 消费。
 */

/** 模块元数据（对应 module.json） */
export interface ModuleMetadata {
  /** 模块名称 */
  readonly name: string;

  /** 模块所有者（通常是 architect） */
  readonly owner: string;

  /** 模块描述 */
  readonly description?: string;

  /** 关键词 */
  readonly keywords?: ReadonlyArray<string>;

  /** 依赖的其他模块名 */
  readonly dependencies?: ReadonlyArray<string>;

  /** 包含的源码目录（相对于模块根路径） */
  readonly includeDirs?: ReadonlyArray<string>;
}

/** Workflow 定义（对应 workflows/ 目录下的单个 .md 文件） */
export interface WorkflowDefinition {
  /** 工作流名称（文件名去掉 .md 后缀） */
  readonly name: string;

  /** .md 文件的完整内容 */
  readonly content: string;
}

/** 模块知识三件套（扩展版，包含 changelogs 和 workflows） */
export interface ModuleKnowledge {
  /** 元数据 */
  readonly metadata: ModuleMetadata;

  /** architecture.md 内容（内部设计、关键数据结构、设计决策） */
  readonly architecture: string;

  /** contract.md 内容（对外接口、API 协议、使用方式） */
  readonly contract: string;

  /** changelogs/ 目录下所有文件的内容（原始决策记录） */
  readonly changelogs: ReadonlyArray<string>;

  /** workflows/ 目录下所有确定性流程定义 */
  readonly workflows: ReadonlyArray<WorkflowDefinition>;
}

/** 模块健康状态 */
export type ModuleHealth = 'healthy' | 'needs-governance' | 'needs-split' | 'deprecated';

/** 模块完整定义 */
export interface ModuleDefinition {
  /** 模块相对于项目根目录的相对路径 */
  readonly path: string;

  /** 模块在文件系统中的绝对路径 */
  readonly absolutePath: string;

  /** 知识三件套 */
  readonly knowledge: ModuleKnowledge;

  /** 子模块列表 */
  readonly children: ReadonlyArray<ModuleDefinition>;

  /** 健康状态 */
  health: ModuleHealth;
}

/** 模块索引条目（对应 index.md 中的一行） */
export interface ModuleIndexEntry {
  /** 相对路径 */
  readonly relativePath: string;

  /** 模块名 */
  readonly name: string;

  /** 定位描述 */
  readonly description: string;
}
