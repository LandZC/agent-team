# Agent 配置规范

本文档定义了 agentic-os 中 Agent 配置文件的标准格式、字段说明和加载机制。

---

## 一、文件位置与命名

每个 Agent 的配置文件位于其目录下：

```
agents/
├── secretary/
│   ├── SOUL.md           # 角色人设（必须）
│   ├── IDENTITY.md       # 具体约束（必须）
│   ├── config.yaml       # 运行时配置（必须）
│   ├── memory/           # 经验记忆（可选）
│   └── skills/           # 技能目录（可选）
├── architect/
│   ├── SOUL.md
│   ├── IDENTITY.md
│   ├── config.yaml
│   └── skills/
│       ├── module-crud/
│       ├── arch-compliance/
│       └── knowledge-governance/
├── hr/
│   ├── ...
├── auditor/
│   ├── ...
└── programmer/
    ├── ...
```

**约定**：
- 文件名固定为 `config.yaml`（不是 `config.yml`）
- 与 `SOUL.md` / `IDENTITY.md` 同级目录
- YAML 格式，UTF-8 编码

---

## 二、完整 Schema

```yaml
# ─── 基础信息（必填）────────────────────────────────────────────────
id: string                    # Agent 唯一标识，与目录名一致
name: string                  # 显示名称
role: enum                    # 角色类型（见下方枚举）
description: string           # 一句话描述

# ─── LLM 配置（必填）──────────────────────────────────────────────
model:
  provider: string            # LLM 提供商（anthropic / openai / deepseek / google）
  name: string                # 模型名称（如 claude-sonnet-4-20250514）
  temperature: number         # 采样温度（0.0 ~ 1.0）
  maxTokens: number           # 最大输出 token 数

thinkingLevel: enum           # 推理深度（off / minimal / low / medium / high）

# ─── 轮次控制（必填）──────────────────────────────────────────────
maxTurns: number              # 单次任务最大轮次

# ─── System Prompt（必填）─────────────────────────────────────────
systemPrompt:                 # 按顺序拼接为 system prompt
  - source: string            # 文件路径（相对于 agent 目录）
    type: string              # 可选：文件类型（recent-memory 等）
    daysLimit: number          # 可选：记忆天数限制

# ─── 工具集（必填）────────────────────────────────────────────────
tools:
  builtIn: string[]           # 内置工具名称列表
  custom:                     # 自定义工具列表
    - name: string
      description: string

# ─── 权限矩阵（必填）─────────────────────────────────────────────
permissions:
  workspace:                  # workspace/（能力层）
    read: boolean
    write: boolean
    execute: boolean
  aiworkspace:                # .aiworkspace/（内容层）
    read: boolean
    write: boolean
    execute: boolean
  project:                    # 项目工作区（代码/资产）
    read: boolean
    write: boolean
    execute: boolean
  bash: boolean               # Shell 执行权限

# ─── 可选字段 ─────────────────────────────────────────────────────
writeExclusions: string[]     # 写权限排除路径（HR 专用）
outputFormat: object          # 输出格式规范（评审官专用）
skills:                       # 技能目录
  - path: string              # 技能路径（相对于 agent 目录）
    description: string       # 技能描述
```

---

## 三、字段详解

### 3.1 role 枚举

| 值 | 说明 |
|---|---|
| `secretary` | 秘书 — 唯一调度者 |
| `architect` | 架构师 — 内容层治理 |
| `hr` | HR — 能力层治理 |
| `auditor` | 评审官 — 独立审查 |
| `programmer` | 程序员 — 代码实现 |
| `worker` | 通用 work agent |

### 3.2 thinkingLevel 枚举

| 值 | 适用场景 |
|---|---|
| `off` | 简单指令执行，无需推理 |
| `minimal` | 轻量任务，快速响应 |
| `low` | 调度、分派类任务 |
| `medium` | 设计、评估、编码等中等复杂度任务 |
| `high` | 深度审查、复杂架构分析 |

### 3.3 temperature 参考值

