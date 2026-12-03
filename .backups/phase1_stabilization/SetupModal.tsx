import { CheckCircle2, Cloud, Database, LogOut, RefreshCw, Shield, X, XCircle } from 'lucide-react';
import type { TranslationBundle } from '../i18n/translations.ts';
import type { GeminiTestResult, SystemHealth } from '../shared/types.ts';

interface SetupModalProps {
  open: boolean;
  onClose: () => void;
  t: TranslationBundle;
  health: SystemHealth | null;
  geminiTest: GeminiTestResult | null;
  testingGemini: boolean;
  onTestGemini: () => void;
  userEmail: string | null;
  firestoreConnected: boolean | null;
  onSignInGoogle: () => void;
  onSignOut: () => void;
}

export function SetupModal({
  open,
  onClose,
  t,
  health,
  geminiTest,
  testingGemini,
  onTestGemini,
  userEmail,
  firestoreConnected,
  onSignInGoogle,
  onSignOut,
}: SetupModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vishwa-setup-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-slate-800 bg-[#0A1312] p-6 shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div>
            <h2 id="vishwa-setup-title" className="text-lg font-semibold text-white">
              {t.setupModal.title}
            </h2>
            <p className="mt-1 text-xs text-slate-400">{t.setupModal.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.setupModal.close}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-6">
          {/* Cloud Sync */}
          <section className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Cloud className="h-4 w-4 text-violet-400" />
              <span>{t.setupModal.cloudSyncSection}</span>
            </h3>
            <div className="rounded-xl border border-slate-800 bg-[#060B0A] p-4 text-xs text-slate-300">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <p className="font-medium text-white">
                    {userEmail ? `Signed in as ${userEmail}` : t.connectivity.cloudSyncGuest}
                  </p>
                  <p className="text-slate-400">
                    Firestore Status:{' '}
                    {firestoreConnected === false ? 'Offline / Check Rules' : 'Connected'}
                  </p>
                </div>
                {userEmail ? (
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>{t.connectivity.signOut}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onSignInGoogle}
                    className="min-h-[44px] rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 transition-colors"
                  >
                    {t.connectivity.signInGoogle}
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Diagnostics */}
          <section className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Database className="h-4 w-4 text-emerald-400" />
              <span>{t.setupModal.diagnosticsSection}</span>
            </h3>
            <div className="rounded-xl border border-slate-800 bg-[#060B0A] p-4 text-xs space-y-3">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <p className="text-slate-400">Backend</p>
                  <p className="mt-0.5 font-medium text-emerald-300">
                    {health?.ok ? 'Online' : 'Checking…'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Local Engine</p>
                  <p className="mt-0.5 font-medium text-white">SQLite WAL</p>
                </div>
                <div>
                  <p className="text-slate-400">Gemini Model</p>
                  <p className="mt-0.5 font-medium text-blue-300">
                    {health?.gemini.model || 'gemini-4-hydrogen'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Server Key</p>
                  <p className="mt-0.5 font-medium text-white">
                    {health?.gemini.configured ? 'Configured' : 'Missing'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
                <button
                  type="button"
                  onClick={onTestGemini}
                  disabled={testingGemini}
                  aria-busy={testingGemini}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60 transition-colors"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${testingGemini ? 'animate-spin' : ''}`} />
                  <span>{testingGemini ? t.connectivity.testing : t.connectivity.testButton}</span>
                </button>

                {geminiTest && (
                  <div className="inline-flex items-center gap-2 text-xs">
                    {geminiTest.ok ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        <span className="text-emerald-300 tabular-nums">
                          OK ({geminiTest.latencyMs} ms)
                        </span>
                      </>
                    ) : (
                      <div className="flex flex-col items-end gap-0.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <XCircle
                            className={`h-4 w-4 shrink-0 ${
                              geminiTest.code === 'CONCURRENT_REQUEST_IN_PROGRESS'
                                ? 'text-amber-400'
                                : 'text-rose-400'
                            }`}
                          />
                          <span
                            className={
                              geminiTest.code === 'CONCURRENT_REQUEST_IN_PROGRESS'
                                ? 'text-amber-300'
                                : 'text-rose-300'
                            }
                          >
                            {geminiTest.error}
                          </span>
                        </div>
                        {geminiTest.rawError && geminiTest.rawError !== geminiTest.error && (
                          <span className="font-mono text-[10px] text-rose-300/80 break-all max-w-sm">
                            {geminiTest.rawError}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Setup & Deployment Guide */}
          <section className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Shield className="h-4 w-4 text-blue-400" />
              <span>{t.setupModal.deploymentSection}</span>
            </h3>
            <div className="rounded-xl border border-slate-800 bg-[#060B0A] p-4 text-xs leading-relaxed text-slate-300 space-y-2.5">
              <p>
                <strong className="text-white">1. Server-Side Secrets:</strong> Configure{' '}
                <code className="text-emerald-300">GEMINI_API_KEY</code> in AI Studio{' '}
                <strong className="text-white">Settings &gt; Secrets</strong> or your deployment
                environment. Never expose keys in <code className="text-emerald-300">src/</code>{' '}
                client files.
              </p>
              <p>
                <strong className="text-white">2. Local Development:</strong> Run{' '}
                <code className="text-blue-300">npm install</code> then{' '}
                <code className="text-blue-300">npm run dev</code> (starts Express + Vite on port
                3000 with SQLite persistence in <code className="text-emerald-300">data/vishwa.db</code>).
              </p>
              <p>
                <strong className="text-white">3. Production Build &amp; Deploy:</strong> Build
                the client bundle with <code className="text-blue-300">npm run build</code> and
                serve full-stack with <code className="text-blue-300">NODE_ENV=production npm start</code>{' '}
                (<code className="text-emerald-300">node server.ts</code>).
              </p>
              <p>
                <strong className="text-white">4. Cloud Sync (Firebase):</strong> Firestore rules are
                deployed via <code className="text-violet-300">firestore.rules</code>. Sign in with
                Google above to sync conversations, plans, and memories across Android and desktop
                browsers.
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
