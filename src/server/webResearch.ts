import type {
  LanguageCode,
  WebResearchProviderId,
  WebResearchReport,
  WebResearchSource,
  WebSearchProviderReport,
  WebSourceFetchStatus,
} from '../shared/types.ts';

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

export interface LiveWebResearchOptions {
  query: string;
  language?: LanguageCode;
  maxSources?: number;
  maxPagesToFetch?: number;
  providerTimeoutMs?: number;
  pageTimeoutMs?: number;
  fetchFn?: FetchLike;
  signal?: AbortSignal;
  allowLoopbackForTest?: boolean;
}

export type LiveWebResearchRunner = (
  options: LiveWebResearchOptions
) => Promise<WebResearchReport>;

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const WIKI_USER_AGENT = 'VishwaMasterBrain/1.0 (https://localhost; research-agent)';

const MAX_RESPONSE_BYTES = 350_000;
const MAX_EXCERPT_CHARS = 2400;

export function extractExplicitUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>"'`\]]+/gi) ?? [];
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const raw of matches) {
    let cleaned = raw.replace(/[.,;:!?]+$/g, '');
    // Trim unmatched trailing ')' (e.g. markdown links), while preserving balanced Wikipedia URLs like _(web_framework)
    while (cleaned.endsWith(')')) {
      const opens = (cleaned.match(/\(/g) ?? []).length;
      const closes = (cleaned.match(/\)/g) ?? []).length;
      if (closes > opens) {
        cleaned = cleaned.slice(0, -1).replace(/[.,;:!?]+$/g, '');
      } else {
        break;
      }
    }
    try {
      const parsed = new URL(cleaned);
      const href = parsed.toString();
      if (!seen.has(href)) {
        seen.add(href);
        urls.push(href);
      }
    } catch {
      // Ignore malformed URLs
    }
  }
  return urls;
}

export function isSafePublicUrl(rawUrl: string, allowLoopbackForTest = false): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;

  if (
    !allowLoopbackForTest &&
    (host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal'))
  ) {
    return false;
  }

  if (allowLoopbackForTest && (host === '127.0.0.1' || host === 'localhost' || host === '::1')) {
    return true;
  }

  // Block private IPv4 ranges
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return false;
    }
  }

  // Block private/link-local IPv6 ranges
  if (host.includes(':') && (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80'))) {
    return false;
  }

  return true;
}

export function getDomainFromUrl(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return 'unknown';
  }
}

