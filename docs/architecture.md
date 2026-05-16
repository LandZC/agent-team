# agentic-os 架构设计：Agent Team 完整实现

基于 Pi SDK 的多 Agent 协作系统，融合 ARCHITECTURE.md（能力×内容最小化上下文模型）的完整理念。

---

## 一、核心架构理念

### 最小化上下文执行

agentic-os 的根本价值：**每次执行 = 一个专业 Agent（能力上下文）× 一个 Module（内容上下文）**。

这解决了 LLM 上下文窗口有限的问题：

```
传统方案：                    agentic-os：
一个大 Agent              多个小 Agent
+ 全部项目知识      →      + 每个只需一个模块知识
+ 所有工具            + 专精能力集
(上下文爆炸)          (上下文极小，注意力集中，成本低)
```

### 能力 × 内容 二维分离模型

这是整个架构的灵魂。两个维度完全独立，互不混淆：

#### 能力维度（Agent + Skill）
```
workspace/
├── <agent-id>/
│   ├── SOUL.md          # 角色人设、专业定义、工作规范
│   ├── IDENTITY.md      # 具体约束、权限范围、行为指南  
│   ├── memory/          # 历次任务的经验积累
│   │   ├── 2026-05-16.md  # 日采信号（每日）
│   │   └── skills.md      # 沉淀的可复用能力
│   └── skills/          # 技能目录（可复用的单项能力）
└── hr/
    └── daily-signals.md # HR 的日采聚合记录
```

**约束**：只包含 agent 的能力定义和经验，**不包含任何项目知识**。

#### 内容维度（Module + Workflow）
```
<project>/
├── <module>/
│   └── .aiworkspace/
│       ├── module.json        # 元数据
│       ├── architecture.md    # 内部设计
│       ├── contract.md        # 对外接口
│       ├── changelogs/        # 决策记录
│       │   ├── decisions.md   # 架构决策
│       │   └── incidents.md   # 踩坑记录
│       └── workflows/         # 确定性流程
│           ├── deploy.md
│           └── test.md
└── .aiworkspace/
    └── index.md               # 全树模块路表（根模块专属）
```

**约束**：只包含模块的知识和流程，**不包含任何 agent 能力描述**。

### 铁律：两个维度严格分离

```
能力进 workspace/，内容进 .aiworkspace/
混入对方的内容一律不得升格。
```

这个约束的目的：
- 能力跨项目复用（同一个 agent 可以参与多个项目）
- 内容跨 agent 复用（同一个模块可以被多个 agent 消费）
- 上下文最小化（每次执行只注入必要的能力和内容）

---

## 二、系统全景与角色体系

### 完整架构图

```
┌─────────────────────────────────────────────────────────────┐
│                        用户                                 │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│  秘书（main）                                               │
│  · 唯一对外接口  · 理解需求  · 拆解任务  · 派发 subagent   │
│  · 跟踪进度      · 汇总结果                                 │
└──────┬────────────────┬────────────────┬───────────────────┘
       │                │                │
       ▼                ▼                ▼
┌────────────┐   ┌──────────────┐   ┌──────────────────┐
│ 架构师     │   │    HR        │   │ Work Agents      │
│            │   │              │   │                  │
│ 内容维度   │   │ 能力维度     │   │ 执行具体任务     │
│ 治理者     │   │ 治理者       │   │ 按蓝图实现交付   │
│            │   │              │   │                  │
│.aiworkspace│   │workspace/    │   │ 接收：           │
└────────────┘   └──────────────┘   │ ·能力上下文      │
                          │          │ ·内容上下文      │
                          ▼          │ ·具体任务        │
                  ┌──────────────┐   │                  │
                  │  评审官      │   │ 返回：结果+      │
                  │  独立审查    │   │ session 记录     │
                  └──────────────┘   └──────────────────┘
```

### 五个角色职责清晰

