import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ScanLine, CheckCircle2, XCircle, ShieldAlert, Camera, CameraOff, Wallet } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDateTime, formatInrFromPaise, statusBadgeClass } from '../lib/utils';

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
}

export function CheckinPage() {
  const { user, isStaff, notify } = useAuth();
  const qc = useQueryClient();
  const [qrPayload, setQrPayload] = useState('');
  const [notes, setNotes] = useState('');
  const [lastResult, setLastResult] = useState<Record<string, unknown> | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

  const logsQ = useQuery({
    queryKey: ['checkin-logs'],
    queryFn: () =>
      api.get<{
        checkinLogs: Array<Record<string, unknown>>;
        verifications: Array<Record<string, unknown>>;
        sampleActivePasses: Array<{ pass_code: string; holder_name: string; title: string; status: string; qr_payload: string; kind: string }>;
      }>('/checkin/logs'),
    enabled: Boolean(user && isStaff),
  });

  const scan = useMutation({
    mutationFn: (action: 'VERIFY' | 'CHECK_IN' | 'CHECK_OUT') =>
      api.post<Record<string, unknown>>('/checkin/scan', { qrPayload, action, notes: notes || undefined }),
    onSuccess: (res) => {
      setLastResult(res);
      qc.invalidateQueries({ queryKey: ['checkin-logs'] });
      qc.invalidateQueries({ queryKey: ['wallet'] });
      qc.invalidateQueries({ queryKey: ['partner-hotels'] });
      notify(String(res.message), res.valid ? 'success' : 'warning');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Verification failed', 'warning'),
  });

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
        setCameraError('Camera not available on this device. Paste the QR code or URL below.');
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
      }, 50);

      const BD = (window as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike })
        .BarcodeDetector;
      if (!BD) {
        setCameraError('Live QR auto-detect requires Chrome, Edge, or Android. You can paste the scanned link below.');
        return;
      }
      const detector = new BD({ formats: ['qr_code'] });
      timerRef.current = window.setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length > 0 && codes[0].rawValue) {
            setQrPayload(codes[0].rawValue);
            notify('QR code scanned! Choose Check In or Check Out below.', 'success');
            stopCamera();
          }
        } catch {
          // ignore frame errors
        }
      }, 500);
    } catch {
      setCameraError('Camera permission denied. Allow camera access or paste the QR token below.');
    }
  };

  useEffect(() => () => stopCamera(), []);

  if (!user || !isStaff) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="card-surface p-10">
          <ShieldAlert className="mx-auto h-10 w-10 text-amber-500" />
          <h1 className="mt-4 font-display text-2xl font-extrabold">Staff Role Required</h1>
          <p className="mt-2 text-sm text-slate-500">
            Sign in as <strong>Hotel Admin</strong>, <strong>Tour Operator</strong>, or <strong>Super Admin</strong> to scan QR passes and perform check-in/out.
          </p>
          <Link to="/login" className="btn-accent mt-6">Sign in as Staff</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-600">Live Camera QR Scanner</span>
        <h1 className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white flex items-center gap-2">
          <ScanLine className="h-8 w-8 text-sky-500" /> QR Check-In / Check-Out Desk
        </h1>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-5">
          <div className="card-surface p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Scan QR with Camera
              </span>
              {cameraActive ? (
                <button onClick={stopCamera} className="btn-secondary !py-1.5 !px-3 !text-xs text-rose-600">
                  <CameraOff className="h-4 w-4" /> Stop Camera
                </button>
              ) : (
                <button onClick={startCamera} className="btn-primary !py-1.5 !px-3 !text-xs">
                  <Camera className="h-4 w-4" /> Open Camera
                </button>
              )}
            </div>

            {cameraActive && (
              <div className="overflow-hidden rounded-2xl border-2 border-sky-500 bg-black">
                <video ref={videoRef} playsInline muted className="w-full h-56 object-cover" />
              </div>
            )}

            {cameraError && (
              <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                {cameraError}
              </div>
            )}

            <textarea
              rows={3}
              value={qrPayload}
              onChange={(e) => setQrPayload(e.target.value)}
              placeholder="Scan with camera or paste TFY1... token / Google Lens URL"
              className="input-field font-mono text-xs"
            />
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional note (e.g. Room 204 key handed over)"
              className="input-field text-xs"
            />
            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => scan.mutate('VERIFY')} disabled={!qrPayload.trim() || scan.isPending} className="btn-secondary !text-xs">
                Verify Only
              </button>
              <button onClick={() => scan.mutate('CHECK_IN')} disabled={!qrPayload.trim() || scan.isPending} className="btn-primary !text-xs">
                Check In
              </button>
              <button onClick={() => scan.mutate('CHECK_OUT')} disabled={!qrPayload.trim() || scan.isPending} className="btn-accent !text-xs">
                Check Out
              </button>
            </div>

            {lastResult && (
              <div
                className={`mt-4 rounded-xl border p-4 text-sm ${
                  lastResult.valid
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-100'
                    : 'border-rose-300 bg-rose-50 text-rose-900 dark:bg-rose-950/60 dark:text-rose-100'
                }`}
              >
                <div className="flex items-center gap-2 font-bold">
                  {lastResult.valid ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <XCircle className="h-5 w-5 text-rose-600" />}
                  {String(lastResult.result)}
                </div>
                <p className="mt-1 text-xs">{String(lastResult.message)}</p>
                {Number(lastResult.ownerPayoutPaise || 0) > 0 && (
                  <p className="mt-2 flex items-center gap-1.5 font-bold text-xs text-emerald-700">
                    <Wallet className="h-4 w-4" /> +{formatInrFromPaise(lastResult.ownerPayoutPaise as number)} credited to wallet!
                  </p>
                )}
                {Number(lastResult.lateFeePaise || 0) > 0 && (
                  <p className="mt-2 font-bold text-xs text-rose-700">
                    Late Checkout Fee: {formatInrFromPaise(lastResult.lateFeePaise as number)} ({String(lastResult.lateMinutes)} mins late)
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="card-surface p-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              Active Passes (Click to Load)
            </h3>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {(logsQ.data?.sampleActivePasses || []).map((p) => (
                <button
                  key={p.pass_code}
                  onClick={() => setQrPayload(p.qr_payload)}
                  className="w-full rounded-xl border border-slate-200 p-3 text-left hover:border-sky-500 dark:border-navy-700"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-sky-600">{p.pass_code}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(p.status)}`}>
                      {p.kind} · {p.status}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-medium text-navy-900 dark:text-white truncate">{p.title}</div>
                  <div className="text-[11px] text-slate-500">{p.holder_name}</div>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-5">
          <div className="card-surface p-6">
            <h2 className="font-display font-bold text-navy-900 dark:text-white mb-4">Check-In & Check-Out Events</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-slate-200 text-left text-slate-500 dark:border-navy-700">
                  <tr>
                    <th className="py-2 pr-3">Pass</th>
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2 pr-3">Staff</th>
                    <th className="py-2 pr-3">Late Fee</th>
                    <th className="py-2">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
                  {(logsQ.data?.checkinLogs || []).map((l) => (
                    <tr key={String(l.id)}>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-sky-600">{String(l.pass_code)}</td>
                      <td className="py-2.5 pr-3"><span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(String(l.action))}`}>{String(l.action)}</span></td>
                      <td className="py-2.5 pr-3">{String(l.staff_name)}</td>
                      <td className="py-2.5 pr-3">{Number(l.late_fee_paise) > 0 ? formatInrFromPaise(l.late_fee_paise as number) : '—'}</td>
                      <td className="py-2.5 text-slate-500">{formatDateTime(String(l.event_time))}</td>
                    </tr>
                  ))}
                  {(logsQ.data?.checkinLogs || []).length === 0 && (
                    <tr><td colSpan={5} className="py-6 text-center text-slate-400">No check-in/out events yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card-surface p-6">
            <h2 className="font-display font-bold text-navy-900 dark:text-white mb-4">QR Verification Log</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-slate-200 text-left text-slate-500 dark:border-navy-700">
                  <tr>
                    <th className="py-2 pr-3">Pass Code</th>
                    <th className="py-2 pr-3">Result</th>
                    <th className="py-2 pr-3">Reason</th>
                    <th className="py-2">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
                  {(logsQ.data?.verifications || []).map((v) => (
                    <tr key={String(v.id)}>
                      <td className="py-2 pr-3 font-mono">{String(v.pass_code)}</td>
                      <td className="py-2 pr-3"><span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(String(v.result))}`}>{String(v.result)}</span></td>
                      <td className="py-2 pr-3 text-slate-500">{String(v.reason || '')}</td>
                      <td className="py-2 text-slate-500">{formatDateTime(String(v.verified_at))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
