/**
 * @agentic-os/core — 核心编排层
 *
 * 导出所有公共 API：类型、Agent 管理、Module 管理、编排引擎、治理引擎。
 */

// ─── Types ───────────────────────────────────────────────────
export type {
  AgentRole,
  AgentStatus,
  AgentDefinition,
  AgentSkill,
  AgentMemory,
  AgentPermissions,
  // 新增
  SkillDefinition,
  AgentInstance,
  AgentConfig,
  // P1-6: Agent 能力展示
  Skill,
  Tool,
  Permission as AgentPermission,
  AgentTaskRecord,
  AgentStats,
  AgentScore,
  AgentCapabilities,
} from './types/agent.js';

export { calcAgentScore } from './types/agent.js';

export type {
  ModuleMetadata,
  ModuleKnowledge,
  ModuleHealth,
  ModuleDefinition,
  ModuleIndexEntry,
  // 新增
  WorkflowDefinition,
} from './types/module.js';

export type {
  TaskStatus,
  TaskPriority,
  TaskDefinition,
  TaskResult,
  TaskContext,
  // 新增
  TaskAssignment,
  ExecutionPlan,
  TaskStage,
  // P1-7: 任务执行记录
  TaskExecution,
  ExecutionStep,
  ExecutionStepStatus,
  FileOutput,
  Metrics,
} from './types/task.js';

export type {
  OperationType,
  PathZone,
  PermissionCheckRequest,
  PermissionCheckResult,
  AuditLogEntry,
  PermissionMatrix,
  PermissionRule,
  AgentPermissionConfig,
} from './types/permission.js';

// 权限矩阵常量 + Permission 枚举（均为值导出，非类型）
export { DEFAULT_PERMISSION_MATRIX, Permission } from './types/permission.js';

export type {
  BaseEvent,
  TaskStatusEvent,
  AgentLifecycleEvent,
  ModuleChangeEvent,
  PermissionViolationEvent,
  SystemEvent,
  EventListener,
  EventBus,
  // 新增
  PlanCreatedEvent,
  TaskAssignedEvent,
  TaskStartedEvent,
  TaskCompletedEvent,
  TaskFailedEvent,
  StageCompletedEvent,
  PlanCompletedEvent,
  AgentRecruitedEvent,
} from './types/events.js';

// ─── Agent ───────────────────────────────────────────────────
export { AgentManager } from './agent/agent-manager.js';
export type { AgentManagerConfig } from './agent/agent-manager.js';

export { AgentLoader } from './agent/agent-loader.js';
export type { AgentLoadOptions } from './agent/agent-loader.js';

export { AgentRegistry } from './agent/agent-registry.js';
export type { AgentRegistryEntry } from './agent/agent-registry.js';

export { AgentFactory } from './agent/agent-factory.js';
export type { AgentFactoryConfig } from './agent/agent-factory.js';

export { PromptBuilder } from './agent/prompt-builder.js';

export { PermissionGuard, PermissionDeniedError } from './agent/permission-guard.js';

// ─── Module ──────────────────────────────────────────────────
export { ModuleManager } from './module/module-manager.js';
// ModuleManagerConfig is not exported from module-manager (no config interface)

export { ModuleLoader } from './module/module-loader.js';
export type { ModuleLoadOptions } from './module/module-loader.js';

export { ModuleIndex } from './module/module-index.js';

// ─── Orchestration ──────────────────────────────────────────
export { Orchestrator } from './orchestration/orchestrator.js';
export type {
  OrchestratorConfig,
  OrchestratorResult,
  OrchestratorStatus,
  OrchestrationRequest,
  OrchestrationResult,
} from './orchestration/orchestrator.js';

export { Planner } from './orchestration/planner.js';
export type { PlanResult } from './orchestration/planner.js';

export { Scheduler } from './orchestration/scheduler.js';
export type { SchedulerConfig, SchedulePlan } from './orchestration/scheduler.js';

export { TaskRunner } from './orchestration/task-runner.js';
export type { TaskContext as TaskRunnerContext } from './orchestration/task-runner.js';

export { ResultAggregator } from './orchestration/result-aggregator.js';
export type { AggregationOptions } from './orchestration/result-aggregator.js';

export { ResultExporter } from './orchestration/result-exporter.js';
export type { ExportFormat, ExportOptions } from './orchestration/result-exporter.js';

export { SimpleEventBus } from './orchestration/event-bus.js';

// ─── Session ─────────────────────────────────────────────────
export { SessionStore } from './session/session-store.js';
export type { SessionMetadata, SessionRecord } from './session/session-store.js';

export { SessionIndex } from './session/session-index.js';
export type { SessionQuery, SessionIndexEntry } from './session/session-index.js';

// 会话管理器（Pi Agent 执行生命周期持久化层）
export { SessionManager as AgentSessionManager } from './session/session-manager.js';
export type {
  SessionManagerConfig as AgentSessionManagerConfig,
  CreateSessionOptions,
  SessionOutcome,
} from './session/session-manager.js';

// ─── Governance ──────────────────────────────────────────────
export { DailyHarvest } from './governance/hr/daily-harvest.js';
export type { DailySignals } from './governance/hr/daily-harvest.js';

export { WeeklyReview } from './governance/hr/weekly-review.js';
export type { AssessmentVerdict, AssessmentResult } from './governance/hr/weekly-review.js';

export { EvolutionEngine } from './governance/hr/evolution.js';
export type { EvolutionAction, EvolutionProposal } from './governance/hr/evolution.js';

