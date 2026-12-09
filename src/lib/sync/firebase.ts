// Завантажується лише коли користувач вмикає синхронізацію (окремий шматок бандла).
import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getRedirectResult,
  initializeAuth,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
} from 'firebase/auth';
import { Bytes, doc, getDocFromServer, getFirestore, serverTimestamp, setDoc, type Firestore } from 'firebase/firestore';
import { isFinanceData } from '../store';
import { decode, encode } from './codec';
import { FIREBASE_CONFIG } from './config';
import type { RemoteStore } from './engine';

export interface SyncUser {
  uid: string;
  email: string | null;
  name: string | null;
}

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;

function init() {
  if (!app) {
    app = initializeApp(FIREBASE_CONFIG);
    auth = initializeAuth(app, { persistence: browserLocalPersistence, popupRedirectResolver: browserPopupRedirectResolver });
    db = getFirestore(app);
    getRedirectResult(auth).catch(() => {});
  }
  return { auth: auth!, db: db! };
}

export function watchUser(cb: (u: SyncUser | null) => void): () => void {
  return onAuthStateChanged(init().auth, (u) => cb(u ? { uid: u.uid, email: u.email, name: u.displayName } : null));
}

export async function signIn(): Promise<void> {
  const { auth } = init();
  const provider = new GoogleAuthProvider();
  try {
    await signInWithPopup(auth, provider);
  } catch (e) {
    const code = (e as { code?: string }).code ?? '';
    // Якщо браузер блокує спливаюче вікно (часто у встановленому застосунку) — входимо через перенаправлення.
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider);
      return;
    }
    throw e;
  }
}

export function signOutUser(): Promise<void> {
  return signOut(init().auth);
}

export function remoteFor(uid: string): RemoteStore {
  const ref = doc(init().db, 'users', uid);
  return {
    async load() {
      const snap = await getDocFromServer(ref);
      if (!snap.exists()) return null;
      const v = snap.data() as { blob?: Bytes; rev?: string };
      if (!v.blob || !v.rev) return null;
      const data = await decode(v.blob.toUint8Array());
      if (!isFinanceData(data)) throw new Error('Пошкоджені дані в хмарі');
      return { data, rev: v.rev };
    },
    async save(data, rev) {
      await setDoc(ref, { blob: Bytes.fromUint8Array(await encode(data)), rev, updatedAt: serverTimestamp(), v: 1 });
    },
  };
}
