import { AlertCircle, Loader2, LogOut, Smartphone } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  formatMpesaDisplay,
  getMpesaPhoneError,
  getUsernameError,
  isValidMpesaPhone,
  isValidUsername,
} from '../lib/validation.ts';
import { LegalModal, type LegalTab } from './LegalModal.tsx';

export function AuthGate() {
  const {
    user,
    profile,
    account,
    signingIn,
    authError,
    signInWithGoogle,
    signOut,
    completeOnboarding,
    needsUsername,
    needsMpesaPhone,
    needsLegalConsent,
  } = useAuth();

  const [username, setUsername] = useState('');
  const [mpesaPhone, setMpesaPhone] = useState('');
  const [confirm18, setConfirm18] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptGuidelines, setAcceptGuidelines] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab>('terms');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Pre-fill existing valid fields for returning users completing a newly required step
  useEffect(() => {
    if (profile?.displayName && isValidUsername(profile.displayName) && !username) {
      setUsername(profile.displayName);
    }
    if (account?.mpesaPhone && isValidMpesaPhone(account.mpesaPhone) && !mpesaPhone) {
      setMpesaPhone(formatMpesaDisplay(account.mpesaPhone));
    }
    if (!needsLegalConsent && account?.termsAccepted) {
      setConfirm18(true);
      setAcceptTerms(true);
      setAcceptGuidelines(true);
    }
  }, [
    profile?.displayName,
    account?.mpesaPhone,
    account?.termsAccepted,
    needsLegalConsent,
    username,
    mpesaPhone,
  ]);

  const validationError = username.length > 0 ? getUsernameError(username) : null;
  const phoneError = mpesaPhone.length > 0 ? getMpesaPhoneError(mpesaPhone) : null;
  const allConsentsChecked = confirm18 && acceptTerms && acceptGuidelines;
  const canSubmit =
    !getUsernameError(username) && !getMpesaPhoneError(mpesaPhone) && allConsentsChecked;

  function openLegal(tab: LegalTab) {
    setLegalTab(tab);
    setLegalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const err = getUsernameError(username);
    if (err) {
      setSubmitError(err);
      return;
    }
    const pErr = getMpesaPhoneError(mpesaPhone);
    if (pErr) {
      setSubmitError(pErr);
      return;
    }
    if (!allConsentsChecked) {
      setSubmitError(
        'Please confirm you are 18+ and agree to the Terms, Privacy Policy, and Fair Play Guidelines.',
      );
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      await completeOnboarding({ username, mpesaPhone, acceptedLegal: true });
    } catch (saveErr) {
      setSubmitError(
        saveErr instanceof Error ? saveErr.message : 'Could not complete setup. Try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen relative flex items-center justify-center p-6 bg-[#0a1116] overflow-hidden">
      {/* Stadium backdrop */}
      <div className="absolute inset-0">
        <img
          src="/src/assets/images/hero_stadium_night_1798005078221.jpg"
          alt="European football stadium illuminated at night"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0a1116] via-[#0a1116]/85 to-[#0a1116]/75" />
      </div>

      <div className="relative z-10 w-full max-w-md bg-[#111a21]/95 backdrop-blur-md border border-white/[0.1] rounded-2xl p-7 sm:p-8 space-y-6">
        <div className="space-y-2">
          <div className="font-display text-4xl font-bold tracking-wide text-[#f1f5f2]">
            Knows Ball
          </div>
          <p className="text-sm text-slate-300 leading-relaxed">
            {user && !needsUsername && needsMpesaPhone && !needsLegalConsent
              ? 'Add your Kenyan M-Pesa phone number to finish updating your account.'
              : user && !needsUsername && needsLegalConsent
                ? 'Please add your M-Pesa number and accept our age confirmation, terms, and privacy policy to continue playing.'
                : user
                  ? 'Choose your username, enter your M-Pesa number, and confirm the agreements below to finish setting up your profile.'
                  : 'Sign in with Google to play Top-10 football trivia, challenge friends live, and compete on global leaderboards.'}
          </p>
        </div>

        {!user ? (
          <div className="space-y-4">
            {authError && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <button
              onClick={() => void signInWithGoogle()}
              disabled={signingIn}
              className="w-full inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-[#06130d] bg-emerald-400 rounded-lg hover:bg-emerald-300 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {signingIn ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.18v2.73h5.51c-.24 1.27-.95 2.34-2.02 3.06v2.54h3.26c1.91-1.76 3.01-4.35 3.01-7.43 0-.31-.03-.61-.08-.9z"
                  />
                  <path
                    fill="currentColor"
                    d="M12.17 22c2.73 0 5.02-.9 6.69-2.45l-3.26-2.54c-.9.61-2.06.97-3.43.97-2.64 0-4.88-1.78-5.68-4.18H3.12v2.62C4.78 19.72 8.21 22 12.17 22z"
                  />
                  <path
                    fill="currentColor"
                    d="M6.49 13.8a6.03 6.03 0 0 1 0-3.82V7.36H3.12a9.98 9.98 0 0 0 0 9.06l3.37-2.62z"
                  />
                  <path
                    fill="currentColor"
                    d="M12.17 5.8c1.49 0 2.82.51 3.87 1.52l2.9-2.9C17.18 2.78 14.9 1.78 12.17 1.78 8.21 1.78 4.78 4.06 3.12 7.36l3.37-2.62c.8-2.4 3.04-4.18 5.68-4.18z"
                  />
                </svg>
              )}
              <span>{signingIn ? 'Signing in...' : 'Continue with Google'}</span>
            </button>

            <p className="text-xs text-slate-400 text-center leading-relaxed">
              By continuing, you must be 18+ and accept our{' '}
              <button
                type="button"
                onClick={() => openLegal('terms')}
                className="text-emerald-400 underline hover:text-emerald-300 cursor-pointer"
              >
                Terms &amp; Conditions
              </button>
              ,{' '}
              <button
                type="button"
                onClick={() => openLegal('privacy')}
                className="text-emerald-400 underline hover:text-emerald-300 cursor-pointer"
              >
                Privacy Policy
              </button>
              , and{' '}
              <button
                type="button"
                onClick={() => openLegal('guidelines')}
                className="text-emerald-400 underline hover:text-emerald-300 cursor-pointer"
              >
                Fair Play Guidelines
              </button>
              .
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="kb-username" className="block text-xs font-medium text-slate-300">
                Username
              </label>
              <input
                id="kb-username"
                type="text"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  setSubmitError(null);
                }}
                placeholder="e.g. Striker10"
                maxLength={20}
                autoFocus={needsUsername}
                autoComplete="off"
                className="w-full px-3.5 py-2.5 text-sm bg-[#0a1116] border border-white/15 rounded-lg text-[#f1f5f2] placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
              />
              <p className="text-xs text-slate-400">
                3–20 characters · Letters and numbers only · No spaces or symbols
              </p>
              {validationError && <p className="text-xs text-red-400">{validationError}</p>}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="kb-mpesa-phone-login"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-300"
              >
                <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                <span>M-Pesa Phone Number</span>
              </label>
              <input
                id="kb-mpesa-phone-login"
                type="tel"
                value={mpesaPhone}
                onChange={(e) => {
                  setMpesaPhone(e.target.value);
                  setSubmitError(null);
                }}
                placeholder="0712 345 678"
                maxLength={16}
                autoComplete="tel"
                required
                className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#0a1116] border border-white/15 rounded-lg text-[#f1f5f2] placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
              />
              <p className="text-xs text-slate-400">
                Kept private to your account · Used only for M-Pesa coin purchases.
              </p>
              {phoneError && <p className="text-xs text-red-400">{phoneError}</p>}
            </div>

            {/* Required Legal & 18+ Confirmations */}
            <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
              <label className="flex items-start gap-2.5 text-xs text-slate-300 leading-relaxed cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirm18}
                  onChange={(e) => {
                    setConfirm18(e.target.checked);
                    setSubmitError(null);
                  }}
                  className="mt-0.5 w-4 h-4 rounded accent-emerald-400 shrink-0 cursor-pointer"
                />
                <span>
                  I confirm that I am <strong className="text-[#f1f5f2]">18 years of age or older</strong>{' '}
                  (or the age of majority in my jurisdiction).
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-xs text-slate-300 leading-relaxed cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptTerms}
                  onChange={(e) => {
                    setAcceptTerms(e.target.checked);
                    setSubmitError(null);
                  }}
                  className="mt-0.5 w-4 h-4 rounded accent-emerald-400 shrink-0 cursor-pointer"
                />
                <span>
                  I have read and agree to the{' '}
                  <button
                    type="button"
                    onClick={() => openLegal('terms')}
                    className="text-emerald-400 underline hover:text-emerald-300 cursor-pointer"
                  >
                    Terms &amp; Conditions
                  </button>{' '}
                  and{' '}
                  <button
                    type="button"
                    onClick={() => openLegal('privacy')}
                    className="text-emerald-400 underline hover:text-emerald-300 cursor-pointer"
                  >
                    Privacy Policy
                  </button>
                  .
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-xs text-slate-300 leading-relaxed cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptGuidelines}
                  onChange={(e) => {
                    setAcceptGuidelines(e.target.checked);
                    setSubmitError(null);
                  }}
                  className="mt-0.5 w-4 h-4 rounded accent-emerald-400 shrink-0 cursor-pointer"
                />
                <span>
                  I agree to follow the{' '}
                  <button
                    type="button"
                    onClick={() => openLegal('guidelines')}
                    className="text-emerald-400 underline hover:text-emerald-300 cursor-pointer"
                  >
                    Fair Play &amp; Community Guidelines
                  </button>{' '}
                  (no bots, cheating, or abuse; entertainment only with zero cash value).
                </span>
              </label>
            </div>

            {submitError && <p className="text-xs text-red-400">{submitError}</p>}

            <button
              type="submit"
              disabled={submitting || !canSubmit}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-[#06130d] bg-emerald-400 rounded-lg hover:bg-emerald-300 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{submitting ? 'Saving...' : 'Agree & Enter Knows Ball'}</span>
            </button>

            <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between text-xs text-slate-400">
              <span className="truncate">{user.email}</span>
              <button
                type="button"
                onClick={() => void signOut()}
                className="inline-flex items-center gap-1 text-slate-300 hover:text-[#f1f5f2] shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          </form>
        )}
      </div>

      <LegalModal
        open={legalOpen}
        activeTab={legalTab}
        onChangeTab={setLegalTab}
        onClose={() => setLegalOpen(false)}
      />
    </div>
  );
}
