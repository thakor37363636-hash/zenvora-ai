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
  getDoc,
  getDocs,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AgentId,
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

const VALID_FIRESTORE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

const VALID_FIRESTORE_AGENT_IDS = new Set<AgentId>([
  'master',
  'research',
  'solver',
  'coding',
  'verification',
  'creative',
  'automation',
  'memory',
  'security',
  'business',
  'innovation',
  'browser',
  'data_intelligence',
  'video_production',
  'voice_intelligence',
  'language_intelligence',
  'education',
  'product_architect',
  'customer_support',
  'finance_intelligence',
  'testing',
  'strategy',
]);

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
  ? getFirestore(app)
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

export function formatFirestoreErrorMessage(
  err: unknown,
  fallback = 'Firestore sync unavailable.'
): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
      return parsed.path
        ? `${parsed.error} (${parsed.operationType || 'op'} ${parsed.path})`
        : parsed.error;
    }
  } catch {
    // Plain error message string
  }
  return raw;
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
  const serialized = JSON.stringify(errInfo);
  console.error('Firestore Error: ', serialized);
  throw new Error(serialized);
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

export function sortMemoriesByUpdatedDesc(items: MemoryEntry[]): MemoryEntry[] {
  return [...items].sort((a, b) => {
    const tA = new Date(a.updatedAt || a.createdAt || 0).getTime();
    const tB = new Date(b.updatedAt || b.createdAt || 0).getTime();
    return tB - tA;
  });
}

let startupConnectionProbePromise: Promise<{ ok: boolean; error?: string }> | null = null;

export function testFirestoreConnection(
  forceRefresh = false
): Promise<{ ok: boolean; error?: string }> {
  if (!forceRefresh && startupConnectionProbePromise) {
    return startupConnectionProbePromise;
  }

  const probe = (async (): Promise<{ ok: boolean; error?: string }> => {
    if (!db || !configStatus.configured) {
      return {
        ok: false,
        error: `Firebase is not configured (${configStatus.missingFields.join(', ') || 'missing config'}).`,
      };
    }
    try {
      await getDoc(doc(db, 'test', 'connection'));
      return { ok: true };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('The operation could not be completed')) {
        return { ok: false, error: 'Firestore client is offline or unavailable.' };
      }
      // Permission denied on /test/connection proves live server reachability
      return { ok: true };
    }
  })();

  startupConnectionProbePromise = probe;
  return probe;
}

if (typeof window !== 'undefined') {
  void testFirestoreConnection();
}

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
  if (!VALID_FIRESTORE_ID_REGEX.test(user.uid)) {
    throw new Error('Invalid user UID format.');
  }
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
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
  if (!VALID_FIRESTORE_ID_REGEX.test(userId)) {
    throw new Error('Invalid authenticated user ID format.');
  }

  const memoryId =
    input.id && VALID_FIRESTORE_ID_REGEX.test(input.id) ? input.id : makeMemoryId();
  const path = `users/${userId}/memories/${memoryId}`;
  const title = input.title.trim().slice(0, 200);
  const content = input.content.trim().slice(0, 5000);
  if (!title || !content) {
    throw new Error('Both memory title and content are required.');
  }

  try {
    const ref = doc(db, 'users', userId, 'memories', memoryId);
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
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
    } else {
      await updateDoc(ref, {
        category: input.category,
        title,
        content,
        language: input.language,
        updatedAt: serverTimestamp(),
      });
    }

    const confirmedSnap = await getDoc(ref);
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
  if (auth.currentUser.uid !== userId) {
    throw new Error('Authenticated user mismatch.');
  }
  const path = `users/${userId}/memories`;
  try {
    // Filter by userId to satisfy Firestore `allow list` resource.data.userId rule,
    // then sort descending client-side so no extra composite index is needed.
    const q = query(collection(db, 'users', userId, 'memories'), where('userId', '==', userId));
    const snap = await getDocs(q);
    const mapped = snap.docs.map((d) => mapDocToMemory(d.id, d.data() as Record<string, unknown>));
    return sortMemoriesByUpdatedDesc(mapped);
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
  if (!auth?.currentUser || auth.currentUser.uid !== userId) {
    return () => {};
  }
  const path = `users/${userId}/memories`;
  const q = query(collection(db, 'users', userId, 'memories'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) =>
        mapDocToMemory(d.id, d.data() as Record<string, unknown>)
      );
      onData(sortMemoriesByUpdatedDesc(items));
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
  if (!VALID_FIRESTORE_ID_REGEX.test(memoryId)) {
    throw new Error('Invalid memory ID format.');
  }

  const path = `users/${userId}/memories/${memoryId}`;
  const title = updates.title.trim().slice(0, 200);
  const content = updates.content.trim().slice(0, 5000);
  if (!title || !content) {
    throw new Error('Both memory title and content are required.');
  }

  try {
    const ref = doc(db, 'users', userId, 'memories', memoryId);
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        id: memoryId,
        userId,
        category: updates.category,
        title,
        content,
        language: updates.language,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        category: updates.category,
        title,
        content,
        language: updates.language,
        updatedAt: serverTimestamp(),
      });
    }
    const confirmedSnap = await getDoc(ref);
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
  if (!VALID_FIRESTORE_ID_REGEX.test(memoryId)) {
    throw new Error('Invalid memory ID format.');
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

export function toFirestoreAgentId(agentId: string): AgentId {
  return VALID_FIRESTORE_AGENT_IDS.has(agentId as AgentId)
    ? (agentId as AgentId)
    : 'master';
}

export async function syncConversationToCloud(userId: string, conv: Conversation) {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== userId) return;
  if (!VALID_FIRESTORE_ID_REGEX.test(userId) || !VALID_FIRESTORE_ID_REGEX.test(conv.id)) return;
  const path = `users/${userId}/conversations/${conv.id}`;
  try {
    const ref = doc(db, 'users', userId, 'conversations', conv.id);
    const title = (conv.title.trim() || 'Untitled Conversation').slice(0, 200);
    const activeAgent = toFirestoreAgentId(conv.activeAgent);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: conv.id,
        userId,
        title,
        language: conv.language,
        activeAgent,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title,
        language: conv.language,
        activeAgent,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    console.warn('Cloud conversation sync skipped:', path, error);
  }
}

