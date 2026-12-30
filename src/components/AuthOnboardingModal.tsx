import {useEffect, useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import echoEarthAuthImg from '../assets/images/echo_earth_auth_1797907774181.jpg';
import {
  auth,
  createUserWithEmailAndPassword,
  formatAuthOrFirestoreError,
  googleProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from '../lib/firebase';
import {INTERNATIONAL_LOCATIONS, findCommunityCoords, findCountryMeta} from '../lib/locations';
import {searchInternationalPlaces, uploadAvatarToServer, validateTelephone} from '../lib/echoLogic';
import {saveNewUserOnboarding} from '../lib/echoService';
import {EchoWordmark} from './EchoWordmark';
import {LiquidWaterButton} from './LiquidWaterButton';
import {UserAvatar} from './UserAvatar';
import {SearchableCommunitySelect} from './SearchableCommunitySelect';
import {SearchableCountrySelect} from './SearchableCountrySelect';
import type {User as FirebaseUser} from 'firebase/auth';

function GoogleGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53Z"
      />
    </svg>
  );
}

const HTTPS_AVATAR_RE = /^https:\/\/[a-zA-Z0-9.\-]+(:[0-9]{1,5})?\/[a-zA-Z0-9_.\-/?=&%+~:@!,*()]+$/;

function getValidInitialAvatarUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  return trimmed.length <= 500 && HTTPS_AVATAR_RE.test(trimmed) ? trimmed : null;
}

interface AuthOnboardingModalProps {
  open: boolean;
  reasonMessage?: string | null;
  pendingFirebaseUser: FirebaseUser | null;
  emailVerified: boolean;
  checkingProfile?: boolean;
  onEmailVerified: () => void;
  onClose: () => void;
  onCompleted: () => void;
}

