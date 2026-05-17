/**
 * 集成测试入口 — 运行所有测试套件并生成统一报告
 *
 * 用法：node test/integration/run-all.mjs
 *
 * 输出：
 * - 控制台汇总报告
 * - test/integration/reports/integration-report.json（详细 JSON 报告）
 */

import { writeFileSync, mkdirSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ─── 打印横幅 ─────────────────────────────────────────────────────────────────

const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  bold: '\x1b[1m',
  gray: '\x1b[90m',
};
const c = (color, text) => `${colors[color]}${text}${colors.reset}`;

console.log('');
console.log(c('cyan', '╔════════════════════════════════════════════════════════╗'));
console.log(c('cyan', '║') + c('bold', '       agent-team 集成测试套件                      ') + c('cyan', '║'));
console.log(c('cyan', '║') + c('gray', '       多 Agent 流程集成测试 · 批量运行              ') + c('cyan', '║'));
console.log(c('cyan', '╚════════════════════════════════════════════════════════╝'));
console.log('');
console.log(`${c('gray', '运行时间:')} ${new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}`);
console.log(`${c('gray', 'Node 版本:')} ${process.version}`);
console.log('');

const globalStart = Date.now();

// ─── 运行各套件 ───────────────────────────────────────────────────────────────

const suiteResults = [];

async function runSuite(suiteName, importFn) {
  console.log('');
  try {
    const exports = await importFn();
    // 套件已在内部打印结果，我们只需要收集返回的 summary
    const summary = Object.values(exports)[0]; // 取第一个 export
    if (summary) {
      suiteResults.push({ suite: suiteName, ...summary });
    }
  } catch (err) {
    console.error(`\n${c('red', '✗')} 套件 "${suiteName}" 加载失败: ${err.message}`);
    if (err.stack) {
      console.error(c('gray', err.stack.split('\n').slice(1, 4).join('\n')));
    }
    suiteResults.push({
      suite: suiteName,
      total: 0,
      passed: 0,
      failed: 1,
      skipped: 0,
      totalMs: 0,
      avgMs: 0,
      loadError: err.message,
    });
  }
}

await runSuite('Task 生命周期', () => import('./01-task-lifecycle.test.mjs'));
await runSuite('并行调度', () => import('./02-parallel-scheduling.test.mjs'));
await runSuite('Agent 协作流', () => import('./03-agent-collaboration.test.mjs'));
await runSuite('错误场景处理', () => import('./04-error-scenarios.test.mjs'));

// ─── 全局汇总 ────────────────────────────────────────────────────────────────

const totalMs = Date.now() - globalStart;
const totalTests = suiteResults.reduce((s, r) => s + (r.total || 0), 0);
const totalPassed = suiteResults.reduce((s, r) => s + (r.passed || 0), 0);
const totalFailed = suiteResults.reduce((s, r) => s + (r.failed || 0), 0);
const totalSkipped = suiteResults.reduce((s, r) => s + (r.skipped || 0), 0);

const passRate = totalTests > 0 ? ((totalPassed / totalTests) * 100).toFixed(1) : '0.0';

console.log('');
console.log(c('cyan', '╔════════════════════════════════════════════════════════╗'));
console.log(c('cyan', '║') + c('bold', '                   测试总报告                       ') + c('cyan', '║'));
console.log(c('cyan', '╚════════════════════════════════════════════════════════╝'));
console.log('');

// 套件级别汇总表
console.log(`  ${'套件名称'.padEnd(20)} ${'总数'.padStart(4)} ${'通过'.padStart(4)} ${'失败'.padStart(4)} ${'跳过'.padStart(4)} ${'耗时'.padStart(8)}`);
console.log(`  ${'─'.repeat(54)}`);

for (const r of suiteResults) {
  const status = r.failed > 0 ? c('red', '✗') : c('green', '✓');
  const failedStr = r.failed > 0 ? c('red', String(r.failed).padStart(4)) : '   0';
  const suiteName = (r.suite || '').padEnd(20);
  console.log(`  ${status} ${suiteName} ${String(r.total || 0).padStart(4)} ${c('green', String(r.passed || 0).padStart(4))} ${failedStr} ${String(r.skipped || 0).padStart(4)} ${String(r.totalMs || 0).padStart(6)}ms`);
}

console.log(`  ${'─'.repeat(54)}`);
console.log(`  ${'合计'.padEnd(21)} ${String(totalTests).padStart(4)} ${c('green', String(totalPassed).padStart(4))} ${totalFailed > 0 ? c('red', String(totalFailed).padStart(4)) : '   0'} ${String(totalSkipped).padStart(4)} ${String(totalMs).padStart(6)}ms`);

console.log('');
console.log(`  ${c('bold', '通过率:')} ${totalFailed === 0 ? c('green', `${passRate}%`) : c('red', `${passRate}%`)} (${totalPassed}/${totalTests})`);
console.log(`  ${c('bold', '总耗时:')} ${totalMs}ms`);

if (totalFailed === 0) {
  console.log('');
  console.log(`  ${c('green', '🎉 所有测试通过！')}`);
} else {
  console.log('');
  console.log(`  ${c('red', `⚠  ${totalFailed} 个测试失败，请检查上方错误详情`)}`);
}

// ─── 性能指标报告 ──────────────────────────────────────────────────────────────

console.log('');
console.log(`  ${c('bold', '性能指标')}`);
console.log(`  ${'─'.repeat(40)}`);
for (const r of suiteResults) {
  if (r.total > 0) {
    const avg = r.totalMs && r.total ? Math.round(r.totalMs / r.total) : 0;
    console.log(`  ${(r.suite || '').padEnd(18)} 平均 ${String(avg).padStart(5)}ms/用例   总 ${String(r.totalMs || 0).padStart(6)}ms`);
  }
}

// ─── 生成 JSON 报告 ───────────────────────────────────────────────────────────

const reportDir = resolve(__dirname, 'reports');
const reportPath = resolve(reportDir, 'integration-report.json');

try {
  mkdirSync(reportDir, { recursive: true });

  const report = {
    generatedAt: new Date().toISOString(),
    nodeVersion: process.version,
    environment: {
      os: process.platform,
      cwd: process.cwd(),
    },
    summary: {
      totalTests,
      totalPassed,
      totalFailed,
      totalSkipped,
      passRate: `${passRate}%`,
      totalDurationMs: totalMs,
    },
    suites: suiteResults,
  };

  writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf-8');
  console.log('');
  console.log(`  ${c('gray', `📄 JSON 报告已写入: ${reportPath}`)}`);
} catch (err) {
  console.error(`  ${c('red', `无法写入报告文件: ${err.message}`)}`);
}

console.log('');

// 退出码：有失败则非 0
process.exit(totalFailed > 0 ? 1 : 0);
