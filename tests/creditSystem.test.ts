import assert from 'node:assert/strict';
import {
  getUserCredits,
  updateUserCredits,
  logApiUsage,
  getAiResponseCache,
  setAiResponseCache,
} from '../src/server/db.ts';

async function runTests() {
  const wsA = `ws_credit_test_a_${Date.now()}`;
  const wsB = `ws_credit_test_b_${Date.now()}`;

  // 1. Test workspace isolation & default free tier balance (50.0)
  const creditsA = getUserCredits(wsA);
  assert.equal(creditsA.workspace_id, wsA);
  assert.equal(creditsA.tier, 'free');
  assert.equal(creditsA.credit_balance, 50.0);

  const creditsB = getUserCredits(wsB);
  assert.equal(creditsB.workspace_id, wsB);
  assert.equal(creditsB.credit_balance, 50.0);

  // 2. Test credit deduction and negative balance prevention
  const updatedA = updateUserCredits(wsA, -20.0);
  assert.equal(updatedA.credit_balance, 30.0);

  // Try deducting more than balance -> should floor at 0.0, never negative
  const overDrawn = updateUserCredits(wsA, -100.0);
  assert.equal(overDrawn.credit_balance, 0.0);

  // Workspace B should be unaffected by Workspace A changes
  const checkB = getUserCredits(wsB);
  assert.equal(checkB.credit_balance, 50.0);

  // Upgrade tier test
  const upgraded = updateUserCredits(wsB, 500.0, 'pro');
  assert.equal(upgraded.tier, 'pro');
  assert.equal(upgraded.credit_balance, 550.0);

  // 3. Test API usage logging
  logApiUsage(wsA, '/api/vision/analyze', 'gemini-3.1-flash-lite', 450, 120, 0.0003);

  // 4. Test AI response caching & TTL expiration
  const cacheKey = `test_cache_${Date.now()}`;
  const payload = JSON.stringify({ ok: true, result: 'cached data' });
  setAiResponseCache(cacheKey, payload, 'gemini-3.1-flash-lite', 60);

  const cached = getAiResponseCache(cacheKey);
  assert.equal(cached, payload);

  // Expired cache test
  const expiredKey = `expired_cache_${Date.now()}`;
  setAiResponseCache(expiredKey, payload, 'gemini-3.1-flash-lite', -1);
  const expiredResult = getAiResponseCache(expiredKey);
  assert.equal(expiredResult, null);

  console.log(
    JSON.stringify(
      {
        suite: 'creditSystem.test.ts',
        status: 'ALL_ASSERTIONS_PASSED',
        workspaceA: wsA,
        workspaceB: wsB,
        finalBalanceA: overDrawn.credit_balance,
        finalBalanceB: upgraded.credit_balance,
      },
      null,
      2
    )
  );
}

runTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('creditSystem.test.ts FAILED:', err);
    process.exit(1);
  });
