import assert from 'node:assert/strict';
import {
  buildAutoFlowBundleFromProject,
  buildAutoFlowBundleFromVideo,
  detectAutoFlowTarget,
  detectPromptLanguage,
} from '../src/lib/autoFlowExport.ts';
import type { AppBuilderProject, VideoPromptPackage } from '../src/shared/types.ts';

console.log('--- Testing Auto Flow Target & Language Detection ---');
assert.equal(detectAutoFlowTarget('સિંહ અને જંગલની 4 સીન વાળી વિડિયો વાર્તા બનાવો'), 'video');
assert.equal(detectAutoFlowTarget('Build a responsive e-commerce store website'), 'website');
assert.equal(detectAutoFlowTarget('એન્ડ્રોઇડ મોબાઈલ એપ બનાવો'), 'android');
assert.equal(detectAutoFlowTarget('HTML5 canvas arcade runner game with score'), 'game');

assert.equal(detectPromptLanguage('મારી દુકાન માટે વેબસાઈટ બનાવો', 'en'), 'gu');
assert.equal(detectPromptLanguage('मेरी दुकान के लिए वेबसाइट बनाओ', 'en'), 'hi');
assert.equal(detectPromptLanguage('Create a modern store', 'en'), 'en');
console.log('✓ Detection checks passed');

console.log('--- Testing Auto Flow Video Export Bundle ---');
const sampleVideoPkg: VideoPromptPackage = {
  id: 'vid_auto_1',
  topic: 'Royal Palace Heritage Reel',
  language: 'gu',
  style: 'realistic',
  aspectRatio: '9:16',
  durationPerClip: 5,
  clipCount: 2,
  totalDurationSec: 10,
  targetPlatform: 'all',
  providerUsed: 'local-fallback',
  modelUsed: 'local-deterministic',
  routeKind: 'local',
  fallbackUsed: false,
  disclaimer: 'Ready',
  createdAt: new Date().toISOString(),
  clips: [
    {
      clipNumber: 1,
      title: 'Golden Sunrise Gate',
      durationSec: 5,
      aspectRatio: '9:16',
      style: 'realistic',
      cameraMovement: 'Slow push-in',
      lighting: 'Golden hour',
      narrationOrContext: 'રાજમહેલના સુવર્ણ પ્રવેશદ્વાર પર સવારનો પ્રકાશ.',
      prompt: 'Royal palace gate at sunrise, cinematic 4k',
      platformPrompts: { kling: 'k', luma: 'l', runway: 'r', pika: 'p' },
      negativePrompt: 'blurry',
    },
    {
      clipNumber: 2,
      title: 'Courtyard Reflection',
      durationSec: 5,
      aspectRatio: '9:16',
      style: 'realistic',
      cameraMovement: 'Slow pan',
      lighting: 'Warm amber',
      narrationOrContext: 'શાહી તળાવમાં મહેલનું સુંદર પ્રતિબિંબ.',
      prompt: 'Royal courtyard lake reflection, golden hour',
      platformPrompts: { kling: 'k', luma: 'l', runway: 'r', pika: 'p' },
      negativePrompt: 'blurry',
    },
  ],
};

const videoBundle = buildAutoFlowBundleFromVideo(sampleVideoPkg);
assert.equal(videoBundle.kind, 'video');
assert.ok(videoBundle.readmeMd.includes('Royal Palace Heritage Reel'));
assert.ok(videoBundle.replitConfig.includes('server.mjs'));
assert.ok(videoBundle.allFiles['subtitles.srt'].includes('રાજમહેલના સુવર્ણ પ્રવેશદ્વાર'));
const parsedVideoN8n = JSON.parse(videoBundle.n8nWorkflowJson);
assert.ok(Array.isArray(parsedVideoN8n.nodes) && parsedVideoN8n.nodes.length >= 3);
const parsedVideoPayload = JSON.parse(videoBundle.webhookPayloadJson);
assert.equal(parsedVideoPayload.clips.length, 2);
console.log('✓ Video Auto Flow bundle passed');

console.log('--- Testing Auto Flow Project Export Bundle ---');
const sampleProject: AppBuilderProject = {
  id: 'proj_auto_1',
  workspaceId: 'ws_test',
  name: 'Zenvora Store',
  projectType: 'website',
  language: 'gu',
  prompt: 'શોપિંગ સ્ટોર વેબસાઈટ',
  files: {
    'index.html': '<!DOCTYPE html><html><head></head><body><h1>Store</h1></body></html>',
    'styles.css': 'body { margin: 0; }',
    'app.js': 'console.log("ready");',
  },
  buildStatus: 'ready',
  testResults: [],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const projBundle = buildAutoFlowBundleFromProject(sampleProject);
assert.equal(projBundle.kind, 'website');
assert.ok(projBundle.replitConfig.includes('npx serve .'));
assert.ok(projBundle.readmeMd.includes('Zenvora Store'));
assert.ok(projBundle.folderStructure.includes('index.html'));
const parsedProjN8n = JSON.parse(projBundle.n8nWorkflowJson);
assert.ok(Array.isArray(parsedProjN8n.nodes) && parsedProjN8n.nodes.length >= 3);
console.log('✓ Project Auto Flow bundle passed');

console.log('ALL AUTO FLOW EXPORT TESTS PASSED');
