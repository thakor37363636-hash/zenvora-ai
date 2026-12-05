import JSZip from 'jszip';
import type {
  AppBuilderProject,
  LanguageCode,
  VideoPromptPackage,
} from '../shared/types.ts';

export type AutoFlowTargetMode = 'auto' | 'video' | 'website' | 'android' | 'game';
export type ResolvedAutoFlowTarget = 'video' | 'website' | 'android' | 'game';

export interface AutoFlowBundle {
  kind: ResolvedAutoFlowTarget;
  title: string;
  slug: string;
  language: LanguageCode;
  summaryLines: string[];
  n8nWorkflowJson: string;
  webhookPayloadJson: string;
  readmeMd: string;
  folderStructure: string;
  gitCommands: string;
  replitConfig: string;
  replitNotes: string;
  allFiles: Record<string, string>;
}

export function slugifyProjectName(input: string): string {
  const ascii = input
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 40);
  return ascii || 'zenvora-autoflow-project';
}

export function detectPromptLanguage(prompt: string, fallback: LanguageCode = 'en'): LanguageCode {
  if (!prompt || typeof prompt !== 'string') return fallback;
  if (/[\u0A80-\u0AFF]/.test(prompt) || /\b(kem\s*chho?|banavo|gujarati)\b/i.test(prompt)) {
    return 'gu';
  }
  if (/[\u0900-\u097F]/.test(prompt) || /\b(banao|banaye|hindi)\b/i.test(prompt)) {
    return 'hi';
  }
  return fallback;
}

export function detectAutoFlowTarget(prompt: string): ResolvedAutoFlowTarget {
  const p = prompt.toLowerCase();

  if (
    /(\b(video|reel|reels|shorts|youtube|instagram|story|storyboard|scene|clip|cartoon|cgi|cinematic|subtitle|srt|kling|runway|luma|pika)\b|વિડિયો|વીડિયો|રીલ|વાર્તા|સીન|ક્લિપ|કાર્ટૂન|સબટાઈટલ|वीडियो|रील|कहानी|सीन|क्लिप|कार्टून|सबटाइटल)/i.test(
      p
    )
  ) {
    return 'video';
  }

  if (/(\b(game|gaming|arcade|canvas|runner|racer|puzzle|shooter)\b|ગેમ|રમત|खेल)/i.test(p)) {
    return 'game';
  }

  if (/(\b(android|kotlin|compose|apk|mobile\s*app|pwa)\b|એન્ડ્રોઇડ|એપ|મોબાઇલ|एंड्रॉयड|ऐप|मोबाइल)/i.test(p)) {
    return 'android';
  }

  return 'website';
}

function formatFolderTree(filePaths: string[], rootName: string): string {
  const sorted = [...new Set(filePaths)].sort((a, b) => a.localeCompare(b));
  const lines = [`${rootName}/`];
  sorted.forEach((filePath, idx) => {
    const branch = idx === sorted.length - 1 ? '└── ' : '├── ';
    lines.push(`${branch}${filePath}`);
  });
  return lines.join('\n');
}

