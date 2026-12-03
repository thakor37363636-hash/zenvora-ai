import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import vm from 'node:vm';
import {
  dispatchTaskToActivepieces,
  getActivepiecesWebhookStatus,
} from './activepiecesWebhook.ts';
import {
  buildAutomationJsonPayload,
  dispatchAutomationWebhook,
} from './automationWebhook.ts';
import {
  executeBrowserMission,
  findChromiumExecutable,
  type BrowserDriver,
  type BrowserInstructionStep,
  type BrowserMissionRunner,
} from './browserAgent.ts';
import {
  getDbCounts,
  getLocalUsageDailyStats,
  getWorkspaceBudget,
  getWorkspaceUsageSummary,
  insertToolAuditLog,
  listAgentRuns,
  listAutonomousTasks,
  listMemories,
  queryKnowledgeGraph,
  queryRagHybridWithMeta,
  upsertMemory,
} from './db.ts';
import {
  getModalConfigStatus,
} from './modalVideoService.ts';
import {
  getModelEvaluationMatrix,
  getProviderStatusReport,
  probeModelProvider,
} from './modelRouter.ts';
import { detectTextScript } from './ragEngine.ts';
import { buildDeterministicVideoPromptPackage } from './videoPromptGenerator.ts';
import {
  auditResearchSources,
  performLiveWebResearch,
  type LiveWebResearchRunner,
} from './webResearch.ts';
import type {
  AgentId,
  LanguageCode,
  MemoryCategory,
  ModelProviderId,
  ToolExecutionRecord,
  ToolId,
  ToolRiskLevel,
  ToolStatusDescriptor,
  WebResearchSource,
} from '../shared/types.ts';

const execFileAsync = promisify(execFile);
const WORKSPACE_ROOT = path.resolve(process.cwd());

const BLOCKED_PATH_SEGMENTS = new Set([
  'node_modules',
  '.git',
  'dist',
  '.next',
  'data',
]);

const BLOCKED_FILE_PATTERNS = [
  /^\.env/i,
  /service[-_]?account/i,
  /\.(?:pem|key|p12|pfx|db|sqlite|sqlite3)$/i,
  /\.db-(?:wal|shm)$/i,
];

export function resolveSafeWorkspacePath(rawRelPath = '.'): {
  ok: boolean;
  resolvedPath?: string;
  relativePath?: string;
  error?: string;
} {
  const cleaned = rawRelPath.trim().replace(/^[/\\]+/, '') || '.';
  if (cleaned.includes('\0')) {
    return { ok: false, error: 'Invalid null byte in file path.' };
  }
  const resolved = path.resolve(WORKSPACE_ROOT, cleaned);
  if (resolved !== WORKSPACE_ROOT && !resolved.startsWith(`${WORKSPACE_ROOT}${path.sep}`)) {
    return {
      ok: false,
      error: `Path traversal blocked: "${rawRelPath}" escapes workspace root.`,
    };
  }
  const rel = path.relative(WORKSPACE_ROOT, resolved) || '.';
  const segments = rel === '.' ? [] : rel.split(path.sep);
  for (const seg of segments) {
    if (BLOCKED_PATH_SEGMENTS.has(seg)) {
      return {
        ok: false,
        error: `Access to protected directory "${seg}" is restricted by security policy.`,
      };
    }
    if (BLOCKED_FILE_PATTERNS.some((re) => re.test(seg))) {
      return {
        ok: false,
        error: `Access to sensitive or binary file "${seg}" is restricted by security policy.`,
      };
    }
  }
  return { ok: true, resolvedPath: resolved, relativePath: rel };
}

function listWorkspaceFilesRecursive(
  dirPath: string,
  maxFiles = 120,
  results: string[] = []
): string[] {
  if (results.length >= maxFiles) return results;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return results;
  }
  for (const entry of entries) {
    if (results.length >= maxFiles) break;
    if (BLOCKED_PATH_SEGMENTS.has(entry.name)) continue;
    if (BLOCKED_FILE_PATTERNS.some((re) => re.test(entry.name))) continue;
    const full = path.join(dirPath, entry.name);
    const rel = path.relative(WORKSPACE_ROOT, full);
    if (entry.isDirectory()) {
      listWorkspaceFilesRecursive(full, maxFiles, results);
    } else if (entry.isFile()) {
      results.push(rel);
    }
  }
  return results;
}

