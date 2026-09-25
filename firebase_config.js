/* ── firebase_config.js — cloud sync setup ──────────────────────────────
   This is the ONLY file you need to edit to turn on cloud sync (saving
   your families / mindmap / settings to the cloud so they follow you to
   any computer you sign into).

   Until you paste real values in below, the app works exactly as it
   always has — everything just stays in this browser's storage, and the
   "Cloud sync" section in Settings will say it isn't set up yet.

   ── One-time setup (about 10 minutes, all free) ──
   1. Go to https://console.firebase.google.com and create a project
      (any name is fine, e.g. "kanji-family-builder").
   2. In the project, click the "</>" (web app) icon to register a web
      app. You don't need Firebase Hosting — just registering the app is
      enough. It will show you a `firebaseConfig` object — copy its
      values into KFB_FIREBASE_CONFIG below.
   3. In the left sidebar, open Build → Authentication → click
      "Get started" → enable the "Email/Password" sign-in provider.
   4. Still in Authentication, open the "Settings" tab → "Authorized
      domains" → add the domain this app is hosted on, e.g.
      anastasijapopova.github.io (localhost is allowed by default,
      which covers opening the file directly while testing).
   5. In the left sidebar, open Build → Firestore Database → "Create
      database" → start in production mode → pick any region.
   6. Once created, open the "Rules" tab and replace the contents with:

        rules_version = '2';
        service cloud.firestore {
          match /databases/{database}/documents {
            match /users/{uid} {
              allow read, write: if request.auth != null && request.auth.uid == uid;
            }
          }
        }

      Click "Publish". This makes sure only you (signed in) can ever
      read or write your own data — nobody else's.
   7. Save this file and re-open the app. That's it — sign up for an
      account from the Settings panel on this computer, then sign into
      the same account on any other computer to pick up your data.

   Note: it's normal and safe for the apiKey below to be visible in this
   public file — Firebase web apps are designed this way. The Firestore
   rules above (not a hidden key) are what actually keep your data
   private to your account.
*/

window.KFB_FIREBASE_CONFIG = {
  apiKey: "AIzaSyAuq7Ea9GQuAffWFpzrhc0PbsbyCSKEuNE",
  authDomain: "kanji-family-builder.firebaseapp.com",
  projectId: "kanji-family-builder",
  storageBucket: "kanji-family-builder.firebasestorage.app",
  messagingSenderId: "192773348352",
  appId: "1:192773348352:web:92624bcfa9581aae338ce5",
};
