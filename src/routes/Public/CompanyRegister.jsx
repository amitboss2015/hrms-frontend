import React, { useState } from "react";
import { Link } from "react-router-dom";
import { isFirebaseConfigured } from "../../lib/firebase.js";
import {
  sendFirebaseOtp,
  verifyFirebaseOtp,
  resendFirebaseOtp,
  mapFirebaseError,
} from "../../lib/firebasePhoneAuth.js";

const API_BASE =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "") ||
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
    ? "http://localhost:8080/api"
    : "/api");

function isFirebasePhoneBlocked(err) {
  const message = err?.message || String(err || "");
  return (
    message.includes("auth/captcha-check-failed") ||
    message.includes("CAPTCHA_CHECK_FAILED") ||
    message.includes("auth/invalid-app-credential") ||
    message.includes("INVALID_APP_CREDENTIAL") ||
    message.includes("recaptcha") ||
    message.includes("reCAPTCHA") ||
    message.includes("Hostname match not found")
  );
}

/**
 * Free-trial signup: Email ID + Mobile only.
 * Prefer Firebase phone OTP (Prop Intel project); if reCAPTCHA/SMS is blocked,
 * fall back to server OTP delivered to the same email inbox.
 */
function CompanyRegister() {
  // 1 = form, 2 = mobile OTP, 3 = email OTP, 4 = done
  const [step, setStep] = useState(1);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [phoneAuthMode, setPhoneAuthMode] = useState("firebase"); // firebase | server
  const [firebaseIdToken, setFirebaseIdToken] = useState("");
  const [phoneToken, setPhoneToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [devOtp, setDevOtp] = useState("");
  const [doneEmail, setDoneEmail] = useState("");
  const [companyHint, setCompanyHint] = useState("");
  const [activationPath, setActivationPath] = useState("");

  const api = async (path, body) => {
    const res = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      throw new Error(data.message || "Request failed");
    }
    return data;
  };

  const sendServerPhoneOtp = async () => {
    const data = await api("/public/trial/otp/send", { channel: "PHONE", phone, email });
    setPhoneAuthMode("server");
    setFirebaseIdToken("");
    setPhoneToken("");
    setInfo(data.message || "Verification code sent");
    if (data.devOtp) setDevOtp(data.devOtp);
    setStep(2);
  };

  const startTrial = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");
    setDevOtp("");
    setLoading(true);
    try {
      if (!email.includes("@") || phone.length !== 10) {
        throw new Error("Enter a valid email and 10-digit mobile number");
      }

      // Firebase test number always uses Firebase path
      const isTestPhone = phone === "9999000001";
      if (isFirebaseConfigured() && (isTestPhone || true)) {
        try {
          const data = await sendFirebaseOtp(phone, "firebase-send-otp");
          setPhoneAuthMode("firebase");
          setInfo(data.message || "OTP sent to your mobile");
          setStep(2);
          return;
        } catch (fbErr) {
          if (isTestPhone || !isFirebasePhoneBlocked(fbErr)) {
            throw fbErr;
          }
          // Real number + Firebase captcha/SMS blocked → email the mobile OTP
          console.warn("[trial] Firebase phone blocked, falling back to email OTP", fbErr);
          await sendServerPhoneOtp();
          return;
        }
      }

      await sendServerPhoneOtp();
    } catch (err) {
      setError(mapFirebaseError(err));
    } finally {
      setLoading(false);
    }
  };

  const verifyMobileAndSendEmailOtp = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (phoneAuthMode === "firebase") {
        const idToken = await verifyFirebaseOtp(phoneOtp);
        setFirebaseIdToken(idToken);
        setPhoneToken("");
      } else {
        const verified = await api("/public/trial/otp/verify", {
          channel: "PHONE",
          phone,
          otp: phoneOtp,
        });
        setPhoneToken(verified.verifiedToken);
        setFirebaseIdToken("");
      }

      const data = await api("/public/trial/otp/send", { channel: "EMAIL", email });
      setInfo(data.message || "OTP sent to your email");
      if (data.devOtp) setDevOtp(data.devOtp);
      setStep(3);
    } catch (err) {
      const msg = err?.message || "";
      setError(msg.includes("auth/") || err?.code ? mapFirebaseError(err) : msg || mapFirebaseError(err));
    } finally {
      setLoading(false);
    }
  };

  const verifyEmailAndRegister = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const verified = await api("/public/trial/otp/verify", {
        channel: "EMAIL",
        email,
        otp: emailOtp,
      });

      const payload = {
        phone,
        email,
        emailToken: verified.verifiedToken,
      };
      if (phoneAuthMode === "firebase") {
        payload.firebaseIdToken = firebaseIdToken;
      } else {
        payload.phoneToken = phoneToken;
      }

      const reg = await api("/public/trial/register", payload);
      setDoneEmail(email);
      setCompanyHint(reg.subdomain || "");
      const msg = reg.message || "";
      const m = msg.match(/(\/activate\/[A-Za-z0-9_-]+)/);
      setActivationPath(m ? m[1] : "");
      setStep(4);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const onResendSms = async () => {
    setError("");
    setLoading(true);
    try {
      if (phoneAuthMode === "firebase") {
        const data = await resendFirebaseOtp(phone, "firebase-send-otp");
        setInfo(data.message || "OTP resent");
      } else {
        await sendServerPhoneOtp();
      }
    } catch (err) {
      if (phoneAuthMode === "firebase" && isFirebasePhoneBlocked(err)) {
        try {
          await sendServerPhoneOtp();
          return;
        } catch (fallbackErr) {
          setError(fallbackErr.message || mapFirebaseError(err));
          return;
        }
      }
      setError(mapFirebaseError(err));
    } finally {
      setLoading(false);
    }
  };

  const shell = (title, subtitle, children) => (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl p-8 w-full max-w-md">
        <div className="text-center mb-6">
          <Link to="/" className="inline-flex items-center gap-2 mb-4">
            <div className="w-12 h-12 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-xl flex items-center justify-center">
              <span className="text-xl font-bold text-white">C</span>
            </div>
            <span className="text-xl font-bold text-slate-800">ChandraHR</span>
          </Link>
          <h1 className="text-2xl font-bold text-slate-800">{title}</h1>
          <p className="text-slate-500 text-sm mt-1">{subtitle}</p>
        </div>
        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
        )}
        {info && !error && (
          <div className="mb-4 p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 text-sm">{info}</div>
        )}
        {devOtp && (
          <div className="mb-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-sm">
            Dev OTP: <strong className="tracking-widest">{devOtp}</strong>
          </div>
        )}
        {children}
        <p className="text-center text-sm text-slate-500 mt-6">
          Already have an account?{" "}
          <Link to="/login" className="text-indigo-600 font-medium hover:underline">
            Sign in
          </Link>
        </p>
        <p className="text-center text-xs text-slate-400 mt-3">
          By continuing, you agree to our Terms of Service and Privacy Policy.
        </p>
      </div>
    </div>
  );

  if (step === 4) {
    return shell(
      "Check your email",
      "Activation link sent — login details follow after you activate",
      <div className="text-center space-y-4">
        <div className="text-5xl">✉️</div>
        <p className="text-slate-600 text-sm">
          {activationPath
            ? "Email delivery is temporarily unavailable — use the activation button below."
            : <>We sent an activation link to <strong className="text-indigo-600">{doneEmail}</strong>.</>}
        </p>
        <ol className="text-left text-sm text-slate-600 space-y-2 bg-slate-50 rounded-xl p-4 border">
          <li>1. Open the activation link</li>
          <li>2. Your company workspace is created automatically</li>
          <li>3. You receive username, password, company ID &amp; login URL by email</li>
          <li>4. Sign in and start using ChandraHR</li>
        </ol>
        {companyHint && (
          <p className="text-xs text-slate-500">
            Provisional code: <code>{companyHint}</code>
          </p>
        )}
        <div className="flex flex-col gap-2 mt-2">
          {activationPath && (
            <Link
              to={activationPath}
              className="inline-block px-5 py-2.5 bg-emerald-600 text-white rounded-lg text-sm font-medium"
            >
              Activate now →
            </Link>
          )}
          <Link
            to="/login"
            className="inline-block px-5 py-2.5 bg-indigo-600 text-white rounded-lg text-sm font-medium"
          >
            Go to Login
          </Link>
        </div>
      </div>
    );
  }

  if (step === 1) {
    return shell(
      "Start your free trial",
      "Enter your email and mobile. We set up everything else for you.",
      <form onSubmit={startTrial} className="space-y-4">
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Email ID</span>
          <input
            type="email"
            className="mt-1 w-full border rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            value={email}
            onChange={(e) => setEmail(e.target.value.trim())}
            placeholder="you@company.com"
            autoComplete="email"
            required
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Mobile Number</span>
          <div className="mt-1 flex rounded-lg border overflow-hidden focus-within:ring-2 focus-within:ring-indigo-500">
            <span className="px-3 py-2.5 bg-slate-50 text-slate-600 text-sm border-r">+91</span>
            <input
              type="tel"
              inputMode="numeric"
              className="flex-1 px-3 py-2.5 outline-none"
              placeholder="10-digit mobile"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
              autoComplete="tel"
              required
            />
          </div>
        </label>
        <button
          id="firebase-send-otp"
          type="submit"
          disabled={loading || phone.length !== 10 || !email.includes("@")}
          className="w-full py-3 rounded-xl bg-indigo-600 text-white font-semibold disabled:opacity-50"
        >
          {loading ? "Sending OTP…" : "Continue →"}
        </button>
        <p className="text-xs text-slate-500 text-center">
          Free 1-month trial. No credit card required. Company details are emailed after activation.
        </p>
      </form>
    );
  }

  if (step === 2) {
    const subtitle =
      phoneAuthMode === "server"
        ? `Code sent to ${email} (for +91 ${phone})`
        : `Enter the OTP sent to +91 ${phone}`;
    return shell(
      "Verify mobile",
      subtitle,
      <form onSubmit={verifyMobileAndSendEmailOtp} className="space-y-4">
        <label className="block text-sm">
          <span className="font-medium text-slate-700">
            {phoneAuthMode === "server" ? "Verification code" : "Mobile OTP"}
          </span>
          <input
            className="mt-1 w-full border rounded-lg px-3 py-2 tracking-widest text-center text-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            value={phoneOtp}
            onChange={(e) => setPhoneOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="6-digit code"
            required
          />
        </label>
        {phone === "9999000001" && phoneAuthMode === "firebase" && (
          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
            Firebase test number — use OTP <strong>654321</strong> (no SMS).
          </p>
        )}
        {phoneAuthMode === "server" && (
          <p className="text-xs text-slate-600 bg-slate-50 border rounded-lg px-3 py-2">
            SMS via Firebase is temporarily unavailable on this domain. Check your email for the code.
          </p>
        )}
        <button
          disabled={loading || phoneOtp.length < 4}
          className="w-full py-3 rounded-xl bg-indigo-600 text-white font-semibold disabled:opacity-50"
        >
          {loading ? "Verifying…" : "Verify mobile"}
        </button>
        <div className="flex items-center justify-between text-sm">
          <button type="button" disabled={loading} className="text-indigo-600 font-medium" onClick={onResendSms}>
            Resend code
          </button>
          <button type="button" className="text-slate-500" onClick={() => setStep(1)}>
            Change details
          </button>
        </div>
        <button id="firebase-send-otp" type="button" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    );
  }

  return shell(
    "Verify email",
    `Enter the code sent to ${email}`,
    <form onSubmit={verifyEmailAndRegister} className="space-y-4">
      <label className="block text-sm">
        <span className="font-medium text-slate-700">Email OTP</span>
        <input
          className="mt-1 w-full border rounded-lg px-3 py-2 tracking-widest text-center text-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          value={emailOtp}
          onChange={(e) => setEmailOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder="6-digit code"
          required
        />
      </label>
      <p className="text-xs text-slate-500">
        After this we create your workspace in the background and email an activation link. Login
        credentials are sent once you activate.
      </p>
      <button
        disabled={loading || emailOtp.length < 4}
        className="w-full py-3 rounded-xl bg-indigo-600 text-white font-semibold disabled:opacity-50"
      >
        {loading ? "Starting trial…" : "Start trial →"}
      </button>
      <button type="button" className="w-full text-sm text-slate-500" onClick={() => setStep(1)}>
        Start over
      </button>
    </form>
  );
}

export default CompanyRegister;
