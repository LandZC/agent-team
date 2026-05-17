# 模型选择与切换功能

## 概述

agentic-os 支持动态模型选择，覆盖以下三个层次：

```
Task 指定 > Agent 默认配置 > 系统当前（ModelManager 状态）
```

## 1. 核心层（`@agentic-os/core`）

### ModelCatalog（`src/utils/model-catalog.ts`）

维护所有 provider 支持的模型列表及元数据：

```typescript
import { PROVIDER_CATALOG, findModelInfo } from '@agentic-os/core';

// 查找模型信息
const info = findModelInfo('anthropic/claude-opus-4-20250514');
// { displayName: 'Claude Opus 4', speed: 'slow', cost: 'very-high', ... }
```

**支持的模型：**
- **Anthropic**: claude-opus-4, claude-sonnet-4, claude-3-5-sonnet, claude-haiku-4-5, claude-3-5-haiku
- **OpenAI**: gpt-4o, gpt-4o-mini, o3, o4-mini
- **DeepSeek**: deepseek-chat (V3), deepseek-reasoner (R1)

### ModelManager（`src/utils/model-manager.ts`）

全局单例，管理当前模型状态：

```typescript
import { getModelManager } from '@agentic-os/core';

const manager = getModelManager();

// 查看可用模型（根据已配置的 API Key 过滤）
const providers = manager.getAvailableProviders();
const models = manager.getAvailableModels();

// 切换模型（影响所有新任务）
manager.setCurrentModel('deepseek/deepseek-chat');

// 重置为系统默认
manager.resetToDefault();

// 格式化展示
console.log(manager.formatAvailableModels());
console.log(manager.formatModelInfo('anthropic/claude-opus-4-20250514'));
```

**API Key 环境变量：**
| Provider | 环境变量 |
|----------|---------|
| Anthropic | `ANTHROPIC_API_KEY` |
| OpenAI | `OPENAI_API_KEY` |
| DeepSeek | `DEEPSEEK_API_KEY` / `CLAW_DEEPSEEK_API_KEY` |

### Agent 默认模型（`config.yaml`）

每个 Agent 的 `config.yaml` 中可指定默认模型：

```yaml
model:
  provider: anthropic
  name: claude-sonnet-4-20250514
```

AgentLoader 会自动读取并将其转换为 qualified ID（`anthropic/claude-sonnet-4-20250514`），存储在 `AgentDefinition.defaultModel` 字段中。

### Task 级别模型

`TaskDefinition` 新增 `model` 字段：

```typescript
const task: TaskDefinition = {
  // ...
  model: 'anthropic/claude-opus-4-20250514', // 此 Task 使用最强模型
};
```

优先级：`task.model` > `agent.defaultModel` > `ModelManager.currentModel`

## 2. CLI 模式

### `:model` 命令

在交互式 REPL 中使用：

```
task [Claude Sonnet 4]> :model list
可用模型：

Anthropic:
  - anthropic/claude-opus-4-20250514
      性能最强，推理最深，成本最高
▶ - anthropic/claude-sonnet-4-20250514 (当前, 推荐)
      性能与成本的最佳平衡，推荐日常使用
  ...

DeepSeek:
  - deepseek/deepseek-chat (推荐)
      强大的通用模型，成本极低

  当前模型: anthropic/claude-sonnet-4-20250514

task [Claude Sonnet 4]> :model set deepseek/deepseek-chat
✅ 已切换至 deepseek/deepseek-chat
   强大的通用模型，成本极低
   (之前: anthropic/claude-sonnet-4-20250514)

task [DeepSeek V3]> :model info anthropic/claude-opus-4-20250514
📦 Claude Opus 4 (anthropic/claude-opus-4-20250514)

描述：性能最强，推理最深，成本最高
擅长：复杂推理、长文档分析、精密编码
速度：🐢 较慢
成本：🔴 最贵
上下文：200K tokens

task [DeepSeek V3]> :model reset
✅ 已重置为系统默认模型: anthropic/claude-sonnet-4-20250514
```

**支持模糊匹配：**
```
:model set claude-opus       # 自动匹配 anthropic/claude-opus-4-20250514
:model set deepseek          # 匹配 deepseek/deepseek-chat
:model set sonnet            # 匹配包含 'sonnet' 的第一个模型
```

**提示符实时反映当前模型：**
```
task [Claude Sonnet 4]>      # 当前模型显示在提示符中
```

### CLI 参数

```bash
agentic-os start --model claude-sonnet-4-20250514 --provider anthropic
agentic-os run "分析代码" --model claude-opus-4-20250514 --provider anthropic
```

## 3. Desktop UI

### TitleBar 模型选择器

顶部标题栏右侧显示当前全局模型，点击展开模型菜单：

- 按 provider 分组显示
- 高亮当前选中项
- 显示速度和成本信息
- 标注推荐模型

### TaskInput 任务级模型选择

创建任务时可为该任务单独指定模型：

- 工具栏中的 ModelSelector（精简模式）
- 选择后仅对当前任务生效
- 点击 × 重置为全局模型

### TaskCard 模型标签

Task 卡片上显示该任务使用的模型（模型 ID 最后一段）：

```
[claude-opus-4-20250514]
```

### Settings > Model 面板

- **Default Model**: 全功能 ModelSelector，带模型详情
- **API Keys**: 按 provider 分组的多 API Key 管理

## 4. 模型 ID 格式

统一使用 `provider/model-id` 格式：
- `anthropic/claude-opus-4-20250514`
- `anthropic/claude-sonnet-4-20250514`
- `openai/gpt-4o`
- `deepseek/deepseek-chat`

## 5. 验收清单

- [x] CLI 可以列出所有可用模型（`:model list`）
- [x] CLI 可以动态切换模型（`:model set <id>`）
- [x] CLI 提示符实时反映当前模型
- [x] Desktop TitleBar 显示当前模型并可点击切换
- [x] Desktop TaskInput 支持任务级别的模型选择
- [x] Desktop TaskCard 显示模型标签
- [x] Desktop Settings 面板支持多 provider API Key 管理
- [x] Task 执行时使用正确的模型（三级优先级）
- [x] Agent 的默认模型从 config.yaml 读取并正确应用
- [x] 多 API Key 的情况正确处理（按 provider 过滤可用模型）
