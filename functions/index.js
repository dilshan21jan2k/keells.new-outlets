/* ============================================================================
   Keells New Outlet Tracker — server-side cleanup
   ----------------------------------------------------------------------------
   THE PROBLEM THIS SOLVES
   The admin "Remove user" button (in the browser) can only delete the user's
   Firestore profile. The Firebase web SDK is not allowed to delete *another*
   person's Authentication account — only the Admin SDK can. So without this
   function, a removed user's Auth account lingers, and when their email is
   re-approved and they try to register again, Firebase replies
   "email already in use" and registration fails.

   This function listens for a users/{uid} profile being deleted and then
   deletes the matching Authentication account, freeing the email for reuse.

   DEPLOY:  firebase deploy --only functions
   (Cloud Functions require the Blaze pay-as-you-go plan. If you stay on the
    free Spark plan, instead delete the user manually in the Firebase console
    under Authentication → Users after clicking "Remove".)
   ============================================================================ */

const { onDocumentDeleted } = require("firebase-functions/v2/firestore");
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");

initializeApp();

exports.deleteAuthUserOnProfileDelete = onDocumentDeleted("users/{uid}", async (event) => {
  const uid = event.params.uid;
  try {
    await getAuth().deleteUser(uid);
    console.log("Deleted Authentication account for removed user:", uid);
  } catch (err) {
    if (err && err.code === "auth/user-not-found") return; // already gone — nothing to do
    console.error("Could not delete Authentication account for", uid, err);
  }
});
