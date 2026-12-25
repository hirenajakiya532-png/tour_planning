import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { api } from './api';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: 'CUSTOMER' | 'HOTEL_ADMIN' | 'RESTAURANT_ADMIN' | 'TOUR_OPERATOR' | 'SUPER_ADMIN';
  emailVerified: boolean;
  permissions?: string[];
}

interface ToastMsg {
  id: string;
  title: string;
  type: 'info' | 'success' | 'warning';
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
  notify: (title: string, type?: ToastMsg['type']) => void;
  isStaff: boolean;
  isAdmin: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);

  const notify = useCallback((title: string, type: ToastMsg['type'] = 'info') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4200);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const data = await api.get<{ user: AuthUser | null }>('/auth/me');
      setUser(data.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  // Connect Server-Sent Events stream when signed in for real-time updates
  useEffect(() => {
    if (!user) return;
    const es = new EventSource('/api/events/stream', { withCredentials: true });
    es.addEventListener('wallet:updated', (e) => {
      try {
        const d = JSON.parse((e as MessageEvent).data) as { description: string };
        notify(`Wallet updated: ${d.description}`, 'success');
      } catch {
        notify('Wallet balance updated', 'success');
      }
    });
    es.addEventListener('pass:updated', (e) => {
      try {
        const d = JSON.parse((e as MessageEvent).data) as { passCode: string; status: string };
        notify(`Pass ${d.passCode} status: ${d.status}`, 'info');
      } catch {
        // ignore
      }
    });
    return () => es.close();
  }, [user, notify]);

  const logout = useCallback(async () => {
    await api.post('/auth/logout');
    setUser(null);
    notify('Signed out securely', 'info');
  }, [notify]);

  const isStaff = Boolean(user && ['SUPER_ADMIN', 'HOTEL_ADMIN', 'TOUR_OPERATOR'].includes(user.role));
  const isAdmin = Boolean(
    user && ['SUPER_ADMIN', 'HOTEL_ADMIN', 'RESTAURANT_ADMIN', 'TOUR_OPERATOR'].includes(user.role)
  );

  return (
    <AuthContext.Provider value={{ user, loading, refreshUser, logout, notify, isStaff, isAdmin }}>
      {children}
      {/* Real-time toast stack */}
      <div className="no-print fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-xl border px-4 py-3 text-sm font-medium shadow-lg backdrop-blur-md animate-fade-up ${
              t.type === 'success'
                ? 'border-emerald-300 bg-emerald-50/95 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/95 dark:text-emerald-100'
                : t.type === 'warning'
                ? 'border-amber-300 bg-amber-50/95 text-amber-900 dark:border-amber-700 dark:bg-amber-950/95 dark:text-amber-100'
                : 'border-sky-200 bg-white/95 text-navy-900 dark:border-navy-700 dark:bg-navy-900/95 dark:text-slate-100'
            }`}
          >
            {t.title}
          </div>
        ))}
      </div>
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