| 范围 | 适用角色 |
|---|---|
| 0.0 ~ 0.3 | 程序员（代码需要确定性） |
| 0.3 ~ 0.5 | 架构师、评审官（决策需要严谨） |
| 0.5 ~ 0.7 | HR（人员判断需要灵活性） |
| 0.7 ~ 1.0 | 秘书（协调沟通需要自然度） |

### 3.4 systemPrompt 组装规则

运行时按数组顺序读取文件内容，拼接为完整的 system prompt：

```
[SOUL.md 内容]
---
[IDENTITY.md 内容]
---
[最近 N 天的 memory（如配置）]
```

特殊 type：
- `recent-memory`：从 `memory/` 目录读取最近 `daysLimit` 天的 `YYYY-MM-DD.md` 文件

### 3.5 权限矩阵对照表

```
              workspace/    .aiworkspace/   项目工作区    bash
─────────────────────────────────────────────────────────────
秘书           读写           读写           读写+执行     ✓
架构师         只读           读写           只读          ✗
HR            读写*          只读           只读          ✗
评审官         只读           只读           只读          ✗
程序员         只读           只读           读写+执行     ✓
─────────────────────────────────────────────────────────────
* HR 的 workspace 写权限排除核心 agent 目录
```

---

## 四、配置加载流程

### 4.1 加载优先级

```
1. agents/<agent-id>/config.yaml          # Agent 专属配置（最高优先级）
2. config/default.toml → [agent.<role>]   # 全局默认覆盖
3. config/default.toml → [agent.defaults] # 全局默认值
```

### 4.2 加载伪代码

```typescript
import { parse } from 'yaml';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

interface AgentYamlConfig {
  id: string;
  name: string;
  role: AgentRole;
  description: string;
  model: {
    provider: string;
    name: string;
    temperature: number;
    maxTokens: number;
  };
  thinkingLevel: ThinkingLevel;
  maxTurns: number;
  systemPrompt: SystemPromptSource[];
  tools: {
    builtIn: string[];
    custom: CustomTool[];
  };
  permissions: PermissionConfig;
  skills?: SkillRef[];
}

/**
 * 加载单个 Agent 的 YAML 配置
 */
async function loadAgentConfig(agentsDir: string, agentId: string): Promise<AgentYamlConfig> {
  const configPath = join(agentsDir, agentId, 'config.yaml');
  const raw = await readFile(configPath, 'utf-8');
  const config = parse(raw) as AgentYamlConfig;

  // 校验必填字段
  validateRequired(config, ['id', 'name', 'role', 'model', 'maxTurns', 'permissions']);

  // 确保 id 与目录名一致
  if (config.id !== agentId) {
    throw new Error(`Config id "${config.id}" does not match directory name "${agentId}"`);
  }

  return config;
}

/**
 * 合并全局默认值
 */
function mergeWithDefaults(
  agentConfig: AgentYamlConfig,
  globalDefaults: AgentDefaultsConfig,
  roleOverride?: AgentOverrideConfig
): AgentYamlConfig {
  return {
    ...agentConfig,
    model: {
      ...agentConfig.model,
      // 如果 agent config 未指定，回退到全局配置
      name: agentConfig.model.name ?? roleOverride?.model ?? globalDefaults.model,
    },
    maxTurns: agentConfig.maxTurns ?? roleOverride?.maxTurns ?? globalDefaults.maxTurns,
  };
}

/**
 * 组装 system prompt
 */
async function buildSystemPrompt(
  agentDir: string,
  sources: SystemPromptSource[]
): Promise<string> {
  const parts: string[] = [];

  for (const source of sources) {
    const sourcePath = join(agentDir, source.source);

    if (source.type === 'recent-memory') {
      // 读取最近 N 天的记忆文件
      const memories = await loadRecentMemory(sourcePath, source.daysLimit ?? 7);
      if (memories) parts.push(memories);
    } else {
      // 普通文件，直接读取
      const content = await readFile(sourcePath, 'utf-8');
      parts.push(content);
    }
  }

  return parts.join('\n\n---\n\n');
}
```

### 4.3 与现有 AgentLoader 的集成

`config.yaml` 与现有 `AgentLoader` 互补：