export function buildAutoFlowBundleFromProject(project: AppBuilderProject): AutoFlowBundle {
  const slug = slugifyProjectName(project.name);
  const files = { ...project.files };

  const defaultReplit = `run = "npx serve ."
entrypoint = "index.html"

[nix]
channel = "stable-24_05"
`;

  if (!files['.replit']) {
    files['.replit'] = defaultReplit;
  }

  const webhookPayloadObj = {
    schemaVersion: 'zenvora-autoflow-project-v1',
    event: 'project.ready',
    projectId: project.id,
    name: project.name,
    projectType: project.projectType,
    language: project.language,
    prompt: project.prompt,
    buildStatus: project.buildStatus,
    fileCount: Object.keys(files).length,
    files: Object.keys(files),
    createdAt: project.createdAt,
  };
  const webhookPayloadJson = JSON.stringify(webhookPayloadObj, null, 2);

  if (!files['webhook-payload.json']) {
    files['webhook-payload.json'] = webhookPayloadJson;
  }

  const defaultN8n = JSON.stringify(
    {
      name: `${project.name} — ZENVORA Auto Flow`,
      nodes: [
        {
          parameters: {
            httpMethod: 'POST',
            path: `zenvora-${slug}`,
            responseMode: 'responseNode',
            options: {},
          },
          id: 'zenvora-webhook-trigger',
          name: 'Auto Flow Webhook Trigger',
          type: 'n8n-nodes-base.webhook',
          typeVersion: 2,
          position: [240, 300],
        },
        {
          parameters: {
            jsCode: `const incoming = $input.all()[0].json.body || $input.all()[0].json;\nreturn [{\n  json: {\n    ok: true,\n    project: ${JSON.stringify(project.name)},\n    projectType: ${JSON.stringify(project.projectType)},\n    language: ${JSON.stringify(project.language)},\n    receivedAt: new Date().toISOString(),\n    payload: incoming\n  }\n}];`,
          },
          id: 'zenvora-process-payload',
          name: 'Process ZENVORA Event',
          type: 'n8n-nodes-base.code',
          typeVersion: 2,
          position: [480, 300],
        },
        {
          parameters: {
            respondWith: 'json',
            responseBody: '={{ $json }}',
          },
          id: 'zenvora-respond',
          name: 'Respond to Webhook',
          type: 'n8n-nodes-base.respondToWebhook',
          typeVersion: 1,
          position: [720, 300],
        },
      ],
      connections: {
        'Auto Flow Webhook Trigger': {
          main: [[{ node: 'Process ZENVORA Event', type: 'main', index: 0 }]],
        },
        'Process ZENVORA Event': {
          main: [[{ node: 'Respond to Webhook', type: 'main', index: 0 }]],
        },
      },
      settings: {
        executionOrder: 'v1',
      },
    },
    null,
    2
  );

  const n8nWorkflowJson = files['n8n-workflow.json']?.trim()
    ? files['n8n-workflow.json']
    : defaultN8n;
  files['n8n-workflow.json'] = n8nWorkflowJson;

  const fileList = Object.keys(files);
  const folderStructure = formatFolderTree(
    fileList.includes('README.md') ? fileList : [...fileList, 'README.md'],
    slug
  );

  const defaultReadme = `# ${project.name}

Generated via **ZENVORA AI Auto Flow** (${project.projectType.toUpperCase()} · ${project.language.toUpperCase()}).

## Prompt
> ${project.prompt}

## Project Structure
\`\`\`text
${folderStructure}
\`\`\`

## Quick Start (Local / Replit)
1. Unzip or clone this repository.
2. On **Replit**: Import from GitHub or upload files and click **Run** (\`.replit\` uses \`npx serve .\`).
3. Locally: Run \`npx serve .\` and open \`index.html\`.

## n8n Automation Setup
1. Open your n8n workspace and click **Import from File**.
2. Select \`n8n-workflow.json\`.
3. Activate the workflow and send test events using \`webhook-payload.json\`.
`;

  const readmeMd = files['README.md']?.trim() ? files['README.md'] : defaultReadme;
  files['README.md'] = readmeMd;

  const gitCommands = [
    'git init',
    'git add .',
    `git commit -m "feat: ${slug} generated via Zenvora Auto Flow"`,
    'git branch -M main',
    `git remote add origin https://github.com/YOUR_USERNAME/${slug}.git`,
    'git push -u origin main',
  ].join('\n');

  const replitNotes =
    project.language === 'gu'
      ? 'Replit માં Create Repl -> Import from GitHub અથવા ફાઈલો અપલોડ કરીને Run દબાવો (.replit આપમેળે npx serve . ચલાવશે).'
      : project.language === 'hi'
      ? 'Replit में Create Repl -> Import from GitHub या फ़ाइलें अपलोड करके Run दबाएं (.replit स्वचालित रूप से npx serve . चलाएगा)।'
      : 'In Replit, choose Create Repl -> Import from GitHub (or upload the ZIP files) and click Run (.replit automatically runs npx serve .).';

  const errorCount = (project.testResults || []).filter(
    (d) => d.severity === 'error' && !d.repaired
  ).length;

  return {
    kind: project.projectType === 'game' ? 'game' : project.projectType === 'android' ? 'android' : 'website',
    title: project.name,
    slug,
    language: project.language,
    summaryLines: [
      `${Object.keys(files).length} files ready`,
      `Status: ${errorCount === 0 ? 'Verified Ready' : `${errorCount} issue(s)`}`,
      `Type: ${project.projectType}`,
    ],
    n8nWorkflowJson,
    webhookPayloadJson,
    readmeMd,
    folderStructure,
    gitCommands,
    replitConfig: files['.replit'],
    replitNotes,
    allFiles: files,
  };
}

function formatSrtClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hrs = String(Math.floor(safe / 3600)).padStart(2, '0');
  const mins = String(Math.floor((safe % 3600) / 60)).padStart(2, '0');
  const secs = String(safe % 60).padStart(2, '0');
  return `${hrs}:${mins}:${secs},000`;
}

export function buildAutoFlowBundleFromVideo(pkg: VideoPromptPackage): AutoFlowBundle {
  const slug = slugifyProjectName(pkg.topic);

  let cursor = 0;
  const srtBlocks: string[] = [];
  pkg.clips.forEach((clip, idx) => {
    const dur = Math.max(1, Math.round(clip.durationSec || pkg.durationPerClip || 5));
    const start = cursor;
    const end = cursor + dur;
    cursor = end;
    const line = clip.narrationOrContext?.trim() || clip.title;
    srtBlocks.push(`${idx + 1}\n${formatSrtClock(start)} --> ${formatSrtClock(end)}\n${line}`);
  });

  const srtSubtitles =
    typeof pkg.srtSubtitles === 'string' && pkg.srtSubtitles.trim()
      ? pkg.srtSubtitles
      : srtBlocks.join('\n\n');

  const webhookPayloadObj = {
    schemaVersion: 'zenvora-video-autoflow-v1',
    packageId: pkg.id,
    topic: pkg.topic,
    language: pkg.language,
    style: pkg.style,
    aspectRatio: pkg.aspectRatio,
    durationPerClip: pkg.durationPerClip,
    clipCount: pkg.clips.length,
    totalDurationSec: cursor,
    clips: pkg.clips.map((c) => ({
      clipNumber: c.clipNumber,
      title: c.title,
      durationSec: c.durationSec,
      cameraMovement: c.cameraMovement,
      lighting: c.lighting,
      subtitle: c.narrationOrContext,
      masterPrompt: c.prompt,
      platformPrompts: c.platformPrompts,
      negativePrompt: c.negativePrompt,
    })),
    srtSubtitles,
    createdAt: pkg.createdAt,
  };

  const webhookPayloadJson = JSON.stringify(webhookPayloadObj, null, 2);

  const n8nWorkflowJson = JSON.stringify(
    {
      name: `ZENVORA Video Auto Flow — ${pkg.topic.slice(0, 42)}`,
      nodes: [
        {
          parameters: {
            httpMethod: 'POST',
            path: `video-autoflow-${slug}`,
            responseMode: 'responseNode',
            options: {},
          },
          id: 'video-webhook-trigger',
          name: 'Video Story Webhook',
          type: 'n8n-nodes-base.webhook',
          typeVersion: 2,
          position: [220, 300],
        },
        {
          parameters: {
            jsCode: `const input = $input.all()[0].json.body || $input.all()[0].json;\nconst defaultClips = ${JSON.stringify(
              pkg.clips.map((c) => ({
                clipNumber: c.clipNumber,
                title: c.title,
                subtitle: c.narrationOrContext,
                prompt: c.prompt,
              }))
            )};\nconst clips = Array.isArray(input.clips) && input.clips.length > 0 ? input.clips : defaultClips;\nreturn clips.map((clip) => ({\n  json: {\n    topic: input.topic || ${JSON.stringify(pkg.topic)},\n    style: input.style || ${JSON.stringify(pkg.style)},\n    aspectRatio: input.aspectRatio || ${JSON.stringify(pkg.aspectRatio)},\n    ...clip\n  }\n}));`,
          },
          id: 'split-video-scenes',
          name: 'Split Video Scenes & Subtitles',
          type: 'n8n-nodes-base.code',
          typeVersion: 2,
          position: [480, 300],
        },
        {
          parameters: {
            respondWith: 'allIncomingItems',
          },
          id: 'respond-video-scenes',
          name: 'Return Ready Video Pack',
          type: 'n8n-nodes-base.respondToWebhook',
          typeVersion: 1,
          position: [740, 300],
        },
      ],
      connections: {
        'Video Story Webhook': {
          main: [[{ node: 'Split Video Scenes & Subtitles', type: 'main', index: 0 }]],
        },
        'Split Video Scenes & Subtitles': {
          main: [[{ node: 'Return Ready Video Pack', type: 'main', index: 0 }]],
        },
      },
      settings: {
        executionOrder: 'v1',
      },
    },
    null,
    2
  );

  const replitConfig = `run = "node server.mjs"
entrypoint = "server.mjs"

[nix]
channel = "stable-24_05"
`;

  const serverMjs = `import http from 'node:http';
import fs from 'node:fs';

const port = Number(process.env.PORT || 3000);
const payload = fs.readFileSync('./webhook-payload.json', 'utf8');
const srt = fs.readFileSync('./subtitles.srt', 'utf8');

http.createServer((req, res) => {
  if (req.url === '/subtitles.srt') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(srt);
    return;
  }
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(payload);
}).listen(port, () => {
  console.log(\`Zenvora Video Auto Flow endpoint running on port \${port}\`);
});
`;

  const rawFiles: Record<string, string> = {
    'webhook-payload.json': webhookPayloadJson,
    'n8n-workflow.json': n8nWorkflowJson,
    'subtitles.srt': srtSubtitles,
    'server.mjs': serverMjs,
    '.replit': replitConfig,
  };

  const folderStructure = formatFolderTree([...Object.keys(rawFiles), 'README.md'], slug);

  const readmeMd = `# ${pkg.topic}

Video Storyboard, Subtitles & Automation Pack generated by **ZENVORA AI Auto Flow**.

- **Visual Style**: ${pkg.style}
- **Aspect Ratio**: ${pkg.aspectRatio}
- **Clips**: ${pkg.clips.length} (${pkg.totalDurationSec}s total)
- **Language**: ${pkg.language.toUpperCase()}

## Folder Structure
\`\`\`text
${folderStructure}
\`\`\`

## n8n Workflow Setup
1. Import \`n8n-workflow.json\` into n8n.
2. POST \`webhook-payload.json\` to the Webhook node to fan out all ${pkg.clips.length} scene prompts & subtitles.

## Replit Setup
1. Import this repository into Replit and click **Run** (\`.replit\` starts \`node server.mjs\`).
2. Access \`/\` for the JSON scene payload and \`/subtitles.srt\` for the subtitle track.
`;

  const allFiles: Record<string, string> = {
    ...rawFiles,
    'README.md': readmeMd,
  };

  const gitCommands = [
    'git init',
    'git add .',
    `git commit -m "feat: video autoflow pack for ${slug}"`,
    'git branch -M main',
    `git remote add origin https://github.com/YOUR_USERNAME/${slug}.git`,
    'git push -u origin main',
  ].join('\n');

  const replitNotes =
    pkg.language === 'gu'
      ? 'Replit માં આ ફાઈલો અપલોડ કરો અને Run દબાવો — JSON અને SRT એન્ડપોઈન્ટ તરત લાઈવ થઈ જશે.'
      : pkg.language === 'hi'
      ? 'Replit में ये फ़ाइलें अपलोड करें और Run दबाएं — JSON और SRT एंडपॉइंट तुरंत लाइव हो जाएंगे।'
      : 'Import these files into Replit and click Run — your JSON scenes & SRT endpoint starts immediately.';

  return {
    kind: 'video',
    title: pkg.topic,
    slug,
    language: pkg.language,
    summaryLines: [
      `${pkg.clips.length} scenes · ${pkg.totalDurationSec}s`,
      `${pkg.aspectRatio} · ${pkg.style}`,
      'SRT subtitles + n8n + Replit ready',
    ],
    n8nWorkflowJson,
    webhookPayloadJson,
    readmeMd,
    folderStructure,
    gitCommands,
    replitConfig,
    replitNotes,
    allFiles,
  };
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function downloadBundleZip(zipFilename: string, files: Record<string, string>): Promise<void> {
  const zip = new JSZip();
  for (const [path, content] of Object.entries(files)) {
    zip.file(path, content);
  }
  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = zipFilename.endsWith('.zip') ? zipFilename : `${zipFilename}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