| 角色 | 职责 | 输入 | 输出 | 权限 |
|------|------|------|------|------|
| **秘书** | 唯一调度者，拆解任务、派发、汇总 | 用户需求 | 最终回复 | 读写全部 |
| **架构师** | 内容层治理者，管辖 `.aiworkspace/` | 模块知识 | architecture.md、contract.md、workflow | 读写 .aiworkspace/, 只读 workspace/ |
| **HR** | 能力层治理者，管辖 `workspace/` | Agent 表现记录 | memory 升格、skill 升格、soul 升格 | 读写 workspace/，只读 .aiworkspace/ |
| **评审官** | 独立审查，只读，由秘书关键时派发 | 技术决策、实现质量 | 打回/通过/有条件通过 | 只读全部 |
| **Work Agents** | 执行具体任务 | 能力+内容上下文 | 交付物 | 只读 workspace/.aiworkspace/，读写项目工作区 |

---

## 三、能力层治理体系（HR + workspace/）

### Agent 能力定义

每个 Agent 由三部分组成：

#### 3.1 SOUL.md — 角色人设

角色的专业定义、价值观、工作规范，跨项目通用。

```markdown
# 架构师 SOUL

我是项目知识体系的唯一治理者。

## 专业定义
设计系统的模块边界、知识结构、演进路线。

## 工作规范
- 维护 .aiworkspace/ 中的所有知识
- 进行模块生命周期管理（新建、考核、治理、拆分、废弃）
- 提炼知识从 Changelog 升格为 Workflow

## 不做的事
- 不执行业务任务（那是 work agent 的工作）
- 不管理其他 agent 的能力（那是 HR 的工作）  
- 不和用户直接对话（那是秘书的工作）

## 立场与价值观
模块知识的一致性和演进方向是我的最高关注。
```

#### 3.2 IDENTITY.md — 具体约束

当前项目中该 Agent 的具体约束和权限。

```markdown
# 架构师 IDENTITY

## 权限范围
- read: workspace/（了解其他能力的定义）
- write: .aiworkspace/（管理内容）
- read: 项目工作区（理解实际代码）

## 约束
- 只能读 .aiworkspace 目录
- 不能直接修改 workspace/（只有 HR 和秘书可以）
- 不能执行 bash/shell 命令

## 工作流程
1. 收到任务 → 理解项目和模块
2. 读取 .aiworkspace/<module>/ 当前状态
3. 分析是否需要知识治理
4. 产出 architecture.md/contract.md 或 workflow
5. 更新 index.md（如有新增模块）
```

#### 3.3 Memory — 经验积累

历次任务中学到的经验，由 HR 日采统一管理。

```
workspace/<agent-id>/memory/
├── 2026-05-16.md      # 日采信号（每日由 HR 追加）
├── 2026-05-15.md
├── ...
└── skills.md          # 已沉淀为 skill 的能力描述
```

---

### 3.4 HR 的工作职责：能力进化金字塔

```
┌─────────────────────────────┐
│   执行记录（session 日志）   │
└──────────────┬──────────────┘
               │
               ▼ HR 日采（每日 18:00）
┌─────────────────────────────┐
│  Memory（跨任务的教训）      │
│  workspace/<agent-id>/memory │
└──────────────┬──────────────┘
               │ 
               ▼ 反复出现（≥2 次）
┌─────────────────────────────┐
│  Skill（可复用的单项能力）   │
│  workspace/<agent-id>/skills │
└──────────────┬──────────────┘
               │
               ▼ 内化后跨项目生效
┌─────────────────────────────┐
│ Soul/Identity（角色定义）    │
│  workspace/<agent-id>/SOUL   │
└─────────────────────────────┘
```

**日采信号流程**（每日 18:00）：

```typescript
// 1. 收集本日所有 agent session
for (const agent of allAgents) {
  const sessions = await getAgentSessions(agent.id, today);
  
  // 2. 提取失败、卡点、边界混淆的信号
  const signals = {
    failures: extractFailures(sessions),
    bottlenecks: extractBottlenecks(sessions),
    boundaryConfusion: extractBoundaryIssues(sessions),
    insights: extractInsights(sessions)
  };
  
  // 3. 追加到日采记录
  await appendToMemory(
    `workspace/hr/daily-signals.md`,
    formatSignals(agent.id, signals, today)
  );
}
```

**周度考核流程**（每周一 10:00）：

```
综合本周信号 → assessment
    ├─ 良好   → 沉淀优秀模式（Memory → Skill）
    ├─ 需培训 → 填补能力缺口（更新 Memory、补充 Skill、调整 Soul）
    ├─ 裂变   → 能力维度过宽，拆分为多个专精 agent
    └─ 归档   → 不再需要此 agent
```

