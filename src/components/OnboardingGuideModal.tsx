import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bell,
  Calendar,
  Check,
  Gauge,
  LayoutGrid,
  Sparkles,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { getDaysInMonth } from '../lib/finance';
import { getNotificationPermissionState } from '../lib/notifications';
import { playModalOpenChime, playPopTick } from '../lib/sound';
import type { SectionTab } from '../types';

interface OnboardingGuideModalProps {
  open: boolean;
  userName?: string | null;
  soundEnabled?: boolean;
  defaultDailyGoal?: number;
  currencySymbol?: string;
  onNavigateTab: (tab: SectionTab, opts?: { widget?: boolean }) => void;
  onRequestNotifications?: () => Promise<NotificationPermission | 'unsupported'>;
  onClose: () => void;
}

interface TourStep {
  id: string;
  tourTarget: string;
  tab: SectionTab;
  widget?: boolean;
  title: string;
  caption: string;
  badgeColor: string;
  gradient: string;
  icon: typeof Wallet;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'expenses',
    tourTarget: 'expenses-hero',
    tab: 'expenses',
    title: 'Daily Ledger',
    caption: 'See Today’s Spend, Max Allowed & tap + below to log in 2 seconds.',
    badgeColor: '#2D755C',
    gradient: 'linear-gradient(135deg, #34D399, #38BDF8)',
    icon: Wallet,
  },
  {
    id: 'budget',
    tourTarget: 'budget-hero',
    tab: 'budget',
    title: 'Mutual Daily Budget',
    caption: 'Change your daily goal or monthly budget — both auto-sync instantly.',
    badgeColor: '#2E64AD',
    gradient: 'linear-gradient(135deg, #60A5FA, #818CF8)',
    icon: Gauge,
  },
  {
    id: 'analytics',
    tourTarget: 'analytics-export',
    tab: 'analytics',
    title: 'PDF, Excel & Charts',
    caption: 'Export clean Monthly or Yearly reports and track category trends.',
    badgeColor: '#6248B5',
    gradient: 'linear-gradient(135deg, #A78BFA, #F472B6)',
    icon: BarChart3,
  },
  {
    id: 'splits',
    tourTarget: 'splits-actions',
    tab: 'splits',
    title: 'Splits & Live Sync',
    caption: 'Manage 1-on-1s, Trips & Groups with real-time invite status pills.',
    badgeColor: '#B5436B',
    gradient: 'linear-gradient(135deg, #FB7185, #F59E0B)',
    icon: Users,
  },
  {
    id: 'widget',
    tourTarget: 'widget-card',
    tab: 'expenses',
    widget: true,
    title: 'Home Screen Widget',
    caption: 'Pin 2×2 or 2×4 tiles for quick Spend stats, Splits(1-1) & Add.',
    badgeColor: '#0F766E',
    gradient: 'linear-gradient(135deg, #2DD4BF, #3B82F6)',
    icon: LayoutGrid,
  },
  {
    id: 'alerts',
    tourTarget: 'settings-alerts',
    tab: 'settings',
    title: 'Smart Alerts & Reports',
    caption: 'Enable closed-app 10 PM nudges, split alerts & 1st-of-month PDFs.',
    badgeColor: '#B45309',
    gradient: 'linear-gradient(135deg, #FBBF24, #34D399)',
    icon: Bell,
  },
];

