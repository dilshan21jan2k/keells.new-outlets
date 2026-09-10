/* ============================================================
   KEELLS NEW OUTLET TRACKER — Firebase connection
   gstatic CDN module build (no npm / no build step).
   Pages that use Firebase must load their <script type="module">
   and the site must be served over http:// (Live Server / Firebase
   Hosting), NOT opened as a file:// path.
   ============================================================ */

import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, signInAnonymously,
  createUserWithEmailAndPassword, sendPasswordResetEmail, signOut, updateProfile,
  updatePassword, reauthenticateWithCredential, EmailAuthProvider,
  sendEmailVerification, reload, deleteUser
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyBHQDY6LiEeh4oogqqagJqnRnKAw3tSNeg",
  authDomain: "keells-new-outlet-tracker.firebaseapp.com",
  projectId: "keells-new-outlet-tracker",
  storageBucket: "keells-new-outlet-tracker.firebasestorage.app",
  messagingSenderId: "111037247327",
  appId: "1:111037247327:web:c9390693fcd0f33efe90ea",
  measurementId: "G-9EZBHWESFZ"
};
export { firebaseConfig };

const app = initializeApp(firebaseConfig);
export const db   = getFirestore(app);
export const auth = getAuth(app);

/* ------------------------------------------------------------------
   VIEW-ONLY SHARE SESSION — isolated Firebase app.
   A share link signs the visitor in anonymously. If that ran on the
   app instance above it would REPLACE any staff session in the same
   browser (signing the real user out). Firebase namespaces its auth
   persistence per app name, so a second named app gives the share
   viewer its own separate session that never touches the staff one.
   ------------------------------------------------------------------ */
const SHARE_APP_NAME = "keells-share-view";
let _share = null;
export function shareSession(){
  if (_share) return _share;
  const sApp = getApps().find(a => a.name === SHARE_APP_NAME) || initializeApp(firebaseConfig, SHARE_APP_NAME);
  _share = { app: sApp, auth: getAuth(sApp), db: getFirestore(sApp) };
  return _share;
}

export {
  onAuthStateChanged, signInWithEmailAndPassword, signInAnonymously, createUserWithEmailAndPassword,
  sendPasswordResetEmail, signOut, updateProfile,
  updatePassword, reauthenticateWithCredential, EmailAuthProvider,
  sendEmailVerification, reload, deleteUser
};
