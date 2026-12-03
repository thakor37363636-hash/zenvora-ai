import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server.ts';
import {
  normalizeMasterBrainSteps,
  runSpecialistAgent,
} from '../src/server/gemini.ts';
import {
  auditResearchSources,
  extractExplicitUrls,
  extractSearchQuery,
  isSafePublicUrl,
  performLiveWebResearch,
  type FetchLike,
} from '../src/server/webResearch.ts';
import type { WebResearchReport } from '../src/shared/types.ts';

function jsonResponse(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function textResponse(body: string, contentType: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { 'Content-Type': contentType, ...headers },
  });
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
  // 1. SSRF, balanced URL extraction, and query cleanup checks
  assert.equal(isSafePublicUrl('https://nodejs.org/en/about'), true);
  assert.equal(isSafePublicUrl('http://localhost:3000/api/health'), false);
  assert.equal(isSafePublicUrl('http://127.0.0.1:3000'), false);
  assert.equal(isSafePublicUrl('http://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafePublicUrl('http://10.0.0.1/admin'), false);
  assert.equal(isSafePublicUrl('http://192.168.1.10'), false);
  assert.equal(isSafePublicUrl('file:///etc/passwd'), false);

  const extractedMd = extractExplicitUrls(
    'Compare [Angular](https://en.wikipedia.org/wiki/Angular_(web_framework)) and https://nodejs.org/en/about.'
  );
  assert.deepEqual(extractedMd, [
    'https://en.wikipedia.org/wiki/Angular_(web_framework)',
    'https://nodejs.org/en/about',
  ]);

  const cleaned = extractSearchQuery(
    'Goal: Compare Node.js 22 LTS features\nStep 1: Research\nAction: Research Node.js 22 LTS release notes'
  );
  assert.equal(cleaned, 'Node.js 22 LTS release notes');
  assert.equal(
    extractSearchQuery('Retrieve https://nonexistent-vishwa-test-domain-404.invalid/page'),
    ''
  );

  // 2. Mocked multi-provider search + HTML page extraction
  const mockSuccessFetch: FetchLike = async (input) => {
    const url = String(input);
    if (url.includes('wikipedia.org/w/rest.php/v1/search/page')) {
      return jsonResponse({
        pages: [
          {
            key: 'Node.js',
            title: 'Node.js',
            description: 'JavaScript runtime environment',
            excerpt: 'Node.js is an open-source, cross-platform JavaScript runtime environment.',
          },
        ],
      });
    }
    if (url.includes('wikipedia.org/api/rest_v1/page/summary/Node.js')) {
      return jsonResponse({
        title: 'Node.js',
        extract: 'Node.js lets developers use JavaScript for server-side scripting and LTS releases.',
        timestamp: '2026-10-15T12:00:00Z',
        content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Node.js' } },
      });
    }
    if (url.includes('news.google.com/rss/search')) {
      return textResponse(
        `<?xml version="1.0" encoding="UTF-8"?>
        <rss version="2.0"><channel>
          <item>
            <title>Node.js 22 enters Long-Term Support - OpenJS</title>
            <link>https://example.org/blog/nodejs-22-lts</link>
            <pubDate>Tue, 29 Oct 2024 14:00:00 GMT</pubDate>
            <description>Official LTS release announcement for Node.js 22.</description>
            <source url="https://example.org">Example Tech</source>
          </item>
        </channel></rss>`,
        'application/rss+xml'
      );
    }
    if (url.includes('api.duckduckgo.com')) {
      return jsonResponse({
        Heading: 'Node.js',
        AbstractText: 'Run JavaScript Everywhere.',
        AbstractURL: 'https://nodejs.org/en',
        AbstractSource: 'Official Site',
        RelatedTopics: [],
      });
    }
    if (url.includes('hn.algolia.com')) {
      return jsonResponse({
        hits: [
          {
            objectID: '420001',
            title: 'Node.js 22 LTS Benchmarks',
            url: 'https://bench.example.com/node22',
            created_at: '2025-02-10T09:30:00Z',
            points: 185,
            num_comments: 42,
          },
        ],
      });
    }
    if (url === 'https://example.org/blog/nodejs-22-lts') {
      return textResponse(
        `<!doctype html><html><head>
          <title>Node.js 22 LTS Official Post</title>
          <meta property="article:published_time" content="2024-10-29T14:00:00Z" />
          <style>.hidden{display:none}</style>
          <script>console.log("ignore script");</script>
        </head><body>
          <article><p>Node.js 22 includes built-in node:sqlite, require(esm), and V8 12.4.</p></article>
        </body></html>`,
        'text/html'
      );
    }
    if (url === 'https://nodejs.org/en') {
      return textResponse(
        `<html><head><title>Node.js — Run JavaScript Everywhere</title></head><body><main><p>Download Node.js v22 LTS.</p></main></body></html>`,
        'text/html'
      );
    }
    if (url === 'https://bench.example.com/node22') {
      return textResponse('', 'text/plain', 503);
    }
    return textResponse('Not found', 'text/plain', 404);
  };

  const successReport = await performLiveWebResearch({
    query: 'Node.js 22 LTS features',
    language: 'en',
    fetchFn: mockSuccessFetch,
    maxSources: 6,
    maxPagesToFetch: 4,
  });

  assert.equal(successReport.ok, true);
  assert.ok(successReport.sources.length >= 3);
  assert.ok(successReport.fetchedPagesCount >= 2);
  const blogSrc = successReport.sources.find((s) => s.url === 'https://example.org/blog/nodejs-22-lts');
  assert.ok(blogSrc);
  assert.equal(blogSrc.fetchStatus, 'fetched');
  assert.equal(blogSrc.publishedAt, '2024-10-29T14:00:00.000Z');
  assert.ok(blogSrc.extractedContent?.includes('node:sqlite'));
  assert.ok(!blogSrc.extractedContent?.includes('ignore script'));

  // 3. Failure cases: 429 rate limits, timeouts, 404 unavailable sites, localized EN/HI/GU diagnostics
  const mockFailureFetch: FetchLike = async (input) => {
    const url = String(input);
    if (url.includes('unavailable-site.invalid')) {
      return textResponse('Not Found', 'text/html', 404);
    }
    if (url.includes('wikipedia.org')) {
      return textResponse('Too Many Requests', 'text/plain', 429, { 'Retry-After': '30' });
    }
    if (url.includes('news.google.com')) {
      throw Object.assign(new Error('Request timed out'), { name: 'TimeoutError' });
    }
    if (url.includes('api.duckduckgo.com')) {
      throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
    }
    return textResponse('Upstream Error', 'text/plain', 502);
  };

  for (const lang of ['en', 'hi', 'gu'] as const) {
    const failReport = await performLiveWebResearch({
      query: 'Check https://unavailable-site.invalid/docs for quantum widget specs',
      language: lang,
      fetchFn: mockFailureFetch,
    });
    assert.equal(failReport.ok, false);
    assert.ok(failReport.failureReason && failReport.failureReason.length > 10);
    assert.ok(failReport.warnings.some((w) => w.includes('404') || w.includes('unavailable')));
    assert.ok(failReport.providersTried.some((p) => p.rateLimited === true));
    assert.ok(failReport.providersTried.some((p) => p.timedOut === true));

    const failAgent = await runSpecialistAgent({
      agentId: 'research',
      prompt: 'Check https://unavailable-site.invalid/docs',
      language: lang,
      memories: [],
      webResearchRunner: async () => failReport,
    });
    assert.equal(failAgent.researchFailed, true);
    assert.ok(failAgent.output.includes('unavailable-site.invalid'));
  }

  // 4. Master Brain planning guarantees verification after research
  const enforcedSteps = normalizeMasterBrainSteps(
    [
      {
        title: 'Live Web Investigation',
        agent: 'research',
        action: 'Search web for Node.js 22 LTS details',
        rationale: 'Gather authoritative sources',
      },
    ],
    'Summarize Node.js 22 LTS',
    'low'
  );
  assert.equal(enforcedSteps.length, 2);
  assert.equal(enforcedSteps[0].agent, 'research');
  assert.equal(enforcedSteps[1].agent, 'verification');

  // 5. Deterministic URL/source audit detects hallucinated URLs vs verified URLs
  const auditClean = auditResearchSources(
    'Verified details from [Node.js](https://nodejs.org/en).',
    successReport.sources
  );
  assert.equal(auditClean.sourceAuditStatus, 'verified');
  assert.equal(auditClean.unverifiedUrls.length, 0);

  const auditTrackingStripped = auditResearchSources(
    'Headline via [Google News](https://news.google.com/rss/articles/ABC123).',
    [
      {
        id: 'gnews_track',
        title: 'Node.js Update',
        url: 'https://news.google.com/rss/articles/ABC123?oc=5&utm_source=rss',
        domain: 'news.google.com',
        provider: 'google-news-rss',
        snippet: 'News item summary',
        retrievedAt: '2026-11-17T00:00:00.000Z',
        fetchStatus: 'snippet_only',
      },
    ]
  );
  assert.equal(auditTrackingStripped.sourceAuditStatus, 'verified');
  assert.equal(auditTrackingStripped.unverifiedUrls.length, 0);
  assert.deepEqual(auditTrackingStripped.verifiedUrls, ['https://news.google.com/rss/articles/ABC123']);

  const auditHallucinated = auditResearchSources(
    'See invented link https://hallucinated-source.example/fake and https://nodejs.org/en',
    successReport.sources
  );
  assert.equal(auditHallucinated.sourceAuditStatus, 'unverified');
  assert.deepEqual(auditHallucinated.unverifiedUrls, ['https://hallucinated-source.example/fake']);
  assert.ok(auditHallucinated.failures.length > 0);

  // 6. Full Express API integration with mocked research + Verification Agent + SQLite persistence
  const stamp = Date.now();
  const testWs = `ws_research_test_${stamp}`;
  let simulateHallucinatedUrl = false;
  let simulateSearchFailure = false;

  const { httpServer } = await createApp({
    skipVite: true,
    webResearchRunner: async (opts): Promise<WebResearchReport> => {
      if (simulateSearchFailure) {
        return {
          query: opts.query,
          language: opts.language ?? 'en',
          retrievedAt: '2026-11-17T10:00:00.000Z',
          totalFound: 0,
          fetchedPagesCount: 0,
          failedPagesCount: 1,
          providersTried: [
            {
              provider: 'wikipedia',
              ok: false,
              resultCount: 0,
              latencyMs: 120,
              httpStatus: 429,
              rateLimited: true,
              error: 'Wikipedia rate limit (HTTP 429)',
            },
          ],
          sources: [],
          warnings: ['wikipedia: Wikipedia rate limit (HTTP 429)'],
          ok: false,
          failureReason: 'All search providers failed or hit rate limit.',
        };
      }
      return {
        ...successReport,
        language: opts.language ?? 'en',
      };
    },
    synthesizeRunner: async (_prompt, sys) => {
      if (sys.includes('Verification Agent')) {
        return JSON.stringify({
          passed: true,
          verdict: 'PASS',
          summary: 'Checked retrieved sources and confirmed factual alignment.',
          checkedItems: ['Verified official Node.js domain URL', 'Checked published dates'],
          failures: [],
          recommendations: [],
        });
      }
      return simulateHallucinatedUrl
        ? '## Key Findings\nClaim from [Fake](https://invented-url.example/nonexistent).'
        : '## Key Findings\nNode.js 22 LTS adds built-in SQLite ([Node.js Blog](https://example.org/blog/nodejs-22-lts), published 2024-10-29).';
    },
  });

  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 6a. Direct Research Agent run automatically invokes Verification Agent and stores sources in SQLite
    const directRun = await httpJson(baseUrl, '/api/agents/run', {
      method: 'POST',
      headers: { 'x-workspace-id': testWs },
      body: JSON.stringify({
        agentId: 'research',
        prompt: 'What changed in Node.js 22 LTS?',
        language: 'en',
      }),
    });
    assert.equal(directRun.status, 200);
    const agentRun = directRun.body.agentRun as {
      id: string;
      status: string;
      output: string;
      sources?: unknown[];
      verification?: { passed: boolean; verdict: string; verifiedUrls?: string[] };
    };
    assert.equal(agentRun.status, 'completed');
    assert.ok(Array.isArray(agentRun.sources) && agentRun.sources.length >= 3);
    assert.ok(agentRun.output.includes('https://example.org/blog/nodejs-22-lts'));
    assert.equal(agentRun.verification?.passed, true);
    assert.equal(agentRun.verification?.verdict, 'PASS');
    assert.ok(agentRun.verification?.verifiedUrls?.includes('https://example.org/blog/nodejs-22-lts'));

    const savedRuns = await httpJson(baseUrl, '/api/agents/runs?agentId=research', {
      headers: { 'x-workspace-id': testWs },
    });
    assert.equal(savedRuns.status, 200);
    assert.equal((savedRuns.body.runs as unknown[]).length, 1);

    // 6b. Hallucinated URL in Research output is caught and marked FAIL by Verification Agent
    simulateHallucinatedUrl = true;
    const hallucinatedRun = await httpJson(baseUrl, '/api/agents/run', {
      method: 'POST',
      headers: { 'x-workspace-id': testWs },
      body: JSON.stringify({
        agentId: 'research',
        prompt: 'Check unverified URL handling',
        language: 'gu',
      }),
    });
    assert.equal(hallucinatedRun.status, 200);
    const verFail = hallucinatedRun.body.verification as {
      passed: boolean;
      verdict: string;
      unverifiedUrls?: string[];
    };
    assert.equal(verFail.passed, false);
    assert.equal(verFail.verdict, 'FAIL');
    assert.ok(verFail.unverifiedUrls?.includes('https://invented-url.example/nonexistent'));
    simulateHallucinatedUrl = false;

    // 6c. Search failure is handled honestly without fake results
    simulateSearchFailure = true;
    const failedSearchRun = await httpJson(baseUrl, '/api/agents/run', {
      method: 'POST',
      headers: { 'x-workspace-id': testWs },
      body: JSON.stringify({
        agentId: 'research',
        prompt: 'Rate limited web query',
        language: 'hi',
      }),
    });
    assert.equal(failedSearchRun.status, 200);
    const failRunObj = failedSearchRun.body.agentRun as { status: string; output: string };
    assert.equal(failRunObj.status, 'failed');
    assert.ok(failRunObj.output.includes('429'));
    simulateSearchFailure = false;

    console.log('ALL_WEB_RESEARCH_TESTS_PASSED');
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    const db = new DatabaseSync('./data/vishwa.db');
    for (const table of ['messages', 'task_plans', 'agent_runs', 'memories', 'conversations', 'verified_workspaces']) {
      db.prepare(`DELETE FROM ${table} WHERE workspace_id = ?`).run(testWs);
    }
    db.close();
  }
}

runTests().catch((err) => {
  console.error('WEB_RESEARCH_TESTS_FAILED:', err);
  process.exit(1);
});
