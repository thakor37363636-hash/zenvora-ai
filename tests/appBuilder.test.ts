import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server.ts';
import {
  parseProjectPrompt,
  buildDeterministicWebsite,
  buildDeterministicAndroid,
  analyzeProjectDiagnostics,
  autoRepairProject,
  assembleLivePreviewHtml,
  exportProjectZipBuffer,
  generateUniversalProject,
} from '../src/server/appBuilder.ts';
import {
  createAppBuilderProject,
  getAppBuilderProject,
  listAppBuilderProjects,
  updateAppBuilderProject,
  deleteAppBuilderProject,
} from '../src/server/db.ts';
import type { AppBuilderProject } from '../src/shared/types.ts';

async function runTests() {
  console.log('--- 1. Testing parseProjectPrompt ---');
  const parsedWeb = parseProjectPrompt('Create a modern shopping website with cart and checkout');
  assert.equal(parsedWeb.projectType, 'website');
  assert.equal(parsedWeb.domain, 'ecommerce');

  const parsedAndroidGu = parseProjectPrompt('એક આધુનિક એન્ડ્રોઇડ એપ બનાવો જેમાં કેટલોગ અને કંપોઝ હોય');
  assert.equal(parsedAndroidGu.projectType, 'android');
  assert.equal(parsedAndroidGu.language, 'gu');

  const parsedHi = parseProjectPrompt('एक आधुनिक खरीदारी वेबसाइट बनाएं');
  assert.equal(parsedHi.language, 'hi');
  assert.equal(parsedHi.projectType, 'website');
  console.log('✓ Prompt parsing passed');

  console.log('--- 2. Testing buildDeterministicWebsite ---');
  const webFiles = buildDeterministicWebsite('Test Shop', 'ecommerce', 'en', 'E-commerce test');
  assert.ok(webFiles['index.html']);
  assert.ok(webFiles['styles.css']);
  assert.ok(webFiles['app.js']);
  assert.ok(webFiles['README.md']);
  assert.ok(webFiles['index.html'].includes('Test Shop'));
  assert.ok(webFiles['index.html'].includes('tailwindcss'));
  assert.ok(webFiles['index.html'].includes('<meta name="viewport"'));
  console.log('✓ Deterministic website structure passed');

  console.log('--- 3. Testing buildDeterministicAndroid ---');
  const androidFiles = buildDeterministicAndroid('Test Android', 'general', 'en', 'Android test');
  assert.ok(androidFiles['build.gradle.kts']);
  assert.ok(androidFiles['app/build.gradle.kts']);
  assert.ok(androidFiles['app/src/main/AndroidManifest.xml']);
  assert.ok(androidFiles['app/src/main/java/com/zenvora/app/MainActivity.kt']);
  assert.ok(androidFiles['app/src/main/AndroidManifest.xml'].includes('android.intent.action.MAIN'));
  assert.ok(androidFiles['app/src/main/java/com/zenvora/app/MainActivity.kt'].includes('ComponentActivity'));
  console.log('✓ Deterministic Android structure passed');

  console.log('--- 4. Testing analyzeProjectDiagnostics ---');
  const cleanDiags = analyzeProjectDiagnostics('website', webFiles);
  const cleanErrors = cleanDiags.filter((d) => d.severity === 'error');
  assert.equal(cleanErrors.length, 0, 'Clean website should have zero errors');

  // Test detection of defective file
  const defectiveFiles = {
    'index.html': '<html><head></head><body>Unclosed body',
  };
  const defectiveDiags = analyzeProjectDiagnostics('website', defectiveFiles);
  assert.ok(defectiveDiags.some((d) => d.message.includes('Unclosed <body>')));
  assert.ok(defectiveDiags.some((d) => d.message.includes('Unclosed <html>')));
  assert.ok(defectiveDiags.some((d) => d.message.includes('Missing viewport meta tag')));
  console.log('✓ Diagnostics analysis passed');

  console.log('--- 5. Testing autoRepairProject ---');
  const repairResult = autoRepairProject('website', defectiveFiles, defectiveDiags);
  assert.ok(repairResult.repairedFiles['index.html'].includes('</body>'));
  assert.ok(repairResult.repairedFiles['index.html'].includes('</html>'));
  assert.ok(repairResult.repairedFiles['index.html'].includes('viewport'));
  console.log('✓ Auto-repair engine passed');

  console.log('--- 6. Testing exportProjectZipBuffer ---');
  const mockProject: AppBuilderProject = {
    id: 'test-proj-1',
    workspaceId: 'test-ws',
    name: 'Zip Test Project',
    projectType: 'website',
    language: 'en',
    prompt: 'Create zip test',
    files: webFiles,
    buildStatus: 'ready',
    testResults: cleanDiags,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const zipBuffer = await exportProjectZipBuffer(mockProject);
  assert.ok(Buffer.isBuffer(zipBuffer));
  assert.ok(zipBuffer.length > 500, 'Zip buffer should have valid compressed content');
  // Check ZIP file signature 0x50 0x4B 0x03 0x04 ('PK\x03\x04')
  assert.equal(zipBuffer[0], 0x50);
  assert.equal(zipBuffer[1], 0x4b);
  console.log(`✓ Zip exporter generated valid archive (${zipBuffer.length} bytes)`);

  console.log('--- 7. Testing assembleLivePreviewHtml ---');
  const previewHtml = assembleLivePreviewHtml(mockProject);
  assert.ok(previewHtml.includes('<!DOCTYPE html>'));
  assert.ok(previewHtml.includes('Test Shop'));

  const androidMock: AppBuilderProject = {
    ...mockProject,
    id: 'test-android-1',
    projectType: 'android',
    files: androidFiles,
  };
  const androidPreview = assembleLivePreviewHtml(androidMock);
  assert.ok(androidPreview.includes('Jetpack Compose'));
  console.log('✓ Live preview assembly passed');

  console.log('--- 8. Testing SQLite persistence layer ---');
  const created = createAppBuilderProject(mockProject);
  assert.equal(created.id, mockProject.id);

  const retrieved = getAppBuilderProject('test-proj-1', 'test-ws');
  assert.ok(retrieved);
  assert.equal(retrieved?.name, 'Zip Test Project');
  assert.ok(retrieved?.files['index.html']);

  const list = listAppBuilderProjects('test-ws');
  assert.ok(list.length >= 1);
  assert.equal(list[0].id, 'test-proj-1');

  const updated = updateAppBuilderProject('test-proj-1', { name: 'Updated Title' }, 'test-ws');
  assert.equal(updated?.name, 'Updated Title');

  const deleted = deleteAppBuilderProject('test-proj-1', 'test-ws');
  assert.equal(deleted, true);
  assert.equal(getAppBuilderProject('test-proj-1', 'test-ws'), null);
  console.log('✓ SQLite persistence passed');

  console.log('--- 9. Testing Express HTTP Endpoints ---');
  const { httpServer } = await createApp({ skipVite: true, allowLoopbackForTest: true });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const testWs = `ws_builder_${Date.now()}`;
  const headers = {
    'Content-Type': 'application/json',
    'x-workspace-id': testWs,
  };

  try {
    // A. Generate
    const genRes = await fetch(`${baseUrl}/api/app-builder/generate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        prompt: 'Build a shopping website with login, products, and checkout in Gujarati',
        projectType: 'website',
        language: 'gu',
      }),
    });
    const genData = await genRes.json();
    assert.equal(genRes.status, 200);
    assert.equal(genData.ok, true);
    assert.ok(genData.project.id);
    assert.equal(genData.project.projectType, 'website');
    assert.ok(genData.project.files['index.html']);
    const projectId = genData.project.id;

    // B. List
    const listRes = await fetch(`${baseUrl}/api/app-builder/projects`, { headers });
    const listData = await listRes.json();
    assert.equal(listRes.status, 200);
    assert.equal(listData.ok, true);
    assert.ok(listData.projects.length >= 1);

    // C. Get by ID
    const getRes = await fetch(`${baseUrl}/api/app-builder/projects/${projectId}`, { headers });
    const getData = await getRes.json();
    assert.equal(getRes.status, 200);
    assert.equal(getData.project.id, projectId);

    // D. Update
    const putRes = await fetch(`${baseUrl}/api/app-builder/projects/${projectId}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        name: 'Super Shopping Store',
      }),
    });
    const putData = await putRes.json();
    assert.equal(putRes.status, 200);
    assert.equal(putData.project.name, 'Super Shopping Store');

    // E. Auto-repair endpoint
    const repRes = await fetch(`${baseUrl}/api/app-builder/projects/${projectId}/repair`, {
      method: 'POST',
      headers,
    });
    const repData = await repRes.json();
    assert.equal(repRes.status, 200);
    assert.equal(repData.ok, true);

    // F. Preview HTML endpoint
    const prevRes = await fetch(`${baseUrl}/api/app-builder/preview/${projectId}`, { headers });
    assert.equal(prevRes.status, 200);
    assert.ok(prevRes.headers.get('content-type')?.includes('text/html'));
    const prevHtml = await prevRes.text();
    assert.ok(prevHtml.includes('<!DOCTYPE html>'));

    // G. Export ZIP endpoint
    const expRes = await fetch(`${baseUrl}/api/app-builder/projects/${projectId}/export`, { headers });
    assert.equal(expRes.status, 200);
    assert.equal(expRes.headers.get('content-type'), 'application/zip');
    const expBuf = Buffer.from(await expRes.arrayBuffer());
    assert.ok(expBuf.length > 500);
    assert.equal(expBuf[0], 0x50);
    assert.equal(expBuf[1], 0x4b);

    // H. Delete endpoint
    const delRes = await fetch(`${baseUrl}/api/app-builder/projects/${projectId}`, {
      method: 'DELETE',
      headers,
    });
    const delData = await delRes.json();
    assert.equal(delRes.status, 200);
    assert.equal(delData.ok, true);

    console.log('✓ All Express HTTP endpoints passed');
  } finally {
    httpServer.close();
  }

  console.log('\n========================================');
  console.log('ALL APP BUILDER TESTS PASSED WITH 100% SUCCESS');
  console.log('========================================');
}

runTests().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
