#!/usr/bin/env node

/**
 * 最简化的 Pi SDK 测试
 * 检查是否能创建 Agent 和调用 LLM
 */

import { Agent } from '@earendil-works/pi-agent-core';
import { getModel } from '@earendil-works/pi-ai';

console.log('Testing Pi SDK...\n');

try {
  const model = getModel('anthropic', 'claude-opus-4-6');
  console.log('✓ getModel() works, model:', typeof model);
  
  const agent = new Agent({
    initialState: {
      systemPrompt: 'You are a helpful assistant.',
      model,
      thinkingLevel: 'off',
      tools: [],
      messages: [],
    },
  });
  console.log('✓ Agent instance created');
  
  // 尝试 prompt
  console.log('\nCalling agent.prompt("Hello")...');
  
  let messageCount = 0;
  const unsub = agent.subscribe((event) => {
    messageCount++;
    console.log(`  Event ${messageCount}:`, event.type);
  });
  
  await agent.prompt('Hello');
  console.log('✓ agent.prompt() returned');
  
  await agent.waitForIdle();
  console.log('✓ agent.waitForIdle() returned');
  
  unsub();
  
  console.log(`\n✅ Total events received: ${messageCount}`);
  console.log('✅ Test PASSED - Pi SDK is working!\n');
  
} catch (error) {
  console.error('\n❌ Error:', error);
  process.exit(1);
}
