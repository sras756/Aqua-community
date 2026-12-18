import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  linkWithPopup,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signOut,
  type Auth,
  type PopupRedirectResolver,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';

interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
}

function cleanConfigValue(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim().replace(/^["']|["']$/g, '').trim();
  if (!trimmed || trimmed === 'undefined' || trimmed === 'null') return '';
  if (/^(MY_|YOUR_|remixed-project-id)/i.test(trimmed)) return '';
  return trimmed;
}

function cleanProjectId(value: unknown): string {
  const raw = cleanConfigValue(value);
  if (!raw) return '';
  const host = raw.replace(/^https?:\/\//i, '').split('/')[0] || '';
  return host.replace(/\.(firebaseapp\.com|web\.app|appspot\.com)$/i, '');
}

const KNOWN_PROVISIONED_DATABASES: Record<string, string> = {
  'gen-lang-client-0405170912': 'ai-studio-aquacommunity-39d6df44-7653-4932-b42b-4fa7eb4c5f07',
};

function cleanFirestoreDatabaseId(value: unknown, projectId: string): string {
  const raw = cleanConfigValue(value);
  const isInvalidOrDefault =
    !raw ||
    raw === '(default)' ||
    /^https?:\/\//i.test(raw) ||
    /firebasedatabase\.app|firebaseio\.com/i.test(raw) ||
    raw.includes('/');
  if (!isInvalidOrDefault) {
    return raw;
  }
  if (KNOWN_PROVISIONED_DATABASES[projectId]) {
    return KNOWN_PROVISIONED_DATABASES[projectId];
  }
  if (raw && raw !== '(default)') {
    console.warn(
      `Ignoring invalid VITE_FIREBASE_FIRESTORE_DATABASE_ID ("${raw}" is not a Cloud Firestore database ID).`,
    );
  }
  return '';
}

const localConfigModules = import.meta.glob<{ default: FirebaseAppletConfig }>(
  '../../firebase-applet-config.json',
  { eager: true },
);
const localConfig = Object.values(localConfigModules)[0]?.default;

const resolvedProjectId = cleanProjectId(
  localConfig?.projectId || import.meta.env.VITE_FIREBASE_PROJECT_ID,
);

const firebaseConfig: FirebaseAppletConfig = {
  projectId: resolvedProjectId,
  appId: cleanConfigValue(localConfig?.appId || import.meta.env.VITE_FIREBASE_APP_ID),
  apiKey: cleanConfigValue(localConfig?.apiKey || import.meta.env.VITE_FIREBASE_API_KEY),
  authDomain: cleanConfigValue(localConfig?.authDomain || import.meta.env.VITE_FIREBASE_AUTH_DOMAIN),
  firestoreDatabaseId: cleanFirestoreDatabaseId(
    localConfig?.firestoreDatabaseId || import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID,
    resolvedProjectId,
  ),
  storageBucket: cleanConfigValue(localConfig?.storageBucket || import.meta.env.VITE_FIREBASE_STORAGE_BUCKET),
  messagingSenderId: cleanConfigValue(
    localConfig?.messagingSenderId || import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  ),
  measurementId: cleanConfigValue(localConfig?.measurementId || import.meta.env.VITE_FIREBASE_MEASUREMENT_ID),
};

const hasRequiredFields = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId,
);

type PopupConsumerLike = {
  pendingPromise?: unknown;
  pollId?: number | null;
  resolve?: (...args: unknown[]) => unknown;
  reject?: (...args: unknown[]) => unknown;
  onAuthEvent?: (event: unknown) => Promise<unknown> | unknown;
};

type AuthEventManagerLike = {
  registerConsumer?: (consumer: PopupConsumerLike) => void;
  __aquaPatched?: boolean;
};

function patchAuthEventManager(manager: AuthEventManagerLike | null | undefined) {
  if (!manager || manager.__aquaPatched || typeof manager.registerConsumer !== 'function') {
    return manager;
  }
  const origRegister = manager.registerConsumer.bind(manager);
  manager.registerConsumer = (consumer: PopupConsumerLike) => {
    if (consumer && typeof consumer === 'object') {
      const origResolve =
        typeof consumer.resolve === 'function' ? consumer.resolve.bind(consumer) : null;
      const origReject =
        typeof consumer.reject === 'function' ? consumer.reject.bind(consumer) : null;
      const origOnAuthEvent =
        typeof consumer.onAuthEvent === 'function' ? consumer.onAuthEvent.bind(consumer) : null;

      if (origResolve) {
        consumer.resolve = (...args: unknown[]) => {
          if (!consumer.pendingPromise) return;
          return origResolve(...args);
        };
      }
      if (origReject) {
        consumer.reject = (...args: unknown[]) => {
          if (!consumer.pendingPromise) return;
          return origReject(...args);
        };
      }
      if (origOnAuthEvent) {
        consumer.onAuthEvent = async (event: unknown) => {
          if (!consumer.pendingPromise) return;
          // Cancel the window-close cancellation timer as soon as the OAuth event arrives
          // so a slow token exchange never races with popup-closed-by-user.
          if (typeof consumer.pollId === 'number') {
            window.clearTimeout(consumer.pollId);
            consumer.pollId = null;
          }
          try {
            return await origOnAuthEvent(event);
          } catch (err: unknown) {
            const message = err instanceof Error ? err.message : String(err);
            if (message.includes('Pending promise was never set')) {
              return;
            }
            if (consumer.pendingPromise && typeof consumer.reject === 'function') {
              consumer.reject(err);
            }
          }
        };
      }
    }
    return origRegister(consumer);
  };
  manager.__aquaPatched = true;
  return manager;
}

function buildSafePopupRedirectResolver(): PopupRedirectResolver {
  const BaseResolver = browserPopupRedirectResolver as unknown as new () => {
    _initialize(authInstance: unknown): Promise<AuthEventManagerLike>;
  };
  if (typeof BaseResolver !== 'function') {
    return browserPopupRedirectResolver;
  }
  class SafeBrowserPopupRedirectResolver extends BaseResolver {
    async _initialize(authInstance: unknown) {
      const manager = await super._initialize(authInstance);
      return patchAuthEventManager(manager) || manager;
    }
  }
  return SafeBrowserPopupRedirectResolver as unknown as PopupRedirectResolver;
}

const safePopupRedirectResolver = buildSafePopupRedirectResolver();

let app: FirebaseApp | null = null;
let firestoreDb: Firestore | null = null;
let firebaseAuth: Auth | null = null;
let initError: string | null = null;

if (hasRequiredFields) {
  try {
    app = initializeApp(firebaseConfig);
    const dbId = firebaseConfig.firestoreDatabaseId || undefined;
    firestoreDb = dbId ? getFirestore(app, dbId) : getFirestore(app);
    try {
      firebaseAuth = initializeAuth(app, {
        popupRedirectResolver: safePopupRedirectResolver,
        persistence: [
          indexedDBLocalPersistence,
          browserLocalPersistence,
          browserSessionPersistence,
        ],
      });
    } catch {
      firebaseAuth = getAuth(app);
    }
  } catch (err: unknown) {
    initError =
      err instanceof Error ? err.message : 'Failed to initialize Firebase client SDK.';
    console.error('Firebase initialization error:', err);
    app = null;
    firestoreDb = null;
    firebaseAuth = null;
  }
}

export const missingFirebaseConfigKeys: string[] = [
  !firebaseConfig.apiKey ? 'VITE_FIREBASE_API_KEY' : '',
  !firebaseConfig.projectId ? 'VITE_FIREBASE_PROJECT_ID' : '',
  !firebaseConfig.appId ? 'VITE_FIREBASE_APP_ID' : '',
].filter(Boolean);
export const firebaseInitError: string | null = initError;
export const isFirebaseConfigured = Boolean(app && firestoreDb && firebaseAuth);
export const db = firestoreDb as Firestore;
export const auth = firebaseAuth as Auth;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (!isFirebaseConfigured || !db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
];

function createGoogleProvider(includeDriveScopes: boolean): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  if (includeDriveScopes) {
    for (const scope of SCOPES) {
      provider.addScope(scope);
    }
  }
  return provider;
}

let cachedDriveAccessToken: string | null = null;
let activeGooglePopupPromise: Promise<{
  user: User;
  driveAccessToken: string | null;
} | null> | null = null;

function isPopupDismissedError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code || '';
  return code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request';
}