export function OnboardingGuideModal({
  open,
  userName,
  soundEnabled = true,
  defaultDailyGoal = 220,
  currencySymbol = '₹',
  onNavigateTab,
  onRequestNotifications,
  onClose,
}: OnboardingGuideModalProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [spotlight, setSpotlight] = useState<SpotlightRect | null>(null);

  // Per-stop interactive sandbox controls (zero boring text!)
  const [heatmapPreviewOn, setHeatmapPreviewOn] = useState(false);
  const [demoDailyGoal, setDemoDailyGoal] = useState<number>(defaultDailyGoal || 220);
  const [reportScope, setReportScope] = useState<'month' | 'year'>('month');
  const [inviteBadgeStage, setInviteBadgeStage] = useState<0 | 1 | 2>(0);
  const [widgetWide, setWidgetWide] = useState(false);
  const [notifState, setNotifState] = useState<string>(() => getNotificationPermissionState());
  const [monthDays] = useState<number>(() => {
    const d = new Date();
    return getDaysInMonth(d.getFullYear(), d.getMonth());
  });
  const onNavigateRef = useRef(onNavigateTab);

  useEffect(() => {
    onNavigateRef.current = onNavigateTab;
  }, [onNavigateTab]);

  const step = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0];
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  const measureTarget = useCallback((targetAttr: string, scrollFirst: boolean) => {
    const el = document.querySelector<HTMLElement>(`[data-tour="${targetAttr}"]`);
    if (!el) {
      setSpotlight(null);
      return;
    }
    if (scrollFirst) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    const updateRect = () => {
      const node = document.querySelector<HTMLElement>(`[data-tour="${targetAttr}"]`);
      if (!node) return;
      const r = node.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const pad = 6;
      setSpotlight({
        top: Math.max(8, r.top - pad),
        left: Math.max(8, r.left - pad),
        width: Math.min(window.innerWidth - 16, r.width + pad * 2),
        height: Math.min(window.innerHeight - 16, r.height + pad * 2),
      });
    };
    updateRect();
    window.setTimeout(updateRect, 260);
  }, []);

  // Switch active view + measure highlighted live card whenever tour opens or changes step
  useEffect(() => {
    if (!open) return;
    onNavigateRef.current(step.tab, { widget: Boolean(step.widget) });

    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        measureTarget(step.tourTarget, true);
      });
    });

    const onViewportChange = () => measureTarget(step.tourTarget, false);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);

    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [open, step.tab, step.widget, step.tourTarget, measureTarget]);

  if (!open) return null;

  const finishTour = (returnHome = true) => {
    playPopTick(soundEnabled);
    if (returnHome) {
      onNavigateTab('expenses', { widget: false });
    }
    onClose();
  };

  const goTo = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(TOUR_STEPS.length - 1, nextIdx));
    playPopTick(soundEnabled);
    setStepIndex(clamped);
  };

  const handleToggleRealHeatmap = () => {
    playPopTick(soundEnabled);
    const btn = document.querySelector<HTMLButtonElement>('[aria-label="Toggle Calendar Heatmap"]');
    btn?.click();
    setHeatmapPreviewOn((v) => !v);
    window.setTimeout(() => measureTarget(step.tourTarget, false), 80);
  };

  const handleToggleWidgetSize = () => {
    playPopTick(soundEnabled);
    const nextWide = !widgetWide;
    setWidgetWide(nextWide);
    const targetBtn = document.querySelector<HTMLButtonElement>(
      `[data-tour="widget-size-${nextWide ? '2x4' : '2x2'}"]`
    );
    targetBtn?.click();
    window.setTimeout(() => measureTarget(step.tourTarget, false), 80);
  };

  const handleEnableAlerts = async () => {
    playModalOpenChime(soundEnabled);
    if (!onRequestNotifications) return;
    const perm = await onRequestNotifications();
    setNotifState(perm);
  };

  // Position floating tour card on opposite half of screen from spotlighted widget so it never obscures the target
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 844;
  const targetCenterY = spotlight ? spotlight.top + spotlight.height / 2 : viewportH * 0.35;
  const dockTop = Boolean(spotlight && targetCenterY > viewportH * 0.52);

  const StepIcon = step.icon;

  return (
    <div
      className="fixed inset-0 z-50"
      role="dialog"
      aria-modal="true"
      aria-label="LekkaChara interactive walkthrough"
    >
      {/* Dimming backdrop with live spotlight cutout */}
      {spotlight ? (
        <div
          aria-hidden="true"
          className="fixed rounded-3xl pointer-events-none transition-all duration-300 ease-out"
          style={{
            top: spotlight.top,
            left: spotlight.left,
            width: spotlight.width,
            height: spotlight.height,
            boxShadow: '0 0 0 9999px rgba(10, 14, 22, 0.72)',
            border: '2px solid rgba(255,255,255,0.88)',
          }}
        />
      ) : (
        <div className="fixed inset-0 bg-[#0A0E16]/75 backdrop-blur-[2px]" aria-hidden="true" />
      )}

      {/* Floating Compact Interactive Tour Card */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 z-50 w-[calc(100%-1.5rem)] max-w-md rounded-3xl bg-white dark:bg-[#161B26] border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden transition-all duration-200 ${
          dockTop ? 'top-3 sm:top-6' : 'bottom-3 sm:bottom-6'
        }`}
      >
        {/* Top Colorful Progress Bar */}
        <div className="h-1.5 w-full bg-black/5 dark:bg-white/10">
          <div
            className="h-full transition-all duration-300 rounded-r-full"
            style={{
              width: `${((stepIndex + 1) / TOUR_STEPS.length) * 100}%`,
              background: step.gradient,
            }}
          />
        </div>

        <div className="p-4 sm:p-5 space-y-3.5">
          {/* Header Row: Step Pill + Skip Tour */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-8 h-8 rounded-2xl text-white flex items-center justify-center shrink-0 shadow-xs"
                style={{ background: step.gradient }}
              >
                <StepIcon className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#586377] dark:text-[#A6B1C4] truncate">
                  {stepIndex === 0 && userName ? `Hi ${userName} · ` : ''}Step{' '}
                  <span className="font-num">
                    {stepIndex + 1}/{TOUR_STEPS.length}
                  </span>
                </p>
                <h2 className="font-serif-display text-xl font-bold text-[#141923] dark:text-white leading-tight truncate">
                  {step.title}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={() => finishTour(true)}
              className="px-2.5 py-1.5 rounded-xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs font-semibold text-[#586377] dark:text-[#A6B1C4] hover:text-[#141923] dark:hover:text-white flex items-center gap-1 shrink-0 tactile-press"
            >
              <span>Skip</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Crisp 1-line explanation */}
          <p className="text-xs sm:text-sm text-[#424B5C] dark:text-[#C5CEDD] leading-snug">
            {step.caption}
          </p>

          {/* Interactive Try-It Micro-Control unique to each stop */}
          <div className="rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] p-3 border border-black/[0.04] dark:border-white/[0.06]">
            {step.id === 'expenses' && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#141923] dark:text-white">
                  Try Calendar Heatmap live:
                </span>
                <button
                  type="button"
                  onClick={handleToggleRealHeatmap}
                  className="px-3 py-1.5 rounded-xl accent-btn text-xs font-bold flex items-center gap-1.5 tactile-press"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  {heatmapPreviewOn ? 'Hide Heatmap' : 'Show Heatmap'}
                </button>
              </div>
            )}

            {step.id === 'budget' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#586377] dark:text-[#A6B1C4]">
                    Tap a daily goal:
                  </span>
                  <span className="font-num font-bold text-[#141923] dark:text-white">
                    {currencySymbol}
                    {demoDailyGoal}/day = {currencySymbol}
                    {(demoDailyGoal * monthDays).toLocaleString('en-IN')}/mo
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[150, 220, 300].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        playPopTick(soundEnabled);
                        setDemoDailyGoal(val);
                      }}
                      className={`py-1.5 rounded-xl font-num text-xs font-bold tactile-press ${
                        demoDailyGoal === val
                          ? 'accent-btn'
                          : 'bg-white dark:bg-[#161B26] text-[#141923] dark:text-white border border-black/5 dark:border-white/10'
                      }`}
                    >
                      {currencySymbol}
                      {val}/day
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step.id === 'analytics' && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#586377] dark:text-[#A6B1C4]">
                  Report scope preview:
                </span>
                <div className="flex items-center gap-1 bg-white dark:bg-[#161B26] p-1 rounded-xl border border-black/5 dark:border-white/10">
                  {(['month', 'year'] as const).map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => {
                        playPopTick(soundEnabled);
                        setReportScope(sc);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold tactile-press ${
                        reportScope === sc
                          ? 'accent-btn'
                          : 'text-[#586377] dark:text-[#A6B1C4]'
                      }`}
                    >
                      {sc === 'month' ? 'This Month' : 'Full Year'}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step.id === 'splits' && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#586377] dark:text-[#A6B1C4]">
                  Tap pill to preview states:
                </span>
                <button
                  type="button"
                  onClick={() => {
                    playPopTick(soundEnabled);
                    setInviteBadgeStage((s) => ((s + 1) % 3) as 0 | 1 | 2);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold tactile-press ${
                    inviteBadgeStage === 2
                      ? 'bg-[#E6F4EE] text-[#2D755C] dark:bg-[#1E332B] dark:text-[#84D1B5]'
                      : inviteBadgeStage === 1
                      ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                      : 'bg-[#EEF2F7] text-[#586377] dark:bg-[#222938] dark:text-[#A6B1C4]'
                  }`}
                >
                  {inviteBadgeStage === 2
                    ? 'Accepted (Green)'
                    : inviteBadgeStage === 1
                    ? 'Invited (Yellow)'
                    : 'Not Shared (Grey)'}
                </button>
              </div>
            )}

            {step.id === 'widget' && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#141923] dark:text-white">
                  Preview home slot live:
                </span>
                <button
                  type="button"
                  onClick={handleToggleWidgetSize}
                  className="px-3 py-1.5 rounded-xl accent-btn text-xs font-bold flex items-center gap-1.5 tactile-press"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Switch to {widgetWide ? '2×2' : '2×4'}
                </button>
              </div>
            )}

            {step.id === 'alerts' && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#141923] dark:text-white">
                  Alerts:{' '}
                  <strong
                    className={
                      notifState === 'granted' ? 'text-[#2D755C] dark:text-[#84D1B5]' : ''
                    }
                  >
                    {notifState === 'granted'
                      ? 'Allowed'
                      : notifState === 'denied'
                      ? 'Blocked'
                      : 'Off'}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => void handleEnableAlerts()}
                  disabled={notifState === 'granted'}
                  className="px-3 py-1.5 rounded-xl accent-btn text-xs font-bold flex items-center gap-1.5 tactile-press disabled:opacity-60"
                >
                  {notifState === 'granted' ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Enabled
                    </>
                  ) : (
                    <>
                      <Bell className="w-3.5 h-3.5" /> Allow Alerts
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Footer Navigation: Dots + Back + Next / Finish */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1.5">
              {TOUR_STEPS.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => goTo(idx)}
                  aria-label={`Jump to step ${idx + 1}: ${s.title}`}
                  className={`h-2 rounded-full transition-all tactile-press ${
                    idx === stepIndex
                      ? 'w-5 accent-btn'
                      : 'w-2 bg-black/15 dark:bg-white/20 hover:bg-black/30'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2">
              {stepIndex > 0 && (
                <button
                  type="button"
                  onClick={() => goTo(stepIndex - 1)}
                  className="px-3 py-2 rounded-2xl btn-ghost border border-black/10 dark:border-white/10 text-xs font-semibold flex items-center gap-1 tactile-press"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back
                </button>
              )}
              <button
                type="button"
                onClick={() => (isLast ? finishTour(true) : goTo(stepIndex + 1))}
                className="px-4 py-2 rounded-2xl accent-btn text-xs font-bold flex items-center gap-1.5 shadow-xs tactile-press"
              >
                {isLast ? (
                  <>
                    <Check className="w-3.5 h-3.5" /> Start Tracking
                  </>
                ) : (
                  <>
                    Next <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
