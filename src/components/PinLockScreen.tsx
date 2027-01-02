import { useCallback, useEffect, useState } from 'react';
import { Delete, Fingerprint, Lock } from 'lucide-react';
import { isBiometricSupported, verifyDeviceBiometric } from '../lib/biometrics';
import { APP_NAME } from '../lib/constants';
import { verifyPinHash } from '../lib/finance';

interface PinLockScreenProps {
  pinHash: string;
  pinLength?: 4 | 6;
  biometricCredentialId?: string | null;
  onUnlock: () => void;
}

const MAX_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 30;

export function PinLockScreen({
  pinHash,
  pinLength = 4,
  biometricCredentialId,
  onUnlock,
}: PinLockScreenProps) {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState(false);
  const [failedCount, setFailedCount] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [bioError, setBioError] = useState<string | null>(null);
  const targetLen = pinLength === 6 ? 6 : 4;
  const canBiometric = Boolean(biometricCredentialId && isBiometricSupported());

  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const t = window.setTimeout(() => setCooldownLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [cooldownLeft]);

  const pushDigit = useCallback(
    async (d: string) => {
      if (cooldownLeft > 0 || digits.length >= targetLen) return;
      const next = digits + d;
      setDigits(next);
      setError(false);
      setBioError(null);

      if (next.length === targetLen) {
        const ok = await verifyPinHash(next, pinHash);
        if (ok) {
          setFailedCount(0);
          onUnlock();
        } else {
          const nextFails = failedCount + 1;
          setFailedCount(nextFails);
          setError(true);
          if (nextFails >= MAX_ATTEMPTS) {
            setCooldownLeft(LOCKOUT_SECONDS);
            setFailedCount(0);
          }
          window.setTimeout(() => setDigits(''), 320);
        }
      }
    },
    [cooldownLeft, digits, targetLen, pinHash, failedCount, onUnlock]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) {
        void pushDigit(e.key);
      } else if (e.key === 'Backspace') {
        setDigits((d) => d.slice(0, -1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pushDigit]);

  const handleBiometricUnlock = async () => {
    if (!biometricCredentialId) return;
    setBioError(null);
    try {
      const ok = await verifyDeviceBiometric(biometricCredentialId);
      if (ok) onUnlock();
    } catch {
      setBioError('Biometric check cancelled — enter your PIN below.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#F5F7FC] dark:bg-[#0D1017] px-6"
      role="dialog"
      aria-modal="true"
      aria-label={`${APP_NAME} PIN Lock`}
    >
      <div className="w-14 h-14 rounded-3xl accent-soft-pill flex items-center justify-center mb-4 shadow-sm">
        <Lock className="w-6 h-6" />
      </div>
      <h1 className="font-serif-display text-2xl font-bold text-[#171C26] dark:text-white">
        {APP_NAME} Locked
      </h1>
      <p className="text-xs text-[#586377] dark:text-[#A6B1C4] mt-1 mb-6 text-center">
        {cooldownLeft > 0
          ? `Too many failed attempts — retry in ${cooldownLeft}s`
          : bioError
          ? bioError
          : error
          ? `Incorrect PIN, try again (${MAX_ATTEMPTS - failedCount} left)`
          : `Enter your ${targetLen}-digit PIN`}
      </p>

      <div className="flex gap-3 mb-7" aria-hidden="true">
        {Array.from({ length: targetLen }, (_, idx) => (
          <div
            key={idx}
            className={`w-3.5 h-3.5 rounded-full transition-all ${
              error || cooldownLeft > 0
                ? 'bg-rose-500 scale-110'
                : idx < digits.length
                ? 'accent-btn scale-110'
                : 'bg-black/15 dark:bg-white/20'
            }`}
          />
        ))}
      </div>

      <div className="grid grid-cols-3 gap-3.5 max-w-[248px] w-full">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
          <button
            key={n}
            type="button"
            disabled={cooldownLeft > 0}
            onClick={() => void pushDigit(n)}
            className="h-14 rounded-2xl bg-white dark:bg-[#161B26] font-num text-lg font-bold text-[#171C26] dark:text-white shadow-xs border border-black/5 dark:border-white/5 active:scale-95 transition disabled:opacity-45"
          >
            {n}
          </button>
        ))}
        {canBiometric ? (
          <button
            type="button"
            onClick={() => void handleBiometricUnlock()}
            aria-label="Unlock with Biometrics"
            title="Unlock with Fingerprint / Face ID / Windows Hello"
            className="h-14 rounded-2xl accent-soft-pill flex items-center justify-center active:scale-95 transition"
          >
            <Fingerprint className="w-6 h-6" />
          </button>
        ) : (
          <div />
        )}
        <button
          type="button"
          disabled={cooldownLeft > 0}
          onClick={() => void pushDigit('0')}
          className="h-14 rounded-2xl bg-white dark:bg-[#161B26] font-num text-lg font-bold text-[#171C26] dark:text-white shadow-xs border border-black/5 dark:border-white/5 active:scale-95 transition disabled:opacity-45"
        >
          0
        </button>
        <button
          type="button"
          aria-label="Delete digit"
          onClick={() => setDigits((d) => d.slice(0, -1))}
          className="h-14 rounded-2xl bg-transparent flex items-center justify-center text-[#586377] dark:text-[#A6B1C4] active:scale-95 transition"
        >
          <Delete className="w-5 h-5" />
        </button>
      </div>

      {canBiometric && (
        <button
          type="button"
          onClick={() => void handleBiometricUnlock()}
          className="mt-6 px-4 py-2 rounded-2xl btn-soft text-xs font-semibold flex items-center gap-1.5"
        >
          <Fingerprint className="w-4 h-4" /> Unlock with Fingerprint / Face ID
        </button>
      )}
    </div>
  );
}
