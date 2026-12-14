import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  linkWithPopup,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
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
  if (raw && raw !== '(default)') {
    console.warn(
      `Ignoring invalid VITE_FIREBASE_FIRESTORE_DATABASE_ID ("${raw}" is not a Cloud Firestore database ID).`,
    );
  }
  return KNOWN_PROVISIONED_DATABASES[projectId] || '';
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

let app: FirebaseApp | null = null;
let firestoreDb: Firestore | null = null;
let firebaseAuth: Auth | null = null;
let initError: string | null = null;

if (hasRequiredFields) {
  try {
    app = initializeApp(firebaseConfig);
    const dbId = firebaseConfig.firestoreDatabaseId || undefined;
    try {
      firestoreDb = initializeFirestore(
        app,
        { experimentalForceLongPolling: true },
        dbId,
      );
    } catch {
      firestoreDb = dbId ? getFirestore(app, dbId) : getFirestore(app);
    }
    firebaseAuth = getAuth(app);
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

export const WALLET_SCOPE = 'https://www.googleapis.com/auth/wallet_object.issuer';

const googleProvider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  googleProvider.addScope(scope);
}

const googleWalletProvider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  googleWalletProvider.addScope(scope);
}
googleWalletProvider.addScope(WALLET_SCOPE);

let cachedDriveAccessToken: string | null = null;
let cachedWalletAccessToken: string | null = null;
let activeGooglePopupPromise: Promise<{
  user: User;
  driveAccessToken: string | null;
} | null> | null = null;
let activeWalletPopupPromise: Promise<{
  user: User;
  walletAccessToken: string | null;
} | null> | null = null;

function isPopupDismissedError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code || '';
  return code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request';
}

function formatPopupAuthError(err: unknown): Error {
  const code = (err as { code?: string } | null)?.code || '';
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
      cachedWalletAccessToken = null;
    }
  });
}

export async function signInWithGoogle(): Promise<{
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

  activeGooglePopupPromise = (async () => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      cachedDriveAccessToken = credential?.accessToken || null;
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

export async function connectGoogleWallet(): Promise<{
  user: User;
  walletAccessToken: string | null;
} | null> {
  if (!auth) {
    throw new Error(
      firebaseInitError ||
        'Firebase configuration is missing. Configure VITE_FIREBASE_API_KEY and related Firebase env vars.',
    );
  }
  if (activeWalletPopupPromise) {
    return activeWalletPopupPromise;
  }

  activeWalletPopupPromise = (async () => {
    try {
      const current = auth.currentUser;
      const result =
        current && current.isAnonymous
          ? await linkWithPopup(current, googleWalletProvider)
          : await signInWithPopup(auth, googleWalletProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const token = credential?.accessToken || null;
      cachedWalletAccessToken = token;
      if (token) {
        cachedDriveAccessToken = token;
      }
      return {
        user: result.user,
        walletAccessToken: token,
      };
    } catch (err: unknown) {
      if (isPopupDismissedError(err)) {
        return null;
      }
      throw formatPopupAuthError(err);
    } finally {
      activeWalletPopupPromise = null;
    }
  })();

  return activeWalletPopupPromise;
}

export async function signInAnonymouslyUser(): Promise<{ user: User }> {
  if (!auth) {
    throw new Error(
      firebaseInitError ||
        'Firebase configuration is missing. Configure VITE_FIREBASE_API_KEY and related Firebase env vars.',
    );
  }
  cachedDriveAccessToken = null;
  cachedWalletAccessToken = null;
  const result = await signInAnonymously(auth);
  return { user: result.user };
}

export async function linkAnonymousToGoogle(): Promise<{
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
    return signInWithGoogle();
  }
  if (activeGooglePopupPromise) {
    return activeGooglePopupPromise;
  }

  activeGooglePopupPromise = (async () => {
    try {
      const result = await linkWithPopup(current, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      cachedDriveAccessToken = credential?.accessToken || null;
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
  cachedWalletAccessToken = null;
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

export function getWalletAccessToken(): string | null {
  return cachedWalletAccessToken;
}

export function hasWalletAccessToken(): boolean {
  return Boolean(cachedWalletAccessToken);
}
