#!/usr/bin/env bash
# reset-bench.sh — 重置 agent-team benchmark 到基线状态
# 用法：bash benchmark/reset-bench.sh [--save-run]
#
# 执行内容：
#   1. 可选地将当前测试结果保存到 benchmark/results/
#   2. git 恢复所有被测文件到原始状态
#   3. 删除 TaskMonitor（Task C 的产出文件）
#   4. 验证基线（14 fail | 8 pass）
#   5. 提示操作者运行 claude clear

set -euo pipefail

REPO_ROOT="$(git rev-parse --show-toplevel)"
BENCH_DIR="$REPO_ROOT/benchmark"
RESULTS_DIR="$BENCH_DIR/results"

# ─── 可选：保存本次结果 ─────────────────────────────────────────────────────────
if [[ "${1:-}" == "--save-run" ]]; then
  mkdir -p "$RESULTS_DIR"
  TIMESTAMP=$(date +%Y%m%d_%H%M%S)
  LOG_FILE="$RESULTS_DIR/run_${TIMESTAMP}.log"

  echo "Saving current test results to $LOG_FILE ..."
  cd "$REPO_ROOT"
  npx vitest run \
    packages/core/src/__tests__/task-a.bench.test.ts \
    packages/core/src/__tests__/task-b.bench.test.ts \
    packages/core/src/__tests__/task-c.bench.test.ts \
    2>&1 | tee "$LOG_FILE" || true
  echo ""
  echo "Results saved to: $LOG_FILE"
fi

# ─── 还原被测文件 ───────────────────────────────────────────────────────────────
cd "$REPO_ROOT"

echo ""
echo "=== Resetting benchmark files ==="

# Task A: 还原 Scheduler（删除 dryRun 方法）
git checkout HEAD -- packages/core/src/orchestration/scheduler.ts
echo "  ✓ scheduler.ts restored"

# Task B: 还原 permission-guard.ts 和 types/permission.ts（删除 temp zone）
git checkout HEAD -- packages/core/src/agent/permission-guard.ts
git checkout HEAD -- packages/core/src/types/permission.ts
echo "  ✓ permission-guard.ts restored"
echo "  ✓ types/permission.ts restored"

# Task C: 删除 task-monitor.ts（如果存在）
if [[ -f "packages/core/src/orchestration/task-monitor.ts" ]]; then
  rm "packages/core/src/orchestration/task-monitor.ts"
  echo "  ✓ task-monitor.ts deleted"
else
  echo "  - task-monitor.ts not found (already clean)"
fi

# ─── 验证基线 ───────────────────────────────────────────────────────────────────
echo ""
echo "=== Verifying baseline ==="

RESULT=$(npx vitest run \
  packages/core/src/__tests__/task-a.bench.test.ts \
  packages/core/src/__tests__/task-b.bench.test.ts \
  packages/core/src/__tests__/task-c.bench.test.ts \
  2>&1 || true)

echo "$RESULT" | tail -5

# 检查是否有 14 fail 和 8 pass
FAILED=$(echo "$RESULT" | grep -oP '\d+(?= failed)' || echo "?")
PASSED=$(echo "$RESULT" | grep -oP '\d+(?= passed)' || echo "?")

echo ""
if [[ "$FAILED" == "14" && "$PASSED" == "8" ]]; then
  echo "✅ Baseline verified: ${FAILED} failed | ${PASSED} passed"
else
  echo "⚠️  Baseline mismatch: ${FAILED} failed | ${PASSED} passed (expected 14 failed | 8 passed)"
  echo "   Check for uncommitted changes: git status"
fi

# ─── 提示 ───────────────────────────────────────────────────────────────────────
echo ""
echo "══════════════════════════════════════════════════"
echo "  IMPORTANT: Run 'claude clear' before next test  "
echo "══════════════════════════════════════════════════"
echo ""
echo "Next steps:"
echo "  1. claude clear          (fresh session)"
echo "  2. Copy Turn 1 from benchmark/prompts/task-X-prompts.md"
echo "  3. Follow the multi-turn prompt script"
echo "  4. Run: npx vitest run packages/core/src/__tests__/task-X.bench.test.ts"
