import {
  initializeRecaptchaConfig,
  RecaptchaVerifier,
  signInWithPhoneNumber,
} from 'firebase/auth';
import { getFirebaseAuth } from './firebase.js';

let recaptchaVerifier = null;
let confirmation = null;
let recaptchaConfigInitPromise = null;

/** Firebase console test numbers — no real SMS is ever sent for these. */
const FIREBASE_TEST_PHONES = {
  '+919999000001': '654321',
};

function toE164India(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  let local = digits;
  if (local.length === 12 && local.startsWith('91')) local = local.slice(2);
  if (local.length === 11 && local.startsWith('0')) local = local.slice(1);
  if (local.length !== 10) {
    throw new Error('Enter a valid 10-digit Indian mobile number');
  }
  return `+91${local}`;
}

async function ensureRecaptchaConfig(auth) {
  if (auth.settings.appVerificationDisabledForTesting) return;
  if (!recaptchaConfigInitPromise) {
    recaptchaConfigInitPromise = (async () => {
      try {
        await initializeRecaptchaConfig(auth);
      } catch (err) {
        // Expected when Identity Platform has no Enterprise recaptchaKey yet.
        console.warn('[Firebase] initializeRecaptchaConfig skipped/failed', err?.message || err);
        recaptchaConfigInitPromise = null;
      }
    })();
  }
  await recaptchaConfigInitPromise;
}

export async function ensureRecaptcha(containerOrButtonId = 'firebase-send-otp') {
  const auth = getFirebaseAuth();
  await ensureRecaptchaConfig(auth);

  if (recaptchaVerifier) return recaptchaVerifier;

  const el = document.getElementById(containerOrButtonId);
  if (!el) {
    throw new Error(`Missing reCAPTCHA element #${containerOrButtonId}`);
  }

  recaptchaVerifier = new RecaptchaVerifier(auth, containerOrButtonId, {
    size: 'invisible',
    callback: () => {},
    'expired-callback': () => {
      try {
        recaptchaVerifier?.clear();
      } catch {
        /* ignore */
      }
      recaptchaVerifier = null;
    },
  });

  await recaptchaVerifier.render();
  return recaptchaVerifier;
}

export function clearRecaptcha() {
  try {
    recaptchaVerifier?.clear();
  } catch {
    /* ignore */
  }
  recaptchaVerifier = null;
}

export async function sendFirebaseOtp(phone, containerOrButtonId = 'firebase-send-otp') {
  const auth = getFirebaseAuth();
  const e164 = toE164India(phone);

  try {
    const verifier = await ensureRecaptcha(containerOrButtonId);
    confirmation = await signInWithPhoneNumber(auth, e164, verifier);
    const testCode = FIREBASE_TEST_PHONES[e164];
    return {
      phone: e164.replace('+91', ''),
      message: testCode
        ? `No SMS for Firebase test number ${e164}. Enter OTP ${testCode} to continue.`
        : `OTP sent to ${e164}`,
    };
  } catch (err) {
    clearRecaptcha();
    throw err;
  }
}

export async function verifyFirebaseOtp(otp) {
  if (!confirmation) {
    throw new Error('Request an OTP first');
  }
  const result = await confirmation.confirm(String(otp || '').trim());
  const idToken = await result.user.getIdToken();
  confirmation = null;
  return idToken;
}

export async function resendFirebaseOtp(phone, containerOrButtonId = 'firebase-send-otp') {
  clearRecaptcha();
  return sendFirebaseOtp(phone, containerOrButtonId);
}

export function mapFirebaseError(err) {
  const message = err?.message || String(err || 'Something went wrong');
  if (message.includes('auth/invalid-phone-number')) return 'Invalid phone number';
  if (message.includes('auth/too-many-requests')) return 'Too many attempts. Try again later.';
  if (message.includes('auth/invalid-verification-code') || message.includes('INVALID_CODE')) {
    return 'Wrong OTP. Check the SMS (or the fixed test OTP) and try again.';
  }
  if (message.includes('auth/code-expired') || message.includes('SESSION_EXPIRED')) {
    return 'OTP expired. Request a new one.';
  }
  if (message.includes('auth/unauthorized-domain')) {
    return 'This domain is not authorized in Firebase. Add chandrahr.in under Authorized domains.';
  }
  if (message.includes('auth/captcha-check-failed') || message.includes('CAPTCHA_CHECK_FAILED')) {
    return 'Phone SMS captcha failed. We will try sending the code to your email instead — click Continue again if needed.';
  }
  if (message.includes('auth/invalid-app-credential') || message.includes('INVALID_APP_CREDENTIAL')) {
    return 'Phone verification failed (app credential). Use test number 9999000001 / OTP 654321, or check Firebase phone auth setup.';
  }
  if (message.includes('auth/billing-not-enabled') || message.includes('BILLING_NOT_ENABLED')) {
    return 'Firebase billing is not enabled for SMS. Contact support or use the test number.';
  }
  if (message.includes('auth/operation-not-allowed')) {
    return 'Phone sign-in is not enabled in Firebase. Enable Phone under Authentication → Sign-in method.';
  }
  return message;
}
