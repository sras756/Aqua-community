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
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';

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

const localConfigModules = import.meta.glob<{ default: FirebaseAppletConfig }>(
  '../../firebase-applet-config.json',
  { eager: true },
);
const localConfig = Object.values(localConfigModules)[0]?.default;

const firebaseConfig: FirebaseAppletConfig = {
  projectId: cleanConfigValue(localConfig?.projectId || import.meta.env.VITE_FIREBASE_PROJECT_ID),
  appId: cleanConfigValue(localConfig?.appId || import.meta.env.VITE_FIREBASE_APP_ID),
  apiKey: cleanConfigValue(localConfig?.apiKey || import.meta.env.VITE_FIREBASE_API_KEY),
  authDomain: cleanConfigValue(localConfig?.authDomain || import.meta.env.VITE_FIREBASE_AUTH_DOMAIN),
  firestoreDatabaseId: cleanConfigValue(
    localConfig?.firestoreDatabaseId || import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID,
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
    firestoreDb = firebaseConfig.firestoreDatabaseId
      ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
      : getFirestore(app);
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

const googleProvider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  googleProvider.addScope(scope);
}

let cachedDriveAccessToken: string | null = null;

if (auth) {
  onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedDriveAccessToken = null;
    }
  });
}

export async function signInWithGoogle(): Promise<{
  user: User;
  driveAccessToken: string | null;
}> {
  if (!auth) {
    throw new Error(
      firebaseInitError ||
        'Firebase configuration is missing. Configure VITE_FIREBASE_API_KEY and related Firebase env vars.',
    );
  }
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  cachedDriveAccessToken = credential?.accessToken || null;
  return {
    user: result.user,
    driveAccessToken: cachedDriveAccessToken,
  };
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

export async function linkAnonymousToGoogle(): Promise<{
  user: User;
  driveAccessToken: string | null;
}> {
  if (!auth) {
    throw new Error(
      firebaseInitError ||
        'Firebase configuration is missing. Configure VITE_FIREBASE_API_KEY and related Firebase env vars.',
    );
  }
  const current = auth.currentUser;
  if (!current) {
    return signInWithGoogle();
  }
  if (!current.isAnonymous) {
    return signInWithGoogle();
  }
  try {
    const result = await linkWithPopup(current, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedDriveAccessToken = credential?.accessToken || null;
    await result.user.reload().catch(() => {});
    return {
      user: result.user,
      driveAccessToken: cachedDriveAccessToken,
    };
  } catch (err: any) {
    if (
      err?.code === 'auth/credential-already-in-use' ||
      err?.code === 'auth/email-already-in-use'
    ) {
      throw new Error(
        'That Google account is already linked to an existing Aqua profile. Sign out of your guest session first, then sign in with Google directly.',
      );
    }
    throw err;
  }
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
