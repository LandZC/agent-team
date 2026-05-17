# agentic-os 使用说明

## 📋 目录

- [快速开始](#快速开始)
- [系统架构](#系统架构)
- [CLI 使用](#cli-使用)
- [Desktop 应用](#desktop-应用)
- [SDK 集成](#sdk-集成)
- [配置指南](#配置指南)
- [常见问题](#常见问题)

---

## 🚀 快速开始

### 前置要求

- Node.js 20+ 
- npm 或 yarn
- Git
- Rust 1.70+（仅 Desktop 版本需要）

### 安装

```bash
# 克隆仓库
git clone <repo-url>
cd agent-team

# 安装依赖
npm install

# 构建
npm run build

# 类型检查
npm run check

# 运行测试
npm run test
```

### 快速体验（CLI 模式）

```bash
# 1. 进入 CLI 包
cd packages/cli

# 2. 启动交互会话
npm run dev

# 3. 输入你的需求，例如：
# "把 auth 模块拆成 login 和 register 两个子模块"
# 秘书会自动拆解任务、派发给架构师，并汇总结果
```

---

## 🏗️ 系统架构

### 五角色体系

```
用户
  ↓
秘书 (main agent) — 唯一对外接口，理解需求、拆解任务、派发、汇总
  ├→ 架构师 — 管理 .aiworkspace/，设计模块、知识治理
  ├→ HR — 管理 workspace/，评估 Agent、升格能力
  ├→ 程序员 — 按蓝图实现代码
  └→ 评审官 — 独立审查，质量把控
```

### 双维度治理

**能力维度（workspace/）** — Agent 的专业能力
- 每个 Agent 有 SOUL.md（人设）和 IDENTITY.md（约束）
- 跨项目复用，由 HR 管理

**内容维度（.aiworkspace/）** — 项目的知识体系
- 每个模块有 architecture.md、contract.md、module.json
- 跨 Agent 消费，由架构师管理

### 技术栈

| 层级 | 组件 | 技术 |
|------|------|------|
| UI | CLI | TypeScript + Pi TUI |
| UI | Desktop | Tauri v2 + React + TailwindCSS |
| Core | 编排引擎 | TypeScript + EventEmitter |
| SDK | Pi SDK | pi-agent-core、pi-ai、pi-coding-agent |
| 构建 | 工具 | tsup、cargo、vite |

---

## 💻 CLI 使用

### 基本命令

```bash
# 启动交互会话（主要使用方式）
npm run dev

# 或用全局命令（安装后）
agentic-os
```

### 交互模式

进入 CLI 后，你会看到：

```
┌─────────────────────────────────────────────────────┐
│ agentic-os — Agent Team Coordinator                 │
│                                                     │
│ 秘书已就绪。请输入你的需求。                          │
└─────────────────────────────────────────────────────┘

左侧：Agent 列表（架构师、HR、程序员、评审官）
中央：Task 看板（待办、进行中、完成）
右侧：实时日志（Agent 的执行日志）

> 输入需求（或 :help 查看命令）：
```

### 常用指令

```bash
# 1. 发送一个需求
> 重构 src/utils.ts，拆成 string、array、object 三个模块

# 2. 查看 Agent 状态
> :agents status

# 3. 查看当前任务
> :tasks list

# 4. 查看特定 Agent 的能力
> :agent architect skills

# 5. 取消正在执行的任务
> :task cancel <task-id>

# 6. 查看日志
> :logs last 50

# 7. 退出
> :quit
```

### 命令行参数

```bash
# 指定工作目录
agentic-os --cwd /path/to/project

# 指定 Agent 配置目录
agentic-os --agents ./custom-agents

# 非交互模式（单次执行）
agentic-os -p "你的需求"

# 恢复上一次会话
agentic-os --resume

# 列出可用 Agent
agentic-os agents list

# 查看 Agent 状态
agentic-os agents status
```

---

## 🖥️ Desktop 应用

### 启动 Desktop 版本

```bash
# 进入 Desktop 包
cd packages/desktop

# 开发模式（热重载）
npm run tauri:dev

# 构建生产版本
npm run tauri:build
```

### Desktop UI 界面

#### 主界面布局

```
┌─────────────────────────────────────────────────────────┐
│ ≡  agentic-os  [project-1] 🔍 Cmd+K                   │  Title Bar
├─────────────────────────────────────────────────────────┤
│                                                         │
│ ┌──────────────┐ ┌───────────────────┐ ┌─────────────┐ │
│ │   Agents     │ │   Task Flow       │ │   Logs      │ │
│ │              │ │                   │ │             │ │
│ │ • Architect  │ │ [Pending]         │ │ 14:30 info: │ │
│ │ • HR         │ │ Design System     │ │ Agent       │ │
│ │ • Programmer │ │                   │ │ spawned...  │ │
│ │ • Auditor    │ │ [Running]         │ │             │ │
│ │              │ │ Implement UI      │ │ 14:31 debug:│ │
│ │ ⊕ New Agent  │ │ (programmer)      │ │ Task        │ │
│ └──────────────┘ │                   │ │ assigned    │ │
│                  │ [Completed]       │ │             │ │
│ Projects:        │ Core Setup        │ │             │ │
│ • agent-team     │ (programmer)      │ │             │ │
│ • project-x      │                   │ │             │ │
│                  │ ⊕ New Task        │ │             │ │
│                  └───────────────────┘ └─────────────┘ │
├─────────────────────────────────────────────────────────┤
│ ✓ Ready  |  4 agents online  |  3 tasks in progress    │  Status Bar
└─────────────────────────────────────────────────────────┘
```

#### 核心功能

**左侧 - Agent 列表**
- 查看所有 Agent 的状态（idle、working、error）
- 点击 Agent 查看详情（能力、历史任务、内存）
- 拖拽 Task 到 Agent 进行分配

**中央 - Task 看板**
- 看板视图：Pending → Running → Completed
- 每个 Task Card 显示：标题、优先级、当前 Agent、进度
- 点击 Task 查看详情、日志、中止执行

**右侧 - 实时日志**
- 所有 Agent 的执行日志流
- 按 Agent 过滤
- 按日志级别过滤（info、debug、warn、error）
- 导出日志

#### 快捷键

| 快捷键 | 功能 |
|--------|------|
| `Cmd+K` / `Ctrl+K` | 打开命令面板 |
| `Cmd+N` / `Ctrl+N` | 新建 Task |
| `Cmd+,` / `Ctrl+,` | 打开设置 |
| `Cmd+Q` / `Ctrl+Q` | 退出应用 |
| `Tab` | 切换面板 |
| `⌫` / `Delete` | 删除选中 Task |

#### 设置面板

```
┌─ Settings ──────────────────────────┐
│ General                             │
│  ☑ Auto-assign tasks               │
│  ☑ Show notifications              │
│  ☑ Enable detailed logging         │
│                                    │
│ Model Configuration                 │
│  Default Model: deepseek-v3        │
│  Temperature: 0.7                  │
│  Max Tokens: 4000                  │
│                                    │
│ Appearance                          │
│  Theme: ○ Light  ◉ Dark            │
│  Font Size: [---●---]              │
│                                    │
│ API Keys                            │
│  Deepseek API Key: [••••••••••]     │
│  Anthropic API Key: [••••••••••]    │
│                                    │
│          [Save]  [Cancel]          │
└─────────────────────────────────────┘
```

---

## 📦 SDK 集成

### 作为 Node.js 库使用

```typescript
import {
  createOrchestrator,
  AgentRegistry,
  TaskManager,
} from '@agentic-os/core';

// 创建编排器
const orchestrator = await createOrchestrator({
  agentConfigDir: './agents',       // Agent 配置目录
  workDir: process.cwd(),           // 工作目录
  model: 'deepseek-v3',             // 默认模型
  provider: 'deepseek',             // LLM provider
});

// 订阅事件
orchestrator.on('task:created', (event) => {
  console.log('新任务:', event.taskId);
});

orchestrator.on('agent:message', (event) => {
  console.log(`[${event.agentId}]`, event.message);
});

// 发送用户请求
const result = await orchestrator.prompt(
  '把 auth 模块拆成 login 和 register'
);

console.log('结果:', result.output);
console.log('耗时:', result.totalDurationMs, 'ms');

// 清理
orchestrator.dispose();
```

### 事件类型

```typescript
interface OrchestratorEvents {
  // 任务生命周期
  'task:created': { taskId: string; title: string };
  'task:assigned': { taskId: string; agentId: string };
  'task:progress': { taskId: string; message: string };
  'task:completed': { taskId: string; result: string };
  'task:failed': { taskId: string; error: string };

  // Agent 生命周期
  'agent:spawned': { agentId: string; role: string };
  'agent:message': { agentId: string; message: string };
  'agent:idle': { agentId: string };
  'agent:error': { agentId: string; error: string };

  // 编排决策
  'plan:created': { tasks: TaskDefinition[] };
}
```

### 自定义 Agent

在 `agents/` 目录下创建新的配置文件：

```yaml
# agents/data-analyst/config.yaml
name: data-analyst
displayName: 数据分析师
description: 分析数据、生成报告

model: deepseek-v3
thinkingLevel: high

systemPrompt: |
  你是一个专业的数据分析师。
  你擅长：
  - SQL 查询和数据探索
  - 数据可视化设计
  - 统计分析和预测
  - 生成数据报告

tools:
  - bash
  - read
  - write

permissions:
  fileRead: true
  fileWrite: true
  bash: true
  network: false

maxTurns: 100
```

---

## ⚙️ 配置指南

### 环境变量

```bash
# 必需
DEEPSEEK_API_KEY=sk_live_...          # Deepseek LLM API key
# 或
ANTHROPIC_API_KEY=sk-ant-...          # Anthropic Claude API key

# 可选
OPENAI_API_KEY=sk-...                 # OpenAI API key
RUST_BACKTRACE=1                      # 调试模式
```

### Agent 配置格式

```yaml
name: <agent-id>              # 唯一标识符（小写+连字符）
displayName: <显示名>          # 中文显示名
description: <描述>            # Agent 的职责描述

model: <model-id>             # LLM 模型，如 deepseek-v3
provider: <provider>          # LLM 提供商，如 deepseek
thinkingLevel: low|medium|high # 思考深度（影响 token 消耗）

systemPrompt: |               # Agent 的角色定义
  你是...
  你的职责是...
  你擅长...

tools:                        # 可用工具列表
  - read
  - write
  - bash
  - list_files

permissions:                  # 权限配置
  fileRead: true
  fileWrite: true
  bash: true
  network: false

maxTurns: 50                  # 单个任务的最大回合数
```

### 项目配置

在项目根目录创建 `agentic-os.config.json`：

```json
{
  "workspacePath": "./workspace",
  "projectPath": ".",
  "defaultModel": "deepseek-v3",
  "defaultProvider": "deepseek",
  "taskTimeoutMs": 300000,
  "maxConcurrency": 5,
  "maxRetries": 2,
  "agents": {
    "secretary": {
      "enabled": true,
      "model": "deepseek-v3"
    }
  }
}
```

---

## ❓ 常见问题

### Q1: 如何创建自定义 Agent？

**A:** 在 `agents/` 目录下创建新的文件夹和 `config.yaml`：

```bash
mkdir agents/my-agent
cat > agents/my-agent/config.yaml << EOF
name: my-agent
displayName: 我的 Agent
...
EOF
```

然后在 CLI 中使用 `:agents list` 查看是否加载成功。

### Q2: 如何修改 Agent 的能力？

**A:** 编辑对应的 `config.yaml` 文件，修改 `systemPrompt` 或 `tools`，然后重启应用。

### Q3: 任务执行失败了怎么办？

**A:** 
1. 查看右侧日志面板，找出错误信息
2. 检查 Agent 的配置（model、API key、权限）
3. 检查工作目录的权限
4. 重新尝试，或修改任务描述

### Q4: 如何导出执行结果？

**A:** 
- CLI：结果会自动打印到终端
- Desktop：点击 Task → "导出结果" → 选择格式（JSON、Markdown）
- SDK：从 `orchestrator.prompt()` 的返回值中获取

### Q5: 可以离线使用吗？

**A:** 不能。agentic-os 依赖 LLM API（Deepseek、Anthropic 等），需要网络连接。本地离线版本需要集成开源 LLM（如 Ollama）。

### Q6: 如何调试 Agent 的执行过程？

**A:**
```bash
# 启用详细日志
RUST_BACKTRACE=1 npm run tauri:dev

# 在代码中添加日志
// packages/core/src/... 
logger.debug('message', { data });
```

### Q7: Desktop 应用无法启动？

**A:** 
1. 确保 Rust 环境已安装：`rustc --version`
2. 清理构建缓存：`rm -rf packages/desktop/src-tauri/target`
3. 重新安装依赖：`npm install`
4. 查看完整错误：`RUST_BACKTRACE=full npm run tauri:dev`

### Q8: 如何在生产环境部署？

**A:**
```bash
# 构建 Desktop 应用
cd packages/desktop
npm run tauri:build

# 构建 CLI 应用
npm run build

# 生成的可执行文件在 src-tauri/target/release/
```

---

## 📚 更多资源

- **架构文档**: `docs/architecture.md`
- **API 文档**: `packages/core/README.md`
- **Agent 配置示例**: `agents/*/config.yaml`
- **测试用例**: `test/integration/`
- **故障排查**: `docs/troubleshooting.md`

---

## 🤝 贡献指南

欢迎提交 Issue 和 PR。请确保：
1. 代码通过类型检查：`npm run check`
2. 通过测试：`npm run test`
3. 遵循代码风格

---

## 📄 许可证

MIT