function scanWorkspaceSecurityPatterns(): {
  scannedFiles: number;
  findings: Array<{ file: string; line: number; rule: string; snippet: string }>;
} {
  const srcRoot = path.join(WORKSPACE_ROOT, 'src');
  const candidateFiles = [
    ...(fs.existsSync(path.join(WORKSPACE_ROOT, 'server.ts')) ? ['server.ts'] : []),
    ...listWorkspaceFilesRecursive(srcRoot, 80),
  ].filter((f) => /\.(?:ts|tsx|js|mjs)$/i.test(f));

  const rules: Array<{ rule: string; regex: RegExp }> = [
    {
      rule: 'hardcoded_api_key_pattern',
      regex: /['"`](?:AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,})['"`]/,
    },
    {
      rule: 'unsafe_shell_true',
      regex: /\bshell\s*:\s*true\b/,
    },
    {
      rule: 'raw_dangerously_set_inner_html',
      regex: /dangerouslySetInnerHTML/,
    },
    {
      rule: 'direct_eval_call',
      regex: /(?:^|[^.\w])eval\s*\(/,
    },
  ];

  const findings: Array<{ file: string; line: number; rule: string; snippet: string }> = [];
  for (const rel of candidateFiles) {
    const abs = path.join(WORKSPACE_ROOT, rel);
    let content: string;
    try {
      content = fs.readFileSync(abs, 'utf8');
    } catch {
      continue;
    }
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const lineText = lines[i];
      for (const r of rules) {
        if (r.regex.test(lineText)) {
          findings.push({
            file: rel,
            line: i + 1,
            rule: r.rule,
            snippet: lineText.trim().slice(0, 120),
          });
          if (findings.length >= 25) {
            return { scannedFiles: candidateFiles.length, findings };
          }
        }
      }
    }
  }
  return { scannedFiles: candidateFiles.length, findings };
}

export interface ToolInvocationRequest {
  toolId: ToolId;
  action: string;
  agentId: AgentId;
  workspaceId: string;
  language?: LanguageCode;
  runId?: string;
  taskPlanId?: string;
  taskId?: string;
  approvalTimestamp?: string;
  confirmed?: boolean;
  timeoutMs?: number;
  maxRetries?: number;
  params?: Record<string, unknown>;
  runtimeHooks?: {
    allowLoopbackForTest?: boolean;
    browserDriver?: BrowserDriver;
    browserRunner?: BrowserMissionRunner;
    webResearchRunner?: LiveWebResearchRunner;
    fetchImpl?: typeof fetch;
  };
}

export interface ToolInvocationOutcome {
  ok: boolean;
  record: ToolExecutionRecord;
}

interface RegisteredToolDefinition {
  toolId: ToolId;
  name: string;
  category: string;
  riskLevel: ToolRiskLevel;
  inspectStatus: (workspaceId: string) => ToolStatusDescriptor;
  execute: (req: ToolInvocationRequest) => Promise<{
    ok: boolean;
    status: ToolExecutionRecord['status'];
    connected: boolean;
    requiresApproval?: boolean;
    approvalReason?: string;
    summary: string;
    data?: Record<string, unknown>;
    error?: string;
    recoverable?: boolean;
  }>;
}

function getWhisperStatus() {
  const endpoint = process.env.WHISPER_ENDPOINT_URL?.trim();
  return {
    configured: Boolean(endpoint),
    endpointHost: (() => {
      if (!endpoint) return undefined;
      try {
        return new URL(endpoint).hostname;
      } catch {
        return undefined;
      }
    })(),
  };
}

function getGithubStatus() {
  const token = process.env.GITHUB_TOKEN?.trim();
  return {
    configured: Boolean(token && token.length >= 10 && !token.startsWith('MY_')),
    token: token || null,
  };
}

function isWriteOrMutatingFileAction(action: string): boolean {
  return action === 'write_file' || action === 'delete_file' || action === 'modify_file';
}

function runIsolatedJsSandbox(code: string, timeoutMs = 900): {
  ok: boolean;
  result?: string;
  error?: string;
} {
  const trimmed = code.trim();
  if (!trimmed) {
    return { ok: false, error: 'Code snippet is empty.' };
  }
  if (trimmed.length > 4000) {
    return { ok: false, error: 'Code snippet exceeds 4000 character sandbox limit.' };
  }
  if (
    /\b(process|require|import|globalThis|fetch|XMLHttpRequest|child_process|fs|net|http|https|Function|eval)\b/.test(
      trimmed
    )
  ) {
    return {
      ok: false,
      error: 'Blocked unsafe identifier inside pure computation sandbox.',
    };
  }

  try {
    const sandbox = Object.create(null) as Record<string, unknown>;
    sandbox.Math = Math;
    sandbox.JSON = JSON;
    sandbox.Date = Date;
    sandbox.Array = Array;
    sandbox.Object = Object;
    sandbox.String = String;
    sandbox.Number = Number;
    sandbox.Boolean = Boolean;
    sandbox.RegExp = RegExp;
    sandbox.Map = Map;
    sandbox.Set = Set;
    sandbox.Intl = Intl;
    sandbox.parseInt = parseInt;
    sandbox.parseFloat = parseFloat;
    sandbox.isNaN = isNaN;
    sandbox.isFinite = isFinite;

    const context = vm.createContext(sandbox, {
      name: 'zenvora-safe-eval',
      codeGeneration: { strings: false, wasm: false },
    });

    const script = new vm.Script(`"use strict";\n${trimmed}`);
    const raw = script.runInContext(context, {
      timeout: Math.min(1500, Math.max(200, timeoutMs)),
    });

    const formatted =
      raw === undefined
        ? 'undefined'
        : typeof raw === 'string'
        ? raw
        : JSON.stringify(raw);
    return { ok: true, result: String(formatted).slice(0, 2000) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Sandbox evaluation failed.',
    };
  }
}

const TOOL_DEFINITIONS: Record<ToolId, RegisteredToolDefinition> = {
  browser_automation: {
    toolId: 'browser_automation',
    name: 'Playwright Chromium Browser Automation (BROWSER-010)',
    category: 'Browser & Web Interaction',
    riskLevel: 'external_paid',
    inspectStatus: () => {
      const exe = findChromiumExecutable();
      return {
        toolId: 'browser_automation',
        name: 'Playwright Chromium Browser Automation (BROWSER-010)',
        category: 'Browser & Web Interaction',
        connected: Boolean(exe),
        status: exe ? 'connected' : 'disconnected',
        riskLevel: 'read_only',
        reason: exe
          ? `Headless Chromium binary verified at workspace runtime (${path.basename(exe)}) with SSRF + approval boundary.`
          : 'Chromium binary not found; falls back safely to HTTP Web Research or plan-only output.',
        ...(exe ? {} : { missingConfig: ['CHROMIUM_EXECUTABLE_PATH'] }),
      };
    },
    execute: async (req) => {
      const runner = req.runtimeHooks?.browserRunner ?? executeBrowserMission;
      const p = req.params ?? {};
      const report = await runner({
        workspaceId: req.workspaceId,
        prompt: typeof p.prompt === 'string' ? p.prompt : '',
        language: req.language ?? 'en',
        actions: Array.isArray(p.actions) ? (p.actions as BrowserInstructionStep[]) : undefined,
        allowedDomains: Array.isArray(p.allowedDomains)
          ? p.allowedDomains.map(String)
          : undefined,
        blockedDomains: Array.isArray(p.blockedDomains)
          ? p.blockedDomains.map(String)
          : undefined,
        approvedStepKeys: Array.isArray(p.approvedStepKeys)
          ? p.approvedStepKeys.map(String)
          : undefined,
        captureScreenshot: Boolean(p.captureScreenshot),
        timeoutMs: req.timeoutMs,
        allowLoopbackForTest: req.runtimeHooks?.allowLoopbackForTest,
        driver: req.runtimeHooks?.browserDriver,
        webResearchRunner: req.runtimeHooks?.webResearchRunner,
      });

      if (report.requiresApproval) {
        return {
          ok: false,
          status: 'requires_approval',
          connected: true,
          requiresApproval: true,
          approvalReason:
            report.approvalAction?.reason ||
            report.failureReason ||
            'Browser step requires explicit user confirmation before continuing.',
          summary: `Browser step paused at confirmation gate (${report.approvalAction?.actionType || 'sensitive_action'}).`,
          data: { report },
        };
      }

      if (!report.ok) {
        return {
          ok: false,
          status: 'failed',
          connected: Boolean(findChromiumExecutable()) || Boolean(req.runtimeHooks?.browserRunner),
          summary: report.failureReason || 'Browser navigation did not succeed.',
          error: report.failureReason || report.warnings[0] || 'Browser automation error',
          data: { report },
          recoverable: false,
        };
      }

      return {
        ok: true,
        status: 'completed',
        connected: true,
        summary: `Visited ${report.currentUrl || 'target page'} (${report.actions.length} action(s)).`,
        data: { report },
      };
    },
  },

  web_research: {
    toolId: 'web_research',
    name: 'Live Multi-Provider Web Research ($0)',
    category: 'Research & Verification',
    riskLevel: 'read_only',
    inspectStatus: () => ({
      toolId: 'web_research',
      name: 'Live Multi-Provider Web Research ($0)',
      category: 'Research & Verification',
      connected: true,
      status: 'connected',
      riskLevel: 'read_only',
      reason:
        'Connected $0 stack: Wikipedia REST, Google News RSS, DuckDuckGo IA, Hacker News Algolia, and SSRF-checked direct URLs.',
    }),
    execute: async (req) => {
      const p = req.params ?? {};
      if (req.action === 'audit_sources') {
        const outputText = typeof p.outputText === 'string' ? p.outputText : '';
        const sources = Array.isArray(p.sources) ? (p.sources as WebResearchSource[]) : [];
        const audit = auditResearchSources(outputText, sources);
        return {
          ok: audit.unverifiedUrls.length === 0 && audit.failures.length === 0,
          status: 'completed',
          connected: true,
          summary: `Audited ${sources.length} source(s): ${audit.verifiedUrls.length} verified URL(s), ${audit.unverifiedUrls.length} unverified URL(s).`,
          data: { audit },
        };
      }

      const query = typeof p.query === 'string' ? p.query.trim() : '';
      if (!query) {
        return {
          ok: false,
          status: 'failed',
          connected: true,
          summary: 'Web research requires a non-empty query.',
          error: 'Web research query parameter missing.',
        };
      }

      const runner = req.runtimeHooks?.webResearchRunner ?? performLiveWebResearch;
      const report = await runner({
        query,
        language: req.language ?? 'en',
        allowLoopbackForTest: req.runtimeHooks?.allowLoopbackForTest,
      });
      return {
        ok: report.ok,
        status: report.ok ? 'completed' : 'failed',
        connected: true,
        summary: report.ok
          ? `Retrieved ${report.totalFound} web source(s) (${report.fetchedPagesCount} full page(s)).`
          : report.failureReason || 'Live web search returned no verified sources.',
        error: report.ok ? undefined : report.failureReason,
        data: { report },
        recoverable: !report.ok,
      };
    },
  },

  code_execution: {
    toolId: 'code_execution',
    name: 'Isolated JS/TS Sandbox & Workspace Check Runner',
    category: 'Code Execution & QA',
    riskLevel: 'read_only',
    inspectStatus: () => ({
      toolId: 'code_execution',
      name: 'Isolated JS/TS Sandbox & Workspace Check Runner',
      category: 'Code Execution & QA',
      connected: true,
      status: 'connected',
      riskLevel: 'read_only',
      reason:
        'Connected: Node VM pure calculation sandbox (no FS/network/process) + allowlisted TypeScript/test discovery runner.',
    }),
    execute: async (req) => {
      const p = req.params ?? {};
      if (req.action === 'list_tests') {
        const testsDir = path.join(WORKSPACE_ROOT, 'tests');
        const files = fs.existsSync(testsDir)
          ? fs
              .readdirSync(testsDir)
              .filter((f) => f.endsWith('.test.ts'))
              .sort()
          : [];
        return {
          ok: true,
          status: 'completed',
          connected: true,
          summary: `Discovered ${files.length} automated test suite(s) in tests/.`,
          data: { testFiles: files, count: files.length },
        };
      }

      if (req.action === 'typecheck') {
        const tscBin = path.join(WORKSPACE_ROOT, 'node_modules', '.bin', 'tsc');
        if (!fs.existsSync(tscBin)) {
          return {
            ok: false,
            status: 'disconnected',
            connected: false,
            summary: 'TypeScript compiler binary not found in node_modules/.bin/tsc.',
            error: 'tsc binary missing',
          };
        }
        try {
          await execFileAsync(tscBin, ['--noEmit'], {
            cwd: WORKSPACE_ROOT,
            timeout: Math.min(18_000, Math.max(4000, req.timeoutMs ?? 12_000)),
            maxBuffer: 512_000,
          });
          return {
            ok: true,
            status: 'completed',
            connected: true,
            summary: 'TypeScript static check (tsc --noEmit) passed with 0 errors.',
            data: { exitCode: 0 },
          };
        } catch (err) {
          const stderr =
            err && typeof err === 'object' && 'stdout' in err
              ? String((err as { stdout?: unknown; stderr?: unknown }).stdout || (err as { stderr?: unknown }).stderr || '')
              : String(err);
          return {
            ok: false,
            status: 'failed',
            connected: true,
            summary: 'TypeScript static check reported compilation diagnostics.',
            error: stderr.slice(0, 600),
            data: { output: stderr.slice(0, 1200) },
          };
        }
      }

      if (req.action === 'eval_js') {
        const code = typeof p.code === 'string' ? p.code : '';
        const evalOut = runIsolatedJsSandbox(code, req.timeoutMs ?? 900);
        if (!evalOut.ok) {
          return {
            ok: false,
            status: 'failed',
            connected: true,
            summary: `Sandbox evaluation rejected or failed: ${evalOut.error}`,
            error: evalOut.error,
          };
        }
        return {
          ok: true,
          status: 'completed',
          connected: true,
          summary: `Sandbox evaluated expression safely => ${evalOut.result}`,
          data: { result: evalOut.result },
        };
      }

      return {
        ok: false,
        status: 'failed',
        connected: true,
        summary: `Unsupported code_execution action "${req.action}". Allowed: list_tests, typecheck, eval_js.`,
        error: 'UNSUPPORTED_TOOL_ACTION',
      };
    },
  },

  github_integration: {
    toolId: 'github_integration',
    name: 'GitHub REST API v3 Connector',
    category: 'Developer Integrations',
    riskLevel: 'read_only',
    inspectStatus: () => {
      const gh = getGithubStatus();
      return {
        toolId: 'github_integration',
        name: 'GitHub REST API v3 Connector',
        category: 'Developer Integrations',
        connected: gh.configured,
        status: gh.configured ? 'connected' : 'disconnected',
        riskLevel: 'read_only',
        reason: gh.configured
          ? 'GITHUB_TOKEN configured on server for read-only repository and rate-limit inspection.'
          : 'Disconnected: GITHUB_TOKEN is not configured on the server.',
        ...(gh.configured ? {} : { missingConfig: ['GITHUB_TOKEN'] }),
      };
    },
    execute: async (req) => {
      const gh = getGithubStatus();
      if (!gh.configured || !gh.token) {
        return {
          ok: false,
          status: 'disconnected',
          connected: false,
          summary: 'GitHub tool is disconnected because GITHUB_TOKEN is not configured.',
          error: 'GITHUB_TOKEN is not configured in server environment.',
        };
      }

      const p = req.params ?? {};
      const repoRaw = typeof p.repo === 'string' ? p.repo.trim() : '';
      let endpoint = 'https://api.github.com/rate_limit';
      if (repoRaw) {
        if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repoRaw)) {
          return {
            ok: false,
            status: 'failed',
            connected: true,
            summary: `Invalid GitHub repo format "${repoRaw}". Expected "owner/repo".`,
            error: 'INVALID_GITHUB_REPO',
          };
        }
        endpoint = `https://api.github.com/repos/${repoRaw}`;
      }

      const fetchFn = req.runtimeHooks?.fetchImpl ?? fetch;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(10_000, req.timeoutMs ?? 8000));
      try {
        const res = await fetchFn(endpoint, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${gh.token}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'ZENVORA-AI-GitHub-Connector/1.0',
          },
          signal: controller.signal,
        });
        if (!res.ok) {
          return {
            ok: false,
            status: 'failed',
            connected: true,
            summary: `GitHub API returned HTTP ${res.status}.`,
            error: `GitHub API HTTP ${res.status}`,
            recoverable: res.status >= 500 || res.status === 429,
          };
        }
        const json = (await res.json()) as Record<string, unknown>;
        return {
          ok: true,
          status: 'completed',
          connected: true,
          summary: repoRaw
            ? `Fetched GitHub repository metadata for ${repoRaw}.`
            : 'Verified GitHub REST API v3 rate_limit telemetry.',
          data: { github: json },
        };
      } catch (err) {
        return {
          ok: false,
          status: 'failed',
          connected: true,
          summary: `GitHub API request failed: ${err instanceof Error ? err.message : String(err)}`,
          error: err instanceof Error ? err.message : 'GitHub request failed',
          recoverable: true,
        };
      } finally {
        clearTimeout(timer);
      }
    },
  },

  file_operations: {
    toolId: 'file_operations',
    name: 'Workspace-Confined File Inspector & Security Scanner',
    category: 'Workspace File System',
    riskLevel: 'read_only',
    inspectStatus: () => ({
      toolId: 'file_operations',
      name: 'Workspace-Confined File Inspector & Security Scanner',
      category: 'Workspace File System',
      connected: true,
      status: 'connected',
      riskLevel: 'read_only',
      reason:
        'Connected with path.resolve workspace confinement; blocks .env/secrets/binary DBs; writes require confirmation.',
    }),
    execute: async (req) => {
      const p = req.params ?? {};

      if (isWriteOrMutatingFileAction(req.action)) {
        if (!req.confirmed) {
          return {
            ok: false,
            status: 'requires_approval',
            connected: true,
            requiresApproval: true,
            approvalReason: `File modification or deletion ("${req.action}") requires explicit user confirmation.`,
            summary: `Blocked unconfirmed file mutation (${req.action}); waiting for user approval.`,
          };
        }
        return {
          ok: false,
          status: 'failed',
          connected: true,
          summary: 'Direct runtime file mutation via agent tool is disabled to protect repository stability; prepare verified diff/patch instead.',
          error: 'RUNTIME_FILE_WRITE_RESTRICTED',
        };
      }

      if (req.action === 'security_scan') {
        const scan = scanWorkspaceSecurityPatterns();
        return {
          ok: true,
          status: 'completed',
          connected: true,
          summary: `Scanned ${scan.scannedFiles} source file(s); detected ${scan.findings.length} static pattern finding(s).`,
          data: scan,
        };
      }

      if (req.action === 'list_dir') {
        const target = typeof p.path === 'string' ? p.path : 'src';
        const resolved = resolveSafeWorkspacePath(target);
        if (!resolved.ok || !resolved.resolvedPath) {
          return {
            ok: false,
            status: 'failed',
            connected: true,
            summary: resolved.error || 'Path check failed.',
            error: resolved.error,
          };
        }
        const files = listWorkspaceFilesRecursive(resolved.resolvedPath, 80);
        return {
          ok: true,
          status: 'completed',
          connected: true,
          summary: `Listed ${files.length} workspace file(s) under ${resolved.relativePath}.`,
          data: { root: resolved.relativePath, files, count: files.length },
        };
      }

      if (req.action === 'read_file') {
        const target = typeof p.path === 'string' ? p.path : '';
        if (!target) {
          return {
            ok: false,
            status: 'failed',
            connected: true,
            summary: 'Missing "path" parameter for read_file.',
            error: 'MISSING_FILE_PATH',
          };
        }
        const resolved = resolveSafeWorkspacePath(target);
        if (!resolved.ok || !resolved.resolvedPath) {
          return {
            ok: false,
            status: 'failed',
            connected: true,
            summary: resolved.error || 'Blocked unsafe file path.',
            error: resolved.error,
          };
        }
        if (!fs.existsSync(resolved.resolvedPath) || !fs.statSync(resolved.resolvedPath).isFile()) {
          return {
            ok: false,
            status: 'failed',
            connected: true,
            summary: `File not found in workspace: ${resolved.relativePath}`,
            error: 'FILE_NOT_FOUND',
          };
        }
        const raw = fs.readFileSync(resolved.resolvedPath, 'utf8');
        const lines = raw.split('\n');
        return {
          ok: true,
          status: 'completed',
          connected: true,
          summary: `Read ${resolved.relativePath} (${lines.length} lines, ${raw.length} chars).`,
          data: {
            path: resolved.relativePath,
            lineCount: lines.length,
            excerpt: raw.slice(0, 2200),
          },
        };
      }

      if (req.action === 'search_code') {
        const term = typeof p.query === 'string' ? p.query.trim().toLowerCase() : '';
        if (!term || term.length < 2) {
          return {
            ok: false,
            status: 'failed',
            connected: true,
            summary: 'Code search requires a search term of at least 2 characters.',
            error: 'INVALID_SEARCH_TERM',
          };
        }
        const files = listWorkspaceFilesRecursive(path.join(WORKSPACE_ROOT, 'src'), 90);
        const matches: Array<{ file: string; line: number; text: string }> = [];
        for (const rel of files) {
          if (!/\.(?:ts|tsx|json|md)$/i.test(rel)) continue;
          const abs = path.join(WORKSPACE_ROOT, rel);
          let text: string;
          try {
            text = fs.readFileSync(abs, 'utf8');
          } catch {
            continue;
          }
          const lines = text.split('\n');
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].toLowerCase().includes(term)) {
              matches.push({ file: rel, line: i + 1, text: lines[i].trim().slice(0, 120) });
              if (matches.length >= 20) break;
            }
          }
          if (matches.length >= 20) break;
        }
        return {
          ok: true,
          status: 'completed',
          connected: true,
          summary: `Found ${matches.length} workspace code match(es) for "${term}".`,
          data: { term, matches, filesScanned: files.length },
        };
      }

      return {
        ok: false,
        status: 'failed',
        connected: true,
        summary: `Unsupported file_operations action "${req.action}".`,
        error: 'UNSUPPORTED_TOOL_ACTION',
      };
    },
  },

  database_operations: {
    toolId: 'database_operations',
    name: 'SQLite WAL Telemetry & Parameterized Query Engine',
    category: 'Database & Analytics',
    riskLevel: 'read_only',
    inspectStatus: () => ({
      toolId: 'database_operations',
      name: 'SQLite WAL Telemetry & Parameterized Query Engine',
      category: 'Database & Analytics',
      connected: true,
      status: 'connected',
      riskLevel: 'read_only',
      reason: 'Connected in-process SQLite WAL database (data/vishwa.db) with workspace isolation.',
    }),
    execute: async (req) => {
      const ws = req.workspaceId || 'default';
      if (req.action === 'workspace_telemetry' || req.action === 'get_counts') {
        const counts = getDbCounts(ws);
        const usage = getWorkspaceUsageSummary(ws);
        const budget = getWorkspaceBudget(ws);
        const recentRuns = listAgentRuns(ws).slice(0, 10);
        const failedRuns = recentRuns.filter((r) => r.status === 'failed');
        const avgRunMs =
          recentRuns.length > 0
            ? Math.round(
                recentRuns.reduce((sum, r) => sum + (r.durationMs || 0), 0) / recentRuns.length
              )
            : 0;
        const tasks = listAutonomousTasks(ws, 15);
        const dailyLocal = getLocalUsageDailyStats(ws);

        return {
          ok: true,
          status: 'completed',
          connected: true,
          summary: `Queried SQLite telemetry for ${ws}: ${counts.memories} memories, ${counts.agentRuns} runs (${failedRuns.length} recent failures), ${counts.ragDocuments} RAG docs, $${usage.estimatedCostUsdToday} cost today.`,
          data: {
            counts,
            usage,
            budget,
            recentRunCount: recentRuns.length,
            recentFailedRunCount: failedRuns.length,
            recentFailedRunSamples: failedRuns.slice(0, 3).map((r) => ({
              agentId: r.agentId,
              prompt: r.prompt.slice(0, 100),
              createdAt: r.createdAt,
            })),
            avgRecentRunDurationMs: avgRunMs,
            autonomousTaskCount: tasks.length,
            dailyLocalStatsDays: dailyLocal.length,
          },
        };
      }

      return {
        ok: false,
        status: 'failed',
        connected: true,
        summary: `Unsupported database_operations action "${req.action}".`,
        error: 'UNSUPPORTED_TOOL_ACTION',
      };
    },
  },

  memory_retrieval: {
    toolId: 'memory_retrieval',
    name: 'SQLite Memory Vault + FTS5 Hybrid RAG + Knowledge Graph',
    category: 'Memory & Knowledge',
    riskLevel: 'read_only',
    inspectStatus: () => ({
      toolId: 'memory_retrieval',
      name: 'SQLite Memory Vault + FTS5 Hybrid RAG + Knowledge Graph',
      category: 'Memory & Knowledge',
      connected: true,
      status: 'connected',
      riskLevel: 'read_only',
      reason: 'Connected $0 SQLite FTS5 unicode61 + 128D FNV-1a RAG + Knowledge Graph Engine.',
    }),
    execute: async (req) => {
      const ws = req.workspaceId || 'default';
      const p = req.params ?? {};

      if (req.action === 'save_memory') {
        const title = typeof p.title === 'string' ? p.title.trim() : '';
        const content = typeof p.content === 'string' ? p.content.trim() : '';
        if (!title || !content) {
          return {
            ok: false,
            status: 'failed',
            connected: true,
            summary: 'save_memory requires non-empty title and content.',
            error: 'INVALID_MEMORY_INPUT',
          };
        }
        const validCategories: MemoryCategory[] = ['preference', 'fact', 'project', 'instruction'];
        const rawCategory = typeof p.category === 'string' ? p.category.trim() : 'fact';
        const category: MemoryCategory = validCategories.includes(rawCategory as MemoryCategory)
          ? (rawCategory as MemoryCategory)
          : 'fact';
        const id =
          typeof p.id === 'string' && p.id.trim()
            ? p.id.trim()
            : `mem_${crypto.randomUUID()}`;
        const saved = upsertMemory({
          id,
          workspaceId: ws,
          category,
          title,
          content,
          language: req.language ?? 'en',
          importance: 3,
        });
        return {
          ok: true,
          status: 'completed',
          connected: true,
          summary: `Persisted memory "${saved.title}" (${saved.id}) to SQLite Vault + RAG + KG.`,
          data: { memoryId: saved.id, title: saved.title },
        };
      }

      const query = typeof p.query === 'string' ? p.query : '';
      const memories = listMemories(ws);
      const rag = queryRagHybridWithMeta({
        workspaceId: ws,
        query: query || 'project status',
        topK: 5,
      });
      const kg = queryKnowledgeGraph({
        workspaceId: ws,
        query: query || 'project',
        topK: 5,
      });

      return {
        ok: true,
        status: 'completed',
        connected: true,
        summary: `Retrieved ${memories.length} memory record(s), ${rag.citations.length} RAG citation(s), and ${kg.entities.length} KG entity match(es).`,
        data: {
          totalMemories: memories.length,
          memories: memories.slice(0, 8),
          ragCitations: rag.citations,
          ragMeta: { cacheHit: rag.cacheHit },
          kgResult: kg,
        },
      };
    },
  },

  api_integrations: {
    toolId: 'api_integrations',
    name: 'Multi-Model Router & External Provider Health Inspector',
    category: 'AI Models & APIs',
    riskLevel: 'read_only',
    inspectStatus: (ws) => {
      const providers = getProviderStatusReport(Date.now(), ws);
      const configuredCloud = providers.filter((p) => p.configured && p.provider !== 'local-rag');
      return {
        toolId: 'api_integrations',
        name: 'Multi-Model Router & External Provider Health Inspector',
        category: 'AI Models & APIs',
        connected: true,
        status: 'connected',
        riskLevel: 'read_only',
        reason: `Model Router online (${configuredCloud.length} external key(s) configured + $0 local-rag active).`,
        details: {
          configuredProviders: configuredCloud.map((p) => p.provider),
          unconfiguredProviders: providers
            .filter((p) => !p.configured && p.provider !== 'local-rag')
            .map((p) => p.provider),
        },
      };
    },
    execute: async (req) => {
      const ws = req.workspaceId || 'default';
      const p = req.params ?? {};

      if (req.action === 'probe_provider' && typeof p.provider === 'string') {
        const probe = await probeModelProvider(
          p.provider as ModelProviderId,
          ws,
          req.runtimeHooks?.fetchImpl
        );
        return {
          ok: probe.ok,
          status: probe.configured ? (probe.ok ? 'completed' : 'failed') : 'disconnected',
          connected: probe.configured,
          summary: probe.message,
          error: probe.ok ? undefined : probe.message,
          data: { probe },
        };
      }

      const providers = getProviderStatusReport(Date.now(), ws);
      const matrix = getModelEvaluationMatrix(ws);
      const configuredCloud = providers.filter((item) => item.configured && item.provider !== 'local-rag');
      const disconnectedCloud = providers.filter(
        (item) => !item.configured && item.provider !== 'local-rag'
      );

      return {
        ok: true,
        status: 'completed',
        connected: true,
        summary: `Inspected ${providers.length} model providers: ${configuredCloud.length} cloud configured, ${disconnectedCloud.length} disconnected/planned, local-rag VERIFIED.`,
        data: {
          configuredProviders: configuredCloud.map((item) => item.provider),
          disconnectedProviders: disconnectedCloud.map((item) => item.provider),
          providers,
          matrixSummaryCount: matrix.length,
        },
      };
    },
  },

  video_voice_services: {
    toolId: 'video_voice_services',
    name: 'Video Prompt / SRT Studio & Multilingual Voice Pipeline',
    category: 'Media & Voice Services',
    riskLevel: 'read_only',
    inspectStatus: (ws) => {
      const modal = getModalConfigStatus(ws);
      const whisper = getWhisperStatus();
      return {
        toolId: 'video_voice_services',
        name: 'Video Prompt / SRT Studio & Multilingual Voice Pipeline',
        category: 'Media & Voice Services',
        connected: true,
        status: 'connected',
        riskLevel: 'read_only',
        reason: `$0 Video Prompt/SRT generator & Browser Web Speech (en-US/hi-IN/gu-IN) connected; Modal GPU: ${
          modal.configured ? 'connected' : 'disconnected'
        }; Whisper server: ${whisper.configured ? 'connected' : 'disconnected'}.`,
        missingConfig: [
          ...(!modal.configured ? ['MODAL_API_ENDPOINT / MODAL_API_KEY'] : []),
          ...(!whisper.configured ? ['WHISPER_ENDPOINT_URL'] : []),
        ],
      };
    },
    execute: async (req) => {
      const ws = req.workspaceId || 'default';
      const p = req.params ?? {};

      if (req.action === 'voice_status') {
        const whisper = getWhisperStatus();
        const textSample = typeof p.text === 'string' ? p.text : '';
        const detectedScript = textSample ? detectTextScript(textSample) : req.language ?? 'en';
        return {
          ok: true,
          status: 'completed',
          connected: true,
          summary: `Voice status checked: Browser Web Speech API (en-US, hi-IN, gu-IN) ready at $0; server Whisper HTTP is ${
            whisper.configured ? `configured (${whisper.endpointHost})` : 'disconnected'
          }.`,
          data: {
            browserWebSpeech: {
              supportedLocales: ['en-US', 'hi-IN', 'gu-IN'],
              costUsd: 0,
            },
            serverWhisper: whisper,
            detectedScript,
          },
        };
      }

      const topic = typeof p.topic === 'string' && p.topic.trim() ? p.topic.trim() : 'ZENVORA AI';
      const pkg = buildDeterministicVideoPromptPackage({
        topic,
        language: req.language ?? 'en',
      });
      const automationPayload = buildAutomationJsonPayload(pkg);
      const modalStatus = getModalConfigStatus(ws);

      return {
        ok: true,
        status: 'completed',
        connected: true,
        summary: `Generated ${pkg.clipCount}-scene video prompt package + SRT subtitles (${pkg.totalDurationSec}s, $0); Modal GPU render endpoint is ${
          modalStatus.configured ? 'configured' : 'disconnected'
        }.`,
        data: {
          videoPackage: pkg,
          automationPayload,
          modalStatus,
        },
      };
    },
  },

  workflow_automation: {
    toolId: 'workflow_automation',
    name: 'Activepieces & Automation Webhook Bridge',
    category: 'Automation & Webhooks',
    riskLevel: 'external_paid',
    inspectStatus: () => {
      const ap = getActivepiecesWebhookStatus();
      return {
        toolId: 'workflow_automation',
        name: 'Activepieces & Automation Webhook Bridge',
        category: 'Automation & Webhooks',
        connected: ap.configured,
        status: ap.configured ? 'connected' : 'disconnected',
        riskLevel: 'external_paid',
        reason: ap.configured
          ? `Activepieces webhook configured (${ap.host || 'hidden host'}) with /test sample mode & $0 JSON/SRT fallback.`
          : 'Activepieces webhook URL is not configured (disconnected); $0 JSON/SRT package builder remains active.',
        ...(ap.configured ? {} : { missingConfig: ['ACTIVEPIECES_WEBHOOK_URL'] }),
      };
    },
    execute: async (req) => {
      const p = req.params ?? {};
      const apStatus = getActivepiecesWebhookStatus();

      if (req.action === 'status' || req.action === 'inspect') {
        const samplePkg = buildDeterministicVideoPromptPackage({
          topic: typeof p.topic === 'string' && p.topic.trim() ? p.topic.trim() : 'Workflow Blueprint',
          language: req.language ?? 'en',
        });
        const payload = buildAutomationJsonPayload(samplePkg);
        return {
          ok: true,
          status: 'completed',
          connected: apStatus.configured,
          summary: apStatus.configured
            ? `Activepieces connected (${apStatus.host}); prepared vishwa-automation-v1 payload schema.`
            : 'Activepieces webhook disconnected (ACTIVEPIECES_WEBHOOK_URL unset); generated $0 local automation JSON schema instead.',
          data: {
            activepieces: apStatus,
            automationPayloadPreview: {
              schemaVersion: payload.schemaVersion,
              clipCount: payload.clipCount,
              totalDurationSec: payload.totalDurationSec,
            },
          },
        };
      }

      if (req.action === 'dispatch_activepieces') {
        const testMode = Boolean(p.testMode);
        if (!apStatus.configured) {
          return {
            ok: false,
            status: 'disconnected',
            connected: false,
            summary: 'Activepieces dispatch skipped cleanly: ACTIVEPIECES_WEBHOOK_URL is not configured.',
            error: 'ACTIVEPIECES_WEBHOOK_URL missing',
          };
        }
        if (!testMode && !req.confirmed) {
          return {
            ok: false,
            status: 'requires_approval',
            connected: true,
            requiresApproval: true,
            approvalReason: 'Sending a live Activepieces webhook triggers external workflows and requires user confirmation.',
            summary: 'Blocked live Activepieces dispatch pending user confirmation (use testMode: true for /test dry run).',
          };
        }
        const apRes = await dispatchTaskToActivepieces({
          task_id: typeof p.taskId === 'string' ? p.taskId : `task_${Date.now()}`,
          agent: 'automation',
          instruction: typeof p.instruction === 'string' ? p.instruction : 'Test dispatch',
          language: req.language ?? 'en',
          testMode,
          allowLoopbackForTest: req.runtimeHooks?.allowLoopbackForTest,
          fetchImpl: req.runtimeHooks?.fetchImpl,
        });
        return {
          ok: apRes.ok,
          status: apRes.ok ? 'completed' : 'failed',
          connected: apRes.configured,
          summary: apRes.message,
          error: apRes.ok ? undefined : apRes.message,
          data: { dispatch: apRes },
          recoverable: !apRes.ok && apRes.configured,
        };
      }

      if (req.action === 'dispatch_webhook') {
        const webhookUrl = typeof p.webhookUrl === 'string' ? p.webhookUrl.trim() : '';
        if (webhookUrl && !req.confirmed) {
          return {
            ok: false,
            status: 'requires_approval',
            connected: true,
            requiresApproval: true,
            approvalReason: 'Sending data to an external webhook URL requires explicit user confirmation.',
            summary: 'External webhook POST held for user confirmation.',
          };
        }
        const pkg = buildDeterministicVideoPromptPackage({
          topic: typeof p.topic === 'string' && p.topic.trim() ? p.topic.trim() : 'ZENVORA Automation',
          language: req.language ?? 'en',
        });
        const outcome = await dispatchAutomationWebhook({
          promptPackage: pkg,
          webhookUrl: webhookUrl || undefined,
          language: req.language ?? 'en',
          allowLoopbackForTest: req.runtimeHooks?.allowLoopbackForTest,
          fetchImpl: req.runtimeHooks?.fetchImpl,
        });
        return {
          ok: outcome.result.ok,
          status: outcome.result.ok ? 'completed' : 'failed',
          connected: true,
          summary: outcome.result.message,
          error: outcome.result.ok ? undefined : outcome.result.message,
          data: { dispatch: outcome.result },
        };
      }

      return {
        ok: false,
        status: 'failed',
        connected: apStatus.configured,
        summary: `Unsupported workflow_automation action "${req.action}".`,
        error: 'UNSUPPORTED_TOOL_ACTION',
      };
    },
  },
};

