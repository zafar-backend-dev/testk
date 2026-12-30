import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import { auth } from './firebase';

const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

export function initFirebaseAuth(
  onChange: (user: User | null) => void,
): () => void {
  return onAuthStateChanged(auth, onChange);
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function getCurrentIdToken(): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken();
}

export async function signOutFirebase(): Promise<void> {
  await auth.signOut();
}

export function getCurrentFirebaseUser(): User | null {
  return auth.currentUser;
}

// Keep lightweight alias for backwards compatibility in any leftover caller
export async function signOutGoogle(): Promise<void> {
  await signOutFirebase();
}
