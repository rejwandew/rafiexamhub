import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAnalytics, isSupported } from 'firebase/analytics';
import { getDatabase, type Database } from 'firebase/database';

const DEFAULT_RTDB_URL = 'https://anti-theft-exam-default-rtdb.firebaseio.com';
const STORAGE_RTDB_KEY = 'shieldexam_rtdb_url';

export function getDatabaseUrl(): string {
  const fromStorage =
    typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_RTDB_KEY) : null;
  const fromEnv = import.meta.env.VITE_FIREBASE_DATABASE_URL as string | undefined;
  return (fromStorage || fromEnv || DEFAULT_RTDB_URL).trim().replace(/\/+$/, '');
}

export function setCustomDatabaseUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const cleaned = url.trim().replace(/\/+$/, '');
  if (!cleaned) {
    window.localStorage.removeItem(STORAGE_RTDB_KEY);
  } else {
    window.localStorage.setItem(STORAGE_RTDB_KEY, cleaned);
  }
}

export const firebaseConfig = {
  apiKey: 'AIzaSyActOsLr6_WDD4TyeOljxTwgtwRMtvKWOA',
  authDomain: 'anti-theft-exam.firebaseapp.com',
  projectId: 'anti-theft-exam',
  storageBucket: 'anti-theft-exam.firebasestorage.app',
  messagingSenderId: '611752280865',
  appId: '1:611752280865:web:ba426384d07ab144073460',
  measurementId: 'G-GG82S5HLMR',
  databaseURL: getDatabaseUrl(),
};

export const app: FirebaseApp = initializeApp(firebaseConfig);
export const db: Database = getDatabase(app, firebaseConfig.databaseURL);

// Initialize Analytics safely in supported browser environments
if (typeof window !== 'undefined') {
  isSupported()
    .then((supported) => {
      if (supported) {
        getAnalytics(app);
      }
    })
    .catch(() => {
      // Ignore analytics errors when blocked by browser privacy extensions
    });
}
