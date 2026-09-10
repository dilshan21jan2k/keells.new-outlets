/* ============================================================
   KEELLS NEW OUTLET TRACKER — Data layer (single source of truth)
   Every Firestore read/write goes through here. UI code never
   talks to the database directly; live views use onSnapshot so
   changes appear across tabs without a refresh.

   Collections
     users/{uid}            account profile + access flags
     allowedEmails/{key}    pre-approved emails (registration gate)
     outlets/{id}           the outlet records
     logins/{auto}          login history (30-day retention)
     settings/admin         admin dashboard credentials (hashed)
     settings/assumptions   financial assumptions
     shares/{token}         view-only share links (which tabs are shared)
   ============================================================ */

import { db as primaryDb } from "./firebase.js";
import {
  collection, doc, getDoc, getDocs, addDoc, setDoc, updateDoc, deleteDoc,
  onSnapshot, query, where, orderBy, writeBatch, serverTimestamp, Timestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { DEFAULT_ASSUMPTIONS } from "./constants.js";

/* Which Firestore instance every call below uses. Normally the primary app;
   a view-only share page swaps in its own isolated instance via useDb() so
   the anonymous share session can never disturb a staff sign-in. */
let DB = primaryDb;
export function useDb(instance){ DB = instance || primaryDb; }

/* ---------- small utils ---------- */
export const emailKey = e => String(e || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "_");
export async function sha256(text){
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

/* ============================================================
   USER PROFILES  (users/{uid})
   ============================================================ */
export async function getUserProfile(uid){
  const s = await getDoc(doc(DB, "users", uid));
  return s.exists() ? { id: s.id, ...s.data() } : null;
}
export async function saveUserProfile(uid, data){
  await setDoc(doc(DB, "users", uid), { ...data, updatedAt: serverTimestamp() }, { merge: true });
}
export async function saveUserProfileWithMeta(uid, data){
  await setDoc(doc(DB, "users", uid),
    { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true });
}
export function watchUserProfile(uid, cb){
  return onSnapshot(doc(DB, "users", uid), s => cb(s.exists() ? { id: s.id, ...s.data() } : null));
}
export function listenUsers(cb){
  return onSnapshot(query(collection(DB, "users"), orderBy("createdAt", "desc")),
    snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() }))));
}
export async function setUserFlag(uid, patch){
  await updateDoc(doc(DB, "users", uid), { ...patch, updatedAt: serverTimestamp() });
}
export async function removeUserDoc(uid){
  await deleteDoc(doc(DB, "users", uid));
}

/* Effective block check — supports both "block until manually unblocked"
   (blocked:true, blockUntil:null) and "timed block" (blocked:true,
   blockUntil:<future ts>). A timed block auto-expires. */
export function blockState(profile){
  if (!profile) return { blocked:false, until:null, expired:false };
  if (!profile.blocked) return { blocked:false, until:null, expired:false };
  const until = profile.blockUntil ? ms(profile.blockUntil) : null;
  if (until && Date.now() >= until) return { blocked:false, until, expired:true };
  return { blocked:true, until, expired:false };
}
function ms(t){ if(!t) return null; if(typeof t==="number") return t; if(t.toMillis) return t.toMillis(); if(t.seconds) return t.seconds*1000; const d=new Date(t); return isNaN(d)?null:d.getTime(); }

/* ============================================================
   EMAIL ALLOWLIST  (allowedEmails/{key})  — registration gate
   A user can only create an account if an admin has pre-added
   their email here. `used` flips true once they register.
   ============================================================ */
export async function isEmailAllowed(email){
  const s = await getDoc(doc(DB, "allowedEmails", emailKey(email)));
  return s.exists() ? { id: s.id, ...s.data() } : null;
}
export async function addAllowedEmail(email, note){
  const e = String(email||"").trim().toLowerCase();
  await setDoc(doc(DB, "allowedEmails", emailKey(e)),
    { email: e, note: note || "", used: false, addedAt: serverTimestamp() }, { merge: true });
}
export async function markEmailUsed(email){
  await setDoc(doc(DB, "allowedEmails", emailKey(email)), { used: true }, { merge: true });
}
export async function removeAllowedEmail(email){
  await deleteDoc(doc(DB, "allowedEmails", emailKey(email)));
}
export function listenAllowedEmails(cb){
  return onSnapshot(query(collection(DB, "allowedEmails"), orderBy("addedAt", "desc")),
    snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() }))));
}

/* ============================================================
   OUTLETS  (outlets/{id})
   ============================================================ */