function formatPopupAuthError(err: unknown): Error {
  const code = (err as { code?: string } | null)?.code || '';
  const msg = err instanceof Error ? err.message : String(err || '');
  if (msg.includes('Pending promise was never set')) {
    return new Error('Sign-in popup was interrupted. Please click Sign in with Google again.');
  }
  if (code === 'auth/popup-blocked') {
    return new Error('Sign-in popup was blocked by your browser. Please allow popups for this site and try again.');
  }
  if (code === 'auth/unauthorized-domain') {
    return new Error('This domain is not authorized for Firebase Google Sign-In. Add it in Firebase Console → Authentication → Settings.');
  }
  if (code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use') {
    return new Error(
      'That Google account is already linked to an existing Aqua profile. Sign out of your guest session first, then sign in with Google directly.',
    );
  }
  return err instanceof Error ? err : new Error('Unable to complete Google Sign-In.');
}

if (auth) {
  onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedDriveAccessToken = null;
    }
  });
}

export async function signInWithGoogle(options?: {
  includeDriveScopes?: boolean;
}): Promise<{
  user: User;
  driveAccessToken: string | null;
} | null> {
  if (!auth) {
    throw new Error(
      firebaseInitError ||
        'Firebase configuration is missing. Configure VITE_FIREBASE_API_KEY and related Firebase env vars.',
    );
  }
  if (activeGooglePopupPromise) {
    return activeGooglePopupPromise;
  }

  const includeDriveScopes = Boolean(options?.includeDriveScopes);
  const provider = createGoogleProvider(includeDriveScopes);

  activeGooglePopupPromise = (async () => {
    try {
      const result = await signInWithPopup(auth, provider, safePopupRedirectResolver);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (includeDriveScopes && credential?.accessToken) {
        cachedDriveAccessToken = credential.accessToken;
      }
      return {
        user: result.user,
        driveAccessToken: cachedDriveAccessToken,
      };
    } catch (err: unknown) {
      if (isPopupDismissedError(err)) {
        return null;
      }
      throw formatPopupAuthError(err);
    } finally {
      activeGooglePopupPromise = null;
    }
  })();

  return activeGooglePopupPromise;
}

