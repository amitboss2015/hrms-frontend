import { auth } from '../config/firebase';

/** Web SDK is preconfigured in `src/config/firebase.js` (same project as Prop Intel). */
export function isFirebaseConfigured() {
  return Boolean(auth?.app?.options?.apiKey && auth?.app?.options?.projectId);
}

export function getFirebaseAuth() {
  if (!isFirebaseConfigured()) {
    throw new Error('Firebase Auth is not initialized. Check src/config/firebase.js');
  }
  return auth;
}
