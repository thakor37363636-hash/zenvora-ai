import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server.ts';
import type { VerifyIdTokenFn } from '../src/server/auth.ts';
import {
  clearInMemoryTaskRuntimeCache,
  startAutonomousTask,
  validateDomainPolicyInputs,
} from '../src/server/taskManager.ts';
import type { AutonomousTask } from '../src/shared/types.ts';

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function fromBase64Url(input: string): Buffer {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4));
  return Buffer.from(input.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

function signTestJwt(payload: Record<string, unknown>, privateKey: crypto.KeyObject): string {
  const headerB64 = toBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'domain-test-1' }));
  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const signingInput = `${headerB64}.${payloadB64}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const sigB64 = toBase64Url(signer.sign(privateKey));
  return `${signingInput}.${sigB64}`;
}

function createRsaJwtVerifier(
  publicKey: crypto.KeyObject,
  expectedProjectId: string
): VerifyIdTokenFn {
  return async (idToken: string) => {
    const [headerB64, payloadB64, sigB64] = idToken.split('.');
    if (!headerB64 || !payloadB64 || !sigB64) {
      throw Object.assign(new Error('Invalid JWT format.'), { code: 'auth/argument-error' });
    }
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    if (!verifier.verify(publicKey, fromBase64Url(sigB64))) {
      throw Object.assign(new Error('Invalid JWT signature.'), { code: 'auth/argument-error' });
    }
    const payload = JSON.parse(fromBase64Url(payloadB64).toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      email?: string;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload.aud !== expectedProjectId ||
      payload.iss !== `https://securetoken.google.com/${expectedProjectId}` ||
      !payload.sub ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec
    ) {
      throw Object.assign(new Error('Invalid JWT claims.'), { code: 'auth/argument-error' });
    }
    return {
      uid: payload.sub,
      email: payload.email ?? null,
      email_verified: true,
    };
  };
}

async function httpJson(
  baseUrl: string,
  path: string,
  init: RequestInit = {}
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  const body = (await res.json()) as Record<string, unknown>;
  return { status: res.status, body };
}

