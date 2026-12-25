import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Wallet, ArrowUpRight, type LucideIcon } from 'lucide-react';
import { formatInrFromPaise } from '../../lib/utils';

export interface PartnerTab {
  key: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
}

export interface PartnerKpi {
  label: string;
  value: string | number;
  icon: LucideIcon;
  accentClass: string;
}

interface PartnerShellProps {
  badgeText: string;
  title: string;
  subtitle: string;
  gradientClass: string;
  walletLabel: string;
  walletBalancePaise: number;
  kpis: PartnerKpi[];
  tabs: PartnerTab[];
  activeTab: string;
  onSelectTab: (key: string) => void;
  children: ReactNode;
}

export function PartnerShell({
  badgeText,
  title,
  subtitle,
  gradientClass,
  walletLabel,
  walletBalancePaise,
  kpis,
  tabs,
  activeTab,
  onSelectTab,
  children,
}: PartnerShellProps) {
  return (
    <div className="mx-auto max-w-7xl px-3.5 py-5 sm:px-6 sm:py-8 lg:px-8 space-y-5 sm:space-y-6 overflow-x-clip">
      {/* Top Partner Hero Header */}
      <div className={`relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-r ${gradientClass} p-5 sm:p-8 text-white shadow-premium`}>
        <div className="flex flex-col gap-4 sm:gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-1 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-sky-100 backdrop-blur-sm">
              {badgeText}
            </span>
            <h1 className="mt-2 font-display text-xl sm:text-3xl font-extrabold tracking-tight leading-snug">
              {title}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-white/80 max-w-xl">{subtitle}</p>
          </div>

          <Link
            to="/wallet"
            className="flex w-full lg:w-auto items-center justify-between gap-4 rounded-2xl border border-white/20 bg-white/10 px-4 py-3 sm:px-5 sm:py-3.5 backdrop-blur-md transition hover:bg-white/20 lg:min-w-[230px]"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-emerald-200">
                <Wallet className="h-3.5 w-3.5 shrink-0" /> {walletLabel}
              </div>
              <div className="mt-0.5 font-display text-2xl font-extrabold text-white truncate">
                {formatInrFromPaise(walletBalancePaise)}
              </div>
              <div className="text-[11px] text-white/75 flex items-center gap-1 mt-0.5">
                Withdraw Earnings <ArrowUpRight className="h-3 w-3" />
              </div>
            </div>
          </Link>
        </div>
      </div>

      {/* 4 KPI Stat Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="card-surface min-w-0 p-3 sm:p-5 flex items-center justify-between gap-2 sm:gap-3">
              <div className="min-w-0">
                <div className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 truncate">{k.label}</div>
                <div className="mt-0.5 sm:mt-1 font-display text-lg sm:text-2xl font-extrabold text-navy-900 dark:text-white truncate">
                  {k.value}
                </div>
              </div>
              <span className={`flex h-9 w-9 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl sm:rounded-2xl ${k.accentClass}`}>
                <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
              </span>
            </div>
          );
        })}
      </div>

      {/* Structured Sidebar + Main Content Grid */}
      <div className="grid gap-4 sm:gap-6 lg:grid-cols-12 items-start min-w-0">
        <aside className="min-w-0 w-full max-w-full overflow-hidden lg:col-span-3 card-surface p-2 sm:p-2.5 lg:sticky lg:top-20">
          <nav className="flex w-full gap-1.5 overflow-x-auto no-scrollbar pb-0.5 lg:flex-col">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  onClick={() => onSelectTab(t.key)}
                  className={`flex shrink-0 items-center justify-between gap-2 rounded-xl px-3 py-2 sm:px-3.5 sm:py-2.5 text-left text-xs sm:text-sm font-semibold transition-all ${
                    active
                      ? 'bg-navy-900 text-white shadow-sm dark:bg-sky-500 dark:text-navy-950'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-navy-900 dark:text-slate-300 dark:hover:bg-navy-800 dark:hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-1.5 sm:gap-2.5 whitespace-nowrap">
                    <Icon className="h-4 w-4 shrink-0" />
                    {t.label}
                  </span>
                  {typeof t.badge === 'number' && (
                    <span
                      className={`rounded-full px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-bold ${
                        active
                          ? 'bg-white/20 text-white dark:bg-navy-950/20 dark:text-navy-950'
                          : 'bg-slate-100 text-slate-600 dark:bg-navy-800 dark:text-slate-300'
                      }`}
                    >
                      {t.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="lg:col-span-9 min-w-0 w-full">{children}</div>
      </div>
    </div>
  );
}
