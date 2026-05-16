import { Agent } from '@earendil-works/pi-agent-core';
import { getModel } from '@earendil-works/pi-ai';

const agent = new Agent({
  initialState: {
    systemPrompt: 'Reply briefly in Chinese.',
    model: getModel('anthropic', 'claude-opus-4-6'),
    thinkingLevel: 'off',
    tools: [],
    messages: [],
  },
});

agent.subscribe((event) => {
  console.log(JSON.stringify({
    type: event.type,
    keys: Object.keys(event),
    assistantMessageEvent: event.assistantMessageEvent ? {
      type: event.assistantMessageEvent.type,
      keys: Object.keys(event.assistantMessageEvent),
      delta: event.assistantMessageEvent.delta,
      text: event.assistantMessageEvent.text,
    } : undefined,
    message: event.message ? {
      role: event.message.role,
      content: typeof event.message.content === 'string' 
        ? event.message.content.slice(0, 100) 
        : Array.isArray(event.message.content)
          ? event.message.content.map(c => ({ type: c.type, text: c.text?.slice(0, 50) }))
          : undefined,
    } : undefined,
  }, null, 2));
});

await agent.prompt('你好');
await agent.waitForIdle();

// 检查 messages
const msgs = agent.state.messages;
console.log('\n=== Final messages ===');
for (const m of msgs) {
  console.log(`Role: ${m.role}`);
  if (typeof m.content === 'string') {
    console.log(`Content: ${m.content}`);
  } else if (Array.isArray(m.content)) {
    for (const c of m.content) {
      console.log(`  ${c.type}: ${c.text?.slice(0, 200)}`);
    }
  }
}
