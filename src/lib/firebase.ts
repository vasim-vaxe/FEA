import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  inMemoryPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID as string | undefined,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId &&
    !firebaseConfig.apiKey.includes('your-firebase-api-key') &&
    !firebaseConfig.projectId.includes('your-project-id')
);

let primaryApp: FirebaseApp | null = null;
let primaryAuth: Auth | null = null;
let primaryDb: Firestore | null = null;

if (isFirebaseConfigured) {
  primaryApp = getApps().some((a) => a.name === '[DEFAULT]')
    ? getApp('[DEFAULT]')
    : initializeApp(firebaseConfig);
  primaryAuth = getAuth(primaryApp);
  primaryDb = getFirestore(primaryApp);
}

export const firebaseApp = primaryApp;
export const firebaseAuth = primaryAuth;
export const firestoreDb = primaryDb;
export const firebaseProjectId = firebaseConfig.projectId ?? '';

/**
 * Secondary Firebase Auth instance using in-memory persistence so Admin
 * employee creation never signs out the active Admin session.
 */
export function getSecondaryFirebaseAuth(): Auth {
  if (!isFirebaseConfigured) {
    throw new Error('Firebase is not configured.');
  }
  const existing = getApps().find((a) => a.name === 'falah-admin-worker');
  if (existing) {
    return getAuth(existing);
  }
  const secondaryApp = initializeApp(firebaseConfig, 'falah-admin-worker');
  return initializeAuth(secondaryApp, {
    persistence: inMemoryPersistence,
  });
}
