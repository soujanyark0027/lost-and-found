import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Lock,
  MailCheck,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { ApiClientError, apiRequest } from '../../lib/api.ts';
import type { AuthUser, HealthStatus } from '../../types/api.ts';
import { AccessibleTooltip } from '../ui/AccessibleTooltip.tsx';

interface AuthPortalProps {
  health: HealthStatus | null;
  onAuthenticated: (user: AuthUser) => void;
}

type AuthTab = 'login' | 'register' | 'forgot' | 'adminSetup';

export function AuthPortal({ health, onAuthenticated }: AuthPortalProps) {
  const [activeTab, setActiveTab] = useState<AuthTab>('login');
  const [imgFailed, setImgFailed] = useState(false);

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regStudentId, setRegStudentId] = useState('');
  const [regDepartment, setRegDepartment] = useState('');
  const [regPassword, setRegPassword] = useState('');

  // Forgot / Reset password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetPassword, setResetPassword] = useState('');

  // Admin first-run setup state
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const verifyToken = params.get('verifyToken');
    const urlResetToken = params.get('resetToken');

    if (verifyToken) {
      apiRequest<{ message: string }>(
        `/api/auth/verify-email?token=${encodeURIComponent(verifyToken)}`
      )
        .then((res) => {
          setInfoMsg(res.message);
          window.history.replaceState({}, '', window.location.pathname);
        })
        .catch((err) => {
          setErrorMsg(err instanceof Error ? err.message : 'Email verification failed.');
        });
    }

    if (urlResetToken) {
      setResetToken(urlResetToken);
      setActiveTab('forgot');
    }
  }, []);

  const clearFeedback = () => {
    setErrorMsg(null);
    setFieldErrors({});
    setInfoMsg(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    const localErrs: Record<string, string> = {};
    if (!loginEmail.trim()) localErrs.email = 'Enter your campus email address.';
    if (!loginPassword) localErrs.password = 'Enter your password.';
    if (Object.keys(localErrs).length > 0) {
      setFieldErrors(localErrs);
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: { email: loginEmail.trim(), password: loginPassword },
      });
      onAuthenticated(res.user);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      } else {
        setErrorMsg('Unable to sign in right now.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    const localErrs: Record<string, string> = {};
    if (regName.trim().length < 2) localErrs.name = 'Full name must be at least 2 characters.';
    if (!regEmail.includes('@')) localErrs.email = 'Enter a valid email address.';
    if (regPassword.length < 8 || !/[A-Za-z]/.test(regPassword) || !/[0-9]/.test(regPassword)) {
      localErrs.password = 'Use at least 8 characters with letters and numbers.';
    }
    if (Object.keys(localErrs).length > 0) {
      setFieldErrors(localErrs);
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{
        requiresEmailVerification?: boolean;
        message: string;
        user?: AuthUser;
      }>('/api/auth/register', {
        method: 'POST',
        body: {
          name: regName.trim(),
          email: regEmail.trim(),
          studentId: regStudentId.trim() || undefined,
          department: regDepartment.trim() || undefined,
          password: regPassword,
        },
      });

      if (res.user) {
        onAuthenticated(res.user);
      } else {
        setInfoMsg(res.message);
        setActiveTab('login');
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      } else {
        setErrorMsg('Registration failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setSubmitting(true);
    try {
      if (resetToken) {
        const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: { token: resetToken, newPassword: resetPassword },
        });
        setInfoMsg(res.message);
        setResetToken('');
        setResetPassword('');
        setActiveTab('login');
      } else {
        const res = await apiRequest<{ message: string }>('/api/auth/forgot-password', {
          method: 'POST',
          body: { email: forgotEmail.trim() },
        });
        setInfoMsg(res.message);
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      } else {
        setErrorMsg('Unable to process password reset request.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    const localErrs: Record<string, string> = {};
    if (adminName.trim().length < 2) localErrs.name = 'Enter administrator full name.';
    if (!adminEmail.includes('@')) localErrs.email = 'Enter a valid email address.';
    if (
      adminPassword.length < 10 ||
      !/[A-Za-z]/.test(adminPassword) ||
      !/[0-9]/.test(adminPassword)
    ) {
      localErrs.password = 'Administrator password requires at least 10 characters with letters and numbers.';
    }
    if (Object.keys(localErrs).length > 0) {
      setFieldErrors(localErrs);
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/admin-setup', {
        method: 'POST',
        body: {
          name: adminName.trim(),
          email: adminEmail.trim(),
          password: adminPassword,
        },
      });
      onAuthenticated(res.user);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      } else {
        setErrorMsg('Unable to provision initial administrator.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const dbConnected = health ? health.services.database.connected : true;
  const needsInitialAdmin = Boolean(health?.services.adminBootstrap.needsInitialSetup);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Clean 3-zone top bar */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
          <a
            href="#top"
            className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            FINDIT
          </a>

          <nav
            aria-label="Portal overview"
            className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex"
          >
            <a
              href="#privacy-model"
              className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Privacy Architecture
            </a>
            <a
              href="#matching-workflow"
              className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Verification Workflow
            </a>
            <a
              href="#campus-security"
              className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Campus Safeguards
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => {
                clearFeedback();
                setActiveTab(activeTab === 'register' ? 'login' : 'register');
              }}
              className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 whitespace-nowrap shrink-0"
            >
              {activeTab === 'register' ? 'Sign In' : 'Register Student'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-10">
        {!dbConnected && (
          <div
            role="alert"
            className="mb-8 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
              <div>
                <p className="font-semibold">Database connection is currently unavailable</p>
                <p className="mt-1 text-amber-900">
                  Check your database service or <code className="font-mono-tabular font-semibold">MONGODB_URI</code> configuration.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Two-column Hero Split */}
        <section className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
          {/* Left column: Value & Visual */}
          <div className="flex flex-col justify-between gap-6 lg:col-span-7">
            <div>
              <p className="text-sm font-medium text-blue-700">
                College Campus Lost &amp; Found · Zero Public Report Browsing
              </p>
              <h1
                className="mt-3 max-w-2xl text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl"
                style={{ textWrap: 'balance' }}
              >
                Privacy-preserving item recovery powered by automated verification
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600">
                Students submit lost or found reports privately without exposing personal details or
                browsing other students&apos; items. Our backend engine compares attributes, alerts
                matched reporters privately, and routes ownership claims to campus administrators.
              </p>
            </div>

            <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-white">
              {!imgFailed ? (
                <img
                  src="/src/assets/images/campus_library_desk_1795538927236.jpg"
                  alt="University campus student services reception desk where verified lost and found items are returned"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="h-72 w-full object-cover sm:h-80"
                />
              ) : (
                <div className="flex h-72 w-full flex-col items-center justify-center bg-slate-100 p-6 text-center sm:h-80">
                  <ShieldCheck className="h-10 w-10 text-blue-700" aria-hidden="true" />
                  <p className="mt-3 font-display text-lg font-semibold text-slate-900">
                    Campus Lost &amp; Found Verification Desk
                  </p>
                  <p className="mt-1 max-w-sm text-sm text-slate-600">
                    Protected private reports, automated matching, and administrator-approved
                    handoffs.
                  </p>
                </div>
              )}
              <div className="border-t border-slate-200 bg-white px-5 py-3.5 text-xs text-slate-600">
                Private Reports · TF-IDF &amp; Optional Gemini Image Analysis · Admin-Verified Return
              </div>
            </div>
          </div>

          {/* Right column: Authentication Card */}
          <div className="flex flex-col lg:col-span-5">
            <div className="flex h-full flex-col justify-between rounded-lg border border-slate-200 bg-white p-6 sm:p-8">
              <div>
                {/* Segmented Interactive Mode Tabs */}
                <div
                  role="tablist"
                  aria-label="Authentication options"
                  className="flex flex-wrap gap-1 rounded-md bg-slate-100 p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'login'}
                    onClick={() => {
                      clearFeedback();
                      setActiveTab('login');
                    }}
                    className={`flex-1 rounded px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                      activeTab === 'login'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'register'}
                    onClick={() => {
                      clearFeedback();
                      setActiveTab('register');
                    }}
                    className={`flex-1 rounded px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                      activeTab === 'register'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Student Registration
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'forgot'}
                    onClick={() => {
                      clearFeedback();
                      setActiveTab('forgot');
                    }}
                    className={`flex-1 rounded px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                      activeTab === 'forgot'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Reset Password
                  </button>
                  {needsInitialAdmin && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'adminSetup'}
                      onClick={() => {
                        clearFeedback();
                        setActiveTab('adminSetup');
                      }}
                      className={`flex-1 rounded px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        activeTab === 'adminSetup'
                          ? 'bg-white text-blue-800 shadow-sm'
                          : 'text-blue-700 hover:text-blue-900'
                      }`}
                    >
                      Initial Admin Setup
                    </button>
                  )}
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="mt-5 flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {infoMsg && (
                  <div
                    role="status"
                    className="mt-5 flex items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
                  >
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                      aria-hidden="true"
                    />
                    <span>{infoMsg}</span>
                  </div>
                )}

                {/* Sign In Form */}
                {activeTab === 'login' && (
                  <form onSubmit={handleLogin} className="mt-6 space-y-4" noValidate>
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">Sign in to FINDIT</h2>
                      <p className="mt-1 text-sm text-slate-600">
                        Access your private student dashboard or protected administrator console.
                      </p>
                    </div>

                    <div>
                      <label htmlFor="login-email" className="block text-sm font-medium text-slate-800">
                        Email Address
                      </label>
                      <input
                        id="login-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        aria-invalid={Boolean(fieldErrors.email)}
                        className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                        placeholder="student@campus.edu"
                      />
                      {fieldErrors.email && (
                        <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.email}</p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="login-password" className="block text-sm font-medium text-slate-800">
                        Password
                      </label>
                      <input
                        id="login-password"
                        type="password"
                        autoComplete="current-password"
                        required
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        aria-invalid={Boolean(fieldErrors.password)}
                        className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                        placeholder="Enter your password"
                      />
                      {fieldErrors.password && (
                        <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.password}</p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || !dbConnected}
                      className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                    >
                      <Lock className="h-4 w-4" aria-hidden="true" />
                      <span>{submitting ? 'Signing In...' : 'Sign In'}</span>
                    </button>
                  </form>
                )}

                {/* Student Registration Form */}
                {activeTab === 'register' && (
                  <form onSubmit={handleRegister} className="mt-6 space-y-3.5" noValidate>
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">Create Student Account</h2>
                      <p className="mt-1 text-sm text-slate-600">
                        All reports submitted under your account remain strictly private.
                      </p>
                    </div>

                    <div>
                      <label htmlFor="reg-name" className="block text-sm font-medium text-slate-800">
                        Full Name
                      </label>
                      <input
                        id="reg-name"
                        type="text"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        aria-invalid={Boolean(fieldErrors.name)}
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                        placeholder="Alex Morgan"
                      />
                      {fieldErrors.name && (
                        <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.name}</p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="reg-email" className="block text-sm font-medium text-slate-800">
                        Campus Email Address
                      </label>
                      <input
                        id="reg-email"
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        aria-invalid={Boolean(fieldErrors.email)}
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                        placeholder="alex.morgan@campus.edu"
                      />
                      {fieldErrors.email && (
                        <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.email}</p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="reg-sid" className="block text-sm font-medium text-slate-800">
                          Student ID (Optional)
                        </label>
                        <input
                          id="reg-sid"
                          type="text"
                          value={regStudentId}
                          onChange={(e) => setRegStudentId(e.target.value)}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                          placeholder="STU-2026-041"
                        />
                      </div>
                      <div>
                        <label htmlFor="reg-dept" className="block text-sm font-medium text-slate-800">
                          Department (Optional)
                        </label>
                        <input
                          id="reg-dept"
                          type="text"
                          value={regDepartment}
                          onChange={(e) => setRegDepartment(e.target.value)}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                          placeholder="Computer Science"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="reg-pass" className="block text-sm font-medium text-slate-800">
                        Password (8+ characters, letters &amp; numbers)
                      </label>
                      <input
                        id="reg-pass"
                        type="password"
                        required
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        aria-invalid={Boolean(fieldErrors.password)}
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                        placeholder="Create a strong password"
                      />
                      {fieldErrors.password && (
                        <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.password}</p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || !dbConnected}
                      className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                    >
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                      <span>{submitting ? 'Creating Account...' : 'Create Student Account'}</span>
                    </button>
                  </form>
                )}

                {/* Forgot / Reset Password Form */}
                {activeTab === 'forgot' && (
                  <form onSubmit={handleForgotSubmit} className="mt-6 space-y-4" noValidate>
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">
                        {resetToken ? 'Set a New Password' : 'Reset Your Password'}
                      </h2>
                      <p className="mt-1 text-sm text-slate-600">
                        {resetToken
                          ? 'Enter a new secure password for your FINDIT account.'
                          : 'Request a one-time password reset link to your registered campus email.'}
                      </p>
                    </div>

                    {!resetToken ? (
                      <div>
                        <label htmlFor="forgot-email" className="block text-sm font-medium text-slate-800">
                          Registered Email Address
                        </label>
                        <input
                          id="forgot-email"
                          type="email"
                          required
                          value={forgotEmail}
                          onChange={(e) => setForgotEmail(e.target.value)}
                          className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                          placeholder="student@campus.edu"
                        />
                      </div>
                    ) : (
                      <div>
                        <label htmlFor="reset-pass" className="block text-sm font-medium text-slate-800">
                          New Password (8+ characters, letters &amp; numbers)
                        </label>
                        <input
                          id="reset-pass"
                          type="password"
                          required
                          value={resetPassword}
                          onChange={(e) => setResetPassword(e.target.value)}
                          className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                          placeholder="Enter new password"
                        />
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting || !dbConnected}
                      className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                    >
                      <KeyRound className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {submitting
                          ? 'Submitting...'
                          : resetToken
                            ? 'Save New Password'
                            : 'Send Password Reset Link'}
                      </span>
                    </button>
                  </form>
                )}

                {/* One-time Initial Admin Setup (only visible when no admin exists & env bootstrap is unset) */}
                {activeTab === 'adminSetup' && needsInitialAdmin && (
                  <form onSubmit={handleAdminSetup} className="mt-6 space-y-3.5" noValidate>
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">
                        Initial Administrator Provisioning
                      </h2>
                      <p className="mt-1 text-sm text-slate-600">
                        One-time setup to claim the first campus administrator account. This form
                        locks permanently after creation.
                      </p>
                    </div>

                    <div>
                      <label htmlFor="adm-name" className="block text-sm font-medium text-slate-800">
                        Administrator Name
                      </label>
                      <input
                        id="adm-name"
                        type="text"
                        required
                        value={adminName}
                        onChange={(e) => setAdminName(e.target.value)}
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                        placeholder="Campus Safety Officer"
                      />
                      {fieldErrors.name && (
                        <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.name}</p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="adm-email" className="block text-sm font-medium text-slate-800">
                        Administrator Email
                      </label>
                      <input
                        id="adm-email"
                        type="email"
                        required
                        value={adminEmail}
                        onChange={(e) => setAdminEmail(e.target.value)}
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                        placeholder="admin@campus.edu"
                      />
                      {fieldErrors.email && (
                        <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.email}</p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="adm-pass" className="block text-sm font-medium text-slate-800">
                        Administrator Password (min 10 chars)
                      </label>
                      <input
                        id="adm-pass"
                        type="password"
                        required
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                        placeholder="Minimum 10 characters with numbers"
                      />
                      {fieldErrors.password && (
                        <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.password}</p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="flex w-full items-center justify-center gap-2 rounded-md bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                    >
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {submitting ? 'Provisioning Admin...' : 'Create Initial Administrator'}
                      </span>
                    </button>
                  </form>
                )}
              </div>

              <div className="mt-6 flex items-center justify-between border-t border-slate-200 pt-4 text-xs text-slate-500">
                <span>Protected by HTTP-only JWT sessions</span>
                <AccessibleTooltip content="Sessions use HTTP-only cookies, CSRF verification, and bcrypt hashing.">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 font-medium text-slate-700 underline decoration-slate-300 underline-offset-4 hover:text-slate-900"
                  >
                    <MailCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Security Details</span>
                  </button>
                </AccessibleTooltip>
              </div>
            </div>
          </div>
        </section>

        {/* Architecture & Workflow Overview (5-stage system principle) */}
        <section id="privacy-model" className="mt-14 border-t border-slate-200 pt-10">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
            <div id="matching-workflow" className="rounded-lg border border-slate-200 bg-white p-6">
              <p className="font-mono-tabular text-xs font-semibold text-blue-700">01. Private Intake</p>
              <h3 className="mt-2 text-base font-bold text-slate-900">No Public Report Gallery</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Lost and found reports are stored privately under your authenticated student account.
                Students cannot browse, search, or inspect another student&apos;s submitted items or
                uploaded photos.
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-6">
              <p className="font-mono-tabular text-xs font-semibold text-blue-700">02. Automated AI Engine</p>
              <h3 className="mt-2 text-base font-bold text-slate-900">Weighted TF-IDF &amp; Vision</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Whenever a report is saved, the backend runs TF-IDF cosine similarity, colour and
                campus location alignment, timeframe scoring, and optional Gemini object attribute
                extraction without facial recognition.
              </p>
            </div>

            <div id="campus-security" className="rounded-lg border border-slate-200 bg-white p-6">
              <p className="font-mono-tabular text-xs font-semibold text-blue-700">03. Verified Handoff</p>
              <h3 className="mt-2 text-base font-bold text-slate-900">Admin-Approved Claims</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Both matched reporters receive private alerts, verify distinguishing item features
                without revealing secrets, and await final campus administrator approval before the
                item is marked returned.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
