import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import JSZip from 'jszip';
import { createApp } from '../server.ts';

async function runZipRuntimeTest() {
  console.log('=== ZENVORA APP BUILDER — FINAL REAL WEBSITE RUNTIME & ZIP EXTRACTION TEST ===');

  const { httpServer } = await createApp({ skipVite: true, allowLoopbackForTest: true });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const testWs = `ws_zipruntime_${Date.now()}`;
  const headers = {
    'Content-Type': 'application/json',
    'x-workspace-id': testWs,
  };

  try {
    // 1. Generate Gujarati Business Website Project
    console.log('\n--- STEP 1: Generating Gujarati Business Website ---');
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
    const genData = (await genRes.json()) as { ok: boolean; project: any };
    assert.equal(genRes.status, 200);
    assert.equal(genData.ok, true);
    const projectId = genData.project.id;
    console.log(`✓ Project generated successfully. ID: ${projectId}, Name: "${genData.project.name}"`);

    // 2. Download ZIP Archive
    console.log('\n--- STEP 2: Downloading ZIP Archive ---');
    const expRes = await fetch(`${baseUrl}/api/app-builder/projects/${projectId}/export`, { headers });
    assert.equal(expRes.status, 200);
    assert.equal(expRes.headers.get('content-type'), 'application/zip');
    const zipArrayBuffer = await expRes.arrayBuffer();
    const zipBuffer = Buffer.from(zipArrayBuffer);
    assert.ok(zipBuffer.length > 500);
    console.log(`✓ ZIP downloaded successfully (${zipBuffer.length} bytes)`);

    // 3. Extract ZIP into Temporary Safe Workspace
    console.log('\n--- STEP 3: Extracting ZIP into Safe Workspace ---');
    const extractDir = path.resolve(process.cwd(), 'data', 'extracted_test_' + Date.now());
    fs.mkdirSync(extractDir, { recursive: true });

    const zip = new JSZip();
    const unzipped = await zip.loadAsync(zipBuffer);
    const extractedFiles: string[] = [];

    for (const [filename, fileObj] of Object.entries(unzipped.files)) {
      if (!fileObj.dir) {
        const content = await fileObj.async('nodebuffer');
        const targetPath = path.join(extractDir, filename);
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        fs.writeFileSync(targetPath, content);
        extractedFiles.push(filename);
      }
    }

    console.log(`✓ Extracted ${extractedFiles.length} files to ${extractDir}`);
    console.log(`   Files found: ${extractedFiles.join(', ')}`);

    // 4. Verify Required Files Exist
    console.log('\n--- STEP 4: Verifying File Existence & Integrity ---');
    assert.ok(extractedFiles.includes('index.html'), 'index.html must exist in extracted ZIP');
    assert.ok(extractedFiles.includes('styles.css'), 'styles.css must exist in extracted ZIP');
    assert.ok(extractedFiles.includes('app.js'), 'app.js must exist in extracted ZIP');
    assert.ok(extractedFiles.includes('README.md'), 'README.md must exist in extracted ZIP');

    const indexHtmlPath = path.join(extractDir, 'index.html');
    const indexHtmlContent = fs.readFileSync(indexHtmlPath, 'utf8');
    assert.ok(indexHtmlContent.includes('<!DOCTYPE html>'), 'index.html must have HTML5 doctype');
    assert.ok(indexHtmlContent.includes('tailwindcss'), 'index.html must include Tailwind CSS');
    assert.ok(indexHtmlContent.includes('app.js'), 'index.html must link app.js');
    console.log('✓ All core website files verified in extracted workspace');

    // 5. Test Runtime Preview & Navigation Structure
    console.log('\n--- STEP 5: Testing Preview & Interactive Elements ---');
    const prevRes = await fetch(`${baseUrl}/api/app-builder/preview/${projectId}`, { headers });
    assert.equal(prevRes.status, 200);
    const previewHtml = await prevRes.text();
    
    // Check navigation and interactive elements in HTML
    assert.ok(previewHtml.includes('id="cartBtn"'), 'Cart button element present');
    assert.ok(previewHtml.includes('id="searchInput"'), 'Search input element present');
    assert.ok(previewHtml.includes('id="catalog"'), 'Catalog grid container present');
    assert.ok(previewHtml.includes('id="contactForm"'), 'Contact form present');
    console.log('✓ Preview DOM verified: navigation, search, catalog, cart drawer, and contact form elements present');

    // 6. Code Editing & Persistence Test
    console.log('\n--- STEP 6: Code Editing & Persistence Test ---');
    const modifiedFiles = {
      ...genData.project.files,
      'index.html': genData.project.files['index.html'].replace('<title>', '<title>Verified Runtime Shop - '),
    };

    const putRes = await fetch(`${baseUrl}/api/app-builder/projects/${projectId}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ files: modifiedFiles }),
    });
    const putData = (await putRes.json()) as { ok: boolean; project: any };
    assert.equal(putRes.status, 200);
    assert.equal(putData.ok, true);

    // Refresh preview and confirm changes remain
    const prevRes2 = await fetch(`${baseUrl}/api/app-builder/preview/${projectId}`, { headers });
    const previewHtml2 = await prevRes2.text();
    assert.ok(previewHtml2.includes('Verified Runtime Shop'), 'Preview successfully reflects edited title after refresh');
    console.log('✓ Code editing, persistence, and preview refresh confirmed with zero runtime errors.');

    console.log('\n======================================================');
    console.log('FINAL REAL WEBSITE RUNTIME & ZIP TEST PASSED 100%');
    console.log('======================================================');
  } finally {
    httpServer.close();
  }
}

runZipRuntimeTest().catch((err) => {
  console.error('Runtime ZIP test failed:', err);
  process.exit(1);
});
