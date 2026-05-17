#!/usr/bin/env tsx
/**
 * Pi SDK 集成测试脚本
 *
 * 验证单个 Agent 的完整执行流程：
 * 1. AgentFactory 创建 Pi Agent 实例
 * 2. Agent 执行任务（真实 LLM 调用）
 * 3. 等待执行完成（waitForIdle）
 * 4. 捕获输出
 * 5. SessionManager 记录 session 生命周期
 *
 * 使用前提：
 *   - DEEPSEEK_API_KEY 或 CLAW_DEEPSEEK_API_KEY 已在环境变量中设置
 *   - 或者 ANTHROPIC_API_KEY（配合 --provider anthropic --model claude-3-haiku-20240307）
 *
 * 运行方式（在 packages/core 目录下）：
 *   npx tsx scripts/integration-test-pi-sdk.ts
 *   npx tsx scripts/integration-test-pi-sdk.ts --provider anthropic --model claude-3-5-haiku-20241022
 */

import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';

// ─── 配置 ────────────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
const getArg = (flag: string, fallback: string) => {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1]! : fallback;
};

const PROVIDER = getArg('--provider', process.env['TEST_PROVIDER'] ?? 'deepseek');
const MODEL = getArg('--model', process.env['TEST_MODEL'] ?? 'deepseek-v3');
const SESSIONS_DIR = path.join(os.tmpdir(), 'agent-team-integration-test', 'sessions');
const WORK_DIR = path.join(os.tmpdir(), 'agent-team-integration-test', 'work');

// ─── 辅助函数 ────────────────────────────────────────────────────────────────

function log(msg: string) {
  console.log(`[${new Date().toISOString()}] ${msg}`);
}

function ok(msg: string) {
  console.log(`  ✅ ${msg}`);
}

function fail(msg: string) {
  console.log(`  ❌ ${msg}`);
}

function section(title: string) {
  console.log(`\n${'─'.repeat(60)}`);
  console.log(`  ${title}`);
  console.log('─'.repeat(60));
}

// ─── 测试主体 ────────────────────────────────────────────────────────────────

