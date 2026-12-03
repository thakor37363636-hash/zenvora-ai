import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { cert, getApps, initializeApp, type App, type ServiceAccount } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { LanguageCode } from '../shared/types.ts';

export interface DecodedFirebaseToken {
  uid: string;
  email?: string | null;
  email_verified?: boolean;
}

export type VerifyIdTokenFn = (idToken: string) => Promise<DecodedFirebaseToken>;

export interface WorkspaceAuthContext {
  mode: 'firebase' | 'guest';
  workspaceId: string;
  uid: string | null;
  email: string | null;
  emailVerified: boolean;
  projectId: string;
}

function readConfiguredProjectId(): string {
  const envProjectId = process.env.FIREBASE_PROJECT_ID?.trim();
  if (envProjectId) return envProjectId;

  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
      if (raw.projectId && raw.projectId !== 'remixed-project-id') {
        return raw.projectId;
      }
    }
  } catch {
    // Fall back safely if config file is missing or unreadable
  }
  return '';
}

let cachedAdminApp: App | null = null;

export function getFirebaseAdminApp(): { app: App | null; projectId: string } {
  const projectId = readConfiguredProjectId();
  if (cachedAdminApp) {
    return { app: cachedAdminApp, projectId };
  }

  const existing = getApps();
  if (existing.length > 0) {
    cachedAdminApp = existing[0];
    return { app: cachedAdminApp, projectId };
  }

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (serviceAccountJson) {
    const parsed = JSON.parse(serviceAccountJson) as ServiceAccount;
    cachedAdminApp = initializeApp({
      credential: cert(parsed),
      projectId: parsed.projectId || projectId || undefined,
    });
    return {
      app: cachedAdminApp,
      projectId: parsed.projectId || projectId,
    };
  }

  if (!projectId) {
    return { app: null, projectId: '' };
  }

  cachedAdminApp = initializeApp({ projectId });
  return { app: cachedAdminApp, projectId };
}

export function createDefaultFirebaseTokenVerifier(): {
  verifyIdToken: VerifyIdTokenFn;
  projectId: string;
  configured: boolean;
} {
  const { app, projectId } = getFirebaseAdminApp();
  if (!app) {
    return {
      projectId: '',
      configured: false,
      verifyIdToken: async () => {
        throw Object.assign(
          new Error('Firebase Admin token verification is not configured on this server.'),
          { code: 'auth/admin-not-configured' }
        );
      },
    };
  }

  const adminAuth = getAuth(app);
  return {
    projectId,
    configured: true,
    verifyIdToken: async (idToken: string) => {
      const decoded = await adminAuth.verifyIdToken(idToken);
      return {
        uid: decoded.uid,
        email: decoded.email ?? null,
        email_verified: Boolean(decoded.email_verified),
      };
    },
  };
}

export function isGuestWorkspaceId(workspaceId: string): boolean {
  return workspaceId === 'default' || /^ws_[a-zA-Z0-9_-]{4,64}$/.test(workspaceId);
}

function resolveRequestLanguage(req: Request): LanguageCode {
  const candidate = req.body?.language ?? req.header('x-language') ?? req.query?.language;
  if (candidate === 'hi' || candidate === 'gu' || candidate === 'en') {
    return candidate;
  }
  return 'en';
}

function getAuthErrorMessage(
  code:
    | 'INVALID_AUTH_HEADER'
    | 'FIREBASE_TOKEN_EXPIRED'
    | 'FIREBASE_TOKEN_REVOKED'
    | 'INVALID_FIREBASE_TOKEN'
    | 'AUTH_REQUIRED',
  language: LanguageCode
): string {
  if (language === 'hi') {
    switch (code) {
      case 'FIREBASE_TOKEN_EXPIRED':
        return 'आपका Firebase सत्र समाप्त हो गया है। कृपया पुनः साइन इन करें या पृष्ठ रीफ़्रेश करें।';
      case 'FIREBASE_TOKEN_REVOKED':
        return 'आपका Firebase प्रमाणीकरण टोकन रद्द कर दिया गया है। कृपया पुनः साइन इन करें।';
      case 'AUTH_REQUIRED':
        return 'इस प्रमाणित कार्यक्षेत्र तक पहुँचने के लिए वैध Firebase ID टोकन आवश्यक है।';
      case 'INVALID_AUTH_HEADER':
      case 'INVALID_FIREBASE_TOKEN':
      default:
        return 'अमान्य Firebase प्रमाणीकरण टोकन। कृपया पुनः साइन इन करें।';
    }
  }
  if (language === 'gu') {
    switch (code) {
      case 'FIREBASE_TOKEN_EXPIRED':
        return 'તમારું Firebase સત્ર સમાપ્ત થઈ ગયું છે. કૃપા કરીને ફરી સાઇન ઇન કરો.';
      case 'FIREBASE_TOKEN_REVOKED':
        return 'તમારું Firebase પ્રમાણીકરણ ટોકન રદ કરવામાં આવ્યું છે. કૃપા કરીને ફરી સાઇન ઇન કરો.';
      case 'AUTH_REQUIRED':
        return 'આ પ્રમાણિત વર્કસ્પેસ માટે માન્ય Firebase ID ટોકન જરૂરી છે.';
      case 'INVALID_AUTH_HEADER':
      case 'INVALID_FIREBASE_TOKEN':
      default:
        return 'અમાન્ય Firebase પ્રમાણીકરણ ટોકન. કૃપા કરીને ફરી સાઇન ઇન કરો.';
    }
  }
  switch (code) {
    case 'FIREBASE_TOKEN_EXPIRED':
      return 'Firebase ID token has expired. Please refresh your session or sign in again.';
    case 'FIREBASE_TOKEN_REVOKED':
      return 'Firebase ID token has been revoked. Please sign in again.';
    case 'AUTH_REQUIRED':
      return 'A verified Firebase Authentication ID token is required to access this user workspace.';
    case 'INVALID_AUTH_HEADER':
      return 'Invalid Authorization header format. Expected "Authorization: Bearer <idToken>".';
    case 'INVALID_FIREBASE_TOKEN':
    default:
      return 'Invalid Firebase Authentication ID token. Access denied.';
  }
}

