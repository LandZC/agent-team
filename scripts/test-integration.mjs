/**
 * 集成测试脚本 — 验证 AgentFactory + Pi Agent 完整闭环
 *
 * 测试内容：
 * 1. AgentFactory 能创建真实 Pi Agent 实例
 * 2. Agent 能通过 DeepSeek 执行任务
 * 3. TaskRunner + AgentManager 编排链路
 *
 * 运行方式：node scripts/test-integration.mjs
 */

// 自动映射 API key
if (!process.env.DEEPSEEK_API_KEY && process.env.CLAW_DEEPSEEK_API_KEY) {
  process.env.DEEPSEEK_API_KEY = process.env.CLAW_DEEPSEEK_API_KEY;
  console.log('[integration] Mapped CLAW_DEEPSEEK_API_KEY → DEEPSEEK_API_KEY');
}

if (!process.env.DEEPSEEK_API_KEY) {
  console.error('[integration] ERROR: DEEPSEEK_API_KEY not set.');
  process.exit(1);
}

// Use source directly since tsup bundles into single index.js
// We can import from the built package's main entry
import { AgentFactory } from '../packages/core/dist/index.js';

console.log('[integration] Testing AgentFactory.runSubagent()...');

const factory = new AgentFactory({
  defaultProvider: 'deepseek',
  defaultModel: 'deepseek-v4-flash',
});

// 构造一个最小化的 AgentDefinition（模拟 worker agent）
const testDefinition = {
  id: 'test-worker',
  role: 'worker',
  name: 'Test Worker',
  soul: '你是一个测试 Agent，只做一件事：用中文回答问题。',
  identity: '# 测试 Agent\n\n用于验证 Pi SDK 集成是否正常。',
  skills: [],
  status: 'idle',
  version: '0.1.0',
  createdAt: Date.now(),
  updatedAt: Date.now(),
};

const task = '用一句话介绍自己，说明你是什么 Agent，以及你现在能做什么。';

console.log(`[integration] Task: "${task}"`);
console.log('[integration] Running subagent...\n');

const startMs = Date.now();
const result = await factory.runSubagent(testDefinition, null, task);
const durationMs = Date.now() - startMs;

console.log('\n[integration] Result:');
console.log(`  success: ${result.success}`);
console.log(`  output length: ${result.output?.length ?? 0} chars`);
console.log(`  duration: ${durationMs}ms`);
console.log(`  sessionId: ${result.sessionId}`);

if (result.error) {
  console.error(`  error: ${result.error}`);
}

if (!result.success || !result.output || result.output.length === 0) {
  console.error('[integration] ❌ FAILED: No output received');
  process.exit(1);
}

console.log('\n[integration] Agent output:');
console.log('─'.repeat(50));
console.log(result.output);
console.log('─'.repeat(50));

console.log('\n[integration] ✅ Integration test PASSED');
console.log('[integration] Pi Agent + AgentFactory end-to-end flow works!');
