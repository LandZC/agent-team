/**
 * Pi SDK 集成测试脚本
 *
 * 验证 Pi Agent 能否正常连接 DeepSeek 并完成一次对话。
 *
 * 运行方式：
 *   DEEPSEEK_API_KEY=<your-key> node scripts/test-pi.mjs
 * 或者（如果使用 CLAW_DEEPSEEK_API_KEY）：
 *   node scripts/test-pi.mjs
 *
 * 脚本会自动将 CLAW_DEEPSEEK_API_KEY 映射到 DEEPSEEK_API_KEY。
 */

// 自动映射 API key（CLAW_DEEPSEEK_API_KEY → DEEPSEEK_API_KEY）
if (!process.env.DEEPSEEK_API_KEY && process.env.CLAW_DEEPSEEK_API_KEY) {
  process.env.DEEPSEEK_API_KEY = process.env.CLAW_DEEPSEEK_API_KEY;
  console.log('[test-pi] Mapped CLAW_DEEPSEEK_API_KEY → DEEPSEEK_API_KEY');
}

if (!process.env.DEEPSEEK_API_KEY) {
  console.error('[test-pi] ERROR: DEEPSEEK_API_KEY not set. Please set DEEPSEEK_API_KEY or CLAW_DEEPSEEK_API_KEY.');
  process.exit(1);
}

import { Agent } from '@earendil-works/pi-agent-core';
import { getModel, registerBuiltInApiProviders } from '@earendil-works/pi-ai';

// 注册内置 API providers（确保 openai-completions 等已注册）
registerBuiltInApiProviders();

const model = getModel('deepseek', 'deepseek-v4-flash');
if (!model) {
  console.error('[test-pi] ERROR: deepseek/deepseek-v4-flash model not found in registry');
  process.exit(1);
}

console.log(`[test-pi] Using model: ${model.provider}/${model.id} (api=${model.api})`);

const agent = new Agent({
  initialState: {
    systemPrompt: 'You are a helpful assistant. Reply in Chinese.',
    model: model,
    thinkingLevel: 'off',
    tools: [],
    messages: [],
  },
});

let output = '';
agent.subscribe((event) => {
  if (
    event.type === 'message_update' &&
    event.assistantMessageEvent?.type === 'text_delta'
  ) {
    output += event.assistantMessageEvent.delta;
    process.stdout.write(event.assistantMessageEvent.delta);
  }
  if (event.type === 'error') {
    console.error('\n[test-pi] Agent error event:', JSON.stringify(event));
  }
});

console.log('[test-pi] Sending prompt...\n');
await agent.prompt('说一句话证明你在工作');
await agent.waitForIdle();

console.log('\n\n[test-pi] Done!');
console.log('[test-pi] Output length:', output.length, 'chars');

if (output.length === 0) {
  console.error('[test-pi] WARNING: No output received. Check API key and network.');
  process.exit(1);
}

console.log('[test-pi] ✅ Pi Agent integration test PASSED');