export { ModuleHealthChecker } from './governance/architect/module-health.js';
export type { HealthCheckResult, HealthCheckDetail } from './governance/architect/module-health.js';

export { KnowledgeRefiner } from './governance/architect/knowledge-refine.js';
export type { GovernanceAction, GovernanceProposal } from './governance/architect/knowledge-refine.js';

export { ModuleSplitter } from './governance/architect/module-split.js';
export type { SplitPlan, NewModuleSpec } from './governance/architect/module-split.js';

// ─── Utils ───────────────────────────────────────────────────
export { resolveModel } from './utils/model-resolver.js';

export {
  // 基础读写
  readFileOptional,
  readTextFile,
  writeTextFile,
  writeFileSafe,
  appendToFile,
  // JSON
  readJsonFile,
  writeJsonFile,
  // 目录与路径
  ensureDir,
  pathExists,
  fileExists,
  listDirectories,
  listSubDirs,
  listFiles,
  // Markdown
  readMarkdownFiles,
} from './utils/file-utils.js';

export {
  // 常量
  AIWORKSPACE_DIR,
  MODULE_JSON,
  ARCHITECTURE_MD,
  CONTRACT_MD,
  INDEX_MD,
  CHANGELOGS_DIR,
  WORKFLOWS_DIR,
  // .aiworkspace 路径工具
  getAiWorkspacePath,
  getModuleJsonPath,
  getArchitecturePath,
  getContractPath,
  getChangelogsPath,
  getWorkflowsPath,
  getIndexPath,
  // 路径判断
  isAiWorkspacePath,
  isWorkspacePath,
  classifyPath,
  // 模块路径
  resolveModulePath,
  getModuleRelativePath,
  // 规范化
  normalizePath,
} from './utils/path-utils.js';

export { Logger, createLogger, getLogCollector, resetLogCollector, LogCollector } from './utils/logger.js';
export { persistDailyLogs, cleanupOldLogs } from './utils/logger.js';
export type { LoggerConfig, LogPersistenceConfig } from './utils/logger.js';

// Log types (re-exported from types/log.ts via logger.ts)
export { LogLevel, LOG_LEVEL_PRIORITY } from './utils/logger.js';
export type { LogEntry, LogFilter, LogExportFormat } from './utils/logger.js';

// ─── Model Management ─────────────────────────────────────────────────────────
export { ModelManager, getModelManager, resetModelManager } from './utils/model-manager.js';
export type { ModelInfo, ProviderGroup } from './utils/model-manager.js';
export {
  PROVIDER_CATALOG,
  findModelInfo,
  getDefaultModelForProvider,
  toQualifiedId,
  parseQualifiedId,
  costLabel,
  speedLabel,
} from './utils/model-catalog.js';
export type { ModelSpeed, ModelCost } from './utils/model-catalog.js';

// ─── Auth（外部服务凭据管理）────────────────────────────────────────────────
export { AuthManager } from './auth/auth-manager.js';
export { EncryptedFileStore } from './auth/store/encrypted-file-store.js';
export { CredentialRotator } from './auth/lifecycle/credential-rotator.js';
export { CredentialAudit } from './auth/audit/credential-audit.js';
export {
  getProvider,
  getSupportedTypes,
  registerProvider,
  apiKeyProvider,
  oauth2Provider,
  basicAuthProvider,
  bearerTokenProvider,
  sshKeyProvider,
  extractJwtPayload,
  isTokenExpired,
} from './auth/provider/index.js';
export {
  buildAuthContext,
  injectAsAuthHeader,
  injectAsEnvVars,
  injectAsToolParams,
  validateCredentialMeta,
  validateAll,
  encrypt,
  decrypt,
  isEncrypted,
  maskCredential,
  maskAuthHeader,
  maskEnvVar,
} from './auth/index.js';

// Auth 类型
export type {
  CredentialId,
  CredentialType,
  CredentialScope,
  CredentialMeta,
  AnyCredential,
  ApiKeyCredential,
  OAuth2Credential,
  BasicAuthCredential,
  SshKeyCredential,
  BearerTokenCredential,
  CredentialWithSecret,
  CreateCredentialInput,
  CredentialStore,
  AuthProvider,
  AuthValidationResult,
  AuthContext,
  CredentialAuditEntry,
  CredentialRotateResult,
  CredentialValidateResult,
} from './auth/types.js';

export type { InjectMode, InjectOptions } from './auth/injector/index.js';
export type { RotatorConfig } from './auth/lifecycle/credential-rotator.js';

// ─── User Auth（用户身份认证）───────────────────────────────────────────────
export { UserAuthManager } from './user-auth/user-auth-manager.js';
export { hashPassword, verifyPassword } from './user-auth/password-hash.js';
export { SessionManager, maskToken } from './user-auth/session-manager.js';
export {
  validateLoginRequest,
  validateRegisterRequest,
  validatePassword,
  validateUsername,
  validateEmail,
} from './user-auth/validator.js';

// User Auth 类型
export type {
  LoginRequest,
  LoginResult,
  RegisterRequest,
  UserProfile,
  UserRole,
  SessionInfo,
  PasswordPolicy,
  PasswordValidationResult,
  InputValidationResult,
  UserStore,
  UserRecord,
  UserSessionStore,
} from './user-auth/types.js';

// ─── App Factory ──────────────────────────────────────────────────────────────
export { createAgenticOs } from './app.js';
export type { AgenticOsOptions, AgenticOsInstance } from './app.js';
