import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { BrowserSessionManager, executeBrowserMission, detectAccessBarrier, findChromiumExecutable, parseBrowserPromptToSteps, redactSecrets, sharedBrowserSessionManager, validateBrowserUrl, classifyConsequentialAction, type BrowserDriver, type DriverPageState } from '../src/server/browserAgent.ts';

async function runTests() {
  // 1. SSRF, scheme, private IP, metadata, credentials, domain allowlist/blocklist
  const blockedUrls = [
    'http://127.0.0.1:3000/api/health',
    'http://localhost:3000',
    'http://169.254.169.254/latest/meta-data',
    'http://10.0.0.5/internal',
    'http://172.16.1.10/admin',
    'http://192.168.1.1/router',
    'http://[::1]:3000/',
    'file:///etc/passwd',
    'https://user:pass@example.com/login',
    'javascript:alert(1)',
  ];
  for (const url of blockedUrls) {
    const check = await validateBrowserUrl(url);
    assert.equal(check.ok, false, `Expected unsafe URL to be blocked: ${url}`);
  }

  const domainBlocked = await validateBrowserUrl('https://evil-tracker.example/path', {
    blockedDomains: ['evil-tracker.example'],
  });
  assert.equal(domainBlocked.ok, false);
  assert.equal(domainBlocked.securityType, 'domain_blocked');

  const outsideAllowlist = await validateBrowserUrl('https://other.org/page', {
    allowedDomains: ['example.com'],
  });
  assert.equal(outsideAllowlist.ok, false);
  assert.equal(outsideAllowlist.securityType, 'domain_blocked');

  // 2. Secret redaction checks
  const rawSensitive =
    'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc123def456 key=AIzaSyDummyKeyValue1234567890123456';
  const redacted = redactSecrets(rawSensitive);
  assert.ok(!redacted.includes('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'));
  assert.ok(!redacted.includes('AIzaSyDummyKeyValue1234567890123456'));
  assert.ok(redacted.includes('[REDACTED'));

  // 3. Consequential action approval classification
  assert.equal(classifyConsequentialAction({ type: 'submit', target: 'Order Form' }).requiresApproval, true);
  assert.equal(classifyConsequentialAction({ type: 'click', target: 'Purchase Now' }).requiresApproval, true);
  assert.equal(classifyConsequentialAction({ type: 'click', target: 'Delete Account' }).requiresApproval, true);
  assert.equal(classifyConsequentialAction({ type: 'fill', target: 'password', value: 'x' }).requiresApproval, true);
  assert.equal(classifyConsequentialAction({ type: 'open_url', target: 'https://example.com' }).requiresApproval, false);

  // 4. Barrier detection (CAPTCHA, login gate, paywall)
  const captchaBarrier = detectAccessBarrier({
    url: 'https://protected.example/check',
    title: 'Security Check',
    text: 'Please verify you are human to continue.',
    hasCaptcha: true,
    hasPasswordInput: false,
    hasPaywall: false,
  });
  assert.equal(captchaBarrier.blocked, true);
  assert.equal(captchaBarrier.barrierType, 'CAPTCHA / Human Verification');

  const loginBarrier = detectAccessBarrier({
    url: 'https://private.example/account',
    title: 'Sign in to continue',
    text: 'Sign in to continue. Enter your password to access dashboard.',
    hasCaptcha: false,
    hasPasswordInput: true,
    hasPaywall: false,
  });
  assert.equal(loginBarrier.blocked, true);
  assert.equal(loginBarrier.barrierType, 'Login Protection');

  const paywallBarrier = detectAccessBarrier({
    url: 'https://news.example/article',
    title: 'Premium Report',
    text: 'Subscribe to continue reading this article.',
    hasCaptcha: false,
    hasPasswordInput: false,
    hasPaywall: true,
  });
  assert.equal(paywallBarrier.blocked, true);
  assert.equal(paywallBarrier.barrierType, 'Paywall / Subscription Gate');

  // 5. Multilingual EN / HI / GU instruction parsing
  const guSteps = parseBrowserPromptToSteps(
    'https://example.com વેબસાઇટ ખોલો અને "Docs" પર ક્લિક કરો અને સ્ક્રોલ કરો',
    ['https://example.com']
  );
  assert.ok(guSteps.some((s) => s.type === 'open_url' && s.target === 'https://example.com'));
  assert.ok(guSteps.some((s) => s.type === 'click'));
  assert.ok(guSteps.some((s) => s.type === 'scroll'));

  const hiSteps = parseBrowserPromptToSteps(
    'https://example.com वेबसाइट खोलें और "Pricing" पर क्लिक करें और स्क्रीनशॉट लें',
    ['https://example.com']
  );
  assert.ok(hiSteps.some((s) => s.type === 'open_url'));
  assert.ok(hiSteps.some((s) => s.type === 'click'));
  assert.ok(hiSteps.some((s) => s.type === 'screenshot'));

  // 6. Mocked BrowserDriver execution (actions, approval pause, and approved resume)
  let mockSubmitted = false;
  let mockState: DriverPageState = {
    url: 'https://portal.example/start',
    title: 'Portal Start',
    text: 'Welcome to Portal Start. Token leak Bearer eyJtest1234567890 should be masked.',
    elements: [
      { tag: 'a', text: 'Next Details', href: 'https://portal.example/details', selectorHint: 'a' },
      { tag: 'button', text: 'Submit Inquiry', selectorHint: 'button' },
    ],
    hasPasswordInput: false,
    hasCaptcha: false,
    hasPaywall: false,
    httpStatus: 200,
  };

  const mockDriver: BrowserDriver = {
    openSession: async () => ({
      sessionId: 'mock_sess_1',
      workspaceId: 'ws_mock_browser',
      goto: async (url) => {
        mockState = {
          ...mockState,
          url,
          title: 'Portal Home',
          text: 'Portal Home visible text. Authorization: Bearer eyJmockSecretToken9876543210.',
        };
        return mockState;
      },
      click: async (target) => {
        mockState = { ...mockState, title: `Clicked ${target}` };
        return mockState;
      },
      followLink: async () => {
        mockState = {
          ...mockState,
          url: 'https://portal.example/details',
          title: 'Portal Details',
          text: 'Portal Details loaded successfully.',
        };
        return mockState;
      },
      scroll: async () => mockState,
      fill: async () => mockState,
      submit: async () => {
        mockSubmitted = true;
        mockState = {
          ...mockState,
          url: 'https://portal.example/submitted',
          title: 'Form Submitted',
          text: 'Inquiry submitted.',
        };
        return mockState;
      },
      extract: async () => mockState,
      screenshot: async () => ({
        dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        redactedFields: 1,
        url: mockState.url,
        title: mockState.title,
      }),
      close: async () => undefined,
    }),
  };

  const mockMissionPaused = await executeBrowserMission({
    workspaceId: 'ws_mock_browser',
    language: 'en',
    driver: mockDriver,
    captureScreenshot: true,
    actions: [
      { type: 'open_url', target: 'https://portal.example/start' },
      { type: 'follow_link', target: 'Next Details' },
      { type: 'scroll', target: 'down' },
      { type: 'submit', target: 'Submit Inquiry' },
    ],
  });

  assert.equal(mockMissionPaused.ok, false);
  assert.equal(mockMissionPaused.requiresApproval, true);
  assert.equal(mockMissionPaused.approvalAction?.actionType, 'submit');
  assert.equal(mockSubmitted, false);
  assert.ok(!mockMissionPaused.extractedText?.includes('eyJmockSecretToken9876543210'));

  const mockMissionApproved = await executeBrowserMission({
    workspaceId: 'ws_mock_browser',
    language: 'en',
    driver: mockDriver,
    captureScreenshot: true,
    approvedStepKeys: ['submit:Submit Inquiry'],
    actions: [
      { type: 'open_url', target: 'https://portal.example/start' },
      { type: 'follow_link', target: 'Next Details' },
      { type: 'submit', target: 'Submit Inquiry' },
    ],
  });
  assert.equal(mockMissionApproved.ok, true);
  assert.equal(mockSubmitted, true);
  assert.equal(mockMissionApproved.screenshots.length, 1);
  assert.ok(mockMissionApproved.sources.some((s) => s.url === 'https://portal.example/details'));

  // 7. Download block on .zip/.exe action target
  const downloadBlocked = await executeBrowserMission({
    workspaceId: 'ws_mock_dl',
    language: 'hi',
    driver: mockDriver,
    actions: [{ type: 'open_url', target: 'https://portal.example/installer.exe' }],
  });
  assert.equal(downloadBlocked.ok, false);
  assert.equal(downloadBlocked.blocked, true);
  assert.ok(downloadBlocked.securityEvents.some((e) => e.type === 'download_blocked'));

  // 8. REAL HEADLESS CHROMIUM TEST (Multi-page navigation, secret redaction, screenshot, download block, CAPTCHA block, session isolation)
  const chromiumPath = findChromiumExecutable();
  assert.ok(chromiumPath, 'Chromium executable must be present in container.');

  let secretTargetHit = false;
  const server = http.createServer((req, res) => {
    const reqUrl = req.url || '/';
    if (reqUrl === '/page1') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
        <html>
          <head><title>Test Page One</title></head>
          <body>
            <h1>Welcome to Page One</h1>
            <p>Token test: Bearer abcdef1234567890SecretJwtPayloadValue</p>
            <form>
              <label for="pw">Password</label>
              <input id="pw" type="password" value="SuperSecretPass123" />
            </form>
            <a href="/page2">Go to Page Two</a>
            <a href="/archive.zip" download>Download Archive</a>
            <button id="popup-btn" onclick="window.open('/page2', '_blank')">Open Popup</button>
          </body>
        </html>`);
      return;
    }
    if (reqUrl === '/page2') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
        <html>
          <head><title>Test Page Two</title></head>
          <body>
            <main>
              <h1>Second Real Chromium Page</h1>
              <p>Navigation between /page1 and /page2 succeeded cleanly in real headless Chromium.</p>
            </main>
          </body>
        </html>`);
      return;
    }
    if (reqUrl === '/captcha-page') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
        <html>
          <head><title>Human Check</title></head>
          <body>
            <div class="g-recaptcha"></div>
            <p>Please complete verification: Verify you are human</p>
          </body>
        </html>`);
      return;
    }
    if (reqUrl === '/archive.zip') {
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="archive.zip"',
      });
      res.end(Buffer.from('PK\x03\x04dummy'));
      return;
    }
    if (reqUrl === '/redir-to-blocked-host') {
      const addr = server.address() as AddressInfo;
      res.writeHead(302, { Location: `http://localhost:${addr.port}/secret-target` });
      res.end();
      return;
    }
    if (reqUrl === '/redir-2hop') {
      res.writeHead(302, { Location: '/redir-to-blocked-host' });
      res.end();
      return;
    }
    if (reqUrl === '/redir-to-metadata') {
      res.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data' });
      res.end();
      return;
    }
    if (reqUrl === '/secret-target') {
      secretTargetHit = true;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><head><title>Secret Target</title></head><body>SECRET_REACHED</body></html>');
      return;
    }
    if (reqUrl === '/set-cookie') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Set-Cookie': 'vishwa_secret_cookie=alpha_secret_token; Path=/',
      });
      res.end(`<!doctype html>
        <html>
          <head><title>Cookie Setter</title></head>
          <body>
            <script>
              document.cookie = 'vishwa_doc_cookie=alpha_doc_token; path=/';
              localStorage.setItem('vishwa_local_secret', 'alpha_local_value');
            </script>
            <p id="cookie-status">Cookie and localStorage set</p>
          </body>
        </html>`);
      return;
    }
    if (reqUrl === '/check-cookie') {
      const seenHeaderCookie = req.headers.cookie || '';
      const hasHttpCk = seenHeaderCookie.includes('vishwa_secret_cookie=alpha_secret_token');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
        <html>
          <head><title>Cookie Inspector</title></head>
          <body>
            <pre id="server-cookie">SERVER_STATE=${hasHttpCk ? 'HAS_HTTP_CK' : 'NO_HTTP_CK'}</pre>
            <pre id="client-storage"></pre>
            <script>
              const hasDocCk = document.cookie.includes('vishwa_doc_cookie=alpha_doc_token');
              document.getElementById('client-storage').textContent =
                'CLIENT_STATE=' + (hasDocCk ? 'HAS_DOC_CK' : 'NO_DOC_CK') +
                '|LOCAL=' + (localStorage.getItem('vishwa_local_secret') || 'EMPTY');
            </script>
          </body>
        </html>`);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as AddressInfo).port;
  const origin = `http://127.0.0.1:${port}`;

  try {
    // 8a. Real Chromium navigates /page1 -> screenshots & redacts password/token -> clicks "Go to Page Two" -> extracts /page2
    const wsAlpha = `uid_real_alpha_${Date.now()}`;
    const realReport = await executeBrowserMission({
      workspaceId: wsAlpha,
      language: 'en',
      allowLoopbackForTest: true,
      captureScreenshot: true,
      actions: [
        { type: 'open_url', target: `${origin}/page1` },
        { type: 'screenshot', target: 'viewport' },
        { type: 'follow_link', target: 'Go to Page Two' },
        { type: 'extract', target: 'visible_page' },
      ],
    });

    assert.equal(realReport.ok, true, `Real browser failed: ${realReport.failureReason}`);
    assert.ok(realReport.currentUrl?.endsWith('/page2'));
    assert.equal(realReport.pageTitle, 'Test Page Two');
    assert.ok(realReport.extractedText?.includes('Second Real Chromium Page'));
    assert.ok(realReport.screenshots.length >= 1);
    assert.ok(realReport.screenshots[0].dataUrl.startsWith('data:image/jpeg;base64,'));
    assert.equal(realReport.screenshots[0].redactedFields, 1);
    assert.ok(realReport.securityEvents.some((ev) => ev.type === 'secret_redacted'));
    assert.ok(realReport.sources.some((s) => s.url.endsWith('/page1') && s.fetchStatus === 'fetched'));
    assert.ok(realReport.sources.some((s) => s.url.endsWith('/page2') && s.fetchStatus === 'fetched'));

    // 8b. Cross-workspace session isolation check on real active session
    const wsBeta = `ws_real_beta_${Date.now()}`;
    await assert.rejects(
      () =>
        executeBrowserMission({
          workspaceId: wsBeta,
          sessionId: realReport.session.sessionId,
          allowLoopbackForTest: true,
          actions: [{ type: 'open_url', target: `${origin}/page1` }],
        }),
      (err: unknown) =>
        err instanceof Error && (err as Error & { code?: string }).code === 'BROWSER_SESSION_FORBIDDEN'
    );

    // 8c. Real Chromium stops honestly when hitting a CAPTCHA page
    const realCaptcha = await executeBrowserMission({
      workspaceId: wsAlpha,
      language: 'gu',
      allowLoopbackForTest: true,
      actions: [{ type: 'open_url', target: `${origin}/captcha-page` }],
    });
    assert.equal(realCaptcha.ok, false);
    assert.equal(realCaptcha.blocked, true);
    assert.ok(realCaptcha.securityEvents.some((ev) => ev.type === 'protection_detected'));

    // 8d. Real Chromium blocks clicking download binary link
    const realDownloadAttempt = await executeBrowserMission({
      workspaceId: wsAlpha,
      language: 'en',
      allowLoopbackForTest: true,
      actions: [
        { type: 'open_url', target: `${origin}/page1` },
        { type: 'follow_link', target: 'Download Archive' },
      ],
    });
    assert.equal(realDownloadAttempt.ok, false);
    assert.ok(realDownloadAttempt.securityEvents.some((ev) => ev.type === 'download_blocked'));

    // 9. Policy change during an active session (real Chromium context refresh)
    const wsPolicy = `uid_policy_${Date.now()}`;
    const localOrigin = `http://localhost:${port}`;

    const polRun1 = await executeBrowserMission({
      workspaceId: wsPolicy,
      language: 'en',
      allowedDomains: ['localhost'],
      allowLoopbackForTest: true,
      actions: [{ type: 'open_url', target: `${localOrigin}/page1` }],
    });
    assert.equal(polRun1.ok, true);
    const sessionId1 = polRun1.session.sessionId;

    // Identical effective policy (case normalization only) should reuse the active session
    const polRun2 = await executeBrowserMission({
      workspaceId: wsPolicy,
      language: 'en',
      allowedDomains: ['LOCALHOST'],
      allowLoopbackForTest: true,
      actions: [{ type: 'open_url', target: `${localOrigin}/page2` }],
    });
    assert.equal(polRun2.ok, true);
    assert.equal(polRun2.session.sessionId, sessionId1);

    // Changing policy during active workspace session must destroy old context & open fresh session
    const polRun3Blocked = await executeBrowserMission({
      workspaceId: wsPolicy,
      language: 'en',
      allowedDomains: ['127.0.0.1'],
      blockedDomains: ['localhost'],
      allowLoopbackForTest: true,
      actions: [{ type: 'open_url', target: `${localOrigin}/page1` }],
    });
    assert.equal(polRun3Blocked.ok, false);
    assert.equal(polRun3Blocked.blocked, true);
    assert.notEqual(polRun3Blocked.session.sessionId, sessionId1);
    assert.deepEqual(polRun3Blocked.session.allowedDomains, ['127.0.0.1']);
    assert.deepEqual(polRun3Blocked.session.blockedDomains, ['localhost']);
    assert.ok(polRun3Blocked.securityEvents.some((ev) => ev.type === 'domain_blocked'));

    // Same refreshed policy permits allowed 127.0.0.1 target
    const polRun4Allowed = await executeBrowserMission({
      workspaceId: wsPolicy,
      language: 'en',
      allowedDomains: ['127.0.0.1'],
      blockedDomains: ['localhost'],
      allowLoopbackForTest: true,
      actions: [{ type: 'open_url', target: `${origin}/page1` }],
    });
    assert.equal(polRun4Allowed.ok, true);
    assert.equal(polRun4Allowed.session.sessionId, polRun3Blocked.session.sessionId);

    // 10. Redirects to blocked domain, 2-hop redirect chain, and metadata IP (real Chromium)
    secretTargetHit = false;
    const redir1 = await executeBrowserMission({
      workspaceId: wsPolicy,
      language: 'en',
      allowedDomains: ['127.0.0.1'],
      blockedDomains: ['localhost'],
      allowLoopbackForTest: true,
      actions: [{ type: 'open_url', target: `${origin}/redir-to-blocked-host` }],
    });
    assert.equal(redir1.ok, false);
    assert.ok(redir1.securityEvents.some((ev) => ev.type === 'domain_blocked'));
    assert.equal(secretTargetHit, false, '1-hop redirect must not reach blocked target server');

    const redir2 = await executeBrowserMission({
      workspaceId: wsPolicy,
      language: 'en',
      allowedDomains: ['127.0.0.1'],
      blockedDomains: ['localhost'],
      allowLoopbackForTest: true,
      actions: [{ type: 'open_url', target: `${origin}/redir-2hop` }],
    });
    assert.equal(redir2.ok, false);
    assert.ok(redir2.securityEvents.some((ev) => ev.type === 'domain_blocked'));
    assert.equal(secretTargetHit, false, '2-hop redirect must not reach blocked target server');

    const redirMeta = await executeBrowserMission({
      workspaceId: wsPolicy,
      language: 'en',
      allowedDomains: ['127.0.0.1'],
      blockedDomains: ['localhost'],
      allowLoopbackForTest: true,
      actions: [{ type: 'open_url', target: `${origin}/redir-to-metadata` }],
    });
    assert.equal(redirMeta.ok, false);
    assert.ok(
      redirMeta.securityEvents.some((ev) => ev.type === 'ssrf_blocked' || ev.type === 'domain_blocked')
    );

    // 11. Popup / new-tab blocking guard (real Chromium)
    const popupTest = await executeBrowserMission({
      workspaceId: wsPolicy,
      language: 'en',
      allowedDomains: ['127.0.0.1'],
      blockedDomains: ['localhost'],
      allowLoopbackForTest: true,
      actions: [
        { type: 'open_url', target: `${origin}/page1` },
        { type: 'click', target: '#popup-btn' },
      ],
    });
    assert.equal(
      popupTest.ok,
      true,
      `popupTest failed: ${popupTest.failureReason} | actions=${JSON.stringify(popupTest.actions)}`
    );
    assert.ok(
      popupTest.securityEvents.some(
        (ev) => ev.type === 'domain_blocked' && /popup\/new tab/i.test(ev.detail)
      )
    );

    // 12. Cookie and storage isolation across authenticated Firebase UID and guest workspace
    const wsIsoA = `uid_iso_a_${Date.now()}`;
    const wsIsoB = `ws_iso_b_${Date.now()}`;

    const setIso = await executeBrowserMission({
      workspaceId: wsIsoA,
      allowLoopbackForTest: true,
      actions: [{ type: 'open_url', target: `${origin}/set-cookie` }],
    });
    assert.equal(setIso.ok, true);

    const checkIsoA = await executeBrowserMission({
      workspaceId: wsIsoA,
      allowLoopbackForTest: true,
      actions: [{ type: 'open_url', target: `${origin}/check-cookie` }],
    });
    assert.equal(checkIsoA.ok, true);
    assert.ok(
      checkIsoA.extractedText?.includes('HAS_DOC_CK') ||
        checkIsoA.extractedText?.includes('HAS_HTTP_CK'),
      `Expected wsIsoA to retain cookie, got: ${checkIsoA.extractedText}`
    );
    assert.ok(
      checkIsoA.extractedText?.includes('LOCAL=alpha_local_value'),
      `Expected wsIsoA to retain localStorage, got: ${checkIsoA.extractedText}`
    );

    const checkIsoB = await executeBrowserMission({
      workspaceId: wsIsoB,
      allowLoopbackForTest: true,
      actions: [{ type: 'open_url', target: `${origin}/check-cookie` }],
    });
    assert.equal(checkIsoB.ok, true);
    assert.ok(checkIsoB.extractedText?.includes('NO_HTTP_CK'));
    assert.ok(checkIsoB.extractedText?.includes('NO_DOC_CK'));
    assert.ok(checkIsoB.extractedText?.includes('LOCAL=EMPTY'));

    // 13. Idle TTL cleanup & failure handling in BrowserSessionManager
    const tempManager = new BrowserSessionManager({ idleTtlMs: 250, cleanupIntervalMs: 0 });
    try {
      const wsTtl = `uid_ttl_${Date.now()}`;
      const acquired = await tempManager.acquireSession({
        workspaceId: wsTtl,
        allowedDomains: ['127.0.0.1'],
        allowLoopbackForTest: true,
      });
      assert.equal(acquired.reused, false);
      assert.ok(tempManager.getSessionInfo(wsTtl)?.active);

      await new Promise((r) => setTimeout(r, 320));
      const prunedCount = await tempManager.pruneExpiredSessions();
      assert.equal(prunedCount, 1);
      assert.equal(tempManager.getSessionInfo(wsTtl), null);
      assert.equal(acquired.managed.info.active, false);
      assert.ok(Boolean(acquired.managed.info.closedAt));
      assert.equal(acquired.managed.handle.isAlive?.(), false);
    } finally {
      await tempManager.closeAll();
    }

    // Invalid selector failure reports structured failed status without corrupting subsequent runs
    const failClick = await executeBrowserMission({
      workspaceId: wsPolicy,
      allowLoopbackForTest: true,
      allowedDomains: ['127.0.0.1'],
      actions: [
        { type: 'open_url', target: `${origin}/page1` },
        { type: 'click', target: '#nonexistent-selector-404' },
      ],
    });
    assert.equal(failClick.ok, false);
    assert.equal(failClick.actions[1]?.status, 'failed');

    const recoverClick = await executeBrowserMission({
      workspaceId: wsPolicy,
      allowLoopbackForTest: true,
      allowedDomains: ['127.0.0.1'],
      actions: [{ type: 'open_url', target: `${origin}/page2` }],
    });
    assert.equal(recoverClick.ok, true);

    // 14. Real Public HTTPS Browser Verification (https://example.com -> "Learn more" -> iana.org)
    const wsPublic = `uid_public_live_${Date.now()}`;
    const publicRestricted = await executeBrowserMission({
      workspaceId: wsPublic,
      language: 'en',
      allowedDomains: ['example.com'],
      actions: [
        { type: 'open_url', target: 'https://example.com' },
        { type: 'follow_link', target: 'Learn more' },
      ],
    });
    assert.equal(publicRestricted.ok, false);
    assert.equal(publicRestricted.blocked, true);
    assert.ok(publicRestricted.securityEvents.some((ev) => ev.type === 'domain_blocked'));
    assert.ok(publicRestricted.sources.some((s) => s.domain.includes('example.com')));

    const publicAllowed = await executeBrowserMission({
      workspaceId: wsPublic,
      language: 'en',
      allowedDomains: ['example.com', 'iana.org'],
      captureScreenshot: true,
      actions: [
        { type: 'open_url', target: 'https://example.com' },
        { type: 'extract', target: 'visible_page' },
        { type: 'follow_link', target: 'Learn more' },
        { type: 'extract', target: 'visible_page' },
      ],
    });
    assert.equal(publicAllowed.ok, true, `Live HTTPS browser failed: ${publicAllowed.failureReason}`);
    assert.notEqual(publicAllowed.session.sessionId, publicRestricted.session.sessionId);
    assert.ok(publicAllowed.currentUrl?.includes('iana.org'));
    assert.ok((publicAllowed.extractedText?.length ?? 0) > 50);
    assert.ok(publicAllowed.sources.some((s) => s.domain.includes('example.com') && s.fetchStatus === 'fetched'));
    assert.ok(publicAllowed.sources.some((s) => s.domain.includes('iana.org') && s.fetchStatus === 'fetched'));
    assert.ok(publicAllowed.screenshots.length >= 1);

    console.log(
      'CHROME_LIVE_VERIFIED:',
      JSON.stringify({
        restrictedSessionId: publicRestricted.session.sessionId,
        refreshedSessionId: publicAllowed.session.sessionId,
        finalUrl: publicAllowed.currentUrl,
        pageTitle: publicAllowed.pageTitle,
        extractedLength: publicAllowed.extractedText?.length ?? 0,
        sourcesVisited: publicAllowed.sources.map((s) => s.url),
        screenshotsCaptured: publicAllowed.screenshots.length,
      })
    );

    console.log('ALL_BROWSER_AGENT_TESTS_PASSED');
  } finally {
    await sharedBrowserSessionManager.closeAll();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runTests().catch((err) => {
  console.error('BROWSER_AGENT_TESTS_FAILED:', err);
  process.exit(1);
});
