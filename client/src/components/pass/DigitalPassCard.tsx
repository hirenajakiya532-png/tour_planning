import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Calendar,
  MapPin,
  ShieldCheck,
  Copy,
  Printer,
  CheckCircle2,
  Download,
  Building2,
  Ticket,
  Compass,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import { formatDate, statusBadgeClass } from '../../lib/utils';

interface DigitalPassProps {
  kind: 'ENTRY' | 'STAY';
  passCode: string;
  passType: string;
  title: string;
  holderName: string;
  location: string;
  validFrom: string;
  validUntil: string;
  status: string;
  qrPayload: string;
  lateFeePaise?: number;
}

function getHeaderTheme(kind: 'ENTRY' | 'STAY', passType: string) {
  if (kind === 'STAY') {
    return {
      gradient: 'from-navy-950 via-navy-900 to-navy-800',
      accent: 'bg-orange-500',
      label: 'Hotel Stay Pass',
      icon: Building2,
      stubText: 'SCAN AT RECEPTION',
    };
  }
  if (passType === 'TOUR_PACKAGE') {
    return {
      gradient: 'from-navy-900 via-sky-900 to-sky-700',
      accent: 'bg-amber-400',
      label: 'Tour Package Pass',
      icon: Compass,
      stubText: 'SCAN AT PICKUP',
    };
  }
  if (passType === 'EVENT_ENTRY') {
    return {
      gradient: 'from-navy-900 via-indigo-900 to-sky-700',
      accent: 'bg-orange-400',
      label: 'Event Entry Pass',
      icon: Sparkles,
      stubText: 'SCAN AT GATE',
    };
  }
  return {
    gradient: 'from-navy-900 via-sky-800 to-sky-600',
    accent: 'bg-emerald-400',
    label: passType.replace(/_/g, ' '),
    icon: Ticket,
    stubText: 'SCAN AT ENTRY',
  };
}