export function extractSearchQuery(rawPrompt: string): string {
  // Prefer Action or Goal line when invoked inside a Master Brain step prompt
  const actionMatch = /(?:^|\n)\s*Action\s*:\s*(.+)/i.exec(rawPrompt);
  const goalMatch = /(?:^|\n)\s*Goal\s*:\s*(.+)/i.exec(rawPrompt);

  let base = actionMatch?.[1]?.trim() || goalMatch?.[1]?.trim() || rawPrompt;

  // Strip explicit URLs and filler instruction words
  base = base
    .replace(/https?:\/\/[^\s<>"'`\]]+/gi, ' ')
    .replace(/^(?:please\s+)?(?:research|investigate|search(?:\s+the\s+web)?(?:\s+for)?|find\s+out(?:\s+about)?|look\s+up|verify|summarize|check|retrieve|fetch|open|read|visit|inspect|analyze|audit|browse|load)(?:\s+|$)/i, '')
    .replace(/^(?:from|at|on|for|about)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!base && goalMatch?.[1] && !/https?:\/\//i.test(goalMatch[1])) {
    base = goalMatch[1].replace(/\s+/g, ' ').trim();
  }

  return base.slice(0, 180);
}

export function buildFallbackSearchKeywords(rawPrompt: string, primaryQuery: string): string {
  const goalMatch = /(?:^|\n)\s*Goal\s*:\s*(.+)/i.exec(rawPrompt);
  const candidatePool = [goalMatch?.[1] || '', primaryQuery].join(' ');
  const stopWords = new Set([
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'what', 'which', 'about',
    'into', 'onto', 'over', 'latest', 'overview', 'research', 'verify', 'check',
    'find', 'search', 'web', 'key', 'facts', 'summarize', 'compare', 'guide',
    'official', 'documentation', 'updates', 'features', 'news', 'information',
  ]);

  const cleaned = candidatePool
    .replace(/https?:\/\/[^\s<>"'`\]]+/gi, ' ')
    .replace(/[^\p{L}\p{N}.+#-]+/gu, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !stopWords.has(w.toLowerCase()));

  // Prioritize ASCII technical/proper terms if mixed with translated Gujarati/Hindi verbs
  const asciiTerms = cleaned.filter((w) => /^[A-Za-z0-9.+#-]+$/.test(w));
  const selected = asciiTerms.length > 0 ? asciiTerms : cleaned;
  return Array.from(new Set(selected)).slice(0, 5).join(' ');
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    });
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeIsoDate(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  const parsed = Date.parse(raw.trim());
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

export function extractHtmlPageData(
  html: string,
  headers: Headers,
  url: string
): {
  title: string;
  publishedAt: string | null;
  text: string;
} {
  const ogTitleMatch =
    /<meta[^>]+(?:property|name)=["'](?:og:title|twitter:title)["'][^>]+content=["']([^"']+)["']/i.exec(
      html
    ) ||
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:title|twitter:title)["']/i.exec(
      html
    );
  const titleTagMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const rawTitle = ogTitleMatch?.[1] || titleTagMatch?.[1] || getDomainFromUrl(url);
  const title = stripTags(rawTitle).slice(0, 220) || getDomainFromUrl(url);

  const metaDatePatterns = [
    /<meta[^>]+(?:property|name)=["'](?:article:published_time|article:modified_time|og:updated_time|pubdate|publishdate|date|dc\.date\.issued|dcterms\.created)["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:article:published_time|article:modified_time|og:updated_time|pubdate|publishdate|date|dc\.date\.issued|dcterms\.created)["']/i,
    /<time[^>]+datetime=["']([^"']+)["']/i,
    /"datePublished"\s*:\s*"([^"]+)"/i,
    /"dateModified"\s*:\s*"([^"]+)"/i,
  ];

  let publishedAt: string | null = null;
  for (const pattern of metaDatePatterns) {
    const match = pattern.exec(html);
    if (match?.[1]) {
      const normalized = normalizeIsoDate(match[1]);
      if (normalized) {
        publishedAt = normalized;
        break;
      }
    }
  }
  if (!publishedAt) {
    publishedAt = normalizeIsoDate(headers.get('last-modified'));
  }

  // Strip non-content sections before extracting readable text
  const cleanedHtml = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<template[\s\S]*?<\/template>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  const mainMatch =
    /<main[\s\S]*?<\/main>/i.exec(cleanedHtml) ||
    /<article[\s\S]*?<\/article>/i.exec(cleanedHtml);
  const targetSection = (mainMatch?.[0] || cleanedHtml)
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ');

  const text = decodeHtmlEntities(
    targetSection
      .replace(/<\/(?:p|div|li|h[1-6]|tr|section|article|blockquote)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
    .slice(0, MAX_EXCERPT_CHARS);

  return { title, publishedAt, text };
}

async function readResponseWithLimit(res: Response, maxBytes = MAX_RESPONSE_BYTES): Promise<string> {
  if (!res.body) {
    return (await res.text()).slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let received = 0;
  let result = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        received += value.byteLength;
        result += decoder.decode(value, { stream: true });
        if (received >= maxBytes) {
          await reader.cancel().catch(() => undefined);
          break;
        }
      }
    }
    result += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  return result;
}

function classifyFetchError(error: unknown): {
  status: WebSourceFetchStatus;
  timedOut: boolean;
  rateLimited: boolean;
  message: string;
} {
  const errObj = error as { name?: string; code?: string; message?: string; cause?: { code?: string } };
  const msg = errObj?.message || String(error);
  const code = errObj?.code || errObj?.cause?.code || '';
  const timedOut =
    errObj?.name === 'AbortError' ||
    errObj?.name === 'TimeoutError' ||
    /timeout|timed out|aborted/i.test(msg) ||
    code === 'ETIMEDOUT';

  if (timedOut) {
    return { status: 'timeout', timedOut: true, rateLimited: false, message: 'Request timed out' };
  }

  if (/\b429\b|rate[- ]?limit|too many requests/i.test(msg)) {
    return { status: 'rate_limited', timedOut: false, rateLimited: true, message: msg };
  }

  if (/ENOTFOUND|ECONNREFUSED|EAI_AGAIN|ECONNRESET|fetch failed|unavailable/i.test(`${code} ${msg}`)) {
    return { status: 'unavailable', timedOut: false, rateLimited: false, message: msg };
  }

  return { status: 'error', timedOut: false, rateLimited: false, message: msg };
}

function createTimeoutSignal(
  timeoutMs: number,
  parentSignal?: AbortSignal
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(Object.assign(new Error(`Timed out after ${timeoutMs}ms`), { name: 'TimeoutError' })),
    timeoutMs
  );
  const onParentAbort = () => controller.abort(parentSignal?.reason);
  if (parentSignal) {
    if (parentSignal.aborted) {
      controller.abort(parentSignal.reason);
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (parentSignal) parentSignal.removeEventListener('abort', onParentAbort);
    },
  };
}

export async function fetchWebpageContent(
  url: string,
  options?: {
    timeoutMs?: number;
    fetchFn?: FetchLike;
    signal?: AbortSignal;
    allowLoopbackForTest?: boolean;
  }
): Promise<{
  ok: boolean;
  url: string;
  title?: string;
  text?: string;
  publishedAt?: string | null;
  fetchStatus: WebSourceFetchStatus;
  httpStatus?: number;
  error?: string;
}> {
  if (!isSafePublicUrl(url, Boolean(options?.allowLoopbackForTest))) {
    return {
      ok: false,
      url,
      fetchStatus: 'unavailable',
      error: 'Blocked non-public or unsupported URL.',
    };
  }

  // Google News RSS article links use client-side JS redirects that do not return readable article HTML on server fetch
  if (getDomainFromUrl(url) === 'news.google.com') {
    return {
      ok: false,
      url,
      fetchStatus: 'snippet_only',
    };
  }

  const fetchFn = options?.fetchFn ?? fetch;
  const timeout = createTimeoutSignal(options?.timeoutMs ?? 5500, options?.signal);

  try {
    const res = await fetchFn(url, {
      method: 'GET',
      redirect: 'follow',
      signal: timeout.signal,
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.5',
      },
    });

    if (res.status === 429) {
      const retryAfter = res.headers.get('retry-after');
      return {
        ok: false,
        url,
        fetchStatus: 'rate_limited',
        httpStatus: 429,
        error: retryAfter
          ? `HTTP 429 Too Many Requests (Retry-After: ${retryAfter})`
          : 'HTTP 429 Too Many Requests',
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        url,
        fetchStatus: 'unavailable',
        httpStatus: res.status,
        error: `HTTP ${res.status} ${res.statusText || 'Unavailable'}`.trim(),
      };
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const isReadable =
      !contentType ||
      contentType.includes('text/html') ||
      contentType.includes('application/xhtml+xml') ||
      contentType.includes('text/plain') ||
      contentType.includes('application/json') ||
      contentType.includes('application/xml') ||
      contentType.includes('text/xml');

    if (!isReadable) {
      return {
        ok: false,
        url,
        fetchStatus: 'snippet_only',
        httpStatus: res.status,
        error: `Non-text content type (${contentType})`,
      };
    }

    const body = await readResponseWithLimit(res);
    const finalUrl = res.url || url;

    // Avoid treating Google News JS interstitial wrapper as extracted page content
    if (
      getDomainFromUrl(finalUrl).endsWith('news.google.com') &&
      body.length < 15_000 &&
      !/<article/i.test(body)
    ) {
      return {
        ok: false,
        url,
        fetchStatus: 'snippet_only',
        httpStatus: res.status,
      };
    }

    if (contentType.includes('text/plain') || contentType.includes('application/json')) {
      return {
        ok: true,
        url: finalUrl,
        title: getDomainFromUrl(finalUrl),
        text: body.replace(/\s+/g, ' ').trim().slice(0, MAX_EXCERPT_CHARS),
        publishedAt: normalizeIsoDate(res.headers.get('last-modified')),
        fetchStatus: 'fetched',
        httpStatus: res.status,
      };
    }

    const parsed = extractHtmlPageData(body, res.headers, finalUrl);
    if (!parsed.text) {
      return {
        ok: false,
        url: finalUrl,
        title: parsed.title,
        publishedAt: parsed.publishedAt,
        fetchStatus: 'snippet_only',
        httpStatus: res.status,
        error: 'Page returned empty readable text.',
      };
    }

    return {
      ok: true,
      url: finalUrl,
      title: parsed.title,
      text: parsed.text,
      publishedAt: parsed.publishedAt,
      fetchStatus: 'fetched',
      httpStatus: res.status,
    };
  } catch (err) {
    const classified = classifyFetchError(err);
    return {
      ok: false,
      url,
      fetchStatus: classified.status,
      error: classified.message,
    };
  } finally {
    timeout.cleanup();
  }
}

async function searchWikipedia(
  query: string,
  language: LanguageCode,
  retrievedAt: string,
  timeoutMs: number,
  fetchFn: FetchLike,
  signal?: AbortSignal
): Promise<{ sources: WebResearchSource[]; report: WebSearchProviderReport }> {
  const started = Date.now();
  const timeout = createTimeoutSignal(timeoutMs, signal);
  const wikiHosts =
    language === 'hi'
      ? ['hi.wikipedia.org', 'en.wikipedia.org']
      : language === 'gu'
      ? ['gu.wikipedia.org', 'en.wikipedia.org']
      : ['en.wikipedia.org'];

  try {
    const collectedPages: Array<{
      host: string;
      key: string;
      title: string;
      excerpt?: string;
      description?: string;
    }> = [];
    const seenKeys = new Set<string>();
    let lastStatus: number | undefined;

    for (const host of wikiHosts) {
      if (collectedPages.length >= 3) break;
      const limit = 3 - collectedPages.length;
      const searchUrl = `https://${host}/w/rest.php/v1/search/page?q=${encodeURIComponent(
        query
      )}&limit=${limit}`;
      const res = await fetchFn(searchUrl, {
        signal: timeout.signal,
        headers: { 'User-Agent': WIKI_USER_AGENT, Accept: 'application/json' },
      });
      lastStatus = res.status;

      if (res.status === 429) {
        return {
          sources: [],
          report: {
            provider: 'wikipedia',
            ok: false,
            resultCount: 0,
            latencyMs: Date.now() - started,
            httpStatus: 429,
            rateLimited: true,
            error: 'Wikipedia API rate limit (HTTP 429)',
          },
        };
      }
      if (!res.ok) {
        continue;
      }
      const data = (await res.json()) as {
        pages?: Array<{ key: string; title: string; excerpt?: string; description?: string }>;
      };
      if (Array.isArray(data.pages)) {
        for (const page of data.pages) {
          if (collectedPages.length >= 3) break;
          const uniqueId = `${host}:${page.key}`;
          if (!seenKeys.has(uniqueId)) {
            seenKeys.add(uniqueId);
            collectedPages.push({ host, ...page });
          }
        }
      }
    }

    if (!collectedPages.length) {
      return {
        sources: [],
        report: {
          provider: 'wikipedia',
          ok: lastStatus !== undefined && lastStatus < 400,
          resultCount: 0,
          latencyMs: Date.now() - started,
          httpStatus: lastStatus,
          error:
            lastStatus && lastStatus >= 400
              ? `Wikipedia search returned HTTP ${lastStatus}`
              : undefined,
        },
      };
    }

    // Fetch clean page summaries + timestamps in parallel
    const settled = await Promise.allSettled(
      collectedPages.map(async (page, idx): Promise<WebResearchSource> => {
        const canonicalUrl = `https://${page.host}/wiki/${encodeURIComponent(page.key)}`;
        const fallbackSnippet = stripTags(
          [page.description, page.excerpt].filter(Boolean).join(' — ')
        );
        try {
          const sumRes = await fetchFn(
            `https://${page.host}/api/rest_v1/page/summary/${encodeURIComponent(page.key)}`,
            {
              signal: timeout.signal,
              headers: { 'User-Agent': WIKI_USER_AGENT, Accept: 'application/json' },
            }
          );
          if (sumRes.ok) {
            const summary = (await sumRes.json()) as {
              title?: string;
              extract?: string;
              timestamp?: string;
              content_urls?: { desktop?: { page?: string } };
            };
            const url = summary.content_urls?.desktop?.page || canonicalUrl;
            const extractText = (summary.extract || fallbackSnippet).slice(0, MAX_EXCERPT_CHARS);
            return {
              id: `wiki_${idx + 1}`,
              title: summary.title || page.title,
              url,
              domain: page.host,
              provider: 'wikipedia',
              snippet: fallbackSnippet || extractText.slice(0, 280),
              extractedContent: extractText,
              publishedAt: normalizeIsoDate(summary.timestamp),
              retrievedAt,
              fetchStatus: extractText ? 'fetched' : 'snippet_only',
              httpStatus: sumRes.status,
            };
          }
        } catch {
          // Fall back cleanly to search excerpt
        }

        return {
          id: `wiki_${idx + 1}`,
          title: page.title,
          url: canonicalUrl,
          domain: page.host,
          provider: 'wikipedia',
          snippet: fallbackSnippet || page.title,
          retrievedAt,
          fetchStatus: 'snippet_only',
        };
      })
    );

    const sources = settled
      .filter((r): r is PromiseFulfilledResult<WebResearchSource> => r.status === 'fulfilled')
      .map((r) => r.value);

    return {
      sources,
      report: {
        provider: 'wikipedia',
        ok: true,
        resultCount: sources.length,
        latencyMs: Date.now() - started,
        httpStatus: 200,
      },
    };
  } catch (err) {
    const classified = classifyFetchError(err);
    return {
      sources: [],
      report: {
        provider: 'wikipedia',
        ok: false,
        resultCount: 0,
        latencyMs: Date.now() - started,
        timedOut: classified.timedOut,
        rateLimited: classified.rateLimited,
        error: classified.message,
      },
    };
  } finally {
    timeout.cleanup();
  }
}

async function searchGoogleNewsRss(
  query: string,
  language: LanguageCode,
  retrievedAt: string,
  timeoutMs: number,
  fetchFn: FetchLike,
  signal?: AbortSignal
): Promise<{ sources: WebResearchSource[]; report: WebSearchProviderReport }> {
  const started = Date.now();
  const timeout = createTimeoutSignal(timeoutMs, signal);
  const locale =
    language === 'hi'
      ? 'hl=hi&gl=IN&ceid=IN:hi'
      : language === 'gu'
      ? 'hl=gu&gl=IN&ceid=IN:gu'
      : 'hl=en-US&gl=US&ceid=US:en';
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&${locale}`;

  try {
    const res = await fetchFn(rssUrl, {
      signal: timeout.signal,
      headers: { 'User-Agent': BROWSER_USER_AGENT, Accept: 'application/rss+xml,application/xml,text/xml' },
    });

    if (res.status === 429) {
      return {
        sources: [],
        report: {
          provider: 'google-news-rss',
          ok: false,
          resultCount: 0,
          latencyMs: Date.now() - started,
          httpStatus: 429,
          rateLimited: true,
          error: 'Google News RSS rate limit (HTTP 429)',
        },
      };
    }

    if (!res.ok) {
      return {
        sources: [],
        report: {
          provider: 'google-news-rss',
          ok: false,
          resultCount: 0,
          latencyMs: Date.now() - started,
          httpStatus: res.status,
          error: `Google News RSS returned HTTP ${res.status}`,
        },
      };
    }

    const xml = await readResponseWithLimit(res);
    const items = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
    const sources: WebResearchSource[] = [];

    for (let i = 0; i < Math.min(items.length, 4); i++) {
      const item = items[i];
      const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(item);
      const linkMatch = /<link>([\s\S]*?)<\/link>/i.exec(item);
      const pubDateMatch = /<pubDate>([\s\S]*?)<\/pubDate>/i.exec(item);
      const descMatch = /<description>([\s\S]*?)<\/description>/i.exec(item);
      const sourceMatch = /<source(?:\s+url=["']([^"']+)["'])?>([\s\S]*?)<\/source>/i.exec(item);

      const title = decodeHtmlEntities(titleMatch?.[1] || '').trim();
      const link = decodeHtmlEntities(linkMatch?.[1] || '').trim();
      if (!title || !link || !isSafePublicUrl(link)) continue;

      const publisherUrl = sourceMatch?.[1] || '';
      const publisherName = decodeHtmlEntities(sourceMatch?.[2] || '').trim();
      const snippetText = stripTags(descMatch?.[1] || '');
      const snippet = [
        publisherName ? `Publisher: ${publisherName}` : '',
        snippetText || title,
      ]
        .filter(Boolean)
        .join(' — ')
        .slice(0, 420);

      sources.push({
        id: `gnews_${i + 1}`,
        title,
        url: link,
        domain: publisherUrl ? getDomainFromUrl(publisherUrl) : getDomainFromUrl(link),
        provider: 'google-news-rss',
        snippet,
        publishedAt: normalizeIsoDate(pubDateMatch?.[1]),
        retrievedAt,
        fetchStatus: 'snippet_only',
      });
    }

    return {
      sources,
      report: {
        provider: 'google-news-rss',
        ok: true,
        resultCount: sources.length,
        latencyMs: Date.now() - started,
        httpStatus: res.status,
      },
    };
  } catch (err) {
    const classified = classifyFetchError(err);
    return {
      sources: [],
      report: {
        provider: 'google-news-rss',
        ok: false,
        resultCount: 0,
        latencyMs: Date.now() - started,
        timedOut: classified.timedOut,
        rateLimited: classified.rateLimited,
        error: classified.message,
      },
    };
  } finally {
    timeout.cleanup();
  }
}

async function searchDuckDuckGoInstantAnswer(
  query: string,
  retrievedAt: string,
  timeoutMs: number,
  fetchFn: FetchLike,
  signal?: AbortSignal
): Promise<{ sources: WebResearchSource[]; report: WebSearchProviderReport }> {
  const started = Date.now();
  const timeout = createTimeoutSignal(timeoutMs, signal);
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(
    query
  )}&format=json&no_html=1&skip_disambig=1`;

  try {
    const res = await fetchFn(url, {
      signal: timeout.signal,
      headers: { 'User-Agent': WIKI_USER_AGENT, Accept: 'application/json' },
    });

    if (res.status === 429) {
      return {
        sources: [],
        report: {
          provider: 'duckduckgo-ia',
          ok: false,
          resultCount: 0,
          latencyMs: Date.now() - started,
          httpStatus: 429,
          rateLimited: true,
          error: 'DuckDuckGo Instant Answer rate limit (HTTP 429)',
        },
      };
    }

    if (!res.ok) {
      return {
        sources: [],
        report: {
          provider: 'duckduckgo-ia',
          ok: false,
          resultCount: 0,
          latencyMs: Date.now() - started,
          httpStatus: res.status,
          error: `DuckDuckGo Instant Answer returned HTTP ${res.status}`,
        },
      };
    }

    const data = (await res.json()) as {
      Heading?: string;
      AbstractText?: string;
      AbstractURL?: string;
      AbstractSource?: string;
      RelatedTopics?: Array<{
        Text?: string;
        FirstURL?: string;
        Topics?: Array<{ Text?: string; FirstURL?: string }>;
      }>;
    };

    const sources: WebResearchSource[] = [];
    if (data.AbstractURL && isSafePublicUrl(data.AbstractURL) && (data.AbstractText || data.Heading)) {
      sources.push({
        id: 'ddg_1',
        title: data.Heading || data.AbstractSource || getDomainFromUrl(data.AbstractURL),
        url: data.AbstractURL,
        domain: getDomainFromUrl(data.AbstractURL),
        provider: 'duckduckgo-ia',
        snippet: (data.AbstractText || data.Heading || '').slice(0, 500),
        retrievedAt,
        fetchStatus: 'snippet_only',
      });
    }

    const flatTopics = (data.RelatedTopics ?? []).flatMap((t) =>
      Array.isArray(t.Topics) ? t.Topics : [t]
    );
    for (const topic of flatTopics) {
      if (sources.length >= 3) break;
      if (topic.FirstURL && topic.Text && isSafePublicUrl(topic.FirstURL)) {
        sources.push({
          id: `ddg_${sources.length + 1}`,
          title: topic.Text.split(' - ')[0].slice(0, 140),
          url: topic.FirstURL,
          domain: getDomainFromUrl(topic.FirstURL),
          provider: 'duckduckgo-ia',
          snippet: topic.Text.slice(0, 420),
          retrievedAt,
          fetchStatus: 'snippet_only',
        });
      }
    }

    return {
      sources,
      report: {
        provider: 'duckduckgo-ia',
        ok: true,
        resultCount: sources.length,
        latencyMs: Date.now() - started,
        httpStatus: res.status,
      },
    };
  } catch (err) {
    const classified = classifyFetchError(err);
    return {
      sources: [],
      report: {
        provider: 'duckduckgo-ia',
        ok: false,
        resultCount: 0,
        latencyMs: Date.now() - started,
        timedOut: classified.timedOut,
        rateLimited: classified.rateLimited,
        error: classified.message,
      },
    };
  } finally {
    timeout.cleanup();
  }
}

async function searchHackerNews(
  query: string,
  retrievedAt: string,
  timeoutMs: number,
  fetchFn: FetchLike,
  signal?: AbortSignal
): Promise<{ sources: WebResearchSource[]; report: WebSearchProviderReport }> {
  const started = Date.now();
  const timeout = createTimeoutSignal(timeoutMs, signal);
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&hitsPerPage=4`;

  try {
    const res = await fetchFn(url, {
      signal: timeout.signal,
      headers: { 'User-Agent': WIKI_USER_AGENT, Accept: 'application/json' },
    });

    if (res.status === 429) {
      return {
        sources: [],
        report: {
          provider: 'hacker-news',
          ok: false,
          resultCount: 0,
          latencyMs: Date.now() - started,
          httpStatus: 429,
          rateLimited: true,
          error: 'Hacker News Algolia rate limit (HTTP 429)',
        },
      };
    }

    if (!res.ok) {
      return {
        sources: [],
        report: {
          provider: 'hacker-news',
          ok: false,
          resultCount: 0,
          latencyMs: Date.now() - started,
          httpStatus: res.status,
          error: `Hacker News Algolia returned HTTP ${res.status}`,
        },
      };
    }

    const data = (await res.json()) as {
      hits?: Array<{
        objectID?: string;
        title?: string;
        url?: string | null;
        created_at?: string;
        points?: number;
        num_comments?: number;
      }>;
    };

    const sources: WebResearchSource[] = [];
    for (const hit of data.hits ?? []) {
      if (sources.length >= 3) break;
      const targetUrl =
        hit.url && isSafePublicUrl(hit.url)
          ? hit.url
          : hit.objectID
          ? `https://news.ycombinator.com/item?id=${hit.objectID}`
          : '';
      if (!targetUrl || !hit.title) continue;

      sources.push({
        id: `hn_${sources.length + 1}`,
        title: hit.title.slice(0, 200),
        url: targetUrl,
        domain: getDomainFromUrl(targetUrl),
        provider: 'hacker-news',
        snippet: `Discussion/article (${hit.points ?? 0} points, ${hit.num_comments ?? 0} comments): ${hit.title}`,
        publishedAt: normalizeIsoDate(hit.created_at),
        retrievedAt,
        fetchStatus: 'snippet_only',
      });
    }

    return {
      sources,
      report: {
        provider: 'hacker-news',
        ok: true,
        resultCount: sources.length,
        latencyMs: Date.now() - started,
        httpStatus: res.status,
      },
    };
  } catch (err) {
    const classified = classifyFetchError(err);
    return {
      sources: [],
      report: {
        provider: 'hacker-news',
        ok: false,
        resultCount: 0,
        latencyMs: Date.now() - started,
        timedOut: classified.timedOut,
        rateLimited: classified.rateLimited,
        error: classified.message,
      },
    };
  } finally {
    timeout.cleanup();
  }
}

function buildLocalizedFailureReason(
  language: LanguageCode,
  providersTried: WebSearchProviderReport[],
  explicitUrlErrors: string[]
): string {
  const providerSummary = providersTried
    .filter((p) => !p.ok && p.error)
    .map((p) => `${p.provider}: ${p.error}`)
    .join('; ');
  const detail = [...explicitUrlErrors, providerSummary].filter(Boolean).join(' | ');

  if (language === 'hi') {
    return detail
      ? `लाइव वेब खोज से कोई सत्यापित स्रोत प्राप्त नहीं हो सका (${detail})।`
      : 'लाइव वेब खोज से इस विषय के लिए कोई सत्यापित स्रोत नहीं मिला।';
  }
  if (language === 'gu') {
    return detail
      ? `લાઇવ વેબ શોધમાંથી કોઈ ચકાસાયેલ સ્રોત મળી શક્યો નથી (${detail}).`
      : 'લાઇવ વેબ શોધમાંથી આ વિષય માટે કોઈ ચકાસાયેલ સ્રોત મળ્યો નથી.';
  }
  return detail
    ? `Live web retrieval could not obtain verified web sources (${detail}).`
    : 'Live web search returned no verified sources for this query.';
}

export async function performLiveWebResearch(
  options: LiveWebResearchOptions
): Promise<WebResearchReport> {
  const language: LanguageCode = options.language ?? 'en';
  const retrievedAt = new Date().toISOString();
  const fetchFn = options.fetchFn ?? fetch;
  const maxSources = Math.min(10, Math.max(1, options.maxSources ?? 6));
  const maxPagesToFetch = Math.min(6, Math.max(0, options.maxPagesToFetch ?? 4));
  const providerTimeoutMs = options.providerTimeoutMs ?? 5500;
  const pageTimeoutMs = options.pageTimeoutMs ?? 5500;
  const allowLoopback = Boolean(options.allowLoopbackForTest);

  const explicitUrls = extractExplicitUrls(options.query);
  const cleanedQuery = extractSearchQuery(options.query);

  const sourcesByUrl = new Map<string, WebResearchSource>();
  const providersTried: WebSearchProviderReport[] = [];
  const warnings: string[] = [];
  const explicitUrlErrors: string[] = [];

  // 1. Fetch any URLs explicitly requested by the user first
  if (explicitUrls.length > 0) {
    const startedDirect = Date.now();
    const directResults = await Promise.all(
      explicitUrls.slice(0, 4).map(async (url, idx) => {
        const fetched = await fetchWebpageContent(url, {
          timeoutMs: pageTimeoutMs,
          fetchFn,
          signal: options.signal,
          allowLoopbackForTest: allowLoopback,
        });
        const source: WebResearchSource = {
          id: `direct_${idx + 1}`,
          title: fetched.title || getDomainFromUrl(url),
          url: fetched.url || url,
          domain: getDomainFromUrl(fetched.url || url),
          provider: 'direct-url',
          snippet: fetched.text ? fetched.text.slice(0, 320) : fetched.error || 'Requested URL',
          extractedContent: fetched.text,
          publishedAt: fetched.publishedAt ?? null,
          retrievedAt,
          fetchStatus: fetched.fetchStatus,
          httpStatus: fetched.httpStatus,
          error: fetched.error,
        };
        if (!fetched.ok && fetched.error) {
          const errLine = `${url}: ${fetched.error}`;
          explicitUrlErrors.push(errLine);
          warnings.push(`Unavailable URL (${fetched.fetchStatus}): ${errLine}`);
        }
        return source;
      })
    );

    for (const src of directResults) {
      sourcesByUrl.set(src.url, src);
    }

    providersTried.push({
      provider: 'direct-url',
      ok: directResults.some((s) => s.fetchStatus === 'fetched'),
      resultCount: directResults.filter((s) => s.fetchStatus === 'fetched').length,
      latencyMs: Date.now() - startedDirect,
      error: explicitUrlErrors[0],
    });
  }

  // 2. Run no-cost web search providers in parallel when there is a search query
  const runProvidersForQuery = async (searchStr: string, searchLang: LanguageCode) => {
    const providerResults = await Promise.allSettled([
      searchWikipedia(searchStr, searchLang, retrievedAt, providerTimeoutMs, fetchFn, options.signal),
      searchGoogleNewsRss(
        searchStr,
        searchLang,
        retrievedAt,
        providerTimeoutMs,
        fetchFn,
        options.signal
      ),
      searchDuckDuckGoInstantAnswer(
        searchStr,
        retrievedAt,
        providerTimeoutMs,
        fetchFn,
        options.signal
      ),
      searchHackerNews(searchStr, retrievedAt, providerTimeoutMs, fetchFn, options.signal),
    ]);

    for (const settled of providerResults) {
      if (settled.status !== 'fulfilled') continue;
      const { sources, report } = settled.value;
      providersTried.push(report);
      if (!report.ok && report.error) {
        warnings.push(`${report.provider}: ${report.error}`);
      }
      for (const src of sources) {
        if (!sourcesByUrl.has(src.url) && sourcesByUrl.size < maxSources) {
          sourcesByUrl.set(src.url, src);
        }
      }
    }
  };

  if (cleanedQuery) {
    await runProvidersForQuery(cleanedQuery, language);

    // If a verbose or non-English query yielded < 2 results, supplement with concise English keywords
    // (only when no provider hit 429/timeout rate-limiting so failure tests remain deterministic)
    const anyRateLimitedOrTimedOut = providersTried.some((p) => p.rateLimited || p.timedOut);
    if (sourcesByUrl.size < 2 && !anyRateLimitedOrTimedOut) {
      const fallbackKeywords = buildFallbackSearchKeywords(options.query, cleanedQuery);
      if (fallbackKeywords && (language !== 'en' || fallbackKeywords.toLowerCase() !== cleanedQuery.toLowerCase())) {
        await runProvidersForQuery(fallbackKeywords, 'en');
      }
    }
  }

  // 3. Fetch real webpage content for discovered snippet-only URLs (skipping Wikipedia pages that already include summary extracts)
  const candidatesToFetch = Array.from(sourcesByUrl.values())
    .filter(
      (s) =>
        s.provider !== 'direct-url' &&
        !s.extractedContent &&
        s.fetchStatus === 'snippet_only' &&
        isSafePublicUrl(s.url, allowLoopback)
    )
    .slice(0, maxPagesToFetch);

  if (candidatesToFetch.length > 0) {
    await Promise.all(
      candidatesToFetch.map(async (src) => {
        const fetched = await fetchWebpageContent(src.url, {
          timeoutMs: pageTimeoutMs,
          fetchFn,
          signal: options.signal,
          allowLoopbackForTest: allowLoopback,
        });

        if (fetched.ok && fetched.text) {
          src.extractedContent = fetched.text;
          src.fetchStatus = 'fetched';
          src.httpStatus = fetched.httpStatus;
          if (!src.publishedAt && fetched.publishedAt) {
            src.publishedAt = fetched.publishedAt;
          }
          if (fetched.title && (!src.title || src.title === src.domain)) {
            src.title = fetched.title;
          }
        } else {
          // Keep RSS/API snippet when page blocks scraping or is a redirect wrapper, while recording exact status
          src.httpStatus = fetched.httpStatus ?? src.httpStatus;
          if (fetched.fetchStatus === 'rate_limited' || fetched.fetchStatus === 'timeout') {
            src.error = fetched.error;
            warnings.push(`${src.url} (${fetched.fetchStatus}): ${fetched.error}`);
          } else if (fetched.fetchStatus === 'unavailable' && fetched.httpStatus && fetched.httpStatus >= 400) {
            src.error = fetched.error;
          }
        }
      })
    );
  }

  const allSources = Array.from(sourcesByUrl.values()).slice(0, maxSources);
  const usableSources = allSources.filter(
    (s) => s.fetchStatus === 'fetched' || s.fetchStatus === 'snippet_only'
  );
  const fetchedPagesCount = allSources.filter((s) => s.fetchStatus === 'fetched').length;
  const failedPagesCount = allSources.filter(
    (s) =>
      s.fetchStatus === 'unavailable' ||
      s.fetchStatus === 'timeout' ||
      s.fetchStatus === 'rate_limited' ||
      s.fetchStatus === 'error'
  ).length;

  const ok = usableSources.length > 0;
  const failureReason = ok
    ? undefined
    : buildLocalizedFailureReason(language, providersTried, explicitUrlErrors);

  return {
    query: cleanedQuery || explicitUrls.join(', ') || options.query.slice(0, 120),
    language,
    retrievedAt,
    totalFound: allSources.length,
    fetchedPagesCount,
    failedPagesCount,
    providersTried,
    sources: allSources,
    warnings: Array.from(new Set(warnings)),
    ok,
    failureReason,
  };
}

export function auditResearchSources(
  outputText: string,
  sources: WebResearchSource[]
): {
  verifiedUrls: string[];
  unverifiedUrls: string[];
  unavailableCitedUrls: string[];
  checkedItems: string[];
  failures: string[];
  sourceAuditStatus: 'verified' | 'partial' | 'unverified' | 'not_applicable';
} {
  const citedUrls = extractExplicitUrls(outputText);
  if (sources.length === 0 && citedUrls.length === 0) {
    return {
      verifiedUrls: [],
      unverifiedUrls: [],
      unavailableCitedUrls: [],
      checkedItems: [],
      failures: [],
      sourceAuditStatus: 'not_applicable',
    };
  }

  const normalizeKey = (raw: string): string => {
    try {
      const u = new URL(raw);
      const params = new URLSearchParams(u.search);
      for (const k of Array.from(params.keys())) {
        if (k === 'oc' || k.startsWith('utm_')) {
          params.delete(k);
        }
      }
      const cleanSearch = params.toString();
      return `${u.hostname.replace(/^www\./i, '').toLowerCase()}${u.pathname.replace(/\/+$/, '')}${cleanSearch ? `?${cleanSearch}` : ''}`;
    } catch {
      return raw.toLowerCase();
    }
  };

  const sourceMap = new Map<string, WebResearchSource>();
  for (const src of sources) {
    sourceMap.set(normalizeKey(src.url), src);
  }

  const verifiedUrls: string[] = [];
  const unverifiedUrls: string[] = [];
  const unavailableCitedUrls: string[] = [];

  for (const url of citedUrls) {
    const matched = sourceMap.get(normalizeKey(url));
    if (!matched) {
      unverifiedUrls.push(url);
    } else if (
      matched.fetchStatus === 'fetched' ||
      matched.fetchStatus === 'snippet_only'
    ) {
      verifiedUrls.push(url);
    } else {
      unavailableCitedUrls.push(url);
    }
  }

  const retrievedValidCount = sources.filter(
    (s) => s.fetchStatus === 'fetched' || s.fetchStatus === 'snippet_only'
  ).length;
  const retrievedFailedCount = sources.length - retrievedValidCount;

  const checkedItems: string[] = [
    `Retrieved web sources available for audit: ${sources.length} (${retrievedValidCount} usable, ${retrievedFailedCount} failed/unavailable).`,
  ];
  if (citedUrls.length > 0) {
    checkedItems.push(
      `URL grounding check: ${verifiedUrls.length} cited URL(s) matched retrieved sources, ${unverifiedUrls.length} unverified URL(s).`
    );
  }

  const failures: string[] = [];
  if (sources.length > 0 && retrievedValidCount === 0) {
    failures.push('No usable live web sources were retrieved (all URLs failed or were unavailable).');
  }
  if (unverifiedUrls.length > 0) {
    failures.push(
      `Output cited ${unverifiedUrls.length} URL(s) not present in retrieved web sources: ${unverifiedUrls.join(', ')}`
    );
  }

  let sourceAuditStatus: 'verified' | 'partial' | 'unverified' | 'not_applicable' = 'verified';
  if (unverifiedUrls.length > 0 || (sources.length > 0 && retrievedValidCount === 0)) {
    sourceAuditStatus = 'unverified';
  } else if (retrievedFailedCount > 0 || unavailableCitedUrls.length > 0 || verifiedUrls.length === 0) {
    sourceAuditStatus = sources.length > 0 && verifiedUrls.length > 0 ? 'partial' : 'unverified';
    if (sources.length > 0 && retrievedValidCount > 0 && citedUrls.length === 0) {
      sourceAuditStatus = 'partial';
    }
  }

  return {
    verifiedUrls,
    unverifiedUrls,
    unavailableCitedUrls,
    checkedItems,
    failures,
    sourceAuditStatus,
  };
}
