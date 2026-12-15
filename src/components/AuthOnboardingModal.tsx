import {useEffect, useState, type ChangeEvent, type FormEvent} from 'react';
import {Camera, Loader2, ShieldCheck, X} from 'lucide-react';
import {
  auth,
  createUserWithEmailAndPassword,
  googleProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from '../lib/firebase';
import {INTERNATIONAL_LOCATIONS, findCommunityCoords} from '../lib/locations';
import {searchInternationalPlaces, uploadAvatarToServer, validateTelephone} from '../lib/echoLogic';
import {saveNewUserOnboarding} from '../lib/echoService';
import {UserAvatar} from './UserAvatar';
import {SearchableCommunitySelect} from './SearchableCommunitySelect';
import type {User as FirebaseUser} from 'firebase/auth';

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
  onClose: () => void;
  onCompleted: () => void;
}

export function AuthOnboardingModal({
  open,
  reasonMessage,
  pendingFirebaseUser,
  onClose,
  onCompleted,
}: AuthOnboardingModalProps) {
  const [authMode, setAuthMode] = useState<'signin' | 'register'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
    if (!pendingFirebaseUser) return;
    setFullName((prev) => prev || pendingFirebaseUser.displayName || '');
    setAvatarUrl((prev) => prev ?? getValidInitialAvatarUrl(pendingFirebaseUser.photoURL));
  }, [pendingFirebaseUser]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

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
    setBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (!fullName && cred.user.displayName) {
        setFullName(cred.user.displayName);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleEmailAuth = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setBusy(true);
    try {
      if (authMode === 'signin') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (fullName.trim()) {
          await updateProfile(cred.user, {displayName: fullName.trim()});
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (msg.includes('operation-not-allowed')) {
        setAuthError(
          'Email/password sign-in is not yet enabled in the Firebase console. Please use Google Sign-In above, or enable Email/Password under Firebase Authentication > Sign-in method.',
        );
      } else {
        setAuthError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteOnboarding = async (e: FormEvent) => {
    e.preventDefault();
    if (!pendingFirebaseUser) return;
    setAuthError(null);

    const nameTrimmed = fullName.trim();
    if (nameTrimmed.length < 2) {
      setAuthError('Please enter your full name.');
      return;
    }
    if (!country.trim() || !region.trim() || !district.trim() || !preferredCommunity.trim()) {
      setAuthError('Please complete your country, region/state, district, and preferred community.');
      return;
    }

    const phoneCheck = validateTelephone(telephone);
    if (!phoneCheck.valid) {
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
      });
      onCompleted();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not save registration details.');
    } finally {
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
      setAuthError(err instanceof Error ? err.message : 'Could not upload profile picture.');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const isOnboardingStep = Boolean(pendingFirebaseUser);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={
        isOnboardingStep
          ? 'Complete your ECHO registration'
          : authMode === 'signin'
            ? 'Sign in to ECHO'
            : 'Create an ECHO account'
      }
      className="fixed inset-0 z-[500] bg-slate-950/50 dark:bg-[#020617]/80 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
    >
      <div className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl max-w-lg w-full max-h-[calc(100vh-1.5rem)] supports-[height:100dvh]:max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100vh-2rem)] sm:supports-[height:100dvh]:max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-4 sm:px-6 pt-4 sm:pt-5 pb-3.5 border-b border-slate-200 dark:border-[#1e3358] flex items-start justify-between gap-3 shrink-0">
          <div className="space-y-1 min-w-0">
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-white">
              {isOnboardingStep
                ? 'Complete your ECHO registration'
                : authMode === 'signin'
                  ? 'Sign in to ECHO'
                  : 'Create an ECHO account'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              {isOnboardingStep
                ? 'Your preferred community sets your default map view. Your telephone number stays private to verified leaders in your area.'
                : 'Sign in or register to report issues, confirm problems you have witnessed, and track resolutions.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-[#11203d] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 space-y-4">
        {reasonMessage && !isOnboardingStep && (
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#11203d]/70 border border-slate-200 dark:border-[#1e3358] text-sm text-slate-800 dark:text-slate-200 whitespace-pre-line">
            {reasonMessage}
          </div>
        )}

        {authError && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-sm text-red-800 dark:text-red-200">
            {authError}
          </div>
        )}

        {!isOnboardingStep ? (
          <div className="space-y-4">
            <button
              type="button"
              disabled={busy}
              onClick={handleGoogleSignIn}
              className="w-full min-h-[44px] py-2.5 px-4 border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#11203d] hover:bg-slate-50 dark:hover:bg-[#172a50] text-slate-900 dark:text-slate-100 text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
            >
              <span>Continue with Google</span>
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200 dark:border-[#1e3358]" />
              <span className="px-3 text-xs text-slate-500 dark:text-slate-400">or use email</span>
              <div className="flex-grow border-t border-slate-200 dark:border-[#1e3358]" />
            </div>

            <form onSubmit={handleEmailAuth} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Email address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] py-2.5 px-4 bg-[#0f295c] dark:bg-sky-400 hover:bg-[#173b82] dark:hover:bg-sky-300 text-white dark:text-slate-950 text-sm font-medium rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
              >
                {busy ? 'Please wait...' : authMode === 'signin' ? 'Sign In' : 'Register'}
              </button>
            </form>

            <div className="pt-2 border-t border-slate-200 dark:border-[#1e3358] flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>{authMode === 'signin' ? 'New to ECHO?' : 'Already have an account?'}</span>
              <button
                type="button"
                onClick={() => {
                  setAuthMode(authMode === 'signin' ? 'register' : 'signin');
                  setAuthError(null);
                }}
                className="font-medium text-blue-700 dark:text-sky-400 hover:underline"
              >
                {authMode === 'signin' ? 'Create an account' : 'Sign in instead'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleCompleteOnboarding} className="space-y-4">
            <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50/80 dark:bg-[#11203d]/60 border border-slate-200 dark:border-[#1e3358]">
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
                  className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#0b162c] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#172a50] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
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
                    className="min-h-[36px] px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-[#2a436e] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#172a50] transition-colors shrink-0"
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
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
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
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Country</label>
                  <select
                    value={country}
                    onChange={(e) => handleCountryChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                  >
                    {INTERNATIONAL_LOCATIONS.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Region / State</label>
                  <select
                    value={region}
                    onChange={(e) => handleRegionChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                  >
                    {(selectedCountry?.regions || []).map((r) => (
                      <option key={r.name} value={r.name}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">District / Municipality</label>
                  <select
                    value={district}
                    onChange={(e) => handleDistrictChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                  >
                    {(selectedRegion?.districts || []).map((d) => (
                      <option key={d.name} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </select>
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
                      if (
                        sel.district &&
                        selectedRegion?.districts.some((d) => d.name === sel.district)
                      ) {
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
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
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
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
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
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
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
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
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
                placeholder={`${selectedCountry?.dialCode || '+233'} 24 000 0000`}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
              />
              <div className="mt-1.5 flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
                <ShieldCheck className="w-4 h-4 shrink-0 text-blue-600 dark:text-sky-400 mt-0.5" />
                <span>
                  Never shown publicly on the map. Only verified leaders and authorized administrators can view this number to follow up. Make sure this number can receive calls.
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] py-2.5 px-4 bg-[#0f295c] dark:bg-sky-400 hover:bg-[#173b82] dark:hover:bg-sky-300 text-white dark:text-slate-950 text-sm font-medium rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
            >
              {busy ? 'Saving profile...' : 'Save & Open Community Map'}
            </button>
          </form>
        )}
        </div>
      </div>
    </div>
  );
}
