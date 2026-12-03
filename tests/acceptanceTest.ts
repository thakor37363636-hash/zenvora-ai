import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server.ts';
import {
  getAppBuilderProject,
  listAppBuilderProjects,
} from '../src/server/db.ts';

async function runAcceptanceTest() {
  console.log('=== ZENVORA APP BUILDER — REAL ACCEPTANCE TEST ===');

  const { httpServer } = await createApp({ skipVite: true, allowLoopbackForTest: true });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const testWs = `ws_acceptance_${Date.now()}`;
  const headers = {
    'Content-Type': 'application/json',
    'x-workspace-id': testWs,
  };

  try {
    // TEST 1 & 2: Gujarati Prompt Submission & Database Persistence
    console.log('\n--- TEST 1 & 2: Gujarati Prompt & DB Persistence ---');
    const gujaratiPrompt = 'મારા બિઝનેસ માટે સુંદર અને મોબાઇલમાં ચાલે તેવી વેબસાઇટ બનાવો. Home, About, Services અને Contact પેજ બનાવો.';
    const genRes = await fetch(`${baseUrl}/api/app-builder/generate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        prompt: gujaratiPrompt,
        projectType: 'website',
        language: 'gu',
      }),
    });
    const genData = (await genRes.json()) as { ok: boolean; project: any; usedAi: boolean; modelUsed: string };
    
    assert.equal(genRes.status, 200, 'HTTP status should be 200 OK');
    assert.equal(genData.ok, true, 'Response should be ok: true');
    assert.ok(genData.project?.id, 'Project ID should exist');
    assert.equal(genData.project.language, 'gu', 'Language should be Gujarati (gu)');
    const projectId = genData.project.id;

    console.log(`✓ TEST 1 & 2 PASSED: Project ID=${projectId}, Name="${genData.project.name}", Model Used=${genData.modelUsed}, Files Generated=${Object.keys(genData.project.files).join(', ')}`);

    // TEST 3: Verify preview HTML endpoint & live preview
    console.log('\n--- TEST 3: Live Preview Endpoint ---');
    const prevRes = await fetch(`${baseUrl}/api/app-builder/preview/${projectId}`, { headers });
    assert.equal(prevRes.status, 200, 'Preview HTTP status should be 200 OK');
    assert.ok(prevRes.headers.get('content-type')?.includes('text/html'), 'Content-Type should be HTML');
    const previewHtml = await prevRes.text();
    assert.ok(previewHtml.includes('<!DOCTYPE html>'), 'Preview must contain valid HTML5 doc');
    console.log(`✓ TEST 3 PASSED: Preview HTML rendered successfully (${previewHtml.length} bytes)`);

    // TEST 4: Code Editing & Preview Update
    console.log('\n--- TEST 4: Code Editing & Preview Update ---');
    const updatedFiles = {
      ...genData.project.files,
      'index.html': genData.project.files['index.html'].replace('<title>', '<title>Updated Business Title - '),
    };

    const putRes = await fetch(`${baseUrl}/api/app-builder/projects/${projectId}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ files: updatedFiles }),
    });
    const putData = (await putRes.json()) as { ok: boolean; project: any };
    assert.equal(putRes.status, 200, 'Update HTTP status should be 200 OK');
    assert.equal(putData.ok, true);

    const prevRes2 = await fetch(`${baseUrl}/api/app-builder/preview/${projectId}`, { headers });
    const previewHtml2 = await prevRes2.text();
    assert.ok(previewHtml2.includes('Updated Business Title'), 'Preview should reflect edited heading/title');
    console.log('✓ TEST 4 PASSED: Code edit successfully saved and rendered in live preview');

    // TEST 5: ZIP Export & Validation
    console.log('\n--- TEST 5: ZIP Export & Validation ---');
    const expRes = await fetch(`${baseUrl}/api/app-builder/projects/${projectId}/export`, { headers });
    assert.equal(expRes.status, 200, 'Export HTTP status should be 200 OK');
    assert.equal(expRes.headers.get('content-type'), 'application/zip');
    const zipBuffer = Buffer.from(await expRes.arrayBuffer());
    assert.ok(zipBuffer.length > 500, 'ZIP buffer should not be empty');
    assert.equal(zipBuffer[0], 0x50, 'ZIP magic byte 1');
    assert.equal(zipBuffer[1], 0x4b, 'ZIP magic byte 2');
    console.log(`✓ TEST 5 PASSED: Valid ZIP archive downloaded (${zipBuffer.length} bytes, magic header PK)`);

    // TEST 6: Android Sample Project Generation
    console.log('\n--- TEST 6: Android Sample Project Generation ---');
    const androidRes = await fetch(`${baseUrl}/api/app-builder/generate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        prompt: 'Create an Android mobile app with Jetpack Compose',
        projectType: 'android',
        language: 'en',
      }),
    });
    const androidData = (await androidRes.json()) as { ok: boolean; project: any };
    assert.equal(androidRes.status, 200);
    assert.equal(androidData.ok, true);
    assert.equal(androidData.project.projectType, 'android');
    const androidFiles = Object.keys(androidData.project.files);
    assert.ok(androidFiles.some(f => f.includes('MainActivity.kt')));
    assert.ok(androidFiles.some(f => f.includes('AndroidManifest.xml')));
    assert.ok(androidFiles.some(f => f.includes('build.gradle.kts')));

    console.log(`✓ TEST 6 PASSED: Android project generated with files: ${androidFiles.join(', ')}`);
    console.log('Note on Android APK compilation: Full APK binary compilation requires local Android Studio & Gradle daemon which are not present in serverless web containers.');

    console.log('\n==================================================');
    console.log('ALL 6 ACCEPTANCE TESTS PASSED WITH 100% SUCCESS');
    console.log('==================================================');
  } finally {
    httpServer.close();
  }
}

runAcceptanceTest().catch((err) => {
  console.error('Acceptance test failed:', err);
  process.exit(1);
});