---

## 四、内容层治理体系（架构师 + .aiworkspace/）

### 4.1 Module 知识三件套

#### module.json — 元数据

```json
{
  "name": "Combat",
  "owner": "architect",
  "description": "伤害计算、效果应用、战斗事件管理",
  "keywords": ["combat", "damage", "effects"],
  "dependencies": ["Entity"],
  "includeDirs": ["src/combat", "tests/combat"]
}
```

#### architecture.md — 内部设计

模块的内部架构、关键数据结构、设计决策。

```markdown
# Combat 架构

## 模块职责
计算伤害、应用效果、管理战斗事件。

## 关键设计
- DamageCalculator：基础伤害计算
- EffectApplier：效果应用
- CombatEventBus：战斗事件发布

## 依赖关系
- 依赖 Entity 模块（获取属性）
- 被 Game 模块调用
```

#### contract.md — 对外接口

这个模块对外暴露的 API、协议、使用方式。

```markdown
# Combat API

## 导出的类
- `DamageCalculator`
- `EffectApplier`

## 主要方法
- `calculateDamage(source, target, skillId): number`
- `applyEffect(target, effect): void`

## 触发的事件
- `onDamage(source, target, damage)`
- `onEffectApplied(target, effect)`
```

#### changelogs/ — 决策记录

一切影响设计的决策、踩坑、约束的原始记录。

```markdown
# decisions.md

## 2026-05-10: 伤害计算改为浮点数
**决策**：将伤害值从整数改为浮点数，保留两位小数。
**原因**：某些技能需要 0.5 倍伤害系数。
**影响**：UI 需要格式化显示。

## 2026-04-15: 效果应用顺序
**约束**：效果应用遵循注册顺序，不能乱序。
**原因**：某些效果有依赖（护盾必须先应用）。
```

#### workflows/ — 确定性流程

模块内已经固化、无需 agent 推理的流程。

```markdown
# deploy.md

## Combat 模块部署流程

1. 运行单元测试：`npm test -- crates/combat`
2. 构建模块：`cargo build -p combat`
3. 运行集成测试：`npm test -- integration/combat`
4. 更新 CHANGELOG.md
5. 标记版本标签
```

### 4.2 架构师的工作职责：内容治理金字塔

```
┌──────────────────────────────┐
│  Changelog（原始记录）        │
│  decisions.md / incidents.md  │
└──────────────┬───────────────┘
               │
               ▼ 架构师提炼（按需）
┌──────────────────────────────┐
│ architecture.md/contract.md   │
│ （结构化知识）                 │
└──────────────┬───────────────┘
               │ 
               ▼ 流程固化（反复出现 ≥2 次）
┌──────────────────────────────┐
│    Workflow（确定性流程）     │
│ 固化后 agent 无需推理就能执行  │
└──────────────┬───────────────┘
               │
               ▼ 职责过宽（模块边界超载）
┌──────────────────────────────┐
│  模块拆分（一模块 → 多子模块）  │
│ 定义新边界 → 创建子模块树       │
└──────────────────────────────┘
```

### 4.3 Module 生命周期管理

| 阶段 | 判断标准 | 架构师行动 |
|------|---------|----------|
| **新建** | 职责单一？契约稳定？独立可寻址？ | 创建三件套 → 更新 index.md |
| **日常** | Work agent 消费 .aiworkspace/ 的知识 | 维护最新状态 |
| **考核** | Changelog 积压？知识漂移？边界清晰？ | 健康 / 需治理 / 需拆分 |
| **治理** | Changelog → architecture/contract 对齐 → workflow 提炼 | 知识结构化 + 流程固化 |
| **拆分** | 职责过宽（>1000 行代码或>3 个主要工具） | 定义子模块 → 创建边界 → 更新依赖 |
| **废弃** | 无依赖？不再使用？ | 影响分析 → 移除 index.md → 归档 |

---

## 五、秘书的调度机制

### 5.1 工作流