export function createWorkspaceAuthMiddleware(deps: {
  verifyIdToken: VerifyIdTokenFn;
  projectId: string;
  isVerifiedWorkspace: (workspaceId: string) => boolean;
  markVerifiedWorkspace: (workspaceId: string) => void;
}) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const language = resolveRequestLanguage(req);
    const authHeader = req.header('authorization');

    if (authHeader !== undefined) {
      const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
      const token = match?.[1]?.trim();
      if (!token) {
        res.status(401).json({
          ok: false,
          code: 'INVALID_AUTH_HEADER',
          error: getAuthErrorMessage('INVALID_AUTH_HEADER', language),
        });
        return;
      }

      try {
        const decoded = await deps.verifyIdToken(token);
        const uid = typeof decoded.uid === 'string' ? decoded.uid.trim() : '';
        if (!uid || !/^[a-zA-Z0-9_:-]{1,128}$/.test(uid)) {
          res.status(401).json({
            ok: false,
            code: 'INVALID_FIREBASE_TOKEN',
            error: getAuthErrorMessage('INVALID_FIREBASE_TOKEN', language),
          });
          return;
        }

        deps.markVerifiedWorkspace(uid);
        res.locals.authContext = {
          mode: 'firebase',
          workspaceId: uid,
          uid,
          email: decoded.email ?? null,
          emailVerified: Boolean(decoded.email_verified),
          projectId: deps.projectId,
        } satisfies WorkspaceAuthContext;
        next();
        return;
      } catch (err) {
        const errCode =
          err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
        const errMsg = err instanceof Error ? err.message : String(err);

        const mappedCode =
          errCode === 'auth/id-token-expired' || /\bexpired\b/i.test(errMsg)
            ? 'FIREBASE_TOKEN_EXPIRED'
            : errCode === 'auth/id-token-revoked' || /\brevoked\b/i.test(errMsg)
            ? 'FIREBASE_TOKEN_REVOKED'
            : 'INVALID_FIREBASE_TOKEN';

        res.status(401).json({
          ok: false,
          code: mappedCode,
          error: getAuthErrorMessage(mappedCode, language),
          rawError: errMsg,
        });
        return;
      }
    }

    // Guest mode: strictly isolated to local guest workspace IDs (ws_*) or 'default',
    // and never permitted for any workspace claimed by Firebase Authentication.
    const rawHeader = req.header('x-workspace-id')?.trim();
    if (!rawHeader) {
      res.locals.authContext = {
        mode: 'guest',
        workspaceId: 'default',
        uid: null,
        email: null,
        emailVerified: false,
        projectId: deps.projectId,
      } satisfies WorkspaceAuthContext;
      next();
      return;
    }

    const sanitized = rawHeader.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
    if (!sanitized || !isGuestWorkspaceId(sanitized) || deps.isVerifiedWorkspace(sanitized)) {
      res.status(401).json({
        ok: false,
        code: 'AUTH_REQUIRED',
        error: getAuthErrorMessage('AUTH_REQUIRED', language),
      });
      return;
    }

    res.locals.authContext = {
      mode: 'guest',
      workspaceId: sanitized,
      uid: null,
      email: null,
      emailVerified: false,
      projectId: deps.projectId,
    } satisfies WorkspaceAuthContext;
    next();
  };
}

export function getRequestAuthContext(res: Response): WorkspaceAuthContext {
  const ctx = res.locals.authContext as WorkspaceAuthContext | undefined;
  if (ctx) return ctx;
  return {
    mode: 'guest',
    workspaceId: 'default',
    uid: null,
    email: null,
    emailVerified: false,
    projectId: readConfiguredProjectId(),
  };
}