export async function signInAnonymouslyUser(): Promise<{ user: User }> {
  if (!auth) {
    throw new Error(
      firebaseInitError ||
        'Firebase configuration is missing. Configure VITE_FIREBASE_API_KEY and related Firebase env vars.',
    );
  }
  cachedDriveAccessToken = null;
  const result = await signInAnonymously(auth);
  return { user: result.user };
}

export async function linkAnonymousToGoogle(options?: {
  includeDriveScopes?: boolean;
}): Promise<{
  user: User;
  driveAccessToken: string | null;
} | null> {
  if (!auth) {
    throw new Error(
      firebaseInitError ||
        'Firebase configuration is missing. Configure VITE_FIREBASE_API_KEY and related Firebase env vars.',
    );
  }
  const current = auth.currentUser;
  if (!current || !current.isAnonymous) {
    return signInWithGoogle(options);
  }
  if (activeGooglePopupPromise) {
    return activeGooglePopupPromise;
  }

  const includeDriveScopes = Boolean(options?.includeDriveScopes);
  const provider = createGoogleProvider(includeDriveScopes);

  activeGooglePopupPromise = (async () => {
    try {
      const result = await linkWithPopup(current, provider, safePopupRedirectResolver);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (includeDriveScopes && credential?.accessToken) {
        cachedDriveAccessToken = credential.accessToken;
      }
      await result.user.reload().catch(() => {});
      return {
        user: result.user,
        driveAccessToken: cachedDriveAccessToken,
      };
    } catch (err: unknown) {
      if (isPopupDismissedError(err)) {
        return null;
      }
      throw formatPopupAuthError(err);
    } finally {
      activeGooglePopupPromise = null;
    }
  })();

  return activeGooglePopupPromise;
}

export async function signOutUser(): Promise<void> {
  cachedDriveAccessToken = null;
  if (!auth) return;
  await signOut(auth);
}

export async function getFreshIdToken(): Promise<string | null> {
  const user = auth?.currentUser;
  if (!user) return null;
  return user.getIdToken();
}

export function getDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function hasDriveAccessToken(): boolean {
  return Boolean(cachedDriveAccessToken);
}