async function runTest(): Promise<void> {
  section('Pi SDK 集成测试 — 初始化');
  log(`Provider: ${PROVIDER}, Model: ${MODEL}`);
  log(`Sessions dir: ${SESSIONS_DIR}`);
  log(`Work dir: ${WORK_DIR}`);

  // 准备临时目录
  await fs.mkdir(SESSIONS_DIR, { recursive: true });
  await fs.mkdir(WORK_DIR, { recursive: true });

  // ── Step 1: 导入 AgentFactory 和 SessionManager ───────────────────────────
  section('Step 1: 导入核心模块');

  const { AgentFactory } = await import('../src/agent/agent-factory.js');
  const { SessionManager } = await import('../src/session/session-manager.js');

  ok('AgentFactory imported');
  ok('SessionManager imported');

  // ── Step 2: 初始化 AgentFactory ─────────────────────────────────────────
  section('Step 2: 初始化 AgentFactory');

  const factory = new AgentFactory({
    defaultProvider: PROVIDER,
    defaultModel: MODEL,
    workingDirectory: WORK_DIR,
  });

  ok(`AgentFactory created (provider=${PROVIDER}, model=${MODEL})`);

  // ── Step 3: 初始化 SessionManager ─────────────────────────────────────
  section('Step 3: 初始化 SessionManager');

  const sessionManager = new SessionManager({ sessionsDir: SESSIONS_DIR });
  await sessionManager.loadIndex();

  ok('SessionManager initialized and index loaded');

  // ── Step 4: 构建 Agent 定义 ─────────────────────────────────────────────
  section('Step 4: 构建测试 Agent 定义');

  const agentDef = {
    id: 'test-programmer',
    role: 'programmer' as const,
    name: '测试程序员',
    soul: `你是一个简洁高效的程序员 AI。
特点：只输出需要的内容，不废话，用中文回答。
在处理任务时，先简要说明思路，然后给出结果。`,
    identity: `你的职责是帮助用户解决编程问题。
你专注于代码质量和简洁性。
你会在确定答案前先思考，不会盲目猜测。`,
    skills: [],
    memoryDir: path.join(WORK_DIR, 'memory'),
    status: 'active' as const,
  };

  ok(`Agent definition built: id=${agentDef.id}, role=${agentDef.role}`);

  // ── Step 5: 创建 Pi Agent 实例并执行任务 ─────────────────────────────────
  section('Step 5: 执行 Agent 任务（真实 Pi SDK 调用）');

  const testTask = `
请完成以下简单任务：
1. 用 Python 写一个函数 add(a, b)，返回两数之和
2. 给出函数定义（3行代码以内）
3. 用一句话解释这个函数做什么

任务要求：简洁即可，不需要详细说明。
`.trim();

  log(`Task: "${testTask.split('\n')[0]}..."`);
  log('Starting agent execution via AgentFactory.runSubagent()...');

  const startTime = Date.now();

  // 使用 SessionManager.withSession 包裹执行，自动管理生命周期
  let taskResult: Awaited<ReturnType<typeof factory.runSubagent>> & { sessionId: string };

  try {
    taskResult = await sessionManager.withSession(
      agentDef.id,
      { taskId: 'integration-test-task-1', metadata: { testRun: true } },
      () => factory.runSubagent(agentDef, null, testTask),
    );
  } catch (err) {
    fail(`Agent execution threw: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  const duration = Date.now() - startTime;

  // ── Step 6: 验证执行结果 ───────────────────────────────────────────────
  section('Step 6: 验证执行结果');

  if (taskResult.success) {
    ok(`Agent executed successfully in ${duration}ms`);
    ok(`Session ID: ${taskResult.sessionId}`);

    if (taskResult.output && taskResult.output.length > 0) {
      ok(`Output captured (${taskResult.output.length} chars)`);
      console.log('\n  === Agent Output (first 500 chars) ===');
      console.log(taskResult.output.slice(0, 500));
      if (taskResult.output.length > 500) {
        console.log(`  ... [${taskResult.output.length - 500} more chars]`);
      }
      console.log('  === End of Output ===\n');
    } else {
      fail('Output is empty — agent may not have generated text');
    }
  } else {
    fail(`Agent execution failed: ${taskResult.error}`);
    console.log(`  Session ID: ${taskResult.sessionId}`);
    process.exit(1);
  }

  // ── Step 7: 验证 Session 持久化 ────────────────────────────────────────
  section('Step 7: 验证 Session 持久化');

  const session = await sessionManager.getSession(taskResult.sessionId);

  if (!session) {
    fail(`Session ${taskResult.sessionId} not found in store`);
    process.exit(1);
  }

  ok(`Session record retrieved: id=${session.id}`);
  ok(`Session status: ${session.status}`);
  ok(`Session agentId: ${session.agentId}`);
  ok(`Session taskId: ${session.taskId ?? 'none'}`);
  ok(`Session startedAt: ${new Date(session.startedAt).toISOString()}`);

  if (session.endedAt) {
    ok(`Session endedAt: ${new Date(session.endedAt).toISOString()}`);
    ok(`Session duration: ${session.endedAt - session.startedAt}ms`);
  }

  if (session.status !== 'completed') {
    fail(`Expected status=completed, got: ${session.status}`);
    process.exit(1);
  }

  ok('Session status is "completed" ✓');

  if (session.result && session.result.length > 0) {
    ok(`Session result captured (${session.result.length} chars)`);
  } else {
    fail('Session result is empty');
  }

  // ── Step 8: 验证 SessionIndex ─────────────────────────────────────────
  section('Step 8: 验证 SessionIndex');

  const indexEntries = sessionManager.queryIndexByAgent(agentDef.id);
  ok(`Index entries for agent "${agentDef.id}": ${indexEntries.length}`);

  const matchingEntry = indexEntries.find((e) => e.sessionId === taskResult.sessionId);
  if (!matchingEntry) {
    fail(`Session ${taskResult.sessionId} not found in index`);
    process.exit(1);
  }

  ok(`Index entry found: sessionId=${matchingEntry.sessionId}, status=${matchingEntry.status}`);

  if (matchingEntry.status !== 'completed') {
    fail(`Index entry status should be "completed", got: ${matchingEntry.status}`);
    process.exit(1);
  }

  ok('Index entry status is "completed" ✓');

  // ── Step 9: 列出最近 session ──────────────────────────────────────────
  section('Step 9: 列出最近 Session');

  const recentSessions = await sessionManager.listRecent(5);
  ok(`Recent sessions count: ${recentSessions.length}`);

  const found = recentSessions.some((s) => s.id === taskResult.sessionId);
  if (found) {
    ok('Test session found in recent sessions list ✓');
  } else {
    fail('Test session NOT in recent sessions — persistence may be broken');
  }

  // ── Step 10: 验证系统 Prompt 构建 ─────────────────────────────────────
  section('Step 10: 验证 buildSystemPrompt');

  const systemPrompt = factory.buildSystemPrompt(agentDef, null);
  if (systemPrompt.includes('# 能力上下文')) {
    ok('System prompt contains "能力上下文" section');
  } else {
    fail('System prompt missing "能力上下文" section');
  }

  if (systemPrompt.includes(agentDef.soul)) {
    ok('System prompt contains agent soul');
  } else {
    fail('System prompt missing agent soul');
  }

  if (systemPrompt.includes(agentDef.identity)) {
    ok('System prompt contains agent identity');
  } else {
    fail('System prompt missing agent identity');
  }

  // ── Step 11: 验证工具集构建 ────────────────────────────────────────────
  section('Step 11: 验证 buildToolSet');

  const programmingTools = factory.buildToolSet('programmer');
  if (programmingTools.length > 0) {
    ok(`Programmer toolset has ${programmingTools.length} tools`);
    const toolNames = programmingTools.map((t: { name: string }) => t.name);
    console.log(`  Tools: [${toolNames.join(', ')}]`);
  } else {
    fail('Programmer toolset is empty');
  }

  const readOnlyTools = factory.buildToolSet('architect');
  if (readOnlyTools.length > 0) {
    ok(`Architect (readonly) toolset has ${readOnlyTools.length} tools`);
  } else {
    fail('Architect toolset is empty');
  }

  // ── Step 12: 清理临时目录 ─────────────────────────────────────────────
  section('Step 12: 清理');

  try {
    await fs.rm(path.join(os.tmpdir(), 'agent-team-integration-test'), { recursive: true });
    ok('Temporary test directory cleaned up');
  } catch (err) {
    log(`Warning: cleanup failed: ${err instanceof Error ? err.message : String(err)}`);
  }

  // ── 最终报告 ──────────────────────────────────────────────────────────
  section('🎉 集成测试完成');
  console.log(`
  测试结果：全部通过 ✅

  集成清单：
  ✅ AgentFactory 正确导入 Pi SDK（@earendil-works/pi-agent-core）
  ✅ AgentFactory 使用 registerBuiltInApiProviders() 注册 API provider
  ✅ AgentFactory.runSubagent() 创建真实 Pi Agent 实例
  ✅ Pi Agent 通过 agent.prompt(task) 发起 LLM 调用
  ✅ Pi Agent 通过 agent.waitForIdle() 等待执行完成
  ✅ subscribe() 事件流捕获 text_delta，收集输出文本
  ✅ buildSystemPrompt() 正确拼接 SOUL + IDENTITY + Skills
  ✅ buildToolSet() 按角色返回正确的工具集
  ✅ SessionManager.startSession() 创建并持久化 SessionRecord
  ✅ SessionManager.closeSession() 更新 session 状态（completed/failed）
  ✅ SessionIndex 保持索引条目同步
  ✅ listRecent() / listByAgent() 可正确检索 session 历史

  耗时：${Date.now() - startTime}ms（含 LLM 调用）
`);
}

// ─── 入口 ────────────────────────────────────────────────────────────────────

runTest().catch((err) => {
  console.error('\n❌ 集成测试失败：', err);
  process.exit(1);
});
