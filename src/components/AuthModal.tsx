import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Cloud, Eye, EyeOff, KeyRound, Lock, Mail, Sparkles, User as UserIcon, X } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface AuthModalProps {
  open: boolean;
  inviteCode?: string | null;
  onClose: () => void;
}

function getPasswordStrength(pw: string): { label: string; pct: number; color: string } {
  if (!pw) return { label: '', pct: 0, color: 'bg-slate-200' };
  let score = 0;
  if (pw.length >= 6) score++;
  if (pw.length >= 10) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 2) return { label: 'Weak', pct: 33, color: 'bg-rose-400' };
  if (score <= 3) return { label: 'Fair', pct: 66, color: 'bg-amber-400' };
  return { label: 'Strong', pct: 100, color: 'bg-[#34A877]' };
}

export function AuthModal({ open, inviteCode, onClose }: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const strength = getPasswordStrength(password);

  const handleGoogleSignIn = async () => {
    if (!supabase) {
      setError('Supabase keys are missing.');
      return;
    }
    setOauthLoading(true);
    setError(null);
    setInfoMsg(null);
    try {
      try {
        localStorage.setItem('lekkachara_fresh_login', '1');
        if (inviteCode) {
          localStorage.setItem('lekkachara_oauth_join_code', inviteCode);
        }
      } catch {
        // Ignore storage error
      }
      const redirectTo = `${window.location.origin}${window.location.pathname}`;
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo },
      });
      if (oauthErr) throw oauthErr;
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} (Make sure Google provider is enabled in Supabase Auth.)`
          : 'Google sign-in unavailable.'
      );
      setOauthLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setError('Supabase keys are missing.');
      return;
    }
    setLoading(true);
    setError(null);
    setInfoMsg(null);
    const cleanEmail = email.trim().toLowerCase();
    const fallbackName =
      cleanEmail.split('@')[0]?.replace(/[^a-zA-Z0-9 _.-]/g, ' ').trim() || 'Member';
    const cleanName = displayName.trim() || fallbackName;

    try {
      if (mode === 'reset') {
        const redirectTo = `${window.location.origin}${window.location.pathname}`;
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo,
        });
        if (resetErr) throw resetErr;
        setInfoMsg('Password reset link sent! Check your email inbox.');
        return;
      }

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
          setInfoMsg('Account created! Please sign in now.');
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
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full sm:max-w-md max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#161B26] p-6 shadow-2xl border border-black/5 dark:border-white/10 animate-sheet-up">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#E6F4EE] dark:bg-[#1E332B] flex items-center justify-center text-[#2D755C] dark:text-[#84D1B5]">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h3 id="auth-modal-title" className="font-display font-bold text-base text-[#171C26] dark:text-[#F4F6FB]">
                Cloud Sync (Free)
              </h3>
              <p className="text-xs text-[#647084] dark:text-[#9AA5B8]">
                Stays signed in automatically across visits
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="p-2.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#647084]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {inviteCode && (
          <div className="mb-3 px-3.5 py-2.5 rounded-2xl bg-[#E8F2FF] dark:bg-[#1E2E45] text-[#25589E] dark:text-[#8FC0FF] text-xs font-semibold">
            You’re invited to split code <strong className="font-num">{inviteCode}</strong> — sign in or create an account to accept.
          </div>
        )}

        {/* 1-Click Google OAuth Sign-In */}
        <button
          type="button"
          onClick={() => void handleGoogleSignIn()}
          disabled={oauthLoading || loading}
          className="w-full mb-3 py-2.5 px-4 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] hover:bg-[#EAEFF8] dark:hover:bg-[#262F42] border border-black/8 dark:border-white/10 text-xs font-bold text-[#141923] dark:text-white flex items-center justify-center gap-2.5 transition tactile-press disabled:opacity-60"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M12 5c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.09 14.97 0 12 0 7.39 0 3.41 2.64 1.48 6.49l3.66 2.84C6.01 6.77 8.76 5 12 5z"
            />
            <path
              fill="#4285F4"
              d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.71 2.88c2.16-2 3.71-4.95 3.71-8.7z"
            />
            <path
              fill="#FBBC05"
              d="M5.14 14.67A7.01 7.01 0 0 1 4.78 12c0-.93.16-1.83.36-2.67L1.48 6.49A11.96 11.96 0 0 0 0 12c0 1.94.46 3.77 1.48 5.51l3.66-2.84z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.93l-3.71-2.88c-1.08.72-2.45 1.16-4.22 1.16-3.24 0-5.99-1.77-6.86-4.68l-3.66 2.84C3.41 21.36 7.39 24 12 24z"
            />
          </svg>
          <span>{oauthLoading ? 'Connecting to Google...' : 'Continue with Google'}</span>
        </button>

        <div className="flex items-center gap-2 mb-3 text-[11px] text-[#647084] dark:text-[#9AA5B8]">
          <div className="h-px flex-1 bg-black/8 dark:bg-white/10" />
          <span>or with email</span>
          <div className="h-px flex-1 bg-black/8 dark:bg-white/10" />
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#F0F2F7] dark:bg-[#1F2636] mb-4">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
              setInfoMsg(null);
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
              setInfoMsg(null);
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
              <label htmlFor="auth-name" className="block text-xs font-semibold text-[#647084] dark:text-[#9AA5B8] mb-1">
                Your Name
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9AA5B8]" />
                <input
                  id="auth-name"
                  name="name"
                  type="text"
                  autoComplete="name"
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
            <label htmlFor="auth-email" className="block text-xs font-semibold text-[#647084] dark:text-[#9AA5B8] mb-1">
              Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9AA5B8]" />
              <input
                id="auth-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] border border-transparent focus:border-[#5EA38C] outline-none text-sm"
              />
            </div>
          </div>

          {mode !== 'reset' && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="auth-password" className="block text-xs font-semibold text-[#647084] dark:text-[#9AA5B8]">
                  Password
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setError(null);
                      setInfoMsg(null);
                    }}
                    className="text-[11px] font-semibold hover:underline"
                    style={{ color: 'var(--accent-primary)' }}
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9AA5B8]" />
                <input
                  id="auth-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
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
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#647084] hover:text-[#171C26] dark:hover:text-white"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {mode === 'signup' && password.length > 0 && (
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-1.5 flex-1 rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${strength.color}`}
                      style={{ width: `${strength.pct}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-semibold text-[#647084] dark:text-[#9AA5B8]">
                    {strength.label}
                  </span>
                </div>
              )}
            </div>
          )}

          {error && (
            <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-xl">
              {error}
            </p>
          )}

          {infoMsg && (
            <p className="text-xs text-[#2D755C] dark:text-[#84D1B5] bg-[#E6F4EE] dark:bg-[#1E332B] px-3 py-2 rounded-xl flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{infoMsg}</span>
            </p>
          )}

          <button
            type="submit"
            disabled={loading || oauthLoading}
            className="w-full py-3 rounded-2xl accent-btn font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {mode === 'reset' ? <KeyRound className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
            {loading
              ? 'Connecting...'
              : mode === 'reset'
              ? 'Send Reset Link'
              : mode === 'signin'
              ? 'Sign In & Sync'
              : 'Create & Log In'}
          </button>

          {mode === 'reset' && (
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
                setInfoMsg(null);
              }}
              className="w-full text-xs font-semibold text-[#647084] hover:underline"
            >
              Back to Sign In
            </button>
          )}
        </form>

        <p className="mt-4 text-xs text-center text-[#647084] dark:text-[#9AA5B8]">
          Auto-stays signed in on this device unless you choose Sign Out.
        </p>
      </div>
    </div>,
    document.body
  );
}