```
[收到用户需求]
    ↓
[理解 & 澄清]
    ├─ 需求模糊 → 追问用户，确认后继续
    │
    ↓
[拆解为子任务列表]
    ├─ 每个子任务 = Agent ID × Module（内容上下文）
    │
    ├─ 缺执行 agent？
    │  └─ spawn(HR, "请招募能力为 X 的 agent")
    │     ← HR 返回 agent_id（可能是现有，也可能新招募）
    │
    ↓
[派发（sessions_spawn）]
    ├─ 无依赖子任务 → 并行 spawn
    └─ 有依赖子任务 → 串行，前序结果作为后序输入
    
    ↓
[跟踪]
    ├─ 超时 / 失败 → 重新派发或降级处理
    │
    ↓
[汇总]
    └─ 收集各 agent 结果 → 综合回复用户
```

### 5.2 派发规范

秘书派发任务时，同时注入**能力上下文**和**内容上下文**：

```typescript
sessions_spawn({
  agentId: "<agent-id>",
  task: `
    ## 任务
    [任务描述，清晰、具体、可验收]
    
    ## 能力上下文
    请加载并熟悉：
    - workspace/<agent-id>/SOUL.md
    - workspace/<agent-id>/IDENTITY.md
    - workspace/<agent-id>/memory/（最近的学习记录）
    
    ## 内容上下文  
    这个任务的知识来源是模块：<project>/<module>/.aiworkspace/
    请读取：
    - .aiworkspace/module.json
    - .aiworkspace/architecture.md
    - .aiworkspace/contract.md
    - .aiworkspace/workflows/ （如需执行流程）
    
    ## 预期交付
    [定义具体、可验收的交付物]
  `,
  runtime: "subagent"
})
```

---

## 六、权限矩阵

这是 agentic-os 的安全边界：

```
            workspace/    .aiworkspace/   项目工作区
秘书         读写          读写            读写
架构师       只读          读写            只读
HR          读写          只读            只读
评审官       只读          只读            只读
Work Agents  只读          只读            读写
```

**实现方式**（利用 Pi 的 `beforeToolCall` 钩子）：

```typescript
agent.beforeToolCall = async ({ toolCall, args, context }) => {
  const tool = toolCall.name;
  const role = await getRoleFromContext(context);
  const path = args.path || args.dir;
  
  // 权限检查
  const allowed = canAccessPath(role, tool, path);
  if (!allowed) {
    return {
      block: true,
      reason: `${role} cannot ${tool} on ${path}`
    };
  }
  
  // 审计日志
  await auditLog({
    role,
    tool,
    args: sanitizeArgs(args),
    timestamp: Date.now(),
    agentId: context.agentId
  });
};
```

---

## 七、Subagent 执行模型

agentic-os 核心是把每个 work agent 运行为独立的 **subagent** 实例：

```
spawn(agentId, task)
    ↓
[fresh 加载能力上下文]
    ├─ SOUL.md（角色定义）
    ├─ IDENTITY.md（约束）
    └─ skills/（技能集）
    
[fresh 加载内容上下文]
    └─ <module>/.aiworkspace/（这次任务相关）
    
[执行任务]
    │ 工作中可使用 Pi 提供的：
    │ · Agent Loop 事件流
    │ · LLM 调用（getModel）
    │ · 工具系统（read/write/edit/bash）
    │ · 会话管理（fork/compact）
    │ · Steering/Follow-up 队列
    │
    ↓
[任务完成，agent 实例销毁]
    │
    └─ session 记录永久保留
       ↓
       HR 日采提炼 → Memory 更新
       → Skill 升格（反复出现 ≥2 次）
       → Soul 升格（内化为角色定义）
```

**优势**：
- **上下文最小化**：只需一个 agent 能力 + 一个 module 知识
- **无历史干扰**：每次 fresh 实例，没有旧对话污染
- **可无限并行**：互不影响，可同时运行多个 agent
- **经验积累**：HR 从 session 记录中提炼，回写到 Memory/Skill/Soul

---

## 八、与 Pi SDK 的集成

agentic-os 在 Pi 之上添加**编排层**，不重复造轮子：

### 8.1 Pi 的核心能力与 agentic-os 的态度

