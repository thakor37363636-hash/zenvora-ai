import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import {
  formatFirestoreErrorMessage,
  getFirebaseConfigStatus,
  sortMemoriesByUpdatedDesc,
  toFirestoreAgentId,
} from '../src/lib/firebase.ts';
import type { AgentId, MemoryEntry } from '../src/shared/types.ts';

const ALL_22_AGENTS: AgentId[] = [
  'master',
  'research',
  'solver',
  'coding',
  'verification',
  'creative',
  'automation',
  'memory',
  'security',
  'business',
  'innovation',
  'browser',
  'data_intelligence',
  'video_production',
  'voice_intelligence',
  'language_intelligence',
  'education',
  'product_architect',
  'customer_support',
  'finance_intelligence',
  'testing',
  'strategy',
];

async function runTests() {
  const root = process.cwd();
  const rulesText = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  const firebaseTsText = fs.readFileSync(path.join(root, 'src', 'lib', 'firebase.ts'), 'utf8');
  const blueprint = JSON.parse(
    fs.readFileSync(path.join(root, 'firebase-blueprint.json'), 'utf8')
  ) as {
    entities: {
      Conversation: { properties: { activeAgent: { enum: string[] } } };
      Message: { properties: { agentId: { enum: string[] } } };
    };
  };

  // 1. Firebase config sanity
  const status = getFirebaseConfigStatus();
  assert.equal(status.configured, true);
  assert.equal(status.projectId, 'magnificent-mission-2pz3c');
  assert.equal(
    status.firestoreDatabaseId,
    'ai-studio-f5153a33-7c76-449f-a212-0285b2e5c048'
  );

  // 2. Security rules hardening invariants (Dirty Dozen + Eight Pillars)
  assert.match(rulesText, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  assert.doesNotMatch(rulesText, /allow\s+(read|write|get|list|create|update|delete)[^;]*:\s*if\s+true\s*;/i);
  assert.match(rulesText, /request\.auth != null && request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /function isOwner\(userId\) \{\s*return isSignedIn\(\) && request\.auth\.uid == userId;/);

  // Every allow list rule must explicitly enforce resource.data.userId == request.auth.uid
  const listRules = rulesText.match(/allow list:[^;]+;/g) || [];
  assert.ok(listRules.length >= 4, 'Expected allow list rules on conversations, messages, taskPlans, memories');
  for (const rule of listRules) {
    if (rule.includes('if false;')) continue;
    assert.ok(
      rule.includes('resource.data.userId == request.auth.uid'),
      `allow list must enforce resource.data.userId == request.auth.uid: ${rule}`
    );
  }

  // Immutable fields, terminal state lock, parent conversation check for messages
  assert.match(rulesText, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rulesText, /existing\(\)\.status != 'completed'/);
  assert.match(
    rulesText,
    /exists\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\/conversations\/\$\(conversationId\)\)/
  );

  // 3. Synchronize all 22 AgentIds across firestore.rules, firebase-blueprint.json, and toFirestoreAgentId
  for (const agent of ALL_22_AGENTS) {
    assert.ok(rulesText.includes(`'${agent}'`), `firestore.rules missing agent: ${agent}`);
    assert.ok(
      blueprint.entities.Conversation.properties.activeAgent.enum.includes(agent),
      `firebase-blueprint Conversation.activeAgent missing: ${agent}`
    );
    assert.ok(
      blueprint.entities.Message.properties.agentId.enum.includes(agent),
      `firebase-blueprint Message.agentId missing: ${agent}`
    );
    assert.equal(toFirestoreAgentId(agent), agent);
  }
  assert.equal(toFirestoreAgentId('unknown_agent_fallback'), 'master');

  // 4. Client Firestore list queries must match allow list constraint (where userId == userId)
  assert.ok(
    firebaseTsText.includes(
      "query(collection(db, 'users', userId, 'memories'), where('userId', '==', userId))"
    ),
    'Memory queries must include where("userId", "==", userId) to match Firestore allow list rule'
  );
  // Ensure fetchMemoriesFromFirestore and subscribeToUserMemories both use the constrained query
  const whereOccurrences = firebaseTsText.match(/where\('userId', '==', userId\)/g) || [];
  assert.ok(
    whereOccurrences.length >= 2,
    'Both fetchMemoriesFromFirestore and subscribeToUserMemories must filter by userId'
  );

  // 5. Client sorting & structured error formatting helpers
  const sampleMemories: MemoryEntry[] = [
    {
      id: 'm_old',
      userId: 'u1',
      category: 'fact',
      title: 'Old',
      content: 'Old note',
      language: 'en',
      importance: 4,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'm_new',
      userId: 'u1',
      category: 'fact',
      title: 'New',
      content: 'New note',
      language: 'en',
      importance: 4,
      createdAt: '2026-01-02T00:00:00.000Z',
      updatedAt: '2026-01-03T00:00:00.000Z',
    },
  ];
  const sorted = sortMemoriesByUpdatedDesc(sampleMemories);
  assert.equal(sorted[0].id, 'm_new');
  assert.equal(sorted[1].id, 'm_old');

  const formattedJsonErr = formatFirestoreErrorMessage(
    new Error(
      JSON.stringify({
        error: 'Missing or insufficient permissions.',
        operationType: 'list',
        path: 'users/u1/memories',
      })
    )
  );
  assert.equal(
    formattedJsonErr,
    'Missing or insufficient permissions. (list users/u1/memories)'
  );

  // 6. Live deployed Firestore security rules verification (unauthenticated access must be DENIED 403)
  const restBase = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;
  const readMemoriesRes = await fetch(`${restBase}/users/unauthorized_probe_uid/memories`);
  assert.equal(
    readMemoriesRes.status,
    403,
    `Expected HTTP 403 on unauthenticated memories list, got ${readMemoriesRes.status}`
  );

  const writeMemoryRes = await fetch(
    `${restBase}/users/unauthorized_probe_uid/memories/probe_mem_1`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          id: { stringValue: 'probe_mem_1' },
          userId: { stringValue: 'unauthorized_probe_uid' },
        },
      }),
    }
  );
  assert.equal(
    writeMemoryRes.status,
    403,
    `Expected HTTP 403 on unauthenticated memory write, got ${writeMemoryRes.status}`
  );

  const readTestConnRes = await fetch(`${restBase}/test/connection`);
  assert.equal(
    readTestConnRes.status,
    403,
    `Expected HTTP 403 on /test/connection catch-all deny, got ${readTestConnRes.status}`
  );

  console.log('ALL_FIRESTORE_RULES_AND_CLIENT_SYNC_TESTS_PASSED');
}

runTests().catch((err) => {
  console.error('FIRESTORE_RULES_TESTS_FAILED:', err);
  process.exit(1);
});