export async function syncMessageToCloud(userId: string, msg: ChatMessage) {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== userId) return;
  if (
    !VALID_FIRESTORE_ID_REGEX.test(userId) ||
    !VALID_FIRESTORE_ID_REGEX.test(msg.conversationId) ||
    !VALID_FIRESTORE_ID_REGEX.test(msg.id)
  ) {
    return;
  }
  const path = `users/${userId}/conversations/${msg.conversationId}/messages/${msg.id}`;
  try {
    const convRef = doc(db, 'users', userId, 'conversations', msg.conversationId);
    const convSnap = await getDoc(convRef);
    if (!convSnap.exists()) {
      return;
    }

    const ref = doc(
      db,
      'users',
      userId,
      'conversations',
      msg.conversationId,
      'messages',
      msg.id
    );
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      return;
    }

    const content = (msg.content.trim() || '(empty message)').slice(0, 50000);
    await setDoc(ref, {
      id: msg.id,
      conversationId: msg.conversationId,
      userId,
      role: msg.role,
      content,
      agentId: toFirestoreAgentId(msg.agentId),
      language: msg.language,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Cloud message sync skipped:', path, error);
  }
}

export async function syncTaskPlanToCloud(userId: string, plan: TaskPlan) {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== userId) return;
  if (
    !VALID_FIRESTORE_ID_REGEX.test(userId) ||
    !VALID_FIRESTORE_ID_REGEX.test(plan.id) ||
    !VALID_FIRESTORE_ID_REGEX.test(plan.conversationId)
  ) {
    return;
  }
  const path = `users/${userId}/taskPlans/${plan.id}`;
  try {
    const ref = doc(db, 'users', userId, 'taskPlans', plan.id);
    const goal = (plan.goal.trim() || 'Master Brain Task Plan').slice(0, 2000);
    const stageHeader =
      plan.executionState || plan.currentStage
        ? `[workflow: state=${plan.executionState ?? 'idle'}, stage=${plan.currentStage ?? 'understand'}]\n`
        : '';
    const stepsSummary =
      (
        stageHeader +
        plan.steps
          .map(
            (s) =>
              `${s.stepNumber}. [${s.agent}${s.stage ? `/${s.stage}` : ''}] ${s.title} (${s.skipped ? 'skipped' : s.status})`
          )
          .join('\n')
      ).slice(0, 20000) || goal;

    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: plan.id,
        userId,
        conversationId: plan.conversationId,
        goal,
        language: plan.language,
        status: plan.status,
        stepsSummary,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (snap.data()?.status !== 'completed') {
      await updateDoc(ref, {
        status: plan.status,
        stepsSummary,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    console.warn('Cloud taskPlan sync skipped:', path, error);
  }
}

export async function syncChatTurnToCloud(
  userId: string,
  payload: {
    conversation: Conversation;
    userMessage: ChatMessage;
    assistantMessage: ChatMessage;
    taskPlan?: TaskPlan | null;
  }
) {
  await syncConversationToCloud(userId, payload.conversation);
  await syncMessageToCloud(userId, payload.userMessage);
  await syncMessageToCloud(userId, payload.assistantMessage);
  if (payload.taskPlan) {
    await syncTaskPlanToCloud(userId, payload.taskPlan);
  }
}
