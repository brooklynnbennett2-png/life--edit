// Cloud storage: Firebase Auth + Firestore with offline cache.
import { COLLECTIONS } from './store.js';
const V = 'https://www.gstatic.com/firebasejs/13.5.1/';

export async function createCloudStore(config) {
  const [{ initializeApp }, A, F] = await Promise.all(
    ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'].map(f => import(V + f)));
  const app = initializeApp(config);
  const auth = A.getAuth(app);
  const db = F.initializeFirestore(app, {
    localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }),
  });
  let uid = null, statusCb = () => {};
  const profileRef = () => F.doc(db, 'users', uid, 'meta', 'profile');
  const col = c => F.collection(db, 'users', uid, c);
  const ref = (c, id) => F.doc(db, 'users', uid, c, id);
  const fail = e => statusCb('error', e.code === 'permission-denied'
    ? 'The database refused that. Check that firestore.rules is published.' : 'Could not save: ' + e.message);
  // Writes are not awaited: offline, they queue and finish when you reconnect.
  const track = p => { statusCb(navigator.onLine ? 'saving' : 'offline'); p.catch(fail); };

  return {
    mode: 'cloud',
    onAuth(cb) { A.onAuthStateChanged(auth, u => { uid = u?.uid || null; cb(u ? { email: u.email } : null); }); },
    onStatus(cb) { statusCb = cb; },
    signIn: (e, p) => A.signInWithEmailAndPassword(auth, e, p),
    signUp: (e, p) => A.createUserWithEmailAndPassword(auth, e, p),
    resetPassword: e => A.sendPasswordResetEmail(auth, e),
    async signOut() { // also clears the offline copy from this device
      await A.signOut(auth);
      try { await F.terminate(db); await F.clearIndexedDbPersistence(db); } catch { /* another tab is open */ }
      location.reload();
    },
    subscribe(c, fn) {
      const isProfile = c === 'profile';
      return F.onSnapshot(isProfile ? profileRef() : col(c), { includeMetadataChanges: true }, s => {
        statusCb(!navigator.onLine ? 'offline' : s.metadata.hasPendingWrites ? 'saving' : s.metadata.fromCache ? 'connecting' : 'synced');
        if (!isProfile) return fn(s.docs.map(d => ({ id: d.id, ...d.data() })));
        if (s.exists()) fn(s.data());
        else if (!s.metadata.fromCache) fn(null); // only trust "no profile" from the server
      }, fail);
    },
    saveProfile: patch => track(F.setDoc(profileRef(), patch, { merge: true })),
    add(c, data) { const r = F.doc(col(c)); track(F.setDoc(r, data)); return r.id; },
    put: (c, id, data) => track(F.setDoc(ref(c, id), data)),
    update: (c, id, patch) => track(F.updateDoc(ref(c, id), patch)),
    remove: (c, id) => track(F.deleteDoc(ref(c, id))),
    async exportAll() {
      const out = { profile: (await F.getDoc(profileRef())).data() || null };
      for (const c of COLLECTIONS) out[c] = (await F.getDocs(col(c))).docs.map(d => ({ id: d.id, ...d.data() }));
      return out;
    },
    async wipe() {
      for (const c of COLLECTIONS) for (const d of (await F.getDocs(col(c))).docs) await F.deleteDoc(d.ref);
      await F.deleteDoc(profileRef());
    },
  };
}