export function DigitalPassCard({
  kind,
  passCode,
  passType,
  title,
  holderName,
  location,
  validFrom,
  validUntil,
  status,
  qrPayload,
  lateFeePaise = 0,
}: DigitalPassProps) {
  const [qrUrl, setQrUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const theme = getHeaderTheme(kind, passType);
  const TypeIcon = theme.icon;
  const isInactive = ['USED', 'EXPIRED', 'REVOKED', 'CANCELLED', 'CHECKED_OUT'].includes(status);

  useEffect(() => {
    // Encode a real clickable verification URL so Google Lens & phone cameras
    // open the live hotel / pass information page on the deployed domain.
    const verifyUrl = `${window.location.origin}/pass-verify?token=${encodeURIComponent(qrPayload)}`;
    QRCode.toDataURL(verifyUrl, {
      errorCorrectionLevel: 'M',
      width: 300,
      margin: 1,
      color: { dark: '#0B1F3A', light: '#FFFFFF' },
    })
      .then(setQrUrl)
      .catch(() => setQrUrl(''));
  }, [qrPayload]);

  const copyPayload = async () => {
    await navigator.clipboard.writeText(qrPayload);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const downloadQr = () => {
    if (!qrUrl) return;
    const link = document.createElement('a');
    link.href = qrUrl;
    link.download = `${passCode}-qr.png`;
    link.click();
  };

  return (
    <article
      className={`group relative overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-card transition-all hover:shadow-premium dark:border-navy-700/80 dark:bg-navy-900 ${
        isInactive ? 'opacity-80' : ''
      }`}
    >
      {/* Top Colored Boarding-Pass Header */}
      <div className={`bg-gradient-to-r ${theme.gradient} px-5 py-3.5 text-white flex items-center justify-between gap-3`}>
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm shrink-0">
            <TypeIcon className="h-4 w-4 text-white" />
          </span>
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-sky-200">
              TOURIFY E-PASS
            </div>
            <div className="text-xs font-semibold truncate">{theme.label}</div>
          </div>
        </div>
        <span
          className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-wide bg-white/95 ${statusBadgeClass(
            status
          )}`}
        >
          {status.replace(/_/g, ' ')}
        </span>
      </div>

      {/* Thin Accent Stripe */}
      <div className={`h-1 w-full ${theme.accent}`} />

      {/* Main Ticket Body + Perforated QR Stub */}
      <div className="flex flex-col sm:flex-row relative">
        {/* Left Details Section */}
        <div className="flex-1 p-5 sm:p-6 flex flex-col justify-between min-w-0">
          <div>
            <h3 className="font-display text-lg sm:text-xl font-extrabold text-navy-900 dark:text-white leading-snug">
              {title}
            </h3>
            <p className="mt-1.5 flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400">
              <MapPin className="h-4 w-4 text-orange-500 shrink-0" />
              <span className="truncate">{location}</span>
            </p>

            {/* Ticket Data Grid */}
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-slate-50 px-3.5 py-2.5 dark:bg-navy-950/70">
                <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <UserIcon className="h-3 w-3" /> Traveler
                </div>
                <div className="mt-1 text-sm font-semibold text-navy-900 dark:text-white truncate">
                  {holderName}
                </div>
              </div>
              <div className="rounded-2xl bg-slate-50 px-3.5 py-2.5 dark:bg-navy-950/70">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Pass ID</div>
                <div className="mt-1 font-mono text-sm font-bold text-sky-600 dark:text-sky-400 truncate">
                  {passCode}
                </div>
              </div>
              <div className="col-span-2 rounded-2xl border border-slate-100 bg-slate-50/50 px-3.5 py-2.5 flex items-center justify-between gap-3 dark:border-navy-800 dark:bg-navy-950/40">
                <div>
                  <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <Calendar className="h-3 w-3 text-sky-500" /> Valid From
                  </div>
                  <div className="mt-0.5 text-xs sm:text-sm font-bold text-navy-900 dark:text-white">
                    {formatDate(validFrom)}
                  </div>
                </div>
                <div className="text-slate-300 dark:text-navy-700 font-bold">→</div>
                <div className="text-right">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Valid Until</div>
                  <div className="mt-0.5 text-xs sm:text-sm font-bold text-navy-900 dark:text-white">
                    {formatDate(validUntil)}
                  </div>
                </div>
              </div>
            </div>

            {lateFeePaise > 0 && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:border-rose-800/60 dark:bg-rose-500/15 dark:text-rose-300">
                Late Checkout Fee: ₹{(lateFeePaise / 100).toFixed(2)}
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-navy-800 flex flex-wrap gap-2 no-print">
            <button onClick={copyPayload} className="btn-secondary !py-1.5 !px-3 !text-xs">
              {copied ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy Code'}
            </button>
            <button onClick={downloadQr} className="btn-secondary !py-1.5 !px-3 !text-xs">
              <Download className="h-3.5 w-3.5" /> Save QR
            </button>
            <button onClick={() => window.print()} className="btn-secondary !py-1.5 !px-3 !text-xs">
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
          </div>
        </div>

        {/* Perforated Tear Line with Semicircular Notches */}
        <div className="relative flex items-center justify-center sm:flex-col">
          <div className="hidden sm:block absolute -top-3 left-1/2 -translate-x-1/2 h-6 w-6 rounded-full border border-slate-200 bg-slate-50 dark:border-navy-700 dark:bg-navy-950 z-10" />
          <div className="hidden sm:block h-full border-l-2 border-dashed border-slate-200 dark:border-navy-700" />
          <div className="sm:hidden w-full border-t-2 border-dashed border-slate-200 dark:border-navy-700" />
          <div className="hidden sm:block absolute -bottom-3 left-1/2 -translate-x-1/2 h-6 w-6 rounded-full border border-slate-200 bg-slate-50 dark:border-navy-700 dark:bg-navy-950 z-10" />
        </div>

        {/* Right QR Code Stub */}
        <div className="flex flex-col items-center justify-center bg-slate-50/70 px-6 py-6 sm:w-52 shrink-0 dark:bg-navy-950/60">
          <div className="relative rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm">
            {qrUrl ? (
              <img
                src={qrUrl}
                alt={`QR code for ${passCode}`}
                className={`h-32 w-32 sm:h-36 sm:w-36 rounded-lg ${isInactive ? 'opacity-40 grayscale' : ''}`}
              />
            ) : (
              <div className="h-32 w-32 sm:h-36 sm:w-36 rounded-lg bg-slate-200 animate-pulse" />
            )}
            {isInactive && (
              <span className="absolute inset-0 flex items-center justify-center">
                <span className="rounded-lg bg-navy-950/85 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
                  {status.replace(/_/g, ' ')}
                </span>
              </span>
            )}
          </div>
          <div className="mt-3 text-[10px] font-bold uppercase tracking-[0.16em] text-navy-900 dark:text-sky-300">
            {theme.stubText}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
            <ShieldCheck className="h-3 w-3" /> Verified Digital Pass
          </div>
        </div>
      </div>
    </article>
  );
}
