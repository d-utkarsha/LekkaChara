import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, Bell, CheckCircle2, Gauge, Smartphone, Sparkles, Users, Wallet, X } from 'lucide-react';
import { APP_NAME } from '../lib/constants';
import { playPopTick } from '../lib/sound';

interface OnboardingGuideModalProps {
  open: boolean;
  userName?: string | null;
  soundEnabled?: boolean;
  onClose: () => void;
}

const GUIDE_STEPS = [
  {
    badge: '1 of 4 · Daily Expenses',
    title: 'Fast, Minimalist Daily Ledger',
    icon: Wallet,
    toneBg: 'bg-[#FFEFE6] dark:bg-[#2F211B]',
    toneText: 'text-[#A84D24] dark:text-[#FFB08A]',
    bullets: [
      'See Today’s Spend, Max Allowed left today, and Daily Average right at the top.',
      'Use + Add Expense or BHIM Quick Fill to log in 2 seconds.',
      'Tap the Calendar icon anytime to expand or hide your Daily Spend Heatmap.',
    ],
  },
  {
    badge: '2 of 4 · Mutual Budget',
    title: 'Daily Goal & Monthly Budget Sync',
    icon: Gauge,
    toneBg: 'bg-[#E6F4EE] dark:bg-[#1E332B]',
    toneText: 'text-[#256750] dark:text-[#84D1B5]',
    bullets: [
      'Edit either your Daily Target (e.g. ₹220/day) or Monthly Budget — both update together automatically.',
      'View Daily, Extra, and Grand Total in one unified summary without repetition.',
      'Set Recurring Bills & Subscriptions so monthly rent or Wi-Fi logs itself.',
    ],
  },
  {
    badge: '3 of 4 · Shared Splits',
    title: '1-on-1, Trips & Groups in Real Time',
    icon: Users,
    toneBg: 'bg-[#EFEAFF] dark:bg-[#2B2542]',
    toneText: 'text-[#563DA8] dark:text-[#C5B6FF]',
    bullets: [
      'Share an invite link: your code turns Yellow while Invited and Green once accepted.',
      'Whenever someone adds or settles a split, other members receive a push alert even if the app is closed.',
      'Check Pay & Receive anytime right beside Join & New in Splits.',
    ],
  },
  {
    badge: '4 of 4 · Alerts, Reports & Widget',
    title: 'Auto Reports & Home Screen Widget',
    icon: Bell,
    toneBg: 'bg-[#E8F2FF] dark:bg-[#1E2E45]',
    toneText: 'text-[#25589E] dark:text-[#8FC0FF]',
    bullets: [
      'Get a daily check-in reminder at 10 PM if you forgot to log — works even when closed.',
      'On the 1st of every month, receive your previous month’s detailed PDF report in your inbox (plus Yearly PDF on Jan 1).',
      'Customize everything—theme, import/backup, emails, categories & KWGT widget—inside Settings.',
    ],
  },
] as const;

export function OnboardingGuideModal({
  open,
  userName,
  soundEnabled = true,
  onClose,
}: OnboardingGuideModalProps) {
  const [stepIdx, setStepIdx] = useState(0);

  if (!open || typeof document === 'undefined') return null;

  const step = GUIDE_STEPS[stepIdx];
  const Icon = step.icon;
  const isLast = stepIdx === GUIDE_STEPS.length - 1;

  const handleClose = () => {
    playPopTick(soundEnabled);
    setStepIdx(0);
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#161B26] p-6 shadow-2xl border border-black/5 dark:border-white/10 animate-sheet-up space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img src="./icon-192.png" alt={APP_NAME} className="w-9 h-9 rounded-xl shadow-xs" />
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--accent-primary)' }}>
                Welcome{userName ? `, ${userName}` : ''}
              </p>
              <h3 className="font-serif-display text-lg font-bold text-[#141923] dark:text-white leading-tight">
                Quick Tour · {APP_NAME}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-2 rounded-full text-[#647084] hover:bg-black/5 dark:hover:bg-white/10"
            aria-label="Skip quick guide"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Indicator Dots */}
        <div className="flex items-center gap-1.5">
          {GUIDE_STEPS.map((s, idx) => (
            <button
              key={s.title}
              type="button"
              onClick={() => {
                playPopTick(soundEnabled);
                setStepIdx(idx);
              }}
              aria-label={`Step ${idx + 1}`}
              className={`h-1.5 rounded-full transition-all ${
                idx === stepIdx ? 'flex-1 accent-btn' : 'w-5 bg-black/10 dark:bg-white/15'
              }`}
            />
          ))}
        </div>

        {/* Active Step Card */}
        <div className={`rounded-3xl p-4 sm:p-5 space-y-3 ${step.toneBg}`}>
          <div className="flex items-center justify-between gap-2">
            <span className={`text-[11px] font-bold uppercase tracking-wider ${step.toneText}`}>
              {step.badge}
            </span>
            <span className={`w-9 h-9 rounded-2xl bg-white/80 dark:bg-[#161B26]/80 flex items-center justify-center ${step.toneText}`}>
              <Icon className="w-4 h-4" />
            </span>
          </div>

          <h4 className="font-heading text-base font-bold text-[#141923] dark:text-white">
            {step.title}
          </h4>

          <ul className="space-y-2">
            {step.bullets.map((line) => (
              <li
                key={line}
                className="flex items-start gap-2 text-xs font-medium text-[#2F3748] dark:text-[#E2E8F0] leading-relaxed"
              >
                <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${step.toneText}`} />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {stepIdx > 0 ? (
              <button
                type="button"
                onClick={() => {
                  playPopTick(soundEnabled);
                  setStepIdx((i) => Math.max(0, i - 1));
                }}
                className="px-3.5 py-2.5 btn-ghost text-xs font-semibold flex items-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back
              </button>
            ) : (
              <button
                type="button"
                onClick={handleClose}
                className="px-3.5 py-2.5 btn-ghost text-xs font-semibold"
              >
                Skip
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[#647084] dark:text-[#9AA5B8] hidden sm:inline-flex items-center gap-1">
              <Smartphone className="w-3 h-3" /> Battery-light PWA
            </span>
            {!isLast ? (
              <button
                type="button"
                onClick={() => {
                  playPopTick(soundEnabled);
                  setStepIdx((i) => Math.min(GUIDE_STEPS.length - 1, i + 1));
                }}
                className="px-5 py-2.5 rounded-2xl accent-btn text-xs font-semibold flex items-center gap-1.5 shadow-xs tactile-press"
              >
                <span>Next</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleClose}
                className="px-5 py-2.5 rounded-2xl accent-btn text-xs font-semibold flex items-center gap-1.5 shadow-xs tactile-press"
              >
                <Sparkles className="w-3.5 h-3.5" /> Start Using {APP_NAME}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
