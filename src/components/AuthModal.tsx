import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Cloud, Eye, EyeOff, Lock, Mail, Sparkles, User as UserIcon, X } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
}

export function AuthModal({ open, onClose }: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setError('Supabase keys are missing.');
      return;
    }
    setLoading(true);
    setError(null);
    const cleanEmail = email.trim().toLowerCase();
    const fallbackName =
      cleanEmail.split('@')[0]?.replace(/[^a-zA-Z0-9 _.-]/g, ' ').trim() || 'Member';
    const cleanName = displayName.trim() || fallbackName;

    try {
      if (mode === 'signup') {
        try {
          localStorage.setItem('lekkachara_pending_name', cleanName);
        } catch {
          // ignore storage failure
        }

        const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '');
        const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

        if (supabaseUrl && supabaseKey) {
          const resp = await fetch(`${supabaseUrl}/functions/v1/direct-signup`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              apikey: supabaseKey,
            },
            body: JSON.stringify({
              email: cleanEmail,
              password,
              displayName: cleanName,
            }),
          });
          const payload = (await resp.json().catch(() => ({}))) as { error?: string; ok?: boolean };
          if (!resp.ok) {
            throw new Error(payload.error || 'Could not create account.');
          }
          const { error: loginErr } = await supabase.auth.signInWithPassword({
            email: cleanEmail,
            password,
          });
          if (loginErr) throw loginErr;
          try {
            localStorage.setItem('lekkachara_fresh_login', '1');
          } catch {
            // ignore storage failure
          }
          onClose();
          return;
        }

        // Fallback if env URL is absent
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { data: { display_name: cleanName } },
        });
        if (signUpErr) throw signUpErr;
        if (data.session) {
          try {
            localStorage.setItem('lekkachara_fresh_login', '1');
          } catch {
            // ignore storage failure
          }
          onClose();
        } else {
          setError('Account created! Please sign in now.');
          setMode('signin');
        }
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (err) throw err;
        try {
          localStorage.setItem('lekkachara_fresh_login', '1');
        } catch {
          // ignore storage failure
        }
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-md max-h-[85dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#161B26] p-6 shadow-2xl border border-black/5 dark:border-white/10 animate-sheet-up">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#E6F4EE] dark:bg-[#1E332B] flex items-center justify-center text-[#2D755C] dark:text-[#84D1B5]">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base text-[#171C26] dark:text-[#F4F6FB]">
                Cloud Sync (Free)
              </h3>
              <p className="text-xs text-[#647084] dark:text-[#9AA5B8]">
                Instant account — no email verification wait
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#647084]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#F0F2F7] dark:bg-[#1F2636] mb-4">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
            }}
            className={`py-2 rounded-xl text-sm font-semibold transition ${
              mode === 'signin'
                ? 'bg-white dark:bg-[#161B26] text-[#171C26] dark:text-white shadow-xs'
                : 'text-[#647084] dark:text-[#9AA5B8]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`py-2 rounded-xl text-sm font-semibold transition ${
              mode === 'signup'
                ? 'bg-white dark:bg-[#161B26] text-[#171C26] dark:text-white shadow-xs'
                : 'text-[#647084] dark:text-[#9AA5B8]'
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-semibold text-[#647084] dark:text-[#9AA5B8] mb-1">
                Your Name
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9AA5B8]" />
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Enter your name (e.g. Ashrith, Priya)"
                  className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] border border-transparent focus:border-[#5EA38C] outline-none text-sm"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#647084] dark:text-[#9AA5B8] mb-1">
              Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9AA5B8]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] border border-transparent focus:border-[#5EA38C] outline-none text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#647084] dark:text-[#9AA5B8] mb-1">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9AA5B8]" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full pl-10 pr-11 py-2.5 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] border border-transparent focus:border-[#5EA38C] outline-none text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-[#647084] hover:text-[#171C26] dark:hover:text-white"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-xl">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-2xl accent-btn font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Sparkles className="w-4 h-4" />
            {loading ? 'Connecting...' : mode === 'signin' ? 'Sign In & Sync' : 'Create & Log In'}
          </button>
        </form>

        <p className="mt-4 text-xs text-center text-[#647084] dark:text-[#9AA5B8]">
          Instant sign-in — no email verification wait.
        </p>
      </div>
    </div>,
    document.body
  );
}
