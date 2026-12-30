import { useState } from 'react';
import { Delete, Lock } from 'lucide-react';
import { APP_NAME } from '../lib/constants';
import { sha256Hex } from '../lib/finance';

interface PinLockScreenProps {
  pinHash: string;
  onUnlock: () => void;
}

export function PinLockScreen({ pinHash, onUnlock }: PinLockScreenProps) {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState(false);

  const pushDigit = async (d: string) => {
    if (digits.length >= 4) return;
    const next = digits + d;
    setDigits(next);
    setError(false);

    if (next.length === 4) {
      const hashed = await sha256Hex(next);
      if (hashed === pinHash) {
        onUnlock();
      } else {
        setError(true);
        setTimeout(() => setDigits(''), 350);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#F5F7FC] dark:bg-[#0D1017] px-6">
      <div className="w-14 h-14 rounded-3xl bg-[#E6F4EE] dark:bg-[#1E332B] flex items-center justify-center text-[#5EA38C] mb-4 shadow-sm">
        <Lock className="w-6 h-6" />
      </div>
      <h2 className="font-display text-lg font-bold text-[#171C26] dark:text-white">
        {APP_NAME} Locked
      </h2>
      <p className="text-xs text-[#647084] dark:text-[#9AA5B8] mt-1 mb-6">
        {error ? 'Incorrect PIN, try again' : 'Enter your 4-digit PIN'}
      </p>

      <div className="flex gap-3.5 mb-8">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className={`w-3.5 h-3.5 rounded-full transition-all ${
              error
                ? 'bg-rose-500 scale-110'
                : idx < digits.length
                ? 'bg-[#5EA38C] scale-110'
                : 'bg-black/10 dark:bg-white/15'
            }`}
          />
        ))}
      </div>

      <div className="grid grid-cols-3 gap-3.5 max-w-[240px] w-full">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => pushDigit(n)}
            className="h-14 rounded-2xl bg-white dark:bg-[#161B26] text-lg font-semibold text-[#171C26] dark:text-white shadow-xs border border-black/5 dark:border-white/5 active:scale-95 transition"
          >
            {n}
          </button>
        ))}
        <div />
        <button
          type="button"
          onClick={() => pushDigit('0')}
          className="h-14 rounded-2xl bg-white dark:bg-[#161B26] text-lg font-semibold text-[#171C26] dark:text-white shadow-xs border border-black/5 dark:border-white/5 active:scale-95 transition"
        >
          0
        </button>
        <button
          type="button"
          onClick={() => setDigits((d) => d.slice(0, -1))}
          className="h-14 rounded-2xl bg-transparent flex items-center justify-center text-[#647084] active:scale-95 transition"
        >
          <Delete className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