| 职责 | AgentLoader | config.yaml |
|------|-------------|-------------|
| 读取 SOUL.md / IDENTITY.md | ✅ | 引用路径 |
| 加载 skills | ✅ | 声明列表 |
| 加载 memory | ✅ | 声明策略 |
| LLM 配置（model / temperature） | ❌ | ✅ |
| 推理深度（thinkingLevel） | ❌ | ✅ |
| 权限矩阵 | 代码硬编码 | ✅ 声明式 |
| 工具集 | 代码硬编码 | ✅ 声明式 |
| 轮次控制 | ❌ | ✅ |

**推荐演进方向**：让 `AgentLoader` 读取 `config.yaml`，将当前硬编码的权限和工具选择改为配置驱动。

---

## 五、各角色配置速查

### 秘书（secretary）

```yaml
model: claude-sonnet-4 | temperature: 0.7 | thinkingLevel: low
maxTurns: 100
tools: read + write + edit + list + search + bash + spawn/track/steer
permissions: 全局读写+执行
```

### 架构师（architect）

```yaml
model: claude-sonnet-4 | temperature: 0.5 | thinkingLevel: medium
maxTurns: 50
tools: read + list + search（只读工具集）
permissions: workspace 只读 | .aiworkspace 读写 | project 只读 | bash ✗
skills: module-crud, arch-compliance, knowledge-governance
```

### HR

```yaml
model: claude-sonnet-4 | temperature: 0.6 | thinkingLevel: medium
maxTurns: 50
tools: read + write + edit + list + search
permissions: workspace 读写* | .aiworkspace 只读 | project 只读 | bash ✗
* 排除核心 agent 目录
```

### 评审官（auditor）

```yaml
model: claude-sonnet-4 | temperature: 0.4 | thinkingLevel: high
maxTurns: 30
tools: read + list + search（只读工具集）
permissions: 全局只读 | bash ✗
output: pass / conditional-pass / reject（证据驱动）
```

### 程序员（programmer）

```yaml
model: claude-sonnet-4 | temperature: 0.3 | thinkingLevel: medium
maxTurns: 80
tools: read + write + edit + list + search + bash（完整编码工具集）
permissions: workspace 只读 | .aiworkspace 只读 | project 读写+执行 | bash ✓
```

---

## 六、扩展：自定义 Work Agent

新增一个 work agent 只需创建对应目录和三个文件：

```bash
# 1. 创建 agent 目录
mkdir agents/my-agent

# 2. 创建三个必备文件
touch agents/my-agent/SOUL.md
touch agents/my-agent/IDENTITY.md
touch agents/my-agent/config.yaml
```

`config.yaml` 模板（通用 worker）：

```yaml
id: my-agent
name: 我的 Agent
role: worker
description: 描述此 agent 的专业能力

model:
  provider: anthropic
  name: claude-sonnet-4-20250514
  temperature: 0.5
  maxTokens: 8192

thinkingLevel: medium
maxTurns: 50

systemPrompt:
  - source: SOUL.md
  - source: IDENTITY.md

tools:
  builtIn:
    - read
    - write
    - edit
    - list
    - search
    - bash
  custom: []

permissions:
  workspace:
    read: true
    write: false
    execute: false
  aiworkspace:
    read: true
    write: false
    execute: false
  project:
    read: true
    write: true
    execute: true
  bash: true

skills: []
```

---

## 七、校验规则

加载 `config.yaml` 时应校验：

1. **id 一致性** — `config.id` 必须与目录名一致
2. **role 合法性** — 必须是 `AgentRole` 枚举值之一
3. **必填字段** — `id`、`name`、`role`、`model`、`maxTurns`、`permissions` 不可缺
4. **SOUL.md 存在** — `systemPrompt` 中引用的 `SOUL.md` 必须存在
5. **IDENTITY.md 存在** — 同上
6. **temperature 范围** — 必须在 `[0.0, 1.0]` 内
7. **maxTurns 正整数** — 必须 > 0
8. **权限矩阵完整** — `workspace`、`aiworkspace`、`project` 三个 zone 必须都有定义
