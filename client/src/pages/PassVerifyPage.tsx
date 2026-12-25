import { useSearchParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Building2,
  Ticket,
  MapPin,
  Calendar,
  Clock,
  User as UserIcon,
  ShieldCheck,
  Compass,
  Phone,
  Mail,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatDate, statusBadgeClass } from '../lib/utils';

interface VerifyResponse {
  valid: boolean;
  result: string;
  kind?: 'STAY' | 'ENTRY';
  message?: string;
  pass?: {
    passCode: string;
    passType?: string;
    holderName: string;
    title: string;
    hotelName?: string;
    roomType?: string;
    address?: string;
    city?: string;
    contactPhone?: string | null;
    contactEmail?: string | null;
    location?: string;
    checkInDate?: string;
    checkOutDate?: string;
    checkInTime?: string;
    checkOutTime?: string;
    validFrom?: string;
    validUntil?: string;
    status: string;
    usedAt?: string | null;
    checkedInAt?: string | null;
    checkedOutAt?: string | null;
  };
}

export function PassVerifyPage() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';

  const q = useQuery({
    queryKey: ['public-verify', token],
    queryFn: () => api.get<VerifyResponse>(`/passes/public-verify?token=${encodeURIComponent(token)}`),
    enabled: Boolean(token),
    retry: false,
  });

  if (!token) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <div className="card-surface p-8">
          <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
          <h1 className="mt-4 font-display text-2xl font-extrabold text-navy-900 dark:text-white">
            No Pass QR Detected
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Scan a valid TOURIFY digital pass QR code with your camera or Google Lens.
          </p>
          <Link to="/" className="btn-primary mt-6">Back to TOURIFY</Link>
        </div>
      </div>
    );
  }

  if (q.isLoading) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <div className="card-surface p-10 animate-pulse">
          <ShieldCheck className="mx-auto h-10 w-10 text-sky-500" />
          <p className="mt-3 text-sm font-semibold text-slate-500">Verifying pass authenticity...</p>
        </div>
      </div>
    );
  }

  const data = q.data;
  const pass = data?.pass;
  const isValid = Boolean(data?.valid && pass);
  const isWarn = data?.result === 'ALREADY_USED' || data?.result === 'EXPIRED';

  return (
    <div className="mx-auto max-w-lg px-4 py-10 sm:py-14">
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-premium dark:border-navy-700 dark:bg-navy-900">
        {/* Status Banner */}
        <div
          className={`px-6 py-7 text-center text-white ${
            isValid
              ? 'bg-gradient-to-br from-emerald-600 to-teal-700'
              : isWarn
              ? 'bg-gradient-to-br from-amber-500 to-orange-600'
              : 'bg-gradient-to-br from-rose-600 to-red-700'
          }`}
        >
          {isValid ? (
            <CheckCircle2 className="mx-auto h-12 w-12 text-white" />
          ) : isWarn ? (
            <AlertTriangle className="mx-auto h-12 w-12 text-white" />
          ) : (
            <XCircle className="mx-auto h-12 w-12 text-white" />
          )}
          <h1 className="mt-3 font-display text-2xl font-extrabold">
            {isValid
              ? 'Verified Authentic Pass'
              : data?.result === 'ALREADY_USED'
              ? 'Pass Already Used'
              : data?.result === 'EXPIRED'
              ? 'Pass Expired'
              : 'Invalid QR Pass'}
          </h1>
          <p className="mt-1 text-xs text-white/90">
            {isValid
              ? data?.kind === 'STAY'
                ? 'Official TOURIFY Hotel Stay Pass'
                : 'Official TOURIFY Digital Entry Pass'
              : data?.message || 'This QR code could not be verified.'}
          </p>
        </div>

        {/* Pass & Hotel Information */}
        {pass && (
          <div className="p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                  {data?.kind === 'STAY' ? <Building2 className="h-4 w-4" /> : <Ticket className="h-4 w-4" />}
                  {data?.kind === 'STAY' ? 'Hotel Stay Details' : pass.passType?.replace(/_/g, ' ') || 'Entry Pass'}
                </div>
                <h2 className="mt-1 font-display text-xl font-extrabold text-navy-900 dark:text-white">
                  {pass.hotelName || pass.title}
                </h2>
                {pass.roomType && (
                  <p className="text-sm font-semibold text-orange-600 dark:text-orange-400">{pass.roomType}</p>
                )}
              </div>
              <span className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold ${statusBadgeClass(pass.status)}`}>
                {pass.status.replace(/_/g, ' ')}
              </span>
            </div>

            <div className="rounded-2xl bg-slate-50 p-4 space-y-2.5 text-sm dark:bg-navy-950">
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <UserIcon className="h-4 w-4 text-sky-500 shrink-0" />
                <span className="text-xs text-slate-500 w-20">Traveler</span>
                <strong className="truncate">{pass.holderName}</strong>
              </div>
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
                <span className="text-xs text-slate-500 w-20">Pass Code</span>
                <strong className="font-mono text-sky-600 dark:text-sky-400">{pass.passCode}</strong>
              </div>
              <div className="flex items-start gap-2 text-slate-700 dark:text-slate-200">
                <MapPin className="h-4 w-4 text-orange-500 shrink-0 mt-0.5" />
                <span className="text-xs text-slate-500 w-20 shrink-0">Location</span>
                <span className="font-medium">
                  {pass.address || pass.location}
                  {pass.city ? `, ${pass.city}` : ''}
                </span>
              </div>
              {data?.kind === 'STAY' ? (
                <>
                  <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                    <Calendar className="h-4 w-4 text-sky-500 shrink-0" />
                    <span className="text-xs text-slate-500 w-20">Dates</span>
                    <strong>
                      {formatDate(pass.checkInDate)} → {formatDate(pass.checkOutDate)}
                    </strong>
                  </div>
                  <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                    <Clock className="h-4 w-4 text-orange-500 shrink-0" />
                    <span className="text-xs text-slate-500 w-20">Timings</span>
                    <span>
                      Check-in <strong>{pass.checkInTime}</strong> · Check-out <strong>{pass.checkOutTime}</strong>
                    </span>
                  </div>
                  {pass.contactPhone && (
                    <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                      <Phone className="h-4 w-4 text-emerald-500 shrink-0" />
                      <span className="text-xs text-slate-500 w-20">Phone</span>
                      <a href={`tel:${pass.contactPhone}`} className="font-mono font-bold text-sky-600 hover:underline">
                        {pass.contactPhone}
                      </a>
                    </div>
                  )}
                  {pass.contactEmail && (
                    <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                      <Mail className="h-4 w-4 text-sky-500 shrink-0" />
                      <span className="text-xs text-slate-500 w-20">Email</span>
                      <a href={`mailto:${pass.contactEmail}`} className="font-semibold text-sky-600 hover:underline truncate">
                        {pass.contactEmail}
                      </a>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                  <Calendar className="h-4 w-4 text-sky-500 shrink-0" />
                  <span className="text-xs text-slate-500 w-20">Validity</span>
                  <strong>
                    {formatDate(pass.validFrom)} → {formatDate(pass.validUntil)}
                  </strong>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <Link to="/" className="btn-primary w-full">
                <Compass className="h-4 w-4" /> Visit TOURIFY
              </Link>
              <Link to="/checkin" className="btn-secondary w-full !text-xs">
                Staff Check-In Desk
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
