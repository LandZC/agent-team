# agentic-os-cli — 对外契约

## 安装

```bash
npm install -g @agentic-os/cli
```

## 命令行接口

```bash
# 启动交互模式
aos

# 指定工作目录
aos --cwd <path>

# 指定 Agent 配置目录
aos --agents <dir>

# 恢复会话
aos --resume [session-id]

# 指定默认模型
aos --model <provider/model>

# 非交互模式
aos -p "<prompt>"

# Agent 管理
aos agents list
aos agents status
```

## 斜杠命令（交互模式内）

| 命令 | 说明 |
|------|------|
| `/agents` | 列出所有 Agent 及状态 |
| `/tasks` | 列出当前任务及状态 |
| `/status` | 总览 |
| `/focus <agent-id>` | 聚焦到某个 Agent 的输出 |
| `/intervene <agent-id>` | 直接向某个 Agent 发送消息 |
| `/cancel <task-id>` | 取消某个任务 |
| `/resume` | 恢复上次会话 |
| `/sessions` | 列出所有会话 |
| `/model <model>` | 切换模型 |
| `/compact` | 压缩上下文 |
| `/help` | 帮助 |
| `/quit` | 退出 |

## 使用方

| 使用方 | 使用方式 |
|--------|----------|
| 终端用户 | `aos` 命令启动 |
