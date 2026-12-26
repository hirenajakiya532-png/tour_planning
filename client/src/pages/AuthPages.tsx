import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, Lock, Mail, ArrowRight, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';

function PasswordInput({
  value,
  onChange,
  placeholder = '••••••••',
  minLength,
  required = true,
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  minLength?: number;
  required?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative mt-1">
      <input
        type={show ? 'text' : 'password'}
        required={required}
        minLength={minLength}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="input-field !pr-10"
        placeholder={placeholder}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? 'Hide password' : 'Show password'}
        title={show ? 'Hide password' : 'Show password'}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-navy-900 dark:hover:text-white"
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { refreshUser, notify } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api.post<{ user: { role: string } }>('/auth/login', { email, password });
      await refreshUser();
      notify('Welcome back to TOURIFY!', 'success');
      if (res.user.role === 'HOTEL_ADMIN') navigate('/hotel-portal');
      else if (res.user.role === 'TOUR_OPERATOR') navigate('/tour-portal');
      else if (res.user.role === 'SUPER_ADMIN') navigate('/admin');
      else navigate('/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Login failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-8 sm:py-16">
      <div className="card-surface p-5 sm:p-8">
        <div className="flex items-center gap-2 text-sky-600 dark:text-sky-400 text-xs font-bold uppercase tracking-wider">
          <Lock className="h-4 w-4" /> Secure Session Auth
        </div>
        <h1 className="mt-2 font-display text-2xl font-extrabold text-navy-900 dark:text-white">
          Sign in to TOURIFY
        </h1>
        <p className="mt-1 text-sm text-slate-500">Access your trips, bookings, passes, and wallet.</p>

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
            <PasswordInput value={password} onChange={setPassword} placeholder="••••••••" />
          </div>
          <button disabled={busy} className="btn-accent w-full !py-3">
            {busy ? 'Signing in...' : 'Sign In'} <ArrowRight className="h-4 w-4" />
          </button>
        </form>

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

const NAME_REGEX = /^[A-Za-z\s]+$/;
const PHONE_REGEX = /^\d{10}$/;

function getPasswordChecks(pw: string) {
  return [
    { label: 'At least 8 characters', ok: pw.length >= 8 },
    { label: 'One uppercase letter (A-Z)', ok: /[A-Z]/.test(pw) },
    { label: 'One lowercase letter (a-z)', ok: /[a-z]/.test(pw) },
    { label: 'One number (0-9)', ok: /[0-9]/.test(pw) },
    { label: 'One symbol (!@#$%...)', ok: /[^A-Za-z0-9]/.test(pw) },
  ];
}

export function RegisterPage() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [accountType, setAccountType] = useState<'CUSTOMER' | 'HOTEL_ADMIN' | 'TOUR_OPERATOR'>('CUSTOMER');
  const [hotelName, setHotelName] = useState('');
  const [hotelCity, setHotelCity] = useState('');
  const [hotelAddress, setHotelAddress] = useState('');
  const [hotelContactPhone, setHotelContactPhone] = useState('');
  const [tourTitle, setTourTitle] = useState('');
  const [tourCity, setTourCity] = useState('');
  const [tourDurationDays, setTourDurationDays] = useState('3');
  const [tourPriceInr, setTourPriceInr] = useState('4999');
  const [tourTransport, setTourTransport] = useState('AC Coach + Guide');
  const [error, setError] = useState('');
  const [otpStep, setOtpStep] = useState(false);
  const [otp, setOtp] = useState('');
  const [otpMsg, setOtpMsg] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const { refreshUser, notify } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const startCooldown = () => {
    setResendCooldown(30);
    const timer = setInterval(() => {
      setResendCooldown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const pwChecks = getPasswordChecks(password);
  const pwValid = pwChecks.every((c) => c.ok);
  const nameValid = fullName.trim().length >= 2 && NAME_REGEX.test(fullName.trim());
  const phoneValid = PHONE_REGEX.test(phone);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!nameValid) {
      setError('Full name must contain letters only (minimum 2 characters).');
      return;
    }
    if (!phoneValid) {
      setError('Mobile number must be exactly 10 digits.');
      return;
    }
    if (!pwValid) {
      setError('Password must be 8+ characters with an uppercase letter, lowercase letter, number, and symbol.');
      return;
    }
    if (accountType === 'HOTEL_ADMIN') {
      if (hotelName.trim().length < 2 || !NAME_REGEX.test(hotelName.trim())) {
        setError('Hotel name must contain letters only (minimum 2 characters).');
        return;
      }
      if (hotelCity.trim().length < 2 || !NAME_REGEX.test(hotelCity.trim())) {
        setError('City must contain letters only (minimum 2 characters).');
        return;
      }
      if (hotelAddress.trim().length < 5) {
        setError('Please enter the full Hotel location address.');
        return;
      }
      if (hotelContactPhone && !PHONE_REGEX.test(hotelContactPhone)) {
        setError('Hotel contact number must be exactly 10 digits.');
        return;
      }
    }
    if (accountType === 'TOUR_OPERATOR') {
      if (tourTitle.trim().length < 3 || !NAME_REGEX.test(tourTitle.trim())) {
        setError('Tour name must contain letters only (minimum 3 characters).');
        return;
      }
      if (tourCity.trim().length < 2 || !NAME_REGEX.test(tourCity.trim())) {
        setError('Destination city must contain letters only (minimum 2 characters).');
        return;
      }
    }
    setBusy(true);
    try {
      await api.post('/auth/register', {
        fullName: fullName.trim(),
        email,
        phone,
        password,
        accountType,
        ...(accountType === 'HOTEL_ADMIN'
          ? {
              hotelName: hotelName.trim(),
              hotelCity: hotelCity.trim(),
              hotelAddress: hotelAddress.trim(),
              hotelContactPhone: hotelContactPhone || phone,
            }
          : {}),
        ...(accountType === 'TOUR_OPERATOR'
          ? {
              tourTitle: tourTitle.trim(),
              tourCity: tourCity.trim(),
              tourDurationDays: Math.max(1, Number(tourDurationDays) || 3),
              tourPriceInr: Math.max(100, Number(tourPriceInr) || 4999),
              tourTransport: tourTransport.trim() || 'AC Coach + Guide',
            }
          : {}),
      });
      await refreshUser();
      qc.invalidateQueries({ queryKey: ['hotels'] });
      qc.invalidateQueries({ queryKey: ['home-hotels'] });
      qc.invalidateQueries({ queryKey: ['tours'] });
      qc.invalidateQueries({ queryKey: ['home-tours'] });
      qc.invalidateQueries({ queryKey: ['destinations'] });
      setOtpStep(true);
      setOtpMsg(`A 6-digit verification OTP has been sent to ${email}.`);
      startCooldown();
      notify('OTP sent to your email!', 'success');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Registration failed.';
      setError(msg);
      if (err instanceof ApiError && err.status === 409) {
        notify(msg, 'warning');
      }
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.post('/auth/verify-email', { email, otp });
      await refreshUser();
      notify('Email verified successfully!', 'success');
      navigate(
        accountType === 'HOTEL_ADMIN'
          ? '/hotel-portal'
          : accountType === 'TOUR_OPERATOR'
          ? '/tour-portal'
          : '/dashboard'
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Invalid or expired OTP.');
    } finally {
      setBusy(false);
    }
  };

  const resendOtp = async () => {
    setError('');
    try {
      await api.post('/auth/resend-otp', { email });
      setOtpMsg(`A fresh 6-digit OTP has been sent to ${email}.`);
      startCooldown();
      notify('New OTP sent!', 'info');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to resend OTP.');
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-8 sm:py-16">
      <div className="card-surface p-5 sm:p-8">
        <div className="flex items-center gap-2 text-emerald-600 text-xs font-bold uppercase tracking-wider">
          <ShieldCheck className="h-4 w-4" /> Free Traveler Account
        </div>
        <h1 className="mt-2 font-display text-2xl font-extrabold text-navy-900 dark:text-white">
          Create your account
        </h1>

        {otpStep ? (
          <form onSubmit={verifyOtp} className="mt-6 space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-100">
              <div className="flex items-center gap-2 font-bold">
                <CheckCircle2 className="h-5 w-5 text-emerald-500" /> Enter Email OTP
              </div>
              <p className="mt-1 text-xs">{otpMsg}</p>
            </div>
            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
                <p>{error}</p>
                {/already registered/i.test(error) && (
                  <Link to="/login" className="mt-1.5 inline-block text-xs font-bold text-sky-700 underline dark:text-sky-300">
                    Sign in to your existing account →
                  </Link>
                )}
              </div>
            )}
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">6-Digit OTP</label>
              <input
                type="text"
                inputMode="numeric"
                required
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                pattern="\d{6}"
                className="input-field mt-1 text-center font-mono text-2xl font-bold tracking-[0.5em]"
                placeholder="000000"
              />
            </div>
            <button disabled={busy || otp.length !== 6} className="btn-accent w-full !py-3">
              {busy ? 'Verifying...' : 'Verify OTP & Continue'}
            </button>
            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                disabled={resendCooldown > 0}
                onClick={resendOtp}
                className="font-semibold text-sky-600 hover:underline disabled:text-slate-400"
              >
                {resendCooldown > 0 ? `Resend OTP in ${resendCooldown}s` : 'Resend OTP'}
              </button>
              <Link to="/dashboard" className="text-slate-500 hover:underline">
                Skip for now →
              </Link>
            </div>
          </form>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
                <p>{error}</p>
                {/already registered/i.test(error) && (
                  <Link to="/login" className="mt-1.5 inline-block text-xs font-bold text-sky-700 underline dark:text-sky-300">
                    Sign in to your existing account →
                  </Link>
                )}
              </div>
            )}
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Account Type</label>
              <div className="mt-1 grid grid-cols-3 gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => setAccountType('CUSTOMER')}
                  className={`rounded-xl border px-1.5 py-2.5 sm:px-2 sm:py-2 text-[11px] font-bold transition leading-tight ${
                    accountType === 'CUSTOMER'
                      ? 'border-sky-500 bg-sky-50 text-navy-900 dark:bg-navy-800 dark:text-sky-200'
                      : 'border-slate-200 text-slate-500 dark:border-navy-700'
                  }`}
                >
                  Traveler
                </button>
                <button
                  type="button"
                  onClick={() => setAccountType('HOTEL_ADMIN')}
                  className={`rounded-xl border px-1.5 py-2.5 sm:px-2 sm:py-2 text-[11px] font-bold transition leading-tight ${
                    accountType === 'HOTEL_ADMIN'
                      ? 'border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300'
                      : 'border-slate-200 text-slate-500 dark:border-navy-700'
                  }`}
                >
                  Hotel
                </button>
                <button
                  type="button"
                  onClick={() => setAccountType('TOUR_OPERATOR')}
                  className={`rounded-xl border px-1.5 py-2.5 sm:px-2 sm:py-2 text-[11px] font-bold transition leading-tight ${
                    accountType === 'TOUR_OPERATOR'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'border-slate-200 text-slate-500 dark:border-navy-700'
                  }`}
                >
                  Tour Operator
                </button>
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Full Name (letters only)</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value.replace(/[^A-Za-z\s]/g, ''))}
                pattern="[A-Za-z\s]{2,120}"
                title="Only letters and spaces are allowed"
                className="input-field mt-1"
                placeholder="e.g. Ananya Kapoor"
              />
            </div>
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
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Mobile Number (10 digits)
              </label>
              <input
                type="tel"
                inputMode="numeric"
                required
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                pattern="\d{10}"
                title="Enter exactly 10 digits"
                className="input-field mt-1 font-mono"
                placeholder="9876543210"
              />
              {phone.length > 0 && phone.length < 10 && (
                <p className="mt-1 text-[11px] text-amber-600">{10 - phone.length} more digit(s) required</p>
              )}
            </div>
            {accountType === 'HOTEL_ADMIN' && (
              <div className="space-y-3 rounded-2xl border border-orange-200 bg-orange-50/60 p-4 dark:border-orange-900/50 dark:bg-orange-950/20">
                <div className="text-[11px] font-bold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                  Hotel Details (Shown to Guests)
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Hotel Name (letters only)</label>
                  <input
                    required
                    value={hotelName}
                    onChange={(e) => setHotelName(e.target.value.replace(/[^A-Za-z\s]/g, ''))}
                    pattern="[A-Za-z\s]{2,160}"
                    title="Only letters and spaces are allowed"
                    className="input-field mt-1 text-sm"
                    placeholder="e.g. Sunrise Grand Hotel"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">City (letters only)</label>
                    <input
                      required
                      value={hotelCity}
                      onChange={(e) => setHotelCity(e.target.value.replace(/[^A-Za-z\s]/g, ''))}
                      pattern="[A-Za-z\s]{2,100}"
                      title="Only letters and spaces are allowed"
                      className="input-field mt-1 text-sm"
                      placeholder="e.g. Goa"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Reception Phone</label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={hotelContactPhone}
                      onChange={(e) => setHotelContactPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      className="input-field mt-1 font-mono text-sm"
                      placeholder="Same as mobile"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Full Location / Address</label>
                  <input
                    required
                    value={hotelAddress}
                    onChange={(e) => setHotelAddress(e.target.value)}
                    className="input-field mt-1 text-sm"
                    placeholder="Street, area, landmark, pincode"
                  />
                </div>
              </div>
            )}
            {accountType === 'TOUR_OPERATOR' && (
              <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Tour Package Details (Shown to Clients)
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Tour Package Name (letters only)</label>
                  <input
                    required
                    value={tourTitle}
                    onChange={(e) => setTourTitle(e.target.value.replace(/[^A-Za-z\s]/g, ''))}
                    pattern="[A-Za-z\s]{3,180}"
                    title="Only letters and spaces are allowed"
                    className="input-field mt-1 text-sm"
                    placeholder="e.g. Goa Beach Heritage Tour"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Destination City (letters only)</label>
                    <input
                      required
                      value={tourCity}
                      onChange={(e) => setTourCity(e.target.value.replace(/[^A-Za-z\s]/g, ''))}
                      pattern="[A-Za-z\s]{2,100}"
                      title="Only letters and spaces are allowed"
                      className="input-field mt-1 text-sm"
                      placeholder="e.g. Goa"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Duration (Days)</label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={tourDurationDays}
                      onChange={(e) => setTourDurationDays(e.target.value)}
                      className="input-field mt-1 text-sm"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Price / Traveler (₹)</label>
                    <input
                      type="number"
                      min={100}
                      value={tourPriceInr}
                      onChange={(e) => setTourPriceInr(e.target.value)}
                      className="input-field mt-1 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Transport</label>
                    <input
                      value={tourTransport}
                      onChange={(e) => setTourTransport(e.target.value)}
                      className="input-field mt-1 text-sm"
                      placeholder="AC Coach + Guide"
                    />
                  </div>
                </div>
              </div>
            )}
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Password</label>
              <PasswordInput
                value={password}
                onChange={setPassword}
                minLength={8}
                placeholder="Create a strong password"
              />
              <ul className="mt-2 grid grid-cols-1 gap-1 text-[11px]">
                {pwChecks.map((c) => (
                  <li
                    key={c.label}
                    className={`flex items-center gap-1.5 ${
                      c.ok ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    <span>{c.ok ? '✓' : '○'}</span> {c.label}
                  </li>
                ))}
              </ul>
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
  const [email, setEmail] = useState(params.get('email') || '');
  const [otp, setOtp] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const { refreshUser } = useAuth();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    setBusy(true);
    try {
      const res = await api.post<{ message: string }>('/auth/verify-email', { email, otp });
      setMsg(res.message);
      await refreshUser();
    } catch (error) {
      setErr(error instanceof ApiError ? error.message : 'Invalid or expired OTP.');
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setErr('');
    setMsg('');
    try {
      const res = await api.post<{ message: string }>('/auth/resend-otp', { email });
      setMsg(res.message);
    } catch (error) {
      setErr(error instanceof ApiError ? error.message : 'Could not resend OTP.');
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-8 sm:py-16">
      <div className="card-surface p-5 sm:p-8">
        <Mail className="h-8 w-8 text-sky-500" />
        <h1 className="mt-3 font-display text-2xl font-extrabold text-navy-900 dark:text-white">Verify Email via OTP</h1>
        <p className="mt-1 text-sm text-slate-500">Enter your email and the 6-digit OTP sent to your inbox.</p>
        {msg && <div className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{msg}</div>}
        {err && <div className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{err}</div>}
        <form onSubmit={submit} className="mt-5 space-y-4">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="input-field"
            placeholder="you@example.com"
          />
          <input
            type="text"
            inputMode="numeric"
            required
            maxLength={6}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
            pattern="\d{6}"
            className="input-field text-center font-mono text-2xl font-bold tracking-[0.5em]"
            placeholder="000000"
          />
          <button disabled={busy || otp.length !== 6} className="btn-primary w-full">
            {busy ? 'Verifying...' : 'Verify OTP'}
          </button>
          <button type="button" onClick={resend} disabled={!email} className="w-full text-center text-xs font-semibold text-sky-600 hover:underline disabled:text-slate-400">
            Resend 6-Digit OTP
          </button>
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
    <div className="mx-auto max-w-md px-4 py-8 sm:py-16">
      <div className="card-surface p-5 sm:p-8">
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
    <div className="mx-auto max-w-md px-4 py-8 sm:py-16">
      <div className="card-surface p-5 sm:p-8">
        <h1 className="font-display text-2xl font-extrabold text-navy-900 dark:text-white">Reset Password</h1>
        {msg && <div className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{msg} <Link to="/login" className="font-bold underline ml-1">Sign in</Link></div>}
        {err && <div className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{err}</div>}
        <form onSubmit={submit} className="mt-5 space-y-4">
          <input value={token} onChange={(e) => setToken(e.target.value)} className="input-field font-mono text-xs" placeholder="Reset token" required />
          <PasswordInput
            value={newPassword}
            onChange={setNewPassword}
            minLength={8}
            placeholder="New password (8+ chars, Aa1@)"
          />
          <button className="btn-accent w-full">Update Password</button>
        </form>
      </div>
    </div>
  );
}
