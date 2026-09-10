# Keells — New Outlet Tracker

A confidential web app for the Keells Projects Department to track the year's new
outlet openings: planned vs actual opening months, first-full-month-of-sales,
delays/advances, estimated revenue at risk, trends, and decision support — a
visual replacement for the Excel workbook.

Built as plain HTML / CSS / JavaScript with Firebase (Auth + Firestore) loaded
straight from the CDN. **No build step, no npm, nothing to compile** — it's a
static site you can host anywhere.

---

## What's inside

```
outlet-tracker/
├── index.html          → redirects to the sign-in screen
├── auth.html           → sign in / sign up / admin login + sign-in animation
├── admin.html          → admin dashboard (users, approved emails, history, security)
├── app.html            → the tracker (Dashboard, Outlets, Financials, Trends, Decisions)
├── firestore.rules     → security rules to deploy to Firestore
├── css/style.css       → the shared design system
├── js/
│   ├── firebase.js     → Firebase config + initialisation
│   ├── db.js           → every database read/write (single source of truth)
│   ├── auth.js         → app-page guard, header, profile menu, block/kick enforcement
│   ├── seed.js         → initial 26 outlets (from the HOD's sheet) + default assumptions
│   └── avatars.js      → the avatar set
└── assets/             → logos, background, avatars
```

---

## One-time Firebase setup

You've already created the `keells-new-outlet-tracker` project and its config is
in `js/firebase.js`. Finish wiring it up in the [Firebase console](https://console.firebase.google.com/):

1. **Authentication → Sign-in method →** enable **Email/Password**.
2. **Firestore Database →** create a database (Production mode is fine — the
   rules below take over).
3. **Firestore → Rules →** paste the contents of `firestore.rules` and **Publish**.
   (Or, with the Firebase CLI: `firebase deploy --only firestore:rules`.)

That's it — the outlet records seed themselves into Firestore automatically the
first time a signed-in user opens the tracker.

> **About the API key in `firebase.js`:** a Firebase web API key is **meant** to
> be public — it only identifies the project, it does not grant access. Your
> actual protection comes from the Firestore rules and Auth, not from hiding this
> key. (See Firebase's docs on "Is it safe to expose Firebase config?")

---

## Running it locally

Firebase modules need to be served over **http://**, not opened as a `file://`
path. Use any static server, e.g. the **Live Server** VS Code extension, or:

```bash
# from inside the outlet-tracker folder
python3 -m http.server 5500
# then open http://localhost:5500
```

---

## Deploying

The repo includes a `firebase.json` that wires up hosting, the Firestore rules,
and the cleanup function together.

**Firebase Hosting**
```bash
npm install -g firebase-tools
firebase login
firebase use --add        # pick your keells-new-outlet-tracker project
firebase deploy --only hosting,firestore:rules
```

**GitHub Pages** — push the folder to a repo and enable Pages on the branch.
Any static host (Netlify, Vercel, internal server) works too — the app itself
has no backend. The one optional server-side piece is the cleanup function below.

---

## Removing users & reusing an email

When you click **Remove** on a user, the browser deletes their Firestore profile.
It **cannot** delete their Firebase *Authentication* account, though — the web
SDK is only allowed to delete the currently signed-in user, never someone else.
If that Authentication account is left behind, re-approving the same email and
trying to register again fails with *"email already in use."*

Two ways to handle it:

1. **Automatic (recommended)** — deploy the included Cloud Function once:
   ```bash
   cd functions && npm install && cd ..
   firebase deploy --only functions
   ```
   It listens for a profile being removed and deletes the matching Authentication
   account, so the email is immediately free to re-approve and re-register.
   *(Cloud Functions need the Blaze pay-as-you-go plan; the actual usage here is
   tiny and well within the free tier.)*

2. **Manual (no Blaze)** — after clicking Remove, also delete the person in the
   Firebase console under **Authentication → Users**. Then re-approve their email
   and they can register again.

---

## How access works (the part the HOD asked for)

Nobody can self-register just by having the link. The flow is:

1. **Admin approves an email.** In the admin dashboard → *Approved Emails*, the
   admin adds the person's email address to the allow-list.
2. **The person registers.** On the sign-up screen they enter that email; the
   system checks it's approved (and not already used) before letting them
   continue to create their account — name, role, avatar, password.
3. **They sign in straight away.** No email-verification step — once the account
   is created they can sign in immediately with the animated welcome. Access is
   gated by the admin approving the email in the first place.

### Admin dashboard
- **Overview** — registered users, active in last 24h, pending approved emails, blocked count, recent logins.
- **Manage Users** — block a user for **1 hour / 1 day / 7 days / 30 days / until manually unblocked**, unblock, kick out (forces an immediate sign-out everywhere), or remove the account. Removal deletes their profile; see *Removing users & reusing an email* below for how the matching login is cleaned up.
- **Approved Emails** — manage the registration allow-list.
- **Login History** — a rolling 30-day record.
- **Security** — change the admin username/password.

**Default admin login:** `admin@keells` / `keellsOT@26`
**→ Change this immediately** in *Security* after your first login.

---

## The tracker (app.html)

- **Dashboard** — headline counts (on track / delayed / advanced), planned-vs-actual openings by month, status split, format mix, and a "needs attention" list.
- **Outlets** — every outlet with a **year classifier**, status/format filters, search, and sorting (by planned month, name, variance, estimated loss, or status). Click any row for a full detail panel including its estimated delay impact.
- **Financials** — estimated **lost turnover and gross profit** from delays (delay months × the format's expected monthly turnover), per-outlet breakdown, and an **editable assumptions** panel that syncs live to everyone.
- **Trends** — cumulative openings (planned pace vs actual), variance distribution, lost-turnover by format, and an auto-generated read-out.
- **Decisions** — a prioritised agenda: which slips to recover, placeholders to confirm, missing data to capture, early openings to capitalise on.

> **The financial assumptions are placeholders** (expected monthly turnover per
> format, gross margin). Confirm the real figures with Finance in *Financials →
> Assumptions* before sharing any numbers — every estimate on the page flows
> from them.

---

## Security model & hardening

The confidential outlet data and financial assumptions are locked behind Firebase
Auth — **only a signed-in account can read them** (and an account only exists
if an admin approved the email), enforced in
`firestore.rules`.

The **admin dashboard authenticates at the application level** (a hashed password
in `settings/admin` + a session flag), not via Firebase Auth. This mirrors the
moonshot system and keeps the admin self-contained, but it means the rules can't
distinguish "the admin client" from "any client" for the plumbing collections it
touches (`users`, `allowedEmails`, `settings`, `logins`). Those are intentionally
left open in the rules, with comments explaining each one.

For a stricter production posture, move the privileged writes server-side and
gate them on an admin claim:

1. Add a Cloud Function (Admin SDK) for block/kick/remove and allow-list edits, **or** set a Firebase Auth **custom claim** `admin: true` on real admin accounts.
2. Then tighten the rules, e.g.
   ```
   match /users/{uid} {
     allow update, delete: if request.auth.token.admin == true || request.auth.uid == uid;
   }
   match /allowedEmails/{key} {
     allow write: if request.auth.token.admin == true;
   }
   ```

This keeps everything else (no build step, static hosting) exactly as is.

---

*Keells · Projects Department — Confidential. FY 2026/27.*
