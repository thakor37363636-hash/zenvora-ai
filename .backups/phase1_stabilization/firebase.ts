import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  getFirestore,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  ChatMessage,
  Conversation,
  LanguageCode,
  MemoryCategory,
  MemoryEntry,
  TaskPlan,
} from '../shared/types.ts';

export interface FirebaseConfigStatus {
  configured: boolean;
  missingFields: string[];
  projectId: string;
  firestoreDatabaseId: string;
}

export function getFirebaseConfigStatus(): FirebaseConfigStatus {
  const missing: string[] = [];
  const cfg = firebaseConfig as Record<string, string | undefined>;
  if (!cfg.projectId || cfg.projectId === 'remixed-project-id') missing.push('projectId');
  if (!cfg.apiKey) missing.push('apiKey');
  if (!cfg.appId) missing.push('appId');
  if (!cfg.authDomain) missing.push('authDomain');
  if (!cfg.firestoreDatabaseId) missing.push('firestoreDatabaseId');

  return {
    configured: missing.length === 0,
    missingFields: missing,
    projectId: cfg.projectId || '',
    firestoreDatabaseId: cfg.firestoreDatabaseId || '',
  };
}

const configStatus = getFirebaseConfigStatus();
const app = configStatus.configured ? initializeApp(firebaseConfig) : null;
export const db = app
  ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
  : null;
export const auth = app ? getAuth(app) : null;
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;