export function AuthOnboardingModal({
  open,
  reasonMessage,
  pendingFirebaseUser,
  emailVerified,
  checkingProfile = false,
  onEmailVerified,
  onClose,
  onCompleted,
}: AuthOnboardingModalProps) {
  const [authMode, setAuthMode] = useState<'signin' | 'register'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [verificationNotice, setVerificationNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const emailAuthInFlight = useRef(false);
  const onboardingInFlight = useRef(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);

  // Onboarding profile fields (Section 4)
  const [fullName, setFullName] = useState(pendingFirebaseUser?.displayName || '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(() =>
    getValidInitialAvatarUrl(pendingFirebaseUser?.photoURL),
  );
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [country, setCountry] = useState('Ghana');
  const [region, setRegion] = useState('Central Region');
  const [district, setDistrict] = useState('Cape Coast Metropolitan');
  const [preferredCommunity, setPreferredCommunity] = useState('Cape Coast');
  const [telephone, setTelephone] = useState('');
  const [customLocationMode, setCustomLocationMode] = useState(false);
  const [selectedCommunityCoords, setSelectedCommunityCoords] = useState<{lat: number; lng: number} | null>(null);

  useEffect(() => {
    if (!pendingFirebaseUser) {
      setVerificationNotice(null);
      return;
    }
    setFullName((prev) => prev || pendingFirebaseUser.displayName || '');
    setAvatarUrl((prev) => prev ?? getValidInitialAvatarUrl(pendingFirebaseUser.photoURL));
  }, [pendingFirebaseUser]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pendingFirebaseUser && !checkingProfile) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose, pendingFirebaseUser, checkingProfile]);

  if (!open) return null;

  const selectedCountry = INTERNATIONAL_LOCATIONS.find((c) => c.name === country);
  const selectedRegion = selectedCountry?.regions.find((r) => r.name === region);
  const selectedDistrict = selectedRegion?.districts.find((d) => d.name === district);

  const handleCountryChange = (newCountry: string) => {
    setCountry(newCountry);
    setSelectedCommunityCoords(null);
    const entry = INTERNATIONAL_LOCATIONS.find((c) => c.name === newCountry);
    if (entry && entry.regions[0]) {
      const r = entry.regions[0];
      const d = r.districts[0];
      const cm = d?.communities[0];
      setRegion(r.name);
      setDistrict(d?.name || '');
      setPreferredCommunity(cm?.name || '');
    } else {
      setRegion('');
      setDistrict('');
      setPreferredCommunity('');
    }
  };

  const handleRegionChange = (newRegion: string) => {
    setRegion(newRegion);
    setSelectedCommunityCoords(null);
    const r = selectedCountry?.regions.find((item) => item.name === newRegion);
    const d = r?.districts[0];
    const cm = d?.communities[0];
    setDistrict(d?.name || '');
    setPreferredCommunity(cm?.name || '');
  };

  const handleDistrictChange = (newDistrict: string) => {
    setDistrict(newDistrict);
    setSelectedCommunityCoords(null);
    const d = selectedRegion?.districts.find((item) => item.name === newDistrict);
    setPreferredCommunity(d?.communities[0]?.name || '');
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setVerificationNotice(null);
    setBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (!fullName && cred.user.displayName) {
        setFullName(cred.user.displayName);
      }
    } catch (err) {
      setAuthError(formatAuthOrFirestoreError(err, 'Google sign-in failed.'));
    } finally {
      setBusy(false);
    }
  };

  const switchAuthMode = (nextMode: 'signin' | 'register') => {
    setAuthMode(nextMode);
    setAuthError(null);
    setVerificationNotice(null);
    setConfirmPassword('');
  };

  const handlePasswordReset = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setAuthError('Enter your email address above first, then click Forgot password.');
      return;
    }
    setAuthError(null);
    setVerificationNotice(null);
    setResettingPassword(true);
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      setVerificationNotice(
        `We sent a password reset link to ${trimmedEmail}. Check your inbox and spam folder.`,
      );
    } catch (err) {
      setAuthError(formatAuthOrFirestoreError(err, 'Could not send a password reset email right now.'));
    } finally {
      setResettingPassword(false);
    }
  };

  const handleEmailAuth = async (e: FormEvent) => {
    e.preventDefault();
    if (emailAuthInFlight.current) return;
    emailAuthInFlight.current = true;
    setAuthError(null);
    setVerificationNotice(null);

    if (!email.trim()) {
      emailAuthInFlight.current = false;
      setAuthError('Please enter a valid email address.');
      return;
    }

    if (authMode === 'register') {
      if (password.trim().length === 0) {
        emailAuthInFlight.current = false;
        setAuthError('Password cannot contain only spaces.');
        return;
      }
      if (password.length < 8) {
        emailAuthInFlight.current = false;
        setAuthError('Use a password with at least 8 characters.');
        return;
      }
      if (fullName.trim().length < 2) {
        emailAuthInFlight.current = false;
        setAuthError('Please enter your full name.');
        return;
      }
      if (password !== confirmPassword) {
        emailAuthInFlight.current = false;
        setAuthError('Passwords do not match. Please re-enter them.');
        return;
      }
    }

    setBusy(true);
    try {
      if (authMode === 'signin') {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        setPassword('');
        if (!cred.user.emailVerified) {
          try {
            await sendEmailVerification(cred.user);
            setVerificationNotice(
              `We sent a verification link to ${cred.user.email || email.trim()}. Please check your inbox and spam folder.`,
            );
          } catch {
            setVerificationNotice(
              `Please verify ${cred.user.email || email.trim()} to continue. If you need a new link, click Resend Verification Email below.`,
            );
          }
        }
      } else {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        setPassword('');
        setConfirmPassword('');
        if (fullName.trim()) {
          await updateProfile(cred.user, {displayName: fullName.trim()});
        }
        if (!cred.user.emailVerified) {
          try {
            await sendEmailVerification(cred.user);
            setVerificationNotice(
              `We sent a verification link to ${cred.user.email || email.trim()}. Please check your inbox and spam folder.`,
            );
          } catch (verifyErr) {
            setAuthError(
              formatAuthOrFirestoreError(
                verifyErr,
                'Your account was created, but we could not send the verification email yet. Please use Resend Verification Email below.',
              ),
            );
          }
        }
      }
    } catch (err) {
      setAuthError(formatAuthOrFirestoreError(err, 'Authentication failed.'));
    } finally {
      emailAuthInFlight.current = false;
      setBusy(false);
    }
  };

  const handleCheckVerification = async () => {
    const current = auth.currentUser ?? pendingFirebaseUser;
    if (!current) return;
    setAuthError(null);
    setVerificationNotice(null);
    setCheckingVerification(true);
    try {
      await current.reload();
      const refreshed = auth.currentUser ?? current;
      if (!refreshed.emailVerified) {
        setAuthError(
          'Your email address is not verified yet. Please click the verification link in your inbox (or spam folder), then try again.',
        );
        return;
      }
      await refreshed.getIdToken(true);
      onEmailVerified();
    } catch (err) {
      setAuthError(
        formatAuthOrFirestoreError(err, 'Could not confirm email verification yet. Please try again.'),
      );
    } finally {
      setCheckingVerification(false);
    }
  };

  const handleResendVerification = async () => {
    const current = auth.currentUser ?? pendingFirebaseUser;
    if (!current) return;
    setAuthError(null);
    setVerificationNotice(null);
    setResendingVerification(true);
    try {
      await sendEmailVerification(current);
      setVerificationNotice(
        `Verification email sent to ${current.email || 'your address'}. Check your inbox and spam folder.`,
      );
    } catch (err) {
      setAuthError(
        formatAuthOrFirestoreError(err, 'Could not resend verification email right now.'),
      );
    } finally {
      setResendingVerification(false);
    }
  };

  const handleSwitchAccount = async () => {
    setAuthError(null);
    setVerificationNotice(null);
    setBusy(true);
    try {
      await signOut(auth);
      setPassword('');
      setFullName('');
      setAvatarUrl(null);
      setTelephone('');
    } catch (err) {
      setAuthError(formatAuthOrFirestoreError(err, 'Could not sign out.'));
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteOnboarding = async (e: FormEvent) => {
    e.preventDefault();
    if (!pendingFirebaseUser || onboardingInFlight.current) return;
    onboardingInFlight.current = true;
    setAuthError(null);

    const nameTrimmed = fullName.trim();
    if (nameTrimmed.length < 2) {
      onboardingInFlight.current = false;
      setAuthError('Please enter your full name.');
      return;
    }
    if (!country.trim() || !region.trim() || !district.trim() || !preferredCommunity.trim()) {
      onboardingInFlight.current = false;
      setAuthError('Please complete your country, region/state, district, and preferred community.');
      return;
    }

    const phoneCheck = validateTelephone(telephone);
    if (!phoneCheck.valid) {
      onboardingInFlight.current = false;
      setAuthError(phoneCheck.message || 'Invalid telephone number.');
      return;
    }

    setBusy(true);
    try {
      let coords =
        selectedCommunityCoords ??
        findCommunityCoords(country, region, district, preferredCommunity, true);
      if (!coords || customLocationMode) {
        const geo = await searchInternationalPlaces(`${preferredCommunity}, ${district}, ${country}`);
        if (geo[0]) {
          coords = {lat: geo[0].lat, lng: geo[0].lng};
        }
      }
      if (!coords) {
        coords = findCommunityCoords(country, region, district, preferredCommunity);
      }

      await saveNewUserOnboarding({
        uid: pendingFirebaseUser.uid,
        fullName: nameTrimmed,
        country: country.trim(),
        region: region.trim(),
        district: district.trim(),
        preferredCommunity: preferredCommunity.trim(),
        preferredLat: coords?.lat ?? 5.1053,
        preferredLng: coords?.lng ?? -1.2466,
        telephone: phoneCheck.cleaned,
        avatarUrl,
        emailVerified: pendingFirebaseUser.emailVerified === true,
      });
      onCompleted();
    } catch (err) {
      setAuthError(formatAuthOrFirestoreError(err, 'Could not save registration details.'));
    } finally {
      onboardingInFlight.current = false;
      setBusy(false);
    }
  };

  const handleOnboardingAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAuthError(null);
    setUploadingAvatar(true);
    try {
      const nextUrl = await uploadAvatarToServer(file);
      setAvatarUrl(nextUrl);
    } catch (err) {
      setAuthError(formatAuthOrFirestoreError(err, 'Could not upload profile picture.'));
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const signInBusy = busy || checkingProfile || resettingPassword;
  const isVerifyEmailStep = Boolean(pendingFirebaseUser && !emailVerified);
  const isOnboardingStep = Boolean(pendingFirebaseUser && emailVerified);

  const passwordStrength = (() => {
    if (!password) return {score: 0, label: ''};
    let score = 0;
    if (password.length >= 6) score += 1;
    if (password.length >= 10) score += 1;
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
    if (/[0-9]|[^A-Za-z0-9]/.test(password)) score += 1;
    const labels = ['', 'Weak', 'Fair', 'Good', 'Strong'];
    return {score, label: labels[score]};
  })();

  const passwordsMismatch =
    authMode === 'register' && confirmPassword.length > 0 && password !== confirmPassword;

  const dialogTitle = isVerifyEmailStep
    ? 'Verify your email address'
    : isOnboardingStep
      ? 'Complete your ECHO registration'
      : authMode === 'signin'
        ? 'Welcome back'
        : 'Create your ECHO account';

  const dialogSubtitle = isVerifyEmailStep
    ? 'We require a verified email before you can complete registration or report community issues.'
    : isOnboardingStep
      ? 'Your preferred community sets your default map view. Your telephone number stays private to verified leaders in your area.'
      : authMode === 'signin'
        ? 'Sign in to follow updates, confirm reports, and track resolutions.'
        : 'Join neighbors worldwide to report local issues and get notified as they are resolved.';

  const showcaseHeadline = isVerifyEmailStep
    ? 'One quick step to protect your voice.'
    : isOnboardingStep
      ? 'Set your home base on the live map.'
      : authMode === 'signin'
        ? 'Welcome back to the live map.'
        : 'Make your community heard worldwide.';

  const showcaseSubcopy = isVerifyEmailStep
    ? 'Verified accounts keep reports credible for neighbors and local leaders.'
    : isOnboardingStep
      ? 'Your community anchors your map while your phone number stays private.'
      : authMode === 'signin'
        ? 'Pick up right where you left off with live updates from your area.'
        : 'Report civic issues, confirm what you witness, and track real resolutions together.';

  const fieldClassName =
    'echo-auth-input w-full px-3.5 py-2.5 text-sm rounded-2xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={dialogTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget && !pendingFirebaseUser && !checkingProfile) {
          onClose();
        }
      }}
      className="fixed inset-0 z-[500] bg-slate-950/55 dark:bg-[#020617]/78 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
    >
      <div className="echo-auth-glass-modal rounded-[28px] max-w-[880px] w-full h-[min(660px,calc(100vh-1.5rem))] supports-[height:100dvh]:h-[min(660px,calc(100dvh-1.5rem))] md:h-[min(600px,calc(100vh-2.5rem))] md:supports-[height:100dvh]:h-[min(600px,calc(100dvh-2.5rem))] max-h-[calc(100vh-1.5rem)] supports-[height:100dvh]:max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100vh-2.5rem)] sm:supports-[height:100dvh]:max-h-[calc(100dvh-2.5rem)] flex flex-col md:grid md:grid-cols-[0.94fr_1.06fr] overflow-hidden">
        {/* Orbital Earth & ECHO Showcase Panel */}
        <div className="relative h-[132px] md:h-full md:min-h-0 shrink-0 overflow-hidden bg-[#040d21] border-b md:border-b-0 md:border-r border-sky-200/20 dark:border-sky-300/15 flex flex-col justify-between p-5 sm:p-6 md:p-8 select-none">
          {/* Background artwork with gentle drift + resilient gradient fallback */}
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_35%,rgba(29,78,216,0.45),rgba(4,13,33,0.98)_65%)]" />
          {!heroImgFailed && (
            <img
              src={echoEarthAuthImg}
              alt="Planet Earth glowing from orbit with connected acoustic arcs"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="echo-auth-earth-img absolute inset-0 w-full h-full object-cover object-center opacity-95"
            />
          )}

          {/* Subtle translucent orbital accent ring */}
          <svg
            viewBox="0 0 400 400"
            aria-hidden="true"
            className="echo-auth-orbit-ring pointer-events-none hidden md:block absolute -right-24 -bottom-24 w-[360px] h-[360px] opacity-25 text-sky-300"
            fill="none"
          >
            <circle cx="200" cy="200" r="165" stroke="currentColor" strokeWidth="0.9" strokeDasharray="6 10" />
            <circle cx="200" cy="200" r="128" stroke="currentColor" strokeWidth="0.6" strokeDasharray="2 12" />
          </svg>

          {/* Measured contrast scrims ensuring crisp white typography */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#030a1a]/92 via-[#040d21]/28 to-[#030a1a]/55"
          />

          {/* Top bar: ECHO wordmark (+ mobile close button) */}
          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-0.5 text-[22px] sm:text-[24px] leading-none font-bold tracking-[0.08em] text-white font-['Outfit',var(--font-display)] whitespace-nowrap drop-shadow-[0_2px_12px_rgba(56,189,248,0.35)]">
              <EchoWordmark gradientId="echo-e-swoop-auth" liveWave />
            </div>

            {!pendingFirebaseUser && !checkingProfile && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close dialog"
                className="md:hidden min-h-[40px] min-w-[40px] -mr-1 flex items-center justify-center rounded-full bg-white/12 hover:bg-white/22 border border-white/20 backdrop-blur-md text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Bottom showcase copy */}
          <div className="relative z-10 space-y-2.5 max-w-[300px]">
            <p className="font-['Outfit',var(--font-display)] text-[17px] md:text-[26px] leading-[1.18] font-semibold tracking-[-0.015em] text-white [text-wrap:balance] drop-shadow-[0_2px_14px_rgba(2,6,23,0.7)]">
              {showcaseHeadline}
            </p>
            <p className="hidden md:block text-[13.5px] leading-relaxed text-sky-100/82">
              {showcaseSubcopy}
            </p>
            <div className="hidden md:flex items-center gap-2 pt-2 text-[12px] font-medium tracking-[0.02em] text-sky-200/85">
              <span>Report</span>
              <span aria-hidden="true" className="text-sky-400/75">·</span>
              <span>Confirm</span>
              <span aria-hidden="true" className="text-sky-400/75">·</span>
              <span>Resolve</span>
            </div>
          </div>
        </div>

        {/* Right Panel: Frosted Liquid-Glass Form Surface */}
        <div className="echo-auth-form-pane flex flex-col min-h-0 flex-1 overflow-hidden">
          <div className="px-5 sm:px-7 pt-5 sm:pt-6 pb-3 flex items-start justify-between gap-3 shrink-0">
            <div className="space-y-1 min-w-0">
              <h2 className="font-['Outfit',var(--font-display)] text-xl sm:text-[23px] font-semibold tracking-[-0.015em] text-slate-900 dark:text-white leading-tight">
                {dialogTitle}
              </h2>
              <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300/80 leading-relaxed">
                {dialogSubtitle}
              </p>
            </div>
            {!pendingFirebaseUser && !checkingProfile && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close dialog"
                className="hidden md:flex echo-liquid-control min-h-[38px] min-w-[38px] -mr-1 -mt-0.5 items-center justify-center rounded-full text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="echo-auth-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-7 pb-6 pt-1 space-y-4">
            {reasonMessage && !pendingFirebaseUser && (
              <div className="echo-auth-glass-card echo-auth-glass-card--blue p-3.5 rounded-2xl text-xs sm:text-[13px] text-slate-800 dark:text-sky-100 whitespace-pre-line leading-relaxed">
                {reasonMessage}
              </div>
            )}

            {verificationNotice && (
              <div className="echo-auth-glass-card echo-auth-glass-card--emerald p-3 rounded-2xl text-sm text-emerald-800 dark:text-emerald-200 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                <span>{verificationNotice}</span>
              </div>
            )}

            {authError && (
              <div className="echo-auth-glass-card echo-auth-glass-card--red p-3 rounded-2xl text-sm text-red-800 dark:text-red-200">
                {authError}
              </div>
            )}

            {isVerifyEmailStep ? (
              <div className="space-y-4">
                <div className="echo-auth-glass-card echo-auth-glass-card--blue p-4 rounded-2xl flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white flex items-center justify-center shrink-0 shadow-[0_6px_16px_-4px_rgba(14,165,233,0.48),inset_0_1px_1px_rgba(255,255,255,0.5)]">
                    <MailCheck className="w-5 h-5" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      Check your email inbox
                    </p>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 break-words leading-relaxed">
                      Open the verification link sent to{' '}
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {pendingFirebaseUser?.email || 'your email address'}
                      </span>
                      . If you do not see it within a minute, check your spam or junk folder.
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <LiquidWaterButton
                    type="button"
                    disabled={checkingVerification || resendingVerification || busy}
                    onClick={handleCheckVerification}
                    className="w-full min-h-[46px] py-2.5 px-5 text-white dark:text-slate-950 text-sm font-semibold rounded-full inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
                  >
                    {checkingVerification ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>Checking verification...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>I&apos;ve Verified — Continue</span>
                      </>
                    )}
                  </LiquidWaterButton>

                  <button
                    type="button"
                    disabled={checkingVerification || resendingVerification || busy}
                    onClick={handleResendVerification}
                    className="echo-liquid-control w-full min-h-[44px] py-2.5 px-4 text-slate-900 dark:text-slate-100 text-sm font-medium rounded-full inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
                  >
                    {resendingVerification ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>Sending email...</span>
                      </>
                    ) : (
                      <>
                        <RefreshCw className="w-4 h-4 shrink-0" />
                        <span>Resend Verification Email</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="echo-auth-footer-bar pt-3 flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <span>Wrong email or want to browse first?</span>
                  <button
                    type="button"
                    disabled={busy || checkingVerification}
                    onClick={handleSwitchAccount}
                    className="inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer disabled:opacity-50"
                  >
                    <LogOut className="w-3.5 h-3.5 shrink-0" />
                    <span>Sign out</span>
                  </button>
                </div>
              </div>
            ) : !isOnboardingStep ? (
              <div className="space-y-4">
                {/* Liquid-Glass Segmented Switcher */}
                <div
                  role="tablist"
                  aria-label="Account access mode"
                  className="echo-auth-segment-track relative grid grid-cols-2 p-1 rounded-full"
                >
                  <span
                    aria-hidden="true"
                    className={`echo-auth-segment-thumb pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full ${
                      authMode === 'register' ? 'translate-x-full' : 'translate-x-0'
                    }`}
                  />
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authMode === 'signin'}
                    onClick={() => switchAuthMode('signin')}
                    className={`relative z-10 min-h-[38px] text-xs font-semibold rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                      authMode === 'signin'
                        ? 'text-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authMode === 'register'}
                    onClick={() => switchAuthMode('register')}
                    className={`relative z-10 min-h-[38px] text-xs font-semibold rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                      authMode === 'register'
                        ? 'text-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                {/* Distinct panel content per tab with smooth directional slide */}
                <div
                  key={authMode}
                  role="tabpanel"
                  aria-label={authMode === 'signin' ? 'Sign In form' : 'Create Account form'}
                  className={`space-y-4 ${
                    authMode === 'signin' ? 'echo-auth-panel-signin' : 'echo-auth-panel-register'
                  }`}
                >
                  <button
                    type="button"
                    disabled={signInBusy}
                    onClick={handleGoogleSignIn}
                    className="echo-liquid-control w-full min-h-[46px] py-2.5 px-4 text-slate-900 dark:text-slate-100 text-sm font-semibold rounded-full flex items-center justify-center gap-2.5 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
                  >
                    {checkingProfile ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>Signing you in...</span>
                      </>
                    ) : (
                      <>
                        <GoogleGlyph />
                        <span>{authMode === 'signin' ? 'Sign in with Google' : 'Sign up with Google'}</span>
                      </>
                    )}
                  </button>

                  <div className="relative flex items-center py-0.5">
                    <div className="echo-auth-divider-line flex-grow" />
                    <span className="px-3 text-[11.5px] font-medium text-slate-500 dark:text-slate-300/80 whitespace-nowrap">
                      {authMode === 'signin' ? 'or sign in with email' : 'or register with email'}
                    </span>
                    <div className="echo-auth-divider-line flex-grow" />
                  </div>

                  {authMode === 'signin' ? (
                    <form onSubmit={handleEmailAuth} className="space-y-3.5">
                      <div>
                        <label
                          htmlFor="echo-signin-email"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                        >
                          Email address
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-blue-600/70 dark:text-sky-300/80 absolute z-10 left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="echo-signin-email"
                            type="email"
                            required
                            autoComplete="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="name@example.com"
                            className={`${fieldClassName} pl-10`}
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <label
                            htmlFor="echo-signin-password"
                            className="text-xs font-medium text-slate-700 dark:text-slate-300"
                          >
                            Password
                          </label>
                          <button
                            type="button"
                            disabled={signInBusy}
                            onClick={handlePasswordReset}
                            className="text-[11.5px] font-semibold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer disabled:opacity-50"
                          >
                            {resettingPassword ? 'Sending...' : 'Forgot password?'}
                          </button>
                        </div>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-blue-600/70 dark:text-sky-300/80 absolute z-10 left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="echo-signin-password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={6}
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Enter your password"
                            className={`${fieldClassName} pl-10 pr-11`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="echo-auth-eye-btn absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:text-blue-700 dark:text-slate-300/80 dark:hover:text-sky-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      <LiquidWaterButton
                        type="submit"
                        disabled={signInBusy}
                        className="w-full min-h-[46px] py-2.5 px-5 text-white dark:text-slate-950 text-sm font-semibold rounded-full inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 mt-1"
                      >
                        {busy || checkingProfile ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                            <span>Signing in...</span>
                          </>
                        ) : (
                          <span>Sign In</span>
                        )}
                      </LiquidWaterButton>
                    </form>
                  ) : (
                    <form onSubmit={handleEmailAuth} className="space-y-3">
                      <div>
                        <label
                          htmlFor="echo-register-name"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                        >
                          Full name
                        </label>
                        <div className="relative">
                          <UserIcon className="w-4 h-4 text-blue-600/70 dark:text-sky-300/80 absolute z-10 left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="echo-register-name"
                            type="text"
                            required
                            maxLength={100}
                            autoComplete="name"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="Your full name"
                            className={`${fieldClassName} pl-10`}
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="echo-register-email"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                        >
                          Email address
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-blue-600/70 dark:text-sky-300/80 absolute z-10 left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="echo-register-email"
                            type="email"
                            required
                            autoComplete="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="name@example.com"
                            className={`${fieldClassName} pl-10`}
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <label
                            htmlFor="echo-register-password"
                            className="text-xs font-medium text-slate-700 dark:text-slate-300"
                          >
                            Create password
                          </label>
                          {passwordStrength.score > 0 && (
                            <span
                              className={`text-[11px] font-semibold ${
                                passwordStrength.score <= 1
                                  ? 'text-red-600 dark:text-red-400'
                                  : passwordStrength.score === 2
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : passwordStrength.score === 3
                                      ? 'text-blue-600 dark:text-sky-400'
                                      : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {passwordStrength.label}
                            </span>
                          )}
                        </div>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-blue-600/70 dark:text-sky-300/80 absolute z-10 left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="echo-register-password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="At least 8 characters"
                            className={`${fieldClassName} pl-10 pr-11`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="echo-auth-eye-btn absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:text-blue-700 dark:text-slate-300/80 dark:hover:text-sky-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                        {password.length > 0 && (
                          <div className="mt-1.5 grid grid-cols-4 gap-1" aria-hidden="true">
                            {[1, 2, 3, 4].map((level) => (
                              <span
                                key={level}
                                className={`h-1 rounded-full transition-colors ${
                                  passwordStrength.score >= level
                                    ? passwordStrength.score <= 1
                                      ? 'bg-red-500'
                                      : passwordStrength.score === 2
                                        ? 'bg-amber-500'
                                        : passwordStrength.score === 3
                                          ? 'bg-blue-500 dark:bg-sky-400'
                                          : 'bg-emerald-500 dark:bg-emerald-400'
                                    : 'bg-slate-200 dark:bg-white/10'
                                }`}
                              />
                            ))}
                          </div>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="echo-register-confirm"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                        >
                          Confirm password
                        </label>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-blue-600/70 dark:text-sky-300/80 absolute z-10 left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="echo-register-confirm"
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="Re-enter your password"
                            aria-invalid={passwordsMismatch}
                            className={`${fieldClassName} pl-10 ${
                              passwordsMismatch ? '!border-red-500 dark:!border-red-400' : ''
                            }`}
                          />
                        </div>
                        {passwordsMismatch && (
                          <p className="mt-1 text-[11.5px] font-medium text-red-600 dark:text-red-400">
                            Passwords do not match.
                          </p>
                        )}
                      </div>

                      <p className="text-[11.5px] text-slate-500 dark:text-slate-400 leading-relaxed pt-0.5">
                        We&apos;ll send a quick verification link to confirm your email before your first report.
                      </p>

                      <LiquidWaterButton
                        type="submit"
                        disabled={signInBusy || passwordsMismatch}
                        className="w-full min-h-[46px] py-2.5 px-5 text-white dark:text-slate-950 text-sm font-semibold rounded-full inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
                      >
                        {busy || checkingProfile ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                            <span>Creating account...</span>
                          </>
                        ) : (
                          <span>Create Account</span>
                        )}
                      </LiquidWaterButton>
                    </form>
                  )}

                  <div className="echo-auth-footer-bar pt-2.5 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span>{authMode === 'signin' ? 'New to ECHO?' : 'Already have an account?'}</span>
                    <button
                      type="button"
                      onClick={() => switchAuthMode(authMode === 'signin' ? 'register' : 'signin')}
                      className="font-semibold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      {authMode === 'signin' ? 'Create an account' : 'Sign in instead'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCompleteOnboarding} className="space-y-4">
                <div className="echo-auth-glass-card flex items-center justify-between gap-3 p-3 rounded-2xl">
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar
                  name={fullName || pendingFirebaseUser?.displayName || 'User'}
                  avatarUrl={avatarUrl}
                  size="lg"
                />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-900 dark:text-white">
                    Profile picture <span className="text-slate-400 font-normal">(optional)</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    JPEG, PNG, or WebP square crop
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <label
                  className={`echo-liquid-control min-h-[36px] px-3.5 py-1.5 text-xs font-medium rounded-full text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                    uploadingAvatar ? 'opacity-60 pointer-events-none' : ''
                  }`}
                >
                  {uploadingAvatar ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <Camera className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{uploadingAvatar ? 'Uploading...' : avatarUrl ? 'Change' : 'Upload'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploadingAvatar || busy}
                    onChange={handleOnboardingAvatarUpload}
                    className="sr-only"
                  />
                </label>
                {avatarUrl && (
                  <button
                    type="button"
                    disabled={uploadingAvatar || busy}
                    onClick={() => setAvatarUrl(null)}
                    className="echo-liquid-control min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-full text-slate-600 dark:text-slate-200 shrink-0 cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Full name *</label>
              <input
                type="text"
                required
                maxLength={100}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter your full name"
                className={fieldClassName}
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Preferred geographical location *</span>
              <button
                type="button"
                onClick={() => setCustomLocationMode(!customLocationMode)}
                className="text-xs font-medium text-blue-700 dark:text-sky-400 hover:underline"
              >
                {customLocationMode ? 'Use country list' : 'Enter another country/city'}
              </button>
            </div>

            {!customLocationMode ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="onboarding-country"
                    className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Country
                  </label>
                  <SearchableCountrySelect
                    id="onboarding-country"
                    value={country}
                    onSelect={handleCountryChange}
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Region / State</label>
                  {selectedCountry && selectedCountry.regions.length > 0 ? (
                    <select
                      value={region}
                      onChange={(e) => handleRegionChange(e.target.value)}
                      className={fieldClassName}
                    >
                      {selectedCountry.regions.map((r) => (
                        <option key={r.name} value={r.name}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      placeholder="e.g., State / Region / Province"
                      className={fieldClassName}
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">District / Municipality</label>
                  {selectedRegion && selectedRegion.districts.length > 0 ? (
                    <select
                      value={district}
                      onChange={(e) => handleDistrictChange(e.target.value)}
                      className={fieldClassName}
                    >
                      {selectedRegion.districts.map((d) => (
                        <option key={d.name} value={d.name}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      placeholder="e.g., District / City / Municipality"
                      className={fieldClassName}
                    />
                  )}
                </div>
                <div>
                  <label
                    htmlFor="onboarding-preferred-community"
                    className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Preferred community
                  </label>
                  <SearchableCommunitySelect
                    id="onboarding-preferred-community"
                    country={country}
                    region={region}
                    district={district}
                    value={preferredCommunity}
                    onSelect={(sel) => {
                      setPreferredCommunity(sel.community);
                      if (!selectedCountry && sel.region && !region.trim()) {
                        setRegion(sel.region);
                      }
                      if (
                        sel.district &&
                        selectedRegion?.districts.some((d) => d.name === sel.district)
                      ) {
                        setDistrict(sel.district);
                      } else if (!selectedRegion && sel.district && !district.trim()) {
                        setDistrict(sel.district);
                      }
                      setSelectedCommunityCoords(
                        typeof sel.lat === 'number' && typeof sel.lng === 'number'
                          ? {lat: sel.lat, lng: sel.lng}
                          : null,
                      );
                    }}
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Country</label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="e.g., Senegal"
                    className={fieldClassName}
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Region / State</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    placeholder="e.g., Dakar"
                    className={fieldClassName}
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">District / Municipality</label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    placeholder="e.g., Plateau"
                    className={fieldClassName}
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Preferred community</label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={preferredCommunity}
                    onChange={(e) => setPreferredCommunity(e.target.value)}
                    placeholder="e.g., Médina"
                    className={fieldClassName}
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Telephone number *</label>
              <input
                type="tel"
                required
                maxLength={24}
                value={telephone}
                onChange={(e) => setTelephone(e.target.value)}
                placeholder={`${findCountryMeta(country)?.dialCode || '+233'} 24 000 0000`}
                className={fieldClassName}
              />
              <div className="echo-auth-glass-card echo-auth-glass-card--blue mt-2 p-2.5 rounded-2xl flex items-start gap-2 text-xs text-slate-600 dark:text-sky-100/85">
                <ShieldCheck className="w-4 h-4 shrink-0 text-blue-600 dark:text-sky-400 mt-0.5" />
                <span>
                  Never shown publicly on the map. Only verified leaders and authorized administrators can view this number to follow up. Make sure this number can receive calls.
                </span>
              </div>
            </div>

            <LiquidWaterButton
              type="submit"
              disabled={busy}
              className="w-full min-h-[46px] py-2.5 px-5 text-white dark:text-slate-950 text-sm font-semibold rounded-full inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Saving profile...</span>
                </>
              ) : (
                <span>Save &amp; Open Community Map</span>
              )}
            </LiquidWaterButton>

            <div className="echo-auth-footer-bar pt-2.5 flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
              <span className="truncate">
                Signed in as {pendingFirebaseUser?.email || 'your account'}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={handleSwitchAccount}
                className="inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-sky-400 hover:underline shrink-0 cursor-pointer disabled:opacity-50"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Sign out</span>
              </button>
            </div>
          </form>
        )}
          </div>
        </div>
      </div>
    </div>
  );
}
