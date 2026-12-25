import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ScanLine,
  Wallet,
  RotateCcw,
  ShieldCheck,
  LogIn,
  LogOut,
  SearchCheck,
} from 'lucide-react';
import { useMutation } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatInrFromPaise, statusBadgeClass } from '../../lib/utils';

type ScanAction = 'CHECK_IN' | 'CHECK_OUT' | 'VERIFY';

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
}

interface QrScannerPanelProps {
  /** Whether Check-Out mode is available (enabled for Hotels & Staff Desk; false for Tours) */
  allowCheckOut?: boolean;
  /** Initial active mode */
  defaultMode?: ScanAction;
  /** Optional prefilled QR payload (e.g. from clicking a guest card) */
  initialPayload?: string;
  /** Auto-start camera on mount */
  autoStartCamera?: boolean;
  /** Label shown on wallet payout confirmation */
  walletLabel?: string;
  /** Callback after a successful scan mutation */
  onSuccess?: () => void;
}

export function QrScannerPanel({
  allowCheckOut = true,
  defaultMode = 'CHECK_IN',
  initialPayload = '',
  autoStartCamera = false,
  walletLabel = 'Wallet',
  onSuccess,
}: QrScannerPanelProps) {
  const { notify } = useAuth();
  const [mode, setMode] = useState<ScanAction>(defaultMode);
  const [qrInput, setQrInput] = useState(initialPayload);
  const [notes, setNotes] = useState('');
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  useEffect(() => {
    if (initialPayload) {
      setQrInput(initialPayload);
      setResult(null);
    }
  }, [initialPayload]);

  const stopCamera = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const startCamera = async () => {
    setCameraError('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera not available on this device. Paste the QR token or URL below.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);

      const BD = (window as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike })
        .BarcodeDetector;
      if (!BD) {
        setCameraError('Live auto-detect needs Chrome, Edge, or Android. Paste the scanned link below.');
        return;
      }
      const detector = new BD({ formats: ['qr_code'] });
      timerRef.current = window.setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length > 0 && codes[0].rawValue) {
            setQrInput(codes[0].rawValue);
            notify('QR code captured! Press confirm below.', 'success');
            stopCamera();
          }
        } catch {
          // ignore frame read errors
        }
      }, 450);
    } catch {
      setCameraError('Camera permission denied. Allow camera access or paste the QR code below.');
    }
  };

  useEffect(() => {
    if (autoStartCamera) startCamera();
    return () => stopCamera();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStartCamera]);

  const scanMutation = useMutation({
    mutationFn: (action: ScanAction) =>
      api.post<Record<string, unknown>>('/checkin/scan', {
        qrPayload: qrInput,
        action,
        notes: notes.trim() || undefined,
      }),
    onSuccess: (res) => {
      setResult(res);
      notify(String(res.message), res.valid ? 'success' : 'warning');
      onSuccess?.();
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Verification failed', 'warning'),
  });

  const resetAll = () => {
    setQrInput('');
    setNotes('');
    setResult(null);
  };

  const passData = result?.pass as Record<string, unknown> | undefined;
  const isValid = Boolean(result?.valid);
  const isWarn = result && !isValid && ['ALREADY_USED', 'EXPIRED'].includes(String(result.result));

  return (
    <div className="grid gap-5 sm:gap-6 xl:grid-cols-12 items-start min-w-0">
      {/* Left: Camera Viewfinder & Controls */}
      <div className="xl:col-span-6 min-w-0 card-surface p-4 sm:p-6 space-y-4 sm:space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-extrabold text-navy-900 dark:text-white flex items-center gap-2">
              <ScanLine className="h-5 w-5 text-sky-500" /> QR Scanner
            </h2>
            <p className="text-xs text-slate-500">Scan via camera or paste a QR token / Google Lens URL.</p>
          </div>
          {cameraActive ? (
            <button onClick={stopCamera} className="btn-secondary !py-1.5 !px-3 !text-xs text-rose-600 shrink-0">
              <CameraOff className="h-4 w-4" /> Stop
            </button>
          ) : (
            <button onClick={startCamera} className="btn-primary !py-1.5 !px-3.5 !text-xs shrink-0">
              <Camera className="h-4 w-4" /> Open Camera
            </button>
          )}
        </div>

        {/* Mode Switcher */}
        <div className={`grid gap-1.5 sm:gap-2 ${allowCheckOut ? 'grid-cols-3' : 'grid-cols-2'}`}>
          <button
            type="button"
            onClick={() => setMode('CHECK_IN')}
            className={`flex items-center justify-center gap-1 sm:gap-1.5 rounded-xl border px-2 py-2.5 sm:px-3 text-[11px] sm:text-xs font-bold whitespace-nowrap transition-all ${
              mode === 'CHECK_IN'
                ? 'border-emerald-500 bg-emerald-500 text-white shadow-sm'
                : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-400 dark:border-navy-700 dark:bg-navy-950 dark:text-slate-300'
            }`}
          >
            <LogIn className="h-3.5 w-3.5 shrink-0" /> Check-In
          </button>
          {allowCheckOut && (
            <button
              type="button"
              onClick={() => setMode('CHECK_OUT')}
              className={`flex items-center justify-center gap-1 sm:gap-1.5 rounded-xl border px-2 py-2.5 sm:px-3 text-[11px] sm:text-xs font-bold whitespace-nowrap transition-all ${
                mode === 'CHECK_OUT'
                  ? 'border-orange-500 bg-orange-500 text-white shadow-sm'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-orange-400 dark:border-navy-700 dark:bg-navy-950 dark:text-slate-300'
              }`}
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" /> Check-Out
            </button>
          )}
          <button
            type="button"
            onClick={() => setMode('VERIFY')}
            className={`flex items-center justify-center gap-1 sm:gap-1.5 rounded-xl border px-2 py-2.5 sm:px-3 text-[11px] sm:text-xs font-bold whitespace-nowrap transition-all ${
              mode === 'VERIFY'
                ? 'border-sky-500 bg-sky-500 text-white shadow-sm'
                : 'border-slate-200 bg-white text-slate-600 hover:border-sky-400 dark:border-navy-700 dark:bg-navy-950 dark:text-slate-300'
            }`}
          >
            <SearchCheck className="h-3.5 w-3.5 shrink-0" /> Verify Only
          </button>
        </div>

        {/* Viewfinder Box */}
        <div className="relative overflow-hidden rounded-2xl bg-navy-950 h-56 sm:h-64 flex items-center justify-center border border-slate-200 dark:border-navy-700">
          {cameraActive ? (
            <>
              <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
              {/* Corner Frame Brackets */}
              <div className="pointer-events-none absolute inset-8">
                <span className="absolute left-0 top-0 h-7 w-7 rounded-tl-xl border-l-4 border-t-4 border-emerald-400" />
                <span className="absolute right-0 top-0 h-7 w-7 rounded-tr-xl border-r-4 border-t-4 border-emerald-400" />
                <span className="absolute bottom-0 left-0 h-7 w-7 rounded-bl-xl border-b-4 border-l-4 border-emerald-400" />
                <span className="absolute bottom-0 right-0 h-7 w-7 rounded-br-xl border-b-4 border-r-4 border-emerald-400" />
                <div className="absolute inset-x-2 top-1/2 h-0.5 bg-gradient-to-r from-transparent via-emerald-400 to-transparent animate-pulse" />
              </div>
              <span className="absolute bottom-3 rounded-full bg-navy-950/80 px-3 py-1 text-[11px] font-semibold text-emerald-300 backdrop-blur-sm">
                Align QR inside the frame…
              </span>
            </>
          ) : (
            <button
              type="button"
              onClick={startCamera}
              className="flex flex-col items-center justify-center gap-3 text-slate-300 hover:text-white transition"
            >
              <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/20">
                <Camera className="h-8 w-8 text-sky-400" />
              </span>
              <div className="text-center">
                <div className="text-sm font-bold text-white">Tap to Launch Camera Scanner</div>
                <div className="text-[11px] text-slate-400">
                  Mode: {mode === 'CHECK_IN' ? 'Check-In & Credit Wallet' : mode === 'CHECK_OUT' ? 'Check-Out' : 'Verify Only'}
                </div>
              </div>
            </button>
          )}
        </div>

        {cameraError && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
            {cameraError}
          </div>
        )}

        {/* Paste Token / URL Fallback */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              QR Token or Google Lens URL
            </label>
            {qrInput && (
              <button type="button" onClick={resetAll} className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-rose-500">
                <RotateCcw className="h-3 w-3" /> Clear
              </button>
            )}
          </div>
          <textarea
            rows={2}
            value={qrInput}
            onChange={(e) => setQrInput(e.target.value)}
            placeholder="TFY1.SP-... or https://.../pass-verify?token=..."
            className="input-field font-mono text-xs"
          />
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional note (e.g. Room key handed over / Gate verified)"
            className="input-field text-xs"
          />
        </div>

        <button
          type="button"
          onClick={() => scanMutation.mutate(mode)}
          disabled={!qrInput.trim() || scanMutation.isPending}
          className={`w-full !py-3 text-sm font-bold rounded-xl text-white shadow-md transition-all disabled:opacity-50 inline-flex items-center justify-center gap-2 ${
            mode === 'CHECK_IN'
              ? 'bg-emerald-600 hover:bg-emerald-700'
              : mode === 'CHECK_OUT'
              ? 'bg-orange-500 hover:bg-orange-600'
              : 'bg-sky-600 hover:bg-sky-700'
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          {scanMutation.isPending
            ? 'Verifying…'
            : mode === 'CHECK_IN'
            ? `Confirm Check-In & Credit ${walletLabel}`
            : mode === 'CHECK_OUT'
            ? 'Confirm Guest Check-Out'
            : 'Verify Pass Authenticity'}
        </button>
      </div>

      {/* Right: Structured Verification Result Card */}
      <div className="xl:col-span-6 min-w-0 card-surface p-4 sm:p-6">
        {result ? (
          <div className="space-y-4">
            <div
              className={`rounded-2xl p-5 text-white flex items-start gap-3 ${
                isValid
                  ? 'bg-gradient-to-br from-emerald-600 to-teal-700'
                  : isWarn
                  ? 'bg-gradient-to-br from-amber-500 to-orange-600'
                  : 'bg-gradient-to-br from-rose-600 to-red-700'
              }`}
            >
              {isValid ? (
                <CheckCircle2 className="h-8 w-8 shrink-0" />
              ) : isWarn ? (
                <AlertTriangle className="h-8 w-8 shrink-0" />
              ) : (
                <XCircle className="h-8 w-8 shrink-0" />
              )}
              <div>
                <div className="font-display text-xl font-extrabold">
                  {isValid ? 'Pass Confirmed!' : String(result.result).replace(/_/g, ' ')}
                </div>
                <p className="mt-1 text-xs text-white/90">{String(result.message)}</p>
              </div>
            </div>

            {Number(result.ownerPayoutPaise || 0) > 0 && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3.5 dark:border-emerald-800/60 dark:bg-emerald-950/40">
                <div className="flex items-center gap-2.5 text-emerald-800 dark:text-emerald-200">
                  <Wallet className="h-5 w-5" />
                  <span className="text-xs font-semibold">Instant Payout Credited to {walletLabel}</span>
                </div>
                <span className="font-display text-lg font-extrabold text-emerald-700 dark:text-emerald-300">
                  +{formatInrFromPaise(result.ownerPayoutPaise as number)}
                </span>
              </div>
            )}

            {Number(result.lateFeePaise || 0) > 0 && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300">
                Late Checkout Fee Recorded: {formatInrFromPaise(result.lateFeePaise as number)} ({String(result.lateMinutes)} mins late)
              </div>
            )}

            {passData && (
              <div className="rounded-2xl bg-slate-50 p-4 space-y-2.5 text-xs dark:bg-navy-950/70">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-400 font-semibold uppercase">Pass Code</span>
                  <span className="font-mono font-bold text-sky-600 dark:text-sky-400 break-all">{String(passData.pass_code || '')}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 font-semibold uppercase">Traveler</span>
                  <span className="font-semibold text-navy-900 dark:text-white">{String(passData.holder_name || '')}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 font-semibold uppercase">Property / Pass</span>
                  <span className="font-semibold text-navy-900 dark:text-white text-right truncate max-w-[60%]">
                    {String(passData.hotel_name || passData.title || '')}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 font-semibold uppercase">Status</span>
                  <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${statusBadgeClass(String(passData.stay_status || passData.status || ''))}`}>
                    {String(passData.stay_status || passData.status || '').replace(/_/g, ' ')}
                  </span>
                </div>
              </div>
            )}

            <button onClick={resetAll} className="btn-secondary w-full !py-2.5 text-xs">
              <RotateCcw className="h-3.5 w-3.5" /> Scan Next QR Code
            </button>
          </div>
        ) : (
          <div className="py-10 space-y-6">
            <div className="text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-50 text-sky-500 dark:bg-navy-800 dark:text-sky-400">
                <ShieldCheck className="h-7 w-7" />
              </span>
              <h3 className="mt-3 font-display text-lg font-bold text-navy-900 dark:text-white">
                Verification Receipt
              </h3>
              <p className="mt-1 text-xs text-slate-500 max-w-xs mx-auto">
                Live pass status, traveler details, and automatic payout confirmation appear here right after scanning.
              </p>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3 text-center text-[11px]">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-navy-950">
                <div className="font-extrabold text-navy-900 dark:text-sky-300">1. Scan</div>
                <div className="text-slate-500 mt-0.5">Camera or URL</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-navy-950">
                <div className="font-extrabold text-navy-900 dark:text-sky-300">2. Verify</div>
                <div className="text-slate-500 mt-0.5">Signature check</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-navy-950">
                <div className="font-extrabold text-navy-900 dark:text-sky-300">3. Confirm</div>
                <div className="text-slate-500 mt-0.5">Update & Payout</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
