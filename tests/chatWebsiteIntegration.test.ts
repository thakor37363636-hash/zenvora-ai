import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server.ts';

async function runChatWebsiteIntegrationTest() {
  console.log('=== ZENVORA AI — CHAT-TO-WEBSITE BUILDER INTEGRATION TEST ===');

  const { httpServer } = await createApp({ skipVite: true, allowLoopbackForTest: true });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const testWs = `ws_chat_test_${Date.now()}`;
  const headers = {
    'Content-Type': 'application/json',
    'x-workspace-id': testWs,
  };

  try {
    // 1. Test Gujarati Prompt through Chat API
    console.log('\n--- 1. Testing Gujarati Chat Prompt ("મારી દુકાન માટે વેબસાઇટ બનાવો.") ---');
    const guRes = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        message: 'મારી દુકાન માટે સુંદર વેબસાઇટ બનાવો. નામ રોયલ શોપ છે.',
        agentId: 'master',
        useMasterBrain: false,
      }),
    });
    const guData = (await guRes.json()) as any;
    assert.equal(guRes.status, 200, 'Gujarati chat request should succeed');
    assert.ok(guData.project, 'Project object should be returned in chat response');
    const guProjectId = guData.project.id;
    console.log(`[PASS] Gujarati chat generated project ID: ${guProjectId}, Name: ${guData.project.name}`);

    // 2. Test English Prompt through Chat API
    console.log('\n--- 2. Testing English Chat Prompt ("Create a responsive website for a coffee shop.") ---');
    const enRes = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        message: 'Create a responsive website for a coffee shop named Bean Cafe.',
        agentId: 'master',
        useMasterBrain: false,
      }),
    });
    const enData = (await enRes.json()) as any;
    assert.equal(enRes.status, 200, 'English chat request should succeed');
    assert.ok(enData.project, 'Project object should be returned');
    const enProjectId = enData.project.id;
    console.log(`[PASS] English chat generated project ID: ${enProjectId}, Name: ${enData.project.name}`);

    // 3. Test Hindi Prompt through Chat API
    console.log('\n--- 3. Testing Hindi Chat Prompt ("मेरे बिजनेस के लिए वेबसाइट बनाओ।") ---');
    const hiRes = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        message: 'मेरे बिजनेस के लिए वेबसाइट बनाओ। नाम टेक सॉल्यूशंस है।',
        agentId: 'master',
        useMasterBrain: false,
      }),
    });
    const hiData = (await hiRes.json()) as any;
    assert.equal(hiRes.status, 200, 'Hindi chat request should succeed');
    assert.ok(hiData.project, 'Project object should be returned');
    const hiProjectId = hiData.project.id;
    console.log(`[PASS] Hindi chat generated project ID: ${hiProjectId}, Name: ${hiData.project.name}`);

    // 4. Test SQLite Persistence & Project Retrieval
    console.log('\n--- 4. Testing SQLite Persistence & Project Retrieval ---');
    const listRes = await fetch(`${baseUrl}/api/app-builder/projects`, {
      method: 'GET',
      headers,
    });
    const listData = (await listRes.json()) as any;
    assert.equal(listRes.status, 200);
    assert.ok(listData.projects.length >= 3, 'At least 3 projects should be persisted in SQLite');
    console.log(`[PASS] SQLite retrieved ${listData.projects.length} persisted projects for workspace.`);

    const getRes = await fetch(`${baseUrl}/api/app-builder/projects/${guProjectId}`, {
      method: 'GET',
      headers,
    });
    const getData = (await getRes.json()) as any;
    assert.equal(getRes.status, 200);
    assert.equal(getData.project.id, guProjectId);
    assert.ok(getData.project.files['index.html'], 'Project must contain index.html');
    console.log('[PASS] Individual project retrieval verified in SQLite.');

    // 5. Test Live Preview Endpoint
    console.log('\n--- 5. Testing Live Preview Endpoint ---');
    const previewRes = await fetch(`${baseUrl}/api/app-builder/preview/${guProjectId}`, {
      method: 'GET',
      headers,
    });
    const previewHtml = await previewRes.text();
    assert.equal(previewRes.status, 200);
    assert.ok(previewHtml.includes('<!DOCTYPE html>'), 'Preview must serve valid HTML');
    console.log(`[PASS] Live preview endpoint served HTML (${previewHtml.length} bytes).`);

    // 6. Test ZIP Export Endpoint
    console.log('\n--- 6. Testing ZIP Export Endpoint ---');
    const zipRes = await fetch(`${baseUrl}/api/app-builder/projects/${guProjectId}/export`, {
      method: 'GET',
      headers,
    });
    assert.equal(zipRes.status, 200);
    assert.equal(zipRes.headers.get('content-type'), 'application/zip');
    const arrayBuf = await zipRes.arrayBuffer();
    assert.ok(arrayBuf.byteLength > 100, 'ZIP export buffer must be non-empty');
    console.log(`[PASS] ZIP export downloaded successfully (${arrayBuf.byteLength} bytes).`);

    console.log('\n======================================================');
    console.log('ALL CHAT-TO-WEBSITE BUILDER INTEGRATION TESTS PASSED 100%');
    console.log('======================================================');
  } finally {
    httpServer.close();
  }
}

runChatWebsiteIntegrationTest().catch((err) => {
  console.error('Chat website integration test failed:', err);
  process.exit(1);
});
