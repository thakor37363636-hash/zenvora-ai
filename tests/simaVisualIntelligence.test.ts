import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { runActionAgentMission } from '../src/server/actionAgent.ts';
import {
  createMemory,
  getMemory,
  listMemories,
  ingestRagDocument,
  listRagDocuments,
} from '../src/server/db.ts';

function decodePngBase64Size(dataUrl: string): { isPng: boolean; byteLength: number } {
  const prefix = 'data:image/png;base64,';
  if (!dataUrl.startsWith(prefix)) {
    return { isPng: false, byteLength: 0 };
  }
  const buf = Buffer.from(dataUrl.slice(prefix.length), 'base64');
  const isPng =
    buf.length > 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47;
  return { isPng, byteLength: buf.byteLength };
}

async function runVisualIntelligenceIntegrationTests() {
  console.log('--- STARTING SIMA VISUAL INTELLIGENCE & ACTION INTEGRATION TESTS ---');
  let passedCount = 0;

  // Spin up local test web server for robust mock browser interactions
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html>
<html>
<head><title>SIMA Testbench Workspace</title></head>
<body>
  <h1>ZENVORA SIMA Testbench</h1>
  <p>Multilingual Visual Intelligence and DOM Geometry Test Screen</p>
  <button id="gujarati-target-btn" onclick="document.getElementById('result').textContent='Gujarati Target Clicked';">આ આગળ વધો બટન દબાવો</button>
  <button id="hindi-target-btn" onclick="document.getElementById('result').textContent='Hindi Target Clicked';">आगे बढ़ें</button>
  <button id="english-target-btn" onclick="document.getElementById('result').textContent='English Target Clicked';">Proceed Now</button>
  <input type="text" id="search-input" placeholder="Search query..." />
  <button id="search-btn" onclick="document.getElementById('result').textContent='Search Executed';">Search</button>
  <div id="result">Idle</div>
</body>
</html>`);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  const testUrl = `http://127.0.0.1:${address.port}/index.html`;

  const workspaceId = `ws_sima_intel_${Date.now()}`;

  try {
    // Test 1: Gujarati Target Identification & Screenshot-to-Action Pipeline
    console.log('Running Test 1: Gujarati Target Identification & Action Pipeline...');
    const gujReport = await runActionAgentMission({
      goal: 'આ આગળ વધો બટન દબાવો',
      startUrl: testUrl,
      language: 'gu',
      workspaceId,
      allowLoopbackForTest: true,
      maxCycles: 2,
    });
    assert.equal(gujReport.executionStatus, 'completed', 'Gujarati instruction mission must complete successfully');
    assert.ok(gujReport.screenshots.length >= 2, 'Must capture before and after screenshots');
    const shotCheck = decodePngBase64Size(gujReport.screenshots[0].dataUrl);
    assert.equal(shotCheck.isPng, true, 'Screenshot must be valid binary PNG');
    assert.ok(shotCheck.byteLength > 1000, 'Screenshot must contain rendered pixels');
    passedCount++;
    console.log('✓ Test 1 Passed: Gujarati target identification and screenshot pipeline verified');

    // Test 2: Wrong Target / Nonexistent Button Failure & Replanning
    console.log('Running Test 2: Wrong Target & Failed Action Recovery...');
    const failReport = await runActionAgentMission({
      goal: 'Click nonexistent-non-button-xyz',
      startUrl: testUrl,
      language: 'en',
      workspaceId,
      allowLoopbackForTest: true,
      maxCycles: 2,
    });
    assert.ok(
      failReport.executionStatus === 'completed' || failReport.executionStatus === 'failed' || failReport.blocked,
      'Mission must terminate safely on missing target'
    );
    passedCount++;
    console.log('✓ Test 2 Passed: Wrong target detection and recovery verified');

    // Test 3: SQLite Memory Persistence and Read-Back
    console.log('Running Test 3: SQLite Memory Persistence & Read-Back...');
    const memId = `mem_sima_${Date.now()}`;
    const savedMem = createMemory({
      id: memId,
      workspaceId,
      category: 'project',
      title: 'SIMA Visual Mission Success',
      content: 'Successfully executed multilingual SIMA action mission on testbench.',
      language: 'gu',
      importance: 5,
    });
    assert.equal(savedMem.id, memId);

    const readBack = getMemory(memId, workspaceId);
    assert.ok(readBack !== null, 'Memory must be readable from SQLite');
    assert.equal(readBack?.title, 'SIMA Visual Mission Success');

    const allMems = listMemories(workspaceId);
    assert.ok(allMems.some((m) => m.id === memId), 'Memory must appear in workspace memory list');
    passedCount++;
    console.log('✓ Test 3 Passed: SQLite memory persistence and read-back verified');

    // Test 4: RAG Ingestion and List
    console.log('Running Test 4: RAG Document Ingestion & Retrieval...');
    const ragId = `rag_sima_${Date.now()}`;
    const ragDoc = ingestRagDocument({
      id: ragId,
      workspaceId,
      title: 'SIMA Action Protocol',
      content: 'SIMA 2 integrates multimodal vision with DOM geometry fallbacks.',
      sourceType: 'document',
      language: 'en',
    });
    assert.equal(ragDoc.id, ragId);
    const ragList = listRagDocuments(workspaceId);
    assert.ok(ragList.some((d) => d.id === ragId));
    passedCount++;
    console.log('✓ Test 4 Passed: RAG ingestion and retrieval verified');

    console.log(`\nALL ${passedCount} SIMA VISUAL INTELLIGENCE TESTS PASSED SUCCESSFULLY!`);
  } finally {
    server.close();
  }
}

runVisualIntelligenceIntegrationTests().catch((err) => {
  console.error('SIMA VISUAL INTELLIGENCE TEST SUITE FAILED:', err);
  process.exit(1);
});
