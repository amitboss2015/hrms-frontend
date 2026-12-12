import React, { useState } from "react";
import { Link } from "react-router-dom";

const API_BASE =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "") ||
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
    ? "http://localhost:8080/api"
    : "/api");

/**
 * Minimal free-trial signup: phone OTP + email OTP only.
 * System assigns company name; activation link + credentials emailed.
 */
function CompanyRegister() {
  const [step, setStep] = useState(1); // 1 phone, 2 phone otp, 3 email, 4 email otp, 5 done
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [phoneToken, setPhoneToken] = useState("");
  const [emailToken, setEmailToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [devOtp, setDevOtp] = useState("");
  const [doneEmail, setDoneEmail] = useState("");
  const [companyHint, setCompanyHint] = useState("");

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

  const sendPhoneOtp = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");
    setDevOtp("");
    setLoading(true);
    try {
      const data = await api("/public/trial/otp/send", { channel: "PHONE", phone });
      setInfo(data.message || "OTP sent to your mobile");
      if (data.devOtp) setDevOtp(data.devOtp);
      if (data.smsConfigured === false) {
        setInfo(
          (data.message || "") +
            " SMS gateway not configured on server — ask admin to set MSG91, or enable app.trial.dev-expose-otp for testing."
        );
      }
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const verifyPhoneOtp = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await api("/public/trial/otp/verify", {
        channel: "PHONE",
        phone,
        otp: phoneOtp,
      });
      setPhoneToken(data.verifiedToken);
      setStep(3);
      setInfo("Mobile verified. Now enter your email.");
      setDevOtp("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const sendEmailOtp = async (e) => {
    e.preventDefault();
    setError("");
    setDevOtp("");
    setLoading(true);
    try {
      const data = await api("/public/trial/otp/send", { channel: "EMAIL", email });
      setInfo(data.message || "OTP sent to your email");
      if (data.devOtp) setDevOtp(data.devOtp);
      setStep(4);
    } catch (err) {
      setError(err.message);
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
      setEmailToken(verified.verifiedToken);

      const reg = await api("/public/trial/register", {
        phone,
        email,
        phoneToken,
        emailToken: verified.verifiedToken,
      });
      setDoneEmail(email);
      setCompanyHint(reg.subdomain || "");
      setStep(5);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const shell = (title, subtitle, children) => (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl p-8 w-full max-w-md">
        <div className="text-center mb-6">
          <div className="w-12 h-12 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-xl flex items-center justify-center mx-auto mb-3">
            <span className="text-xl font-bold text-white">C</span>
          </div>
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
            Login
          </Link>
        </p>
      </div>
    </div>
  );

  if (step === 5) {
    return shell(
      "Check your email",
      "Activation link sent — then we email login details",
      <div className="text-center space-y-4">
        <div className="text-5xl">✉️</div>
        <p className="text-slate-600 text-sm">
          We sent an activation link to <strong className="text-indigo-600">{doneEmail}</strong>.
        </p>
        <ol className="text-left text-sm text-slate-600 space-y-2 bg-slate-50 rounded-xl p-4 border">
          <li>1. Open the activation link in your email</li>
          <li>2. Your company is created automatically</li>
          <li>3. You receive username, password, company ID &amp; login URL</li>
          <li>4. Login at /login and start Employees → Attendance → Payroll</li>
        </ol>
        {companyHint && (
          <p className="text-xs text-slate-500">
            Provisional company code: <code>{companyHint}</code>
          </p>
        )}
        <Link
          to="/login"
          className="inline-block mt-2 px-5 py-2.5 bg-indigo-600 text-white rounded-lg text-sm font-medium"
        >
          Go to Login
        </Link>
      </div>
    );
  }

  if (step === 1) {
    return shell(
      "Start free trial",
      "Only mobile + email — we create your company",
      <form onSubmit={sendPhoneOtp} className="space-y-4">
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Mobile number</span>
          <div className="mt-1 flex gap-2">
            <span className="px-3 py-2 bg-slate-100 border rounded-lg text-slate-600 text-sm">+91</span>
            <input
              className="flex-1 border rounded-lg px-3 py-2"
              placeholder="10-digit mobile"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
              required
            />
          </div>
        </label>
        <button
          disabled={loading || phone.length !== 10}
          className="w-full py-3 rounded-xl bg-indigo-600 text-white font-semibold disabled:opacity-50"
        >
          {loading ? "Sending…" : "Send OTP"}
        </button>
      </form>
    );
  }

  if (step === 2) {
    return shell(
      "Verify mobile",
      `OTP sent to +91 ${phone}`,
      <form onSubmit={verifyPhoneOtp} className="space-y-4">
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Enter OTP</span>
          <input
            className="mt-1 w-full border rounded-lg px-3 py-2 tracking-widest text-center text-lg"
            value={phoneOtp}
            onChange={(e) => setPhoneOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="6-digit code"
            required
          />
        </label>
        <button
          disabled={loading || phoneOtp.length < 4}
          className="w-full py-3 rounded-xl bg-indigo-600 text-white font-semibold disabled:opacity-50"
        >
          {loading ? "Verifying…" : "Verify mobile"}
        </button>
        <button type="button" className="w-full text-sm text-slate-500" onClick={() => setStep(1)}>
          Change number
        </button>
      </form>
    );
  }

  if (step === 3) {
    return shell(
      "Verify email",
      "We'll send a code to confirm your email",
      <form onSubmit={sendEmailOtp} className="space-y-4">
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Work email</span>
          <input
            type="email"
            className="mt-1 w-full border rounded-lg px-3 py-2"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            required
          />
        </label>
        <button
          disabled={loading || !email.includes("@")}
          className="w-full py-3 rounded-xl bg-indigo-600 text-white font-semibold disabled:opacity-50"
        >
          {loading ? "Sending…" : "Send email OTP"}
        </button>
      </form>
    );
  }

  // step 4
  return shell(
    "Confirm email OTP",
    `Code sent to ${email}`,
    <form onSubmit={verifyEmailAndRegister} className="space-y-4">
      <label className="block text-sm">
        <span className="font-medium text-slate-700">Enter email OTP</span>
        <input
          className="mt-1 w-full border rounded-lg px-3 py-2 tracking-widest text-center text-lg"
          value={emailOtp}
          onChange={(e) => setEmailOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder="6-digit code"
          required
        />
      </label>
      <p className="text-xs text-slate-500">
        After this we create a unique company for you and email an activation link. Login password is
        sent after you activate.
      </p>
      <button
        disabled={loading || emailOtp.length < 4}
        className="w-full py-3 rounded-xl bg-indigo-600 text-white font-semibold disabled:opacity-50"
      >
        {loading ? "Creating trial…" : "Create my free company"}
      </button>
      <button type="button" className="w-full text-sm text-slate-500" onClick={() => setStep(3)}>
        Change email
      </button>
    </form>
  );
}

export default CompanyRegister;
