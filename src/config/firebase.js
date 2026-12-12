import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

/**
 * Web client for Firebase project propertyintel-dcd1a (project number 289956800781).
 * Hosts chandrahr.in / www.chandrahr.in / localhost must be in Firebase Auth → Settings → Authorized domains.
 * Enable Google under Authentication → Sign-in method (used by Continue with Google).
 * Live SMS: use any Indian number NOT listed as a Firebase "Phone numbers for testing".
 * Only this fictional test phone skips SMS: +919999000001 → OTP 654321
 */
const firebaseConfig = {
  apiKey: "AIzaSyBZnI58HsgMZeRBZkcLt4Yc3qUin2IiV3Q",
  authDomain: "propertyintel-dcd1a.firebaseapp.com",
  projectId: "propertyintel-dcd1a",
  storageBucket: "propertyintel-dcd1a.firebasestorage.app",
  messagingSenderId: "289956800781",
  appId: "1:289956800781:web:e67f534986b6a356efa844",
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

/**
 * Localhost only: skip app verification (dev convenience).
 * Production (chandrahr.in) always uses real reCAPTCHA + live SMS.
 */
if (typeof window !== "undefined") {
  const host = window.location.hostname;
  const isLocal = host === "localhost" || host === "127.0.0.1";
  if (isLocal) {
    auth.settings.appVerificationDisabledForTesting = true;
  }
  // eslint-disable-next-line no-console
  console.info("[Firebase] initialized", {
    projectId: app.options.projectId,
    authDomain: app.options.authDomain,
    appId: app.options.appId,
    messagingSenderId: app.options.messagingSenderId,
    apiKeyPrefix: String(app.options.apiKey || "").slice(0, 8) + "…",
    appsCount: getApps().length,
    hostname: host,
    liveSmsMode: !isLocal,
    appVerificationDisabledForTesting: auth.settings.appVerificationDisabledForTesting === true,
  });
}