export async function saveOutlet(outletId, data){
  const ref = outletId ? doc(DB, "outlets", outletId) : doc(collection(DB, "outlets"));
  await setDoc(ref, { ...data, updatedAt: serverTimestamp(),
                      createdAt: data.createdAt || serverTimestamp() }, { merge: true });
  return ref.id;
}
export async function deleteOutlet(outletId){ await deleteDoc(doc(DB, "outlets", outletId)); }
export function listenOutlets(cb){
  return onSnapshot(collection(DB, "outlets"),
    snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() }))));
}
export async function getOutlets(){
  const snap = await getDocs(collection(DB, "outlets"));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

/* ============================================================
   FINANCIAL ASSUMPTIONS  (settings/assumptions)
   ============================================================ */
export async function getAssumptions(){
  const s = await getDoc(doc(DB, "settings", "assumptions"));
  return s.exists() ? { ...DEFAULT_ASSUMPTIONS, ...s.data() } : { ...DEFAULT_ASSUMPTIONS };
}
export function listenAssumptions(cb){
  return onSnapshot(doc(DB, "settings", "assumptions"),
    s => cb(s.exists() ? { ...DEFAULT_ASSUMPTIONS, ...s.data() } : { ...DEFAULT_ASSUMPTIONS }));
}
export async function saveAssumptions(a){
  await setDoc(doc(DB, "settings", "assumptions"), { ...a, updatedAt: serverTimestamp() }, { merge: true });
}

/* ============================================================
   LOGIN HISTORY  (logins/{auto}) — 30-day retention
   ============================================================ */
const LOGIN_RETENTION_DAYS = 30;
const loginCutoff = () => Timestamp.fromMillis(Date.now() - LOGIN_RETENTION_DAYS*24*60*60*1000);
export async function purgeOldLogins(){
  try {
    const snap = await getDocs(query(collection(DB, "logins"), where("at", "<", loginCutoff())));
    if (snap.empty) return;
    const batch = writeBatch(DB); snap.docs.forEach(d => batch.delete(d.ref)); await batch.commit();
  } catch(e){ console.warn("purge logins failed", e); }
}
export async function recordLogin(uid, name, role, avatar, firstName, lastName){
  try {
    await addDoc(collection(DB, "logins"), { uid, name:name||"", firstName:firstName||"", lastName:lastName||"",
      role:role||"", avatar:avatar||"", at: serverTimestamp() });
    await setDoc(doc(DB, "users", uid), { lastLoginAt: serverTimestamp(), kicked: false }, { merge: true });
    purgeOldLogins();
  } catch(e){ console.warn("login record failed", e); }
}
export function listenRecentLogins(cb, days = LOGIN_RETENTION_DAYS){
  const cutoff = Timestamp.fromMillis(Date.now() - days*24*60*60*1000);
  return onSnapshot(query(collection(DB, "logins"), where("at", ">=", cutoff), orderBy("at", "desc")),
    snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() }))));
}

/* ============================================================
   VIEW-ONLY SHARE LINKS  (shares/{token})
   A share doc records which tabs a recipient may see. The link
   carries only the token; revoking the doc kills the link.
   ============================================================ */
const SHARE_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";     // no look-alike chars
export function newShareToken(len = 22){
  const r = new Uint8Array(len); crypto.getRandomValues(r);
  return [...r].map(b => SHARE_ALPHABET[b % SHARE_ALPHABET.length]).join("");
}
export async function createShare(token, tabs, label, createdBy, note){
  await setDoc(doc(DB, "shares", token), {
    tabs: Array.isArray(tabs) ? tabs : [],
    label: label || "", createdBy: createdBy || "", note: note || "",
    active: true, createdAt: serverTimestamp()
  });
  return token;
}
export async function getShare(token){
  if (!token) return null;
  const s = await getDoc(doc(DB, "shares", token));
  return s.exists() ? { id: s.id, ...s.data() } : null;
}
/* live view of a single share — lets a viewer's page react the instant a link
   is disabled or terminated, without waiting for a refresh */
export function listenShare(token, cb){
  return onSnapshot(doc(DB, "shares", token),
    s => cb(s.exists() ? { id: s.id, ...s.data() } : null),
    () => cb(null));                                   // permission lost / deleted → treat as gone
}
export function listenShares(cb){
  return onSnapshot(query(collection(DB, "shares"), orderBy("createdAt", "desc")),
    snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() }))));
}
export async function setShareActive(token, active){    // temporary disable / re-enable
  await updateDoc(doc(DB, "shares", token), { active: !!active, updatedAt: serverTimestamp() });
}
export async function revokeShare(token){ await deleteDoc(doc(DB, "shares", token)); }   // permanent

/* ============================================================
   ADMIN CREDENTIALS  (settings/admin) — password stored SHA-256
   ============================================================ */
const ADMIN_DEFAULT_USER = "admin@keells";
const ADMIN_DEFAULT_PASS = "keellsOT@26";
export async function verifyAdmin(username, password){
  const s = await getDoc(doc(DB, "settings", "admin"));
  const hash = await sha256(password);
  if (s.exists()){
    const a = s.data();
    return username === a.username && hash === a.passHash;
  }
  if (username === ADMIN_DEFAULT_USER && password === ADMIN_DEFAULT_PASS){
    await setDoc(doc(DB, "settings", "admin"), { username, passHash: hash, updatedAt: serverTimestamp() });
    return true;
  }
  return false;
}
export async function saveAdminCreds(username, password){
  await setDoc(doc(DB, "settings", "admin"),
    { username, passHash: await sha256(password), updatedAt: serverTimestamp() });
}
