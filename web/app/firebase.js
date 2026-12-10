// Lazy Firebase 11.1.0 Modular Connector (loads Auth, Firestore, Functions only when needed)
import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js';

const firebaseConfig = {
  apiKey: 'AIzaSyDKVaK8srajx2PKU1QSmW2igMLySz5rMVI',
  appId: '1:34496743352:web:pos-podda',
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