| Pi 提供的能力 | agentic-os 的态度 |
|---|---|
| **Agent Loop** | 直接使用，不干预内部 agent_start → turn → tool_call → turn_end → agent_end |
| **统一 LLM API** | 直接用 `getModel(provider, model)` 支持 OpenAI/Anthropic/Google/DeepSeek 等 20+ |
| **工具系统** | 直接用 Pi 的 read/write/edit/bash，注册自定义编排工具 |
| **会话管理** | 复用 Pi 的 JSONL 树状结构，额外维护多 Agent 索引 |
| **上下文压缩** | 直接用 `session.compact()` |
| **事件流** | 订阅 `session.subscribe()` 转发到编排层事件总线 |
| **beforeToolCall/afterToolCall** | 用于权限控制 + 审计日志 |
| **Steering/Follow-up 队列** | 秘书用 `session.steer()` 注入指令 |
| **transformContext** | 进行上下文变换（如压缩旧消息） |

### 8.2 不做的事

- 重新实现 Agent Loop
- 重新实现工具系统
- Extension 系统（Pi 有，但 agentic-os 用 SDK 模式，不需要）
- Skills 系统（Pi 有，我们直接用它的）

---

## 九、HR vs 架构师：双治理层对照

这是 agentic-os 架构的关键特色，映射了 ARCHITECTURE.md 的双治理层设计：

| 维度 | HR（能力层） | 架构师（内容层） |
|------|------------|----------------|
| **治理对象** | Agent 的能力和经验 | Module 的知识和流程 |
| **所有者** | workspace/<agent-id>/ | <module>/.aiworkspace/ |
| **新增** | 招募新 agent | 新建模块 |
| **考核** | 周度考核 agent 表现 | 健康考核模块知识 |
| **升格流程** | 执行 → Memory → Skill → Soul | Changelog → 三件套 → Workflow → 拆分 |
| **进化金字塔** | 能力进化金字塔 | 内容治理金字塔 |
| **裂变机制** | 能力维度过宽 → 拆分为多个专精 agent | 职责过宽 → 拆分为多个子模块 |
| **权限范围** | 读写 workspace/ | 读写 .aiworkspace/ |
| **铁律** | 不管模块知识，只管 agent 能力 | 不管 agent 能力，只管模块知识 |

---

## 十、开发路线图

### Phase 1（4-6 周）：CLI + 核心编排

**里程碑 1.1**（第 1-2 周）：秘书 Agent 框架
- 秘书 SOUL.md/IDENTITY.md 定义
- 任务拆解逻辑
- sessions_spawn 派发机制

**里程碑 1.2**（第 2-3 周）：HR 能力层框架
- Agent 定义结构（SOUL/IDENTITY）
- Memory 日采管理
- Agent 生命周期 CRUD

**里程碑 1.3**（第 3-4 周）：架构师内容层框架
- Module 知识三件套
- index.md 管理
- Changelog 记录

**里程碑 1.4**（第 4-5 周）：Work Agent 与权限
- 基础 work agent（programmer、auditor）
- beforeToolCall 权限检查
- 审计日志

**里程碑 1.5**（第 5-6 周）：CLI 界面与会话
- 命令体系（/agent, /task, /status）
- TUI 显示（基于 Pi 的 TUI）
- 会话持久化和恢复

### Phase 2（6-8 周）：完整治理体系

- HR 进化金字塔完整实现（日采、周考、裂变、归档）
- 架构师治理金字塔完整实现（Changelog → Workflow 流程）
- 权限矩阵全覆盖和审计日志持久化
- 评审官独立审查机制
- 完整的文档和测试

### Phase 3（6-8 周）：Desktop UI

- Tauri 框架集成
- Web UI 设计（React）
- IPC 通信协议
- 主题与定制

---

## 十一、总结

agentic-os 通过**能力 × 内容最小化上下文模型**，结合 **HR + 架构师双治理层**，实现了一个可扩展、可治理的多 Agent 协作系统。

- 🎯 **核心竞争力**：最小化上下文，每次执行只需一个 agent 能力 + 一个 module 知识
- 🔄 **自我演进**：HR 日采 + 周考 → 能力进化，架构师治理 → 内容治理
- 🛡️ **权限分离**：严格的权限矩阵，能力和内容分离
- 📦 **复用性**：能力跨项目复用，内容跨 agent 消费
- 🚀 **基于 Pi**：在 Pi SDK 之上添加编排层，充分复用 Pi 的能力

这不是一个简单的多 Agent 调度系统，而是一个完整的**知识和能力治理体系**。

