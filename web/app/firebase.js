// Lazy Firebase 11.1.0 Modular Connector (loads Auth, Firestore, Functions only when needed)
import { initializeApp, getApps, deleteApp } from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js';

export const firebaseConfig = {
  apiKey: 'AIzaSyDKVaK8srajx2PKU1QSmW2igMLySz5rMVI',
  appId: '1:34496743352:web:69f231b13c3c3031c8b14d',
  messagingSenderId: '34496743352',
  projectId: 'pos-podda',
  authDomain: 'pos-podda.firebaseapp.com',
  storageBucket: 'pos-podda.firebasestorage.app'
};

export const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);

let _authMod = null;
let _auth = null;
export async function getAuthModule() {
  if (!_authMod) {
    _authMod = await import('https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js');
    _auth = _authMod.getAuth(app);
  }
  return { auth: _auth, ..._authMod };
}

let _fsMod = null;
let _db = null;
export async function getFirestoreModule() {
  if (!_fsMod) {
    _fsMod = await import('https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js');
    try {
      _db = _fsMod.initializeFirestore(app, {
        localCache: _fsMod.persistentLocalCache({
          tabManager: _fsMod.persistentMultipleTabManager()
        })
      });
    } catch (e) {
      // Fallback for Safari Private Mode or already-initialized instance
      _db = _fsMod.getFirestore(app);
    }
  }
  return { db: _db, ..._fsMod };
}

let _fnMod = null;
let _functions = null;
export async function getFunctionsModule() {
  if (!_fnMod) {
    _fnMod = await import('https://www.gstatic.com/firebasejs/11.1.0/firebase-functions.js');
    _functions = _fnMod.getFunctions(app);
  }
  return { functions: _functions, ..._fnMod };
}

export async function createSecondaryEmployeeAuth(email, password) {
  const { getAuth, createUserWithEmailAndPassword, signOut } = await import('https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js');
  const secApp = initializeApp(firebaseConfig, 'staff-creator-' + Date.now());
  const secAuth = getAuth(secApp);
  try {
    const cred = await createUserWithEmailAndPassword(secAuth, email, password);
    return cred.user.uid;
  } finally {
    try { await signOut(secAuth); } catch {}
    try { await deleteApp(secApp); } catch {}
  }
}

export async function commitOfflineSafe(writePromise, timeoutMs = 2500) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    Promise.resolve(writePromise).catch(() => {});
    return { queuedOffline: true };
  }
  let timer = null;
  let timedOut = false;
  const guarded = Promise.resolve(writePromise).then((val) => ({ queuedOffline: false, val }));
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => {
      timedOut = true;
      guarded.catch(() => {});
      resolve({ queuedOffline: true });
    }, timeoutMs);
  });
  try {
    return await Promise.race([guarded, timeout]);
  } finally {
    if (timer !== null) clearTimeout(timer);
    if (timedOut) guarded.catch(() => {});
  }
}

export async function getDocOfflineFirst(docRef) {
  const { getDoc, getDocFromCache } = await getFirestoreModule();
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    try { return await getDocFromCache(docRef); } catch {}
  }
  try {
    return await getDoc(docRef);
  } catch (err) {
    try { return await getDocFromCache(docRef); } catch { throw err; }
  }
}

export async function getDocsOfflineFirst(q) {
  const { getDocs, getDocsFromCache } = await getFirestoreModule();
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    try { return await getDocsFromCache(q); } catch {}
  }
  try {
    return await getDocs(q);
  } catch (err) {
    try { return await getDocsFromCache(q); } catch { throw err; }
  }
}
