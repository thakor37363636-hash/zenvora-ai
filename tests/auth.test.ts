import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server.ts';
import { createDefaultFirebaseTokenVerifier, type VerifyIdTokenFn } from '../src/server/auth.ts';
import { saveTaskPlan } from '../src/server/db.ts';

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

function signTestJwt(
  payload: Record<string, unknown>,
  privateKey: crypto.KeyObject,
  kid = 'test-key-1'
): string {
  const headerB64 = toBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }));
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
    const parts = idToken.split('.');
    if (parts.length !== 3) {
      throw Object.assign(new Error('Decoding Firebase ID token failed.'), {
        code: 'auth/argument-error',
      });
    }
    const [headerB64, payloadB64, sigB64] = parts;
    const header = JSON.parse(fromBase64Url(headerB64).toString('utf8')) as { alg?: string };
    if (header.alg !== 'RS256') {
      throw Object.assign(new Error('Invalid JWT algorithm.'), { code: 'auth/argument-error' });
    }

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const sigValid = verifier.verify(publicKey, fromBase64Url(sigB64));
    if (!sigValid) {
      throw Object.assign(new Error('Firebase ID token has invalid signature.'), {
        code: 'auth/argument-error',
      });
    }

    const payload = JSON.parse(fromBase64Url(payloadB64).toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      email?: string;
      email_verified?: boolean;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
      throw Object.assign(new Error('Firebase ID token has expired.'), {
        code: 'auth/id-token-expired',
      });
    }
    if (payload.aud !== expectedProjectId) {
      throw Object.assign(new Error('Firebase ID token has incorrect audience.'), {
        code: 'auth/argument-error',
      });
    }
    if (payload.iss !== `https://securetoken.google.com/${expectedProjectId}`) {
      throw Object.assign(new Error('Firebase ID token has incorrect issuer.'), {
        code: 'auth/argument-error',
      });
    }
    if (!payload.sub) {
      throw Object.assign(new Error('Firebase ID token missing subject.'), {
        code: 'auth/argument-error',
      });
    }

    return {
      uid: payload.sub,
      email: payload.email ?? null,
      email_verified: Boolean(payload.email_verified),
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

async function runTests() {
  const stamp = Date.now();
  const projectId = 'magnificent-mission-2pz3c';
  const uidAlpha = `firebaseUserAlpha_${stamp}`;
  const uidBeta = `firebaseUserBeta_${stamp}`;
  const guestWs = `ws_guest_${stamp}`;
  const verifiedWsStartedWithWs = `ws_claimed_${stamp}`;

  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });

  const nowSec = Math.floor(Date.now() / 1000);
  const validTokenAlpha = signTestJwt(
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: uidAlpha,
      email: 'alpha@example.com',
      email_verified: true,
      iat: nowSec - 30,
      exp: nowSec + 3600,
    },
    privateKey
  );

  const validTokenBeta = signTestJwt(
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: uidBeta,
      email: 'beta@example.com',
      email_verified: true,
      iat: nowSec - 30,
      exp: nowSec + 3600,
    },
    privateKey
  );

  const validTokenWsUid = signTestJwt(
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: verifiedWsStartedWithWs,
      email: 'claimed@example.com',
      email_verified: true,
      iat: nowSec - 30,
      exp: nowSec + 3600,
    },
    privateKey
  );

  const expiredTokenAlpha = signTestJwt(
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: uidAlpha,
      email: 'alpha@example.com',
      email_verified: true,
      iat: nowSec - 7200,
      exp: nowSec - 300,
    },
    privateKey
  );

  const wrongAudToken = signTestJwt(
    {
      aud: 'wrong-firebase-project',
      iss: 'https://securetoken.google.com/wrong-firebase-project',
      sub: uidAlpha,
      iat: nowSec - 30,
      exp: nowSec + 3600,
    },
    privateKey
  );

  const tamperedToken = `${validTokenAlpha.slice(0, -4)}AAAA`;

  const { httpServer } = await createApp({
    verifyIdToken: createRsaJwtVerifier(publicKey, projectId),
    projectId,
    skipVite: true,
  });

  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Valid Firebase token binds to verified UID and ignores spoofed x-workspace-id
    const healthAlpha = await httpJson(baseUrl, '/api/health', {
      headers: {
        Authorization: `Bearer ${validTokenAlpha}`,
        'x-workspace-id': uidBeta,
      },
    });
    assert.equal(healthAlpha.status, 200);
    assert.equal((healthAlpha.body.auth as { mode: string }).mode, 'firebase');
    assert.equal((healthAlpha.body.auth as { verifiedUid: string }).verifiedUid, uidAlpha);

    const createMemAlpha = await httpJson(baseUrl, '/api/memories', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${validTokenAlpha}`,
        'x-workspace-id': uidBeta, // spoof attempt must be ignored
      },
      body: JSON.stringify({
        category: 'fact',
        title: 'Owner Name',
        content: 'Mitul Alpha Secret',
        language: 'en',
      }),
    });
    assert.equal(createMemAlpha.status, 201);
    assert.equal(createMemAlpha.body.workspaceId, uidAlpha);
    const alphaMemoryId = (createMemAlpha.body.memory as { id: string }).id;

    const createConvAlpha = await httpJson(baseUrl, '/api/conversations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${validTokenAlpha}` },
      body: JSON.stringify({ title: 'Alpha Private Chat', language: 'en', activeAgent: 'master' }),
    });
    assert.equal(createConvAlpha.status, 201);
    const alphaConvId = (createConvAlpha.body.conversation as { id: string }).id;

    saveTaskPlan(
      {
        id: `plan_alpha_${stamp}`,
        conversationId: alphaConvId,
        goal: 'Alpha Confidential Plan',
        language: 'en',
        complexity: 'low',
        status: 'planned',
        steps: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      uidAlpha
    );

    // Cross-user isolation: Beta spoofing x-workspace-id=uidAlpha cannot read Alpha data
    const betaReadsAlphaMem = await httpJson(baseUrl, `/api/memories/${alphaMemoryId}`, {
      headers: {
        Authorization: `Bearer ${validTokenBeta}`,
        'x-workspace-id': uidAlpha,
      },
    });
    assert.equal(betaReadsAlphaMem.status, 404);

    const betaListsMemories = await httpJson(baseUrl, '/api/memories', {
      headers: {
        Authorization: `Bearer ${validTokenBeta}`,
        'x-workspace-id': uidAlpha,
      },
    });
    assert.equal(betaListsMemories.status, 200);
    assert.equal((betaListsMemories.body.memories as unknown[]).length, 0);

    const betaDeletesAlphaConv = await httpJson(baseUrl, `/api/conversations/${alphaConvId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${validTokenBeta}`,
        'x-workspace-id': uidAlpha,
      },
    });
    assert.equal(betaDeletesAlphaConv.status, 404);

    const betaListsPlans = await httpJson(baseUrl, '/api/task-plans', {
      headers: {
        Authorization: `Bearer ${validTokenBeta}`,
        'x-workspace-id': uidAlpha,
      },
    });
    assert.equal(betaListsPlans.status, 200);
    assert.equal((betaListsPlans.body.taskPlans as unknown[]).length, 0);

    // 2. Unauthenticated request trying x-workspace-id=<firebaseUid> is blocked (401)
    const unauthUidSpoof = await httpJson(baseUrl, '/api/memories', {
      headers: { 'x-workspace-id': uidAlpha },
    });
    assert.equal(unauthUidSpoof.status, 401);
    assert.equal(unauthUidSpoof.body.code, 'AUTH_REQUIRED');

    // Even if a Firebase UID ever matched ws_* pattern, once verified it cannot be accessed as guest
    const claimWsUid = await httpJson(baseUrl, '/api/health', {
      headers: { Authorization: `Bearer ${validTokenWsUid}` },
    });
    assert.equal(claimWsUid.status, 200);

    const unauthClaimedWs = await httpJson(baseUrl, '/api/memories', {
      headers: { 'x-workspace-id': verifiedWsStartedWithWs },
    });
    assert.equal(unauthClaimedWs.status, 401);
    assert.equal(unauthClaimedWs.body.code, 'AUTH_REQUIRED');

    // 3. Expired token rejected cleanly (401) across EN/HI/GU
    const expiredEn = await httpJson(baseUrl, '/api/memories', {
      headers: {
        Authorization: `Bearer ${expiredTokenAlpha}`,
        'x-workspace-id': guestWs,
      },
    });
    assert.equal(expiredEn.status, 401);
    assert.equal(expiredEn.body.code, 'FIREBASE_TOKEN_EXPIRED');

    const expiredGu = await httpJson(baseUrl, '/api/conversations', {
      headers: {
        Authorization: `Bearer ${expiredTokenAlpha}`,
        'x-language': 'gu',
      },
    });
    assert.equal(expiredGu.status, 401);
    assert.equal(expiredGu.body.code, 'FIREBASE_TOKEN_EXPIRED');
    assert.ok(String(expiredGu.body.error).includes('સત્ર'));

    // 4. Invalid / tampered / wrong-audience / malformed headers rejected (401)
    for (const badAuth of [
      `Bearer ${tamperedToken}`,
      `Bearer ${wrongAudToken}`,
      'Bearer not-a-jwt-token',
      'Basic dXNlcjpwYXNz',
      'Bearer ',
    ]) {
      const badRes = await httpJson(baseUrl, '/api/memories', {
        headers: {
          Authorization: badAuth,
          'x-workspace-id': guestWs,
        },
      });
      assert.equal(badRes.status, 401, `Expected 401 for auth header: ${badAuth}`);
    }

    // 5. Local guest workspace (ws_*) works cleanly and stays isolated from Firebase UIDs
    const guestHealth = await httpJson(baseUrl, '/api/health', {
      headers: { 'x-workspace-id': guestWs },
    });
    assert.equal(guestHealth.status, 200);
    assert.equal((guestHealth.body.auth as { mode: string }).mode, 'guest');
    assert.equal((guestHealth.body.auth as { verifiedUid: null }).verifiedUid, null);

    const guestMem = await httpJson(baseUrl, '/api/memories', {
      method: 'POST',
      headers: { 'x-workspace-id': guestWs },
      body: JSON.stringify({
        category: 'project',
        title: 'Guest Project',
        content: 'VISHWA AI Local Guest',
        language: 'gu',
      }),
    });
    assert.equal(guestMem.status, 201);
    assert.equal(guestMem.body.workspaceId, guestWs);
    assert.equal(guestMem.body.readBackVerified, true);

    const guestList = await httpJson(baseUrl, '/api/memories', {
      headers: { 'x-workspace-id': guestWs },
    });
    assert.equal(guestList.status, 200);
    assert.equal((guestList.body.memories as unknown[]).length, 1);

    // 6. Real Firebase Admin SDK verifier check (rejects forged RSA token signed by non-Google key)
    const defaultVerifier = createDefaultFirebaseTokenVerifier();
    assert.equal(defaultVerifier.configured, true);
    assert.equal(defaultVerifier.projectId, projectId);
    await assert.rejects(
      () => defaultVerifier.verifyIdToken(validTokenAlpha),
      (err: unknown) => err instanceof Error && err.message.length > 0
    );
    await assert.rejects(
      () => defaultVerifier.verifyIdToken('invalid.jwt.payload'),
      (err: unknown) => err instanceof Error && err.message.length > 0
    );

    console.log('ALL_FIREBASE_SERVER_AUTH_TESTS_PASSED');
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    const db = new DatabaseSync('./data/vishwa.db');
    for (const ws of [uidAlpha, uidBeta, guestWs, verifiedWsStartedWithWs]) {
      db.prepare('DELETE FROM messages WHERE workspace_id = ?').run(ws);
      db.prepare('DELETE FROM task_plans WHERE workspace_id = ?').run(ws);
      db.prepare('DELETE FROM agent_runs WHERE workspace_id = ?').run(ws);
      db.prepare('DELETE FROM memories WHERE workspace_id = ?').run(ws);
      db.prepare('DELETE FROM conversations WHERE workspace_id = ?').run(ws);
      db.prepare('DELETE FROM verified_workspaces WHERE workspace_id = ?').run(ws);
    }
    db.close();
  }
}

runTests().catch((err) => {
  console.error('AUTH_TESTS_FAILED:', err);
  process.exit(1);
});
