import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Calendar, MapPin, ShieldCheck, Copy, Printer, CheckCircle2 } from 'lucide-react';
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

  useEffect(() => {
    QRCode.toDataURL(qrPayload, {
      errorCorrectionLevel: 'M',
      width: 220,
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

  return (
    <div className="card-surface overflow-hidden flex flex-col sm:flex-row">
      <div className="flex-1 p-5 sm:p-6 flex flex-col justify-between">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-navy-900 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white dark:bg-sky-500 dark:text-navy-950">
              <ShieldCheck className="h-3.5 w-3.5" />
              {kind === 'STAY' ? 'Stay Pass' : passType.replace(/_/g, ' ')}
            </span>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(status)}`}>
              {status}
            </span>
          </div>

          <h3 className="mt-3 font-display text-lg font-bold text-navy-900 dark:text-white">{title}</h3>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400">
            <MapPin className="h-4 w-4 text-orange-500" /> {location}
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-navy-950">
              <div className="text-slate-400 uppercase font-semibold">Pass Holder</div>
              <div className="mt-0.5 font-semibold text-navy-900 dark:text-white truncate">{holderName}</div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-navy-950">
              <div className="text-slate-400 uppercase font-semibold">Pass Code</div>
              <div className="mt-0.5 font-mono font-semibold text-sky-600 dark:text-sky-400">{passCode}</div>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <Calendar className="h-4 w-4 text-sky-500" />
            <span>
              Valid: <strong>{formatDate(validFrom)}</strong> → <strong>{formatDate(validUntil)}</strong>
            </span>
          </div>

          {lateFeePaise > 0 && (
            <div className="mt-2 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
              Late Checkout Fee Recorded: ₹{(lateFeePaise / 100).toFixed(2)}
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2 no-print">
          <button onClick={copyPayload} className="btn-secondary !py-1.5 !px-3 !text-xs">
            {copied ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'QR Token Copied' : 'Copy QR Token'}
          </button>
          <button onClick={() => window.print()} className="btn-secondary !py-1.5 !px-3 !text-xs">
            <Printer className="h-3.5 w-3.5" /> Print Pass
          </button>
        </div>
      </div>

      {/* Perforated QR Ticket Stub */}
      <div className="relative flex flex-col items-center justify-center border-t sm:border-t-0 sm:border-l border-dashed border-slate-300 bg-slate-50/80 p-5 sm:w-52 dark:border-navy-700 dark:bg-navy-950/70">
        {qrUrl ? (
          <img
            src={qrUrl}
            alt={`QR code for ${passCode}`}
            className="h-36 w-36 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm"
          />
        ) : (
          <div className="h-36 w-36 rounded-xl bg-slate-200 animate-pulse" />
        )}
        <span className="mt-2 font-mono text-[10px] text-slate-400 text-center">
          HMAC-SHA256 Signed
        </span>
      </div>
    </div>
  );
}