function testLegacyAdditiveMigration() {
  const memDb = new DatabaseSync(':memory:');
  memDb.exec(`
    CREATE TABLE autonomous_tasks (
      task_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      instruction TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      agent TEXT NOT NULL DEFAULT 'master',
      execution_steps_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      current_step INTEGER NOT NULL DEFAULT 0,
      result TEXT,
      error TEXT,
      browser_actions_json TEXT,
      screenshots_json TEXT,
      sources_json TEXT,
      verification_json TEXT,
      audit_log_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      completed_at TEXT
    );
  `);

  const now = new Date().toISOString();
  memDb
    .prepare(
      `INSERT INTO autonomous_tasks (
        task_id, user_id, instruction, language, agent, execution_steps_json,
        status, current_step, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run('legacy_task_1', 'ws_legacy', 'Legacy task row', 'en', 'master', '[]', 'completed', 1, now, now);

  const beforeCols = memDb
    .prepare('PRAGMA table_info(autonomous_tasks)')
    .all() as Array<{ name: string }>;
  assert.equal(beforeCols.some((c) => c.name === 'runtime_options_json'), false);

  const existingSet = new Set(beforeCols.map((c) => c.name));
  if (!existingSet.has('runtime_options_json')) {
    memDb.exec('ALTER TABLE autonomous_tasks ADD COLUMN runtime_options_json TEXT');
  }

  const afterCols = memDb
    .prepare('PRAGMA table_info(autonomous_tasks)')
    .all() as Array<{ name: string }>;
  assert.equal(afterCols.some((c) => c.name === 'runtime_options_json'), true);

  const legacyRow = memDb
    .prepare('SELECT task_id, instruction, runtime_options_json FROM autonomous_tasks WHERE task_id = ?')
    .get('legacy_task_1') as {
    task_id: string;
    instruction: string;
    runtime_options_json: string | null;
  };
  assert.equal(legacyRow.task_id, 'legacy_task_1');
  assert.equal(legacyRow.instruction, 'Legacy task row');
  assert.equal(legacyRow.runtime_options_json, null);
  memDb.close();
}

function testDomainValidatorRules() {
  const valid = validateDomainPolicyInputs(
    [' Example.COM. ', 'docs.python.org', 'example.com'],
    ['ADS.example ', 'tracker.example.org']
  );
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.deepEqual(valid.allowedDomains, ['example.com', 'docs.python.org']);
    assert.deepEqual(valid.blockedDomains, ['ads.example', 'tracker.example.org']);
  }

  const invalidCases: Array<[unknown, unknown, string]> = [
    ['example.com', undefined, 'non-array allowedDomains'],
    [['http://example.com'], undefined, 'scheme in allowedDomains'],
    [['example.com/path'], undefined, 'path in allowedDomains'],
    [['example.com:8080'], undefined, 'port in allowedDomains'],
    [['*.example.com'], undefined, 'wildcard in allowedDomains'],
    [['user@example.com'], undefined, '@ in allowedDomains'],
    [['bad domain.com'], undefined, 'whitespace in allowedDomains'],
    [[''], undefined, 'blank string entry'],
    [['127.0.0.1'], undefined, 'loopback IPv4'],
    [['169.254.169.254'], undefined, 'metadata IPv4'],
    [['localhost'], undefined, 'localhost'],
    [['service.internal'], undefined, '.internal domain'],
    [['nas.local'], undefined, '.local domain'],
    [['metadata.google.internal'], undefined, 'metadata.google.internal'],
    [Array.from({ length: 26 }, (_, i) => `d${i}.example.com`), undefined, '>25 entries'],
    [['example.com'], ['EXAMPLE.COM'], 'overlap between allowed and blocked'],
    [undefined, [123], 'non-string entry'],
  ];

  for (const [allowed, blocked, label] of invalidCases) {
    const res = validateDomainPolicyInputs(allowed, blocked);
    assert.equal(res.ok, false, `Expected rejection for ${label}`);
  }
}

async function runTests() {
  testLegacyAdditiveMigration();
  testDomainValidatorRules();

  const stamp = Date.now();
  const projectId = 'magnificent-mission-2pz3c';
  const uidAlpha = `uid_domain_alpha_${stamp}`;
  const uidBeta = `uid_domain_beta_${stamp}`;
  const guestWs = `ws_domain_guest_${stamp}`;

  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });

  const nowSec = Math.floor(Date.now() / 1000);
  const tokenAlpha = signTestJwt(
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: uidAlpha,
      email: 'alpha-domain@example.com',
      iat: nowSec - 20,
      exp: nowSec + 3600,
    },
    privateKey
  );
  const tokenBeta = signTestJwt(
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: uidBeta,
      email: 'beta-domain@example.com',
      iat: nowSec - 20,
      exp: nowSec + 3600,
    },
    privateKey
  );

  let browserRunnerCalled = false;

  const { httpServer } = await createApp({
    verifyIdToken: createRsaJwtVerifier(publicKey, projectId),
    projectId,
    skipVite: true,
    browserRunner: async () => {
      browserRunnerCalled = true;
      throw new Error('Browser execution should not be triggered during domain policy test.');
    },
    synthesizeRunner: async (prompt) => {
      if (prompt.includes('Audit') || prompt.includes('verify') || prompt.includes('Verification')) {
        return JSON.stringify({
          passed: true,
          verdict: 'PASS',
          summary: 'Verified offline policy note.',
          checkedItems: ['Domain metadata persisted safely'],
          failures: [],
          recommendations: [],
        });
      }
      return 'Structured policy analysis completed offline without network/browser calls.';
    },
  });

  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Live SQLite table schema includes runtime_options_json
    const liveDb = new DatabaseSync('./data/vishwa.db');
    const liveCols = liveDb
      .prepare('PRAGMA table_info(autonomous_tasks)')
      .all() as Array<{ name: string }>;
    assert.equal(liveCols.some((c) => c.name === 'runtime_options_json'), true);
    liveDb.close();

    // 2. Invalid domain policy inputs are rejected with HTTP 400 on /api/tasks and /api/agents/run
    const badTaskRes = await httpJson(baseUrl, '/api/tasks', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenAlpha}` },
      body: JSON.stringify({
        instruction: 'Organize engineering checklist notes',
        language: 'en',
        allowedDomains: ['https://example.com/path'],
      }),
    });
    assert.equal(badTaskRes.status, 400);
    assert.equal(badTaskRes.body.code, 'INVALID_DOMAIN_FILTER');

    const conflictTaskRes = await httpJson(baseUrl, '/api/tasks', {
      method: 'POST',
      headers: { 'x-workspace-id': guestWs },
      body: JSON.stringify({
        instruction: 'Organize engineering checklist notes',
        language: 'en',
        allowedDomains: ['example.com'],
        blockedDomains: ['EXAMPLE.COM'],
      }),
    });
    assert.equal(conflictTaskRes.status, 400);
    assert.equal(conflictTaskRes.body.code, 'INVALID_DOMAIN_FILTER');

    const badAgentRes = await httpJson(baseUrl, '/api/agents/run', {
      method: 'POST',
      headers: { 'x-workspace-id': guestWs },
      body: JSON.stringify({
        agentId: 'solver',
        prompt: 'Analyze checklist constraints',
        language: 'en',
        blockedDomains: ['127.0.0.1'],
      }),
    });
    assert.equal(badAgentRes.status, 400);
    assert.equal(badAgentRes.body.code, 'INVALID_DOMAIN_FILTER');

    // 3. Valid domain inputs persist in runtime_options_json under authenticated UID (ignoring spoofed header)
    const createAlphaTask = await httpJson(baseUrl, '/api/tasks', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenAlpha}`,
        'x-workspace-id': guestWs, // spoof attempt must be ignored
      },
      body: JSON.stringify({
        instruction: 'Organize architecture checklist notes without opening any site',
        language: 'en',
        agent: 'solver',
        allowedDomains: ['Example.COM', 'docs.python.org'],
        blockedDomains: ['ads.example.net'],
        captureScreenshot: false,
        waitForCompletion: true,
      }),
    });
    assert.equal(createAlphaTask.status, 200);
    assert.equal(createAlphaTask.body.workspaceId, uidAlpha);
    const alphaTask = createAlphaTask.body.task as AutonomousTask;
    assert.equal(alphaTask.user_id, uidAlpha);
    assert.deepEqual(alphaTask.runtimeOptions?.allowedDomains, ['example.com', 'docs.python.org']);
    assert.deepEqual(alphaTask.runtimeOptions?.blockedDomains, ['ads.example.net']);
    assert.equal(alphaTask.runtimeOptions?.captureScreenshot, false);

    // 4. Verify SQLite persistence survives clearing in-memory runtime cache
    clearInMemoryTaskRuntimeCache(alphaTask.task_id);
    const readAlphaAfterClear = await httpJson(baseUrl, `/api/tasks/${alphaTask.task_id}`, {
      headers: { Authorization: `Bearer ${tokenAlpha}` },
    });
    assert.equal(readAlphaAfterClear.status, 200);
    const reloadedAlphaTask = readAlphaAfterClear.body.task as AutonomousTask;
    assert.deepEqual(reloadedAlphaTask.runtimeOptions?.allowedDomains, [
      'example.com',
      'docs.python.org',
    ]);
    assert.deepEqual(reloadedAlphaTask.runtimeOptions?.blockedDomains, ['ads.example.net']);

    // 5. UID & Guest workspace isolation on task reads
    const betaReadsAlpha = await httpJson(baseUrl, `/api/tasks/${alphaTask.task_id}`, {
      headers: {
        Authorization: `Bearer ${tokenBeta}`,
        'x-workspace-id': uidAlpha,
      },
    });
    assert.equal(betaReadsAlpha.status, 404);

    const unauthSpoofUid = await httpJson(baseUrl, `/api/tasks/${alphaTask.task_id}`, {
      headers: { 'x-workspace-id': uidAlpha },
    });
    assert.equal(unauthSpoofUid.status, 401);
    assert.equal(unauthSpoofUid.body.code, 'AUTH_REQUIRED');

    const guestCreate = await httpJson(baseUrl, '/api/tasks', {
      method: 'POST',
      headers: { 'x-workspace-id': guestWs },
      body: JSON.stringify({
        instruction: 'Organize Gujarati notes checklist locally',
        language: 'gu',
        agent: 'solver',
        allowedDomains: ['wikipedia.org'],
        captureScreenshot: true,
        waitForCompletion: true,
      }),
    });
    assert.equal(guestCreate.status, 200);
    assert.equal(guestCreate.body.workspaceId, guestWs);
    const guestTask = guestCreate.body.task as AutonomousTask;
    assert.deepEqual(guestTask.runtimeOptions?.allowedDomains, ['wikipedia.org']);
    assert.equal(guestTask.runtimeOptions?.blockedDomains, undefined);

    // Alpha cannot see Guest task and Guest cannot see Alpha task
    const alphaList = await httpJson(baseUrl, '/api/tasks', {
      headers: { Authorization: `Bearer ${tokenAlpha}` },
    });
    assert.equal(alphaList.status, 200);
    const alphaIds = (alphaList.body.tasks as AutonomousTask[]).map((t) => t.task_id);
    assert.ok(alphaIds.includes(alphaTask.task_id));
    assert.ok(!alphaIds.includes(guestTask.task_id));

    // 6. Direct startAutonomousTask persistence test with synthesizeRunner (never invokes browser)
    const directTask = await startAutonomousTask({
      userId: guestWs,
      instruction: 'Draft clean module checklist without any browsing',
      language: 'hi',
      agent: 'solver',
      allowedDomains: ['developer.mozilla.org'],
      blockedDomains: ['telemetry.example.com'],
      learnFromHistory: false,
      waitForCompletion: true,
      synthesizeRunner: async () =>
        JSON.stringify({
          passed: true,
          verdict: 'PASS',
          summary: 'Verified offline.',
          checkedItems: ['OK'],
          failures: [],
          recommendations: [],
        }),
    });
    assert.equal(directTask.status, 'completed');
    assert.deepEqual(directTask.runtimeOptions?.allowedDomains, ['developer.mozilla.org']);
    assert.deepEqual(directTask.runtimeOptions?.blockedDomains, ['telemetry.example.com']);

    assert.equal(browserRunnerCalled, false, 'Browser runner must not be called.');
    console.log('ALL_DOMAIN_RUNTIME_OPTIONS_TESTS_PASSED');
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    const db = new DatabaseSync('./data/vishwa.db');
    for (const ws of [uidAlpha, uidBeta, guestWs]) {
      db.prepare('DELETE FROM autonomous_tasks WHERE user_id = ?').run(ws);
      db.prepare('DELETE FROM memories WHERE workspace_id = ?').run(ws);
      db.prepare('DELETE FROM agent_runs WHERE workspace_id = ?').run(ws);
      db.prepare('DELETE FROM verified_workspaces WHERE workspace_id = ?').run(ws);
    }
    db.close();
  }
}

runTests().catch((err) => {
  console.error('DOMAIN_OPTIONS_TESTS_FAILED:', err);
  process.exit(1);
});
