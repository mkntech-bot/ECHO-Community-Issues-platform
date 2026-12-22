import {initializeApp} from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onIdTokenChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {doc, getDocFromServer, getFirestore, initializeFirestore} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
const dbId = firebaseConfig.firestoreDatabaseId;

function createFirestoreClient() {
  const settings = {experimentalAutoDetectLongPolling: true};
  try {
    return dbId && dbId !== '(default)'
      ? initializeFirestore(app, settings, dbId)
      : initializeFirestore(app, settings);
  } catch {
    return dbId && dbId !== '(default)' ? getFirestore(app, dbId) : getFirestore(app);
  }
}

export const db = createFirestoreClient();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({prompt: 'select_account'});

export {
  onIdTokenChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  updateProfile,
};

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
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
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

export function formatAuthOrFirestoreError(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const firebaseCode =
    typeof error === 'object' && error !== null && 'code' in error && typeof (error as {code?: unknown}).code === 'string'
      ? (error as {code: string}).code
      : '';

  let extractedMessage = raw;
  let parsedEmailVerified: boolean | null | undefined = auth.currentUser?.emailVerified;

  if (raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        extractedMessage = parsed.error.trim();
      }
      if (typeof parsed.authInfo?.emailVerified === 'boolean') {
        parsedEmailVerified = parsed.authInfo.emailVerified;
      }
    } catch {
      // Not valid JSON; keep raw message
    }
  }

  const combined = `${firebaseCode} ${extractedMessage}`.toLowerCase();

  if (
    combined.includes('missing or insufficient permissions') ||
    combined.includes('permission-denied')
  ) {
    if (auth.currentUser && parsedEmailVerified === false) {
      return 'Please verify your email address first before completing registration or saving changes.';
    }
    return 'You do not have permission to perform this action right now. Please sign out and sign back in, or contact an administrator if the problem continues.';
  }

  if (combined.includes('auth/operation-not-allowed') || combined.includes('operation-not-allowed')) {
    return 'Email/password sign-in is not yet enabled. Please use Google Sign-In above or contact an administrator.';
  }
  if (
    combined.includes('auth/invalid-credential') ||
    combined.includes('auth/wrong-password') ||
    combined.includes('auth/user-not-found')
  ) {
    return 'Incorrect email address or password. Please check your credentials and try again.';
  }
  if (combined.includes('auth/email-already-in-use')) {
    return 'An account with this email address already exists. Please sign in instead.';
  }
  if (combined.includes('auth/weak-password')) {
    return 'Please choose a stronger password with at least 6 characters.';
  }
  if (combined.includes('auth/invalid-email')) {
    return 'Please enter a valid email address.';
  }
  if (combined.includes('auth/too-many-requests')) {
    return 'Too many attempts in a short time. Please wait a minute and try again.';
  }
  if (combined.includes('auth/popup-closed-by-user') || combined.includes('auth/cancelled-popup-request')) {
    return 'Sign-in popup was closed before finishing. Please try again.';
  }
  if (combined.includes('auth/popup-blocked')) {
    return 'Your browser blocked the sign-in popup. Please allow popups for this site and try again.';
  }
  if (combined.includes('auth/user-disabled')) {
    return 'This account has been disabled. Please contact support for assistance.';
  }
  if (combined.includes('auth/network-request-failed') || combined.includes('client is offline') || combined.includes('unavailable')) {
    return 'Network error while connecting. Please check your internet connection and try again.';
  }
  if (combined.includes('deadline-exceeded') || combined.includes('timed out') || combined.includes('timeout')) {
    return 'The request took too long to finish. Please check your connection and try again.';
  }
  if (combined.includes('quota') || combined.includes('resource-exhausted')) {
    return 'The service is temporarily busy. Please try again in a few moments.';
  }
  if (combined.includes('auth/requires-recent-login')) {
    return 'For your security, please sign out and sign back in to continue.';
  }

  const looksLikeBackendError =
    !extractedMessage ||
    /firebase|firestore|requires an index|failed-precondition|invalid-argument|unimplemented|internal|https?:\/\/|err_|code:|stack|\bat\s+\w+\s*\(/i.test(
      extractedMessage,
    );

  return looksLikeBackendError ? fallback : extractedMessage;
}

let connectionTested = false;

export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
