import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server.ts';

async function runTests() {
  process.env.DISABLE_HMR = 'true';
  const { httpServer } = await createApp({ skipVite: false, allowLoopbackForTest: true });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const ws = `ws_revenue_test_${Date.now()}`;
  const headers = { 'Content-Type': 'application/json', 'x-workspace-id': ws };

  try {
    // 1. Get billing status
    const statusRes = await fetch(`${baseUrl}/api/billing/status`, { headers });
    assert.equal(statusRes.status, 200);
    const statusBody = (await statusRes.json()) as any;
    assert.equal(statusBody.ok, true);
    assert.equal(statusBody.credits.tier, 'free');
    assert.equal(statusBody.credits.credit_balance, 50.0);
    assert.ok(statusBody.plans.free);
    assert.ok(statusBody.plans.pro);
    assert.ok(statusBody.plans.enterprise);

    // 2. Consume credits for billable AI operation
    const consumeRes = await fetch(`${baseUrl}/api/billing/consume`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        endpoint: '/api/vision/analyze',
        model: 'gemini-3.1-flash-lite',
        promptTokens: 400,
        completionTokens: 200,
      }),
    });
    assert.equal(consumeRes.status, 200);
    const consumeBody = (await consumeRes.json()) as any;
    assert.equal(consumeBody.ok, true);
    assert.ok(consumeBody.remainingCredits < 50.0);
    assert.ok(consumeBody.costUsd > 0);

    // 3. Admin grant test credits & upgrade tier
    const grantRes = await fetch(`${baseUrl}/api/billing/grant-credits`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        amount: 450,
        tier: 'pro',
      }),
    });
    assert.equal(grantRes.status, 200);
    const grantBody = (await grantRes.json()) as any;
    assert.equal(grantBody.ok, true);
    assert.equal(grantBody.credits.tier, 'pro');
    assert.ok(grantBody.credits.credit_balance >= 450);

    // 4. Verify usage logs updated
    const statusRes2 = await fetch(`${baseUrl}/api/billing/status`, { headers });
    const statusBody2 = (await statusRes2.json()) as any;
    assert.ok(statusBody2.usageLogs.length >= 1);
    assert.equal(statusBody2.usageLogs[0].endpoint, '/api/vision/analyze');

    console.log(
      JSON.stringify(
        {
          suite: 'revenueBilling.test.ts',
          status: 'ALL_ASSERTIONS_PASSED',
          workspaceId: ws,
          remainingCredits: statusBody2.credits.credit_balance,
          tier: statusBody2.credits.tier,
          usageLogsCount: statusBody2.usageLogs.length,
        },
        null,
        2
      )
    );
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }
}

runTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('revenueBilling.test.ts FAILED:', err);
    process.exit(1);
  });