export function listAllToolIds(): ToolId[] {
  return Object.keys(TOOL_DEFINITIONS) as ToolId[];
}

export function getAllToolStatuses(workspaceId = 'default'): ToolStatusDescriptor[] {
  return listAllToolIds().map((id) => TOOL_DEFINITIONS[id].inspectStatus(workspaceId));
}

export function getToolStatus(toolId: ToolId, workspaceId = 'default'): ToolStatusDescriptor {
  const def = TOOL_DEFINITIONS[toolId];
  return def.inspectStatus(workspaceId);
}

async function runWithTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => reject(Object.assign(new Error(`${label} timed out after ${timeoutMs}ms`), { code: 'TOOL_TIMEOUT', recoverable: true })),
          timeoutMs
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function invokeTool(
  req: ToolInvocationRequest,
  options?: { allowedTools?: ToolId[] }
): Promise<ToolInvocationOutcome> {
  const started = Date.now();
  const def = TOOL_DEFINITIONS[req.toolId];
  if (!def) {
    const record: ToolExecutionRecord = {
      toolId: req.toolId,
      action: req.action,
      status: 'failed',
      connected: false,
      requiresApproval: false,
      durationMs: 0,
      retriesAttempted: 0,
      summary: `Unknown tool "${String(req.toolId)}".`,
      error: 'UNKNOWN_TOOL',
      executedAt: new Date().toISOString(),
    };
    return { ok: false, record };
  }

  if (options?.allowedTools && !options.allowedTools.includes(req.toolId)) {
    const durationMs = Math.max(1, Date.now() - started);
    const record: ToolExecutionRecord = {
      toolId: req.toolId,
      action: req.action,
      status: 'failed',
      connected: true,
      requiresApproval: false,
      durationMs,
      retriesAttempted: 0,
      summary: `Permission denied: agent "${req.agentId}" does not have access to tool "${req.toolId}".`,
      error: 'TOOL_PERMISSION_DENIED',
      executedAt: new Date().toISOString(),
    };
    try {
      insertToolAuditLog({
        workspaceId: req.workspaceId,
        runId: req.runId,
        taskPlanId: req.taskPlanId,
        taskId: req.taskId ?? req.taskPlanId,
        agentId: req.agentId,
        toolId: req.toolId,
        action: req.action,
        status: 'failed',
        connected: true,
        requiresApproval: false,
        approvalTimestamp: req.approvalTimestamp ?? null,
        executionTimestamp: record.executedAt,
        durationMs,
        summary: record.summary,
        result: record.summary,
        error: record.error,
        failureReason: record.error,
      });
    } catch {
      // Ignore audit persistence failure in degraded states
    }
    return { ok: false, record };
  }

  const maxRetries = Math.min(2, Math.max(0, req.maxRetries ?? 1));
  const timeoutMs = Math.min(30_000, Math.max(500, req.timeoutMs ?? 12_000));
  let retriesAttempted = 0;
  let lastOutcome: Awaited<ReturnType<RegisteredToolDefinition['execute']>> | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await runWithTimeout(
        def.execute(req),
        timeoutMs,
        `${req.toolId}.${req.action}`
      );
      lastOutcome = res;
      if (res.ok || !res.recoverable || res.requiresApproval || res.status === 'disconnected') {
        break;
      }
      if (attempt < maxRetries) {
        retriesAttempted += 1;
        await new Promise((r) => setTimeout(r, 80 * (attempt + 1)));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isRecoverable =
        Boolean((err as { recoverable?: boolean })?.recoverable) ||
        /timeout|ETIMEDOUT|ECONNRESET|503|429/i.test(msg);
      lastOutcome = {
        ok: false,
        status: 'failed',
        connected: def.inspectStatus(req.workspaceId).connected,
        summary: `${req.toolId}.${req.action} threw error: ${msg}`,
        error: msg,
        recoverable: isRecoverable,
      };
      if (!isRecoverable || attempt >= maxRetries) {
        break;
      }
      retriesAttempted += 1;
      await new Promise((r) => setTimeout(r, 80 * (attempt + 1)));
    }
  }

  const finalOutcome = lastOutcome ?? {
    ok: false,
    status: 'failed' as const,
    connected: false,
    summary: 'Tool execution produced no result.',
    error: 'EMPTY_TOOL_OUTCOME',
  };

  const durationMs = Math.max(1, Date.now() - started);
  const record: ToolExecutionRecord = {
    toolId: req.toolId,
    action: req.action,
    status: finalOutcome.status,
    connected: finalOutcome.connected,
    requiresApproval: Boolean(finalOutcome.requiresApproval),
    ...(finalOutcome.approvalReason ? { approvalReason: finalOutcome.approvalReason } : {}),
    durationMs,
    retriesAttempted,
    summary: finalOutcome.summary,
    ...(finalOutcome.data ? { data: finalOutcome.data } : {}),
    ...(finalOutcome.error ? { error: finalOutcome.error } : {}),
    executedAt: new Date().toISOString(),
  };

  try {
    insertToolAuditLog({
      workspaceId: req.workspaceId,
      runId: req.runId,
      taskPlanId: req.taskPlanId,
      taskId: req.taskId ?? req.taskPlanId,
      agentId: req.agentId,
      toolId: req.toolId,
      action: req.action,
      status: record.status,
      connected: record.connected,
      requiresApproval: record.requiresApproval,
      approvalTimestamp: req.approvalTimestamp ?? null,
      executionTimestamp: record.executedAt,
      durationMs,
      summary: record.summary,
      result: record.summary,
      error: record.error ?? null,
      failureReason: record.error ?? null,
    });
  } catch {
    // Preserve response even if audit log insert fails
  }

  return { ok: finalOutcome.ok, record };
}
