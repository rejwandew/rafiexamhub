import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { get, ref, set as dbSet } from 'firebase/database';
import { app, db } from './firebase';
import { getAuth } from 'firebase/auth';

export const auth = getAuth(app);

/** The single owner/admin email - you can manage additional admins in Firebase yourself. */
export const OWNER_ADMIN_EMAIL = 'rejwandew92@gmail.com';

export type AppRole = 'admin' | 'student' | 'pending';

export interface AppUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: AppRole;
}

/**
 * Ensures the given Google user exists in either the `admins` or `students` node.
 * - Admins: emails listed under `admins/{emailKey}` in RTDB, or the owner email.
 * - Everyone else is auto-registered into `students/{uid}`.
 */
async function resolveRole(user: User): Promise<AppRole> {
  const email = (user.email || '').toLowerCase();
  const emailKey = email.replace(/[.#$\[\]/]/g, '_');

  try {
    const adminSnap = await get(ref(db, `admins/${emailKey}`));
    if (adminSnap.exists()) return 'admin';
    // Owner is always an admin - self-register the owner node on first sign-in.
    if (email === OWNER_ADMIN_EMAIL) {
      await setAdminNode(user);
      return 'admin';
    }
  } catch {
    // Rules may block reads; fall through to student registration
  }

  // Register/refresh the student record (rest of everyone)
  try {
    const studentRef = ref(db, `students/${user.uid}`);
    const snap = await get(studentRef);
    const base = {
      uid: user.uid,
      email,
      displayName: user.displayName || email.split('@')[0],
      photoURL: user.photoURL || '',
      lastSeenAt: Date.now(),
    };
    if (snap.exists()) {
      // Refresh lastSeen only; preserve existing fields
      const existing = snap.val() || {};
      await setExisting(studentRef, { ...existing, lastSeenAt: base.lastSeenAt });
    } else {
      await setExisting(studentRef, base);
    }
  } catch {
    // Non-fatal: continue with student role even if write failed
  }

  return 'student';
}

async function setAdminNode(user: User): Promise<void> {
  const email = (user.email || '').toLowerCase();
  const emailKey = email.replace(/[.#$\[\]/]/g, '_');
  await setExisting(ref(db, `admins/${emailKey}`), {
    uid: user.uid,
    email,
    displayName: user.displayName || '',
    createdAt: Date.now(),
  });
}

/** Small wrapper so we can use `set` without importing everywhere. */
async function setExisting(r: ReturnType<typeof ref>, value: unknown): Promise<void> {
  await dbSet(r, value);
}

export async function signInWithGoogle(): Promise<void> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  await signInWithPopup(auth, provider);
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuth(
  onUser: (user: AppUser | null) => void
): () => void {
  return onAuthStateChanged(auth, async (user) => {
    if (!user) {
      onUser(null);
      return;
    }
    const role = await resolveRole(user);
    onUser({
      uid: user.uid,
      email: (user.email || '').toLowerCase(),
      displayName: user.displayName || (user.email || '').split('@')[0],
      photoURL: user.photoURL || '',
      role,
    });
  });
}