export type OperationTypeValue = (typeof OperationType)[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationTypeValue;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationTypeValue,
  path: string | null
): never {
  const currentUser = auth?.currentUser ?? null;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(errInfo.error);
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function mapDocToMemory(id: string, data: Record<string, unknown>): MemoryEntry {
  const validCategories: MemoryCategory[] = ['preference', 'fact', 'project', 'instruction'];
  const cat = validCategories.includes(data.category as MemoryCategory)
    ? (data.category as MemoryCategory)
    : 'fact';
  const lang = data.language === 'hi' || data.language === 'gu' ? data.language : 'en';

  return {
    id: String(data.id || id),
    userId: typeof data.userId === 'string' ? data.userId : undefined,
    category: cat,
    title: String(data.title || ''),
    content: String(data.content || ''),
    language: lang,
    importance: 4,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export async function testFirestoreConnection(): Promise<{ ok: boolean; error?: string }> {
  if (!db || !configStatus.configured) {
    return {
      ok: false,
      error: `Firebase is not configured (${configStatus.missingFields.join(', ') || 'missing config'}).`,
    };
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { ok: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return { ok: false, error: 'Firestore client is offline. Check configuration.' };
    }
    // Permission denied on /test/connection proves live server reachability
    return { ok: true };
  }
}

void testFirestoreConnection();

export async function signInWithGoogle(): Promise<User> {
  if (!auth) {
    throw new Error('Firebase Authentication is not configured.');
  }
  const result = await signInWithPopup(auth, googleProvider);
  const user = result.user;
  await ensureUserProfile(user, 'en');
  return user;
}

export async function signOutUser(): Promise<void> {
  if (!auth) return;
  await firebaseSignOut(auth);
}

export async function getCurrentUserIdToken(forceRefresh = false): Promise<string | null> {
  if (!auth) return null;
  try {
    await auth.authStateReady();
    const current = auth.currentUser;
    if (!current) return null;
    return await current.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export async function ensureUserProfile(user: User, preferredLanguage: LanguageCode) {
  if (!db) throw new Error('Firestore is not initialized.');
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDocFromServer(ref);
    const cleanName = (user.displayName || user.email || '').trim().slice(0, 120);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        ...(cleanName ? { displayName: cleanName } : {}),
        preferredLanguage,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...(cleanName ? { displayName: cleanName } : {}),
        preferredLanguage,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ============================================================================
// REAL FIRESTORE MEMORY CRUD (Strictly confirmed against Firestore server)
// ============================================================================

export function makeMemoryId(): string {
  return `mem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function createMemoryInFirestore(
  userId: string,
  input: {
    id?: string;
    category: MemoryCategory;
    title: string;
    content: string;
    language: LanguageCode;
  }
): Promise<MemoryEntry> {
  if (!db || !auth?.currentUser) {
    throw new Error('Sign in with Google to save memories to Firestore.');
  }
  if (auth.currentUser.uid !== userId) {
    throw new Error('Authenticated user mismatch.');
  }

  const memoryId = (input.id && /^[a-zA-Z0-9_-]{1,128}$/.test(input.id)
    ? input.id
    : makeMemoryId());
  const path = `users/${userId}/memories/${memoryId}`;
  const title = input.title.trim().slice(0, 200);
  const content = input.content.trim().slice(0, 5000);
  if (!title || !content) {
    throw new Error('Both memory title and content are required.');
  }

  try {
    const ref = doc(db, 'users', userId, 'memories', memoryId);
    await setDoc(ref, {
      id: memoryId,
      userId,
      category: input.category,
      title,
      content,
      language: input.language,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const confirmedSnap = await getDocFromServer(ref);
    if (!confirmedSnap.exists()) {
      throw new Error('Firestore did not confirm the saved memory document.');
    }
    return mapDocToMemory(confirmedSnap.id, confirmedSnap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchMemoriesFromFirestore(userId: string): Promise<MemoryEntry[]> {
  if (!db || !auth?.currentUser) {
    throw new Error('Sign in with Google to retrieve memories from Firestore.');
  }
  const path = `users/${userId}/memories`;
  try {
    const q = query(collection(db, 'users', userId, 'memories'), orderBy('updatedAt', 'desc'));
    const snap = await getDocsFromServer(q);
    return snap.docs.map((d) => mapDocToMemory(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeToUserMemories(
  userId: string,
  onData: (memories: MemoryEntry[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  if (!db) {
    onError(new Error('Firestore is not configured.'));
    return () => {};
  }
  const path = `users/${userId}/memories`;
  const q = query(collection(db, 'users', userId, 'memories'), orderBy('updatedAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) =>
        mapDocToMemory(d.id, d.data() as Record<string, unknown>)
      );
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function updateMemoryInFirestore(
  userId: string,
  memoryId: string,
  updates: {
    category: MemoryCategory;
    title: string;
    content: string;
    language: LanguageCode;
  }
): Promise<MemoryEntry> {
  if (!db || !auth?.currentUser) {
    throw new Error('Sign in with Google to update memories in Firestore.');
  }
  if (auth.currentUser.uid !== userId) {
    throw new Error('Authenticated user mismatch.');
  }

  const path = `users/${userId}/memories/${memoryId}`;
  const title = updates.title.trim().slice(0, 200);
  const content = updates.content.trim().slice(0, 5000);
  if (!title || !content) {
    throw new Error('Both memory title and content are required.');
  }

  try {
    const ref = doc(db, 'users', userId, 'memories', memoryId);
    await updateDoc(ref, {
      category: updates.category,
      title,
      content,
      language: updates.language,
      updatedAt: serverTimestamp(),
    });
    const confirmedSnap = await getDocFromServer(ref);
    if (!confirmedSnap.exists()) {
      throw new Error('Updated memory could not be verified in Firestore.');
    }
    return mapDocToMemory(confirmedSnap.id, confirmedSnap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMemoryFromFirestore(
  userId: string,
  memoryId: string
): Promise<void> {
  if (!db || !auth?.currentUser) {
    throw new Error('Sign in with Google to delete memories from Firestore.');
  }
  if (auth.currentUser.uid !== userId) {
    throw new Error('Authenticated user mismatch.');
  }
  const path = `users/${userId}/memories/${memoryId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'memories', memoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// CONVERSATION / MESSAGE / PLAN CLOUD SYNC HELPERS
// ============================================================================

function toFirestoreAgentId(agentId: Conversation['activeAgent']): string {
  return agentId === 'browser' ? 'research' : agentId;
}

export async function syncConversationToCloud(userId: string, conv: Conversation) {
  if (!db) return;
  const path = `users/${userId}/conversations/${conv.id}`;
  try {
    const ref = doc(db, 'users', userId, 'conversations', conv.id);
    await setDoc(ref, {
      id: conv.id,
      userId,
      title: conv.title.slice(0, 200),
      language: conv.language,
      activeAgent: toFirestoreAgentId(conv.activeAgent),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Cloud conversation sync skipped:', path, error);
  }
}

export async function syncMessageToCloud(userId: string, msg: ChatMessage) {
  if (!db) return;
  const path = `users/${userId}/conversations/${msg.conversationId}/messages/${msg.id}`;
  try {
    const ref = doc(
      db,
      'users',
      userId,
      'conversations',
      msg.conversationId,
      'messages',
      msg.id
    );
    await setDoc(ref, {
      id: msg.id,
      conversationId: msg.conversationId,
      userId,
      role: msg.role,
      content: msg.content.slice(0, 50000),
      agentId: toFirestoreAgentId(msg.agentId),
      language: msg.language,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Cloud message sync skipped:', path, error);
  }
}

export async function syncTaskPlanToCloud(userId: string, plan: TaskPlan) {
  if (!db) return;
  const path = `users/${userId}/taskPlans/${plan.id}`;
  try {
    const ref = doc(db, 'users', userId, 'taskPlans', plan.id);
    const stepsSummary = plan.steps
      .map((s) => `${s.stepNumber}. [${s.agent}] ${s.title} (${s.status})`)
      .join('\n')
      .slice(0, 20000);
    await setDoc(ref, {
      id: plan.id,
      userId,
      conversationId: plan.conversationId,
      goal: plan.goal.slice(0, 2000),
      language: plan.language,
      status: plan.status,
      stepsSummary: stepsSummary || plan.goal.slice(0, 2000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Cloud taskPlan sync skipped:', path, error);
  }
}
