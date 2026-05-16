# agentic-os

基于 Pi SDK 的多 Agent 协作系统。通过**能力 × 内容最小化上下文模型**，实现可扩展、可治理的 Agent Team。

## 核心理念

每次执行 = 一个专业 Agent（能力上下文）× 一个 Module（内容上下文）。

- **能力维度**：Agent SOUL/IDENTITY + Skills + Memory → 跨项目复用
- **内容维度**：Module 知识三件套（architecture.md / contract.md / module.json）→ 跨 Agent 消费
- **双治理层**：HR 治理能力层，架构师治理内容层

## 项目结构

```
agentic-os/
├── packages/
│   ├── core/       # 核心编排层：Agent 模型、编排引擎、权限控制
│   ├── cli/        # CLI 界面：TUI 交互、命令体系
│   └── desktop/    # Desktop GUI（Phase 2）
├── agents/         # 预设 Agent 配置（SOUL.md / IDENTITY.md）
├── config/         # 默认配置模板
└── docs/           # 架构设计文档
```

## 安装

```bash
# 克隆仓库
git clone <repo-url>
cd agentic-os

# 安装依赖
npm install

# 构建
npm run build
```

## 使用

```bash
# 交互式模式
npx agentic-os start

# 单次执行
npx agentic-os run "你的任务描述"

# 查看状态
npx agentic-os status
```

## 开发

```bash
# 开发模式（启动 CLI）
npm run dev

# 类型检查
npm run check

# 运行测试
npm run test
```

## 角色体系

| 角色 | 职责 |
|------|------|
| 秘书 | 唯一调度者，拆解任务、派发、汇总 |
| 架构师 | 内容层治理，管辖 .aiworkspace/ |
| HR | 能力层治理，管辖 workspace/ |
| 评审官 | 独立审查，只读，批判性评估 |
| 程序员 | Work agent，按蓝图实现代码 |

## 技术栈

- **Runtime**: Node.js 20+
- **Language**: TypeScript (ESM)
- **SDK**: Pi Agent Core + Pi AI
- **Build**: tsup
- **Test**: vitest

## License

MIT
