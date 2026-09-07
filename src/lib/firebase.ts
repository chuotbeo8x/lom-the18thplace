import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

// Initialize Firebase App
export const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Initialize Firestore with explicit databaseId from config
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId || '(default)');

// Initialize Auth and Storage
export const auth = getAuth(app);
export const storage = getStorage(app);

// Authenticate anonymously in the background to ensure request.auth is populated
export async function ensureAuthUser() {
  if (auth.currentUser) return auth.currentUser;
  return new Promise<import('firebase/auth').User>((resolve) => {
    const unsub = auth.onAuthStateChanged((user) => {
      if (user) {
        unsub();
        resolve(user);
      }
    });
    signInAnonymously(auth).catch((err) => {
      console.warn('Anonymous sign-in suppressed/failed:', err);
    });
  });
}

// Trigger initial anonymous sign-in
ensureAuthUser().catch((err) => {
  console.warn('Initial auth initialization warning:', err);
});

