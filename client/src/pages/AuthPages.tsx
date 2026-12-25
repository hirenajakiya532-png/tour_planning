import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ShieldCheck, Lock, Mail, ArrowRight, CheckCircle2 } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';

const DEMO_ACCOUNTS = [
  { label: 'Customer', email: 'traveler@tourify.demo', pass: 'TourifyUser#2026', badge: '₹50k Wallet' },
  { label: 'Super Admin', email: 'admin@tourify.demo', pass: 'TourifyAdmin#2026', badge: 'Full Console' },
  { label: 'Hotel Admin', email: 'hotel@tourify.demo', pass: 'TourifyHotel#2026', badge: 'Check-In Desk' },
  { label: 'Tour Operator', email: 'operator@tourify.demo', pass: 'TourifyTour#2026', badge: 'QR Verifier' },
];

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { refreshUser, notify } = useAuth();
  const navigate = useNavigate();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.post('/auth/login', { email, password });
      await refreshUser();
      notify('Welcome back to TOURIFY!', 'success');
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Login failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="card-surface p-8">
        <div className="flex items-center gap-2 text-sky-600 dark:text-sky-400 text-xs font-bold uppercase tracking-wider">
          <Lock className="h-4 w-4" /> Secure Session Auth
        </div>
        <h1 className="mt-2 font-display text-2xl font-extrabold text-navy-900 dark:text-white">
          Sign in to TOURIFY
        </h1>
        <p className="mt-1 text-sm text-slate-500">Protected by scrypt hashing, CSRF & brute-force lockout.</p>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={submit} className="mt-6 space-y-4">
          <div>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input-field mt-1"
              placeholder="you@example.com"
            />
          </div>
          <div>
            <div className="flex justify-between">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Password</label>
              <Link to="/forgot-password" className="text-xs font-semibold text-sky-600 hover:underline">
                Forgot password?
              </Link>
            </div>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-field mt-1"
              placeholder="••••••••"
            />
          </div>
          <button disabled={busy} className="btn-accent w-full !py-3">
            {busy ? 'Signing in...' : 'Sign In'} <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-800/60 dark:bg-amber-950/30">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
            Dev Sandbox Demo Accounts (Click to Autofill)
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setEmail(acc.email);
                  setPassword(acc.pass);
                }}
                className="rounded-lg border border-amber-300/70 bg-white px-2.5 py-2 text-left text-xs hover:border-orange-500 dark:border-navy-700 dark:bg-navy-900"
              >
                <div className="font-bold text-navy-900 dark:text-white">{acc.label}</div>
                <div className="text-[10px] text-slate-500">{acc.badge}</div>
              </button>
            ))}
          </div>
        </div>

        <p className="mt-6 text-center text-sm text-slate-500">
          New to TOURIFY?{' '}
          <Link to="/register" className="font-semibold text-sky-600 hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [verifyToken, setVerifyToken] = useState('');
  const [busy, setBusy] = useState(false);
  const { refreshUser, notify } = useAuth();
  const navigate = useNavigate();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api.post<{ devEmailVerificationToken?: string }>('/auth/register', {
        fullName,
        email,
        phone: phone || undefined,
        password,
      });
      await refreshUser();
      notify('Account created! Welcome to TOURIFY.', 'success');
      if (res.devEmailVerificationToken) {
        setVerifyToken(res.devEmailVerificationToken);
      } else {
        navigate('/dashboard');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="card-surface p-8">
        <div className="flex items-center gap-2 text-emerald-600 text-xs font-bold uppercase tracking-wider">
          <ShieldCheck className="h-4 w-4" /> Free Traveler Account
        </div>
        <h1 className="mt-2 font-display text-2xl font-extrabold text-navy-900 dark:text-white">
          Create your account
        </h1>

        {verifyToken ? (
          <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-100">
            <div className="flex items-center gap-2 font-bold">
              <CheckCircle2 className="h-5 w-5 text-emerald-500" /> Registered! Verify Email (Dev Mode)
            </div>
            <p className="mt-2 text-xs">
              SMTP is not configured, so your verification token is shown here for local testing:
            </p>
            <code className="mt-2 block break-all rounded bg-white/80 p-2 text-xs font-mono text-navy-900">
              {verifyToken}
            </code>
            <div className="mt-3 flex gap-2">
              <Link to={`/verify-email?token=${verifyToken}`} className="btn-primary !py-2 !text-xs">
                Verify Now
              </Link>
              <Link to="/dashboard" className="btn-secondary !py-2 !text-xs">
                Go to Dashboard
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {error}
              </div>
            )}
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Full Name</label>
              <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="input-field mt-1" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Email</label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="input-field mt-1" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Phone (optional)</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className="input-field mt-1" placeholder="+91 98765 43210" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Password (8+ chars, upper, lower & number)
              </label>
              <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="input-field mt-1" />
            </div>
            <button disabled={busy} className="btn-accent w-full !py-3">
              {busy ? 'Creating...' : 'Create Account'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const [token, setToken] = useState(params.get('token') || '');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const { refreshUser } = useAuth();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    try {
      const res = await api.post<{ message: string }>('/auth/verify-email', { token });
      setMsg(res.message);
      await refreshUser();
    } catch (error) {
      setErr(error instanceof ApiError ? error.message : 'Verification failed.');
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="card-surface p-8">
        <Mail className="h-8 w-8 text-sky-500" />
        <h1 className="mt-3 font-display text-2xl font-extrabold text-navy-900 dark:text-white">Verify Email</h1>
        {msg && <div className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{msg}</div>}
        {err && <div className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{err}</div>}
        <form onSubmit={submit} className="mt-5 space-y-4">
          <input value={token} onChange={(e) => setToken(e.target.value)} className="input-field font-mono text-xs" placeholder="Paste verification token" required />
          <button className="btn-primary w-full">Confirm Email</button>
        </form>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [result, setResult] = useState<{ message: string; devResetToken?: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.post<{ message: string; devResetToken?: string }>('/auth/forgot-password', { email });
    setResult(res);
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="card-surface p-8">
        <h1 className="font-display text-2xl font-extrabold text-navy-900 dark:text-white">Forgot Password</h1>
        <p className="mt-1 text-sm text-slate-500">Enter your email to receive a one-time reset token.</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="input-field" placeholder="you@example.com" />
          <button className="btn-primary w-full">Send Reset Link</button>
        </form>
        {result && (
          <div className="mt-4 rounded-xl bg-sky-50 p-4 text-sm text-navy-900 dark:bg-navy-800 dark:text-sky-100">
            <p>{result.message}</p>
            {result.devResetToken && (
              <div className="mt-2">
                <span className="text-xs font-bold">Dev Token:</span>
                <code className="block break-all text-xs font-mono mt-1">{result.devResetToken}</code>
                <Link to={`/reset-password?token=${result.devResetToken}`} className="mt-2 inline-block text-xs font-bold text-orange-600 underline">
                  Proceed to Reset Password →
                </Link>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const [token, setToken] = useState(params.get('token') || '');
  const [newPassword, setNewPassword] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      const res = await api.post<{ message: string }>('/auth/reset-password', { token, newPassword });
      setMsg(res.message);
    } catch (error) {
      setErr(error instanceof ApiError ? error.message : 'Reset failed.');
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="card-surface p-8">
        <h1 className="font-display text-2xl font-extrabold text-navy-900 dark:text-white">Reset Password</h1>
        {msg && <div className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{msg} <Link to="/login" className="font-bold underline ml-1">Sign in</Link></div>}
        {err && <div className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{err}</div>}
        <form onSubmit={submit} className="mt-5 space-y-4">
          <input value={token} onChange={(e) => setToken(e.target.value)} className="input-field font-mono text-xs" placeholder="Reset token" required />
          <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="input-field" placeholder="New password (8+ chars, Aa1)" required />
          <button className="btn-accent w-full">Update Password</button>
        </form>
      </div>
    </div>
  );
}
