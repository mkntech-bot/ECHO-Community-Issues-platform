import {useEffect, useState, type ChangeEvent, type FormEvent} from 'react';
import {AlertTriangle, Camera, CheckCircle2, FileUp, Loader2, Moon, ShieldCheck, Sun, Trash2, UserCheck} from 'lucide-react';
import {
  ESCALATION_TIERS,
  type EscalationTier,
  type LeaderApplication,
  LIMITS,
  TIER_LABELS,
  type UserPrivateContact,
  type UserProfile,
  type VerifiedLeaderDirectory,
} from '../lib/echoTypes';
import {INTERNATIONAL_LOCATIONS, findCommunityCoords, findCountryMeta} from '../lib/locations';
import {
  formatShortDate,
  searchInternationalPlaces,
  uploadAvatarToServer,
  uploadFileToServer,
  validateTelephone,
} from '../lib/echoLogic';
import {
  submitLeaderApplication,
  updateUserAccountSettings,
  updateUserAvatar,
} from '../lib/echoService';
import {auth, db, formatAuthOrFirestoreError, signOut} from '../lib/firebase';
import {collection, deleteDoc, doc, getDocs, limit, query, serverTimestamp, updateDoc, where} from 'firebase/firestore';
import {UserAvatar} from './UserAvatar';
import {SearchableCommunitySelect} from './SearchableCommunitySelect';
import {SearchableCountrySelect} from './SearchableCountrySelect';
import {PWAInstallButton} from './PWAInstallControls';
import {PushNotificationSettings} from './PushNotificationSettings';
import {cleanupLocalPushOnSignOut} from '../lib/pushClient';

interface AccountLeaderViewProps {
  user: UserProfile;
  privateContact: UserPrivateContact | null;
  myLeaderDir?: VerifiedLeaderDirectory | null;
  myApplications: LeaderApplication[];
  theme: 'light' | 'dark';
  onChangeTheme: (theme: 'light' | 'dark') => void;
  onProfileUpdated: () => void;
  onSignOut?: () => void;
}

export function AccountLeaderView({
  user,
  privateContact,
  myLeaderDir,
  myApplications,
  theme,
  onChangeTheme,
  onProfileUpdated,
  onSignOut,
}: AccountLeaderViewProps) {
  // Account settings state
  const [fullName, setFullName] = useState(user.fullName);
  const [country, setCountry] = useState(user.country);
  const [region, setRegion] = useState(user.region);
  const [district, setDistrict] = useState(user.district);
  const [preferredCommunity, setPreferredCommunity] = useState(user.preferredCommunity);
  const [telephone, setTelephone] = useState(privateContact?.telephone || '');
  const [customLocation, setCustomLocation] = useState(
    !findCountryMeta(user.country),
  );
  const [selectedCommunityCoords, setSelectedCommunityCoords] = useState<{lat: number; lng: number} | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl ?? null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingAccount, setSavingAccount] = useState(false);
  const [accountMsg, setAccountMsg] = useState<string | null>(null);
  const [accountErr, setAccountErr] = useState<string | null>(null);

  useEffect(() => {
    setAvatarUrl(user.avatarUrl ?? null);
  }, [user.avatarUrl]);

  useEffect(() => {
    if (privateContact?.telephone) {
      setTelephone(privateContact.telephone);
    }
  }, [privateContact?.telephone]);

  const isVerifiedLeader = Boolean(myLeaderDir?.active || user.leaderStatus === 'verified');
  const verifiedTitle =
    myLeaderDir?.leadershipTitle || user.leaderTitle || 'Community Leader';
  const verifiedTier =
    myLeaderDir?.tier || (user.leaderTier !== 'none' ? user.leaderTier : 'community');
  const verifiedArea =
    myLeaderDir?.areaOfResponsibility || user.leaderArea || user.preferredCommunity;
  const verifiedCountry = myLeaderDir?.country || user.leaderCountry || user.country;
  const verifiedInstitution = myLeaderDir?.institution || user.leaderInstitution;

  // Leader application state
  const latestApp = myApplications[0] || null;
  const isUpdatingOpenApp = latestApp?.status === 'more_info';
  const [showLeaderForm, setShowLeaderForm] = useState(
    isUpdatingOpenApp || user.leaderStatus === 'none',
  );
  const [leadershipTitle, setLeadershipTitle] = useState(
    latestApp?.leadershipTitle || user.leaderTitle || '',
  );
  const [tier, setTier] = useState<EscalationTier>(
    latestApp?.tier || (user.leaderTier !== 'none' ? user.leaderTier : 'community'),
  );
  const [leaderCountry, setLeaderCountry] = useState(latestApp?.country || user.country);
  const [leaderArea, setLeaderArea] = useState(
    latestApp?.areaOfResponsibility || user.preferredCommunity,
  );
  const [institution, setInstitution] = useState(latestApp?.institution || '');
  const [evidenceSummary, setEvidenceSummary] = useState(latestApp?.evidenceSummary || '');
  const [evidenceFileUrls, setEvidenceFileUrls] = useState<string[]>(
    latestApp?.evidenceFileUrls || [],
  );
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [submittingLeader, setSubmittingLeader] = useState(false);
  const [leaderMsg, setLeaderMsg] = useState<string | null>(null);
  const [leaderErr, setLeaderErr] = useState<string | null>(null);

  // Account deletion confirm state
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const selectedCountryEntry = INTERNATIONAL_LOCATIONS.find((c) => c.name === country);
  const selectedRegionEntry = selectedCountryEntry?.regions.find((r) => r.name === region);

  const handleSaveAccount = async (e: FormEvent) => {
    e.preventDefault();
    setAccountMsg(null);
    setAccountErr(null);

    if (!country.trim() || !region.trim() || !district.trim() || !preferredCommunity.trim()) {
      setAccountErr('Please complete your country, region/state, district, and preferred community.');
      return;
    }

    const phoneCheck = validateTelephone(telephone);
    if (!phoneCheck.valid) {
      setAccountErr(phoneCheck.message || 'Invalid telephone number.');
      return;
    }

    setSavingAccount(true);
    try {
      let coords =
        selectedCommunityCoords ??
        findCommunityCoords(country, region, district, preferredCommunity, true);
      if (!coords || customLocation) {
        const geo = await searchInternationalPlaces(`${preferredCommunity}, ${district}, ${country}`);
        if (geo[0]) coords = {lat: geo[0].lat, lng: geo[0].lng};
      }
      if (!coords) {
        coords = findCommunityCoords(country, region, district, preferredCommunity);
      }

      await updateUserAccountSettings({
        uid: user.uid,
        fullName,
        country,
        region,
        district,
        preferredCommunity,
        preferredLat: coords?.lat ?? user.preferredLat,
        preferredLng: coords?.lng ?? user.preferredLng,
        telephone: phoneCheck.cleaned,
        avatarUrl,
        suspended: user.suspended,
      });
      setAccountMsg('Account settings saved. Your dashboard map now centers on your updated preferred community.');
      onProfileUpdated();
    } catch (err) {
      setAccountErr(formatAuthOrFirestoreError(err, 'Failed to update account.'));
    } finally {
      setSavingAccount(false);
    }
  };

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAccountMsg(null);
    setAccountErr(null);
    setUploadingAvatar(true);
    try {
      const nextUrl = await uploadAvatarToServer(file);
      await updateUserAvatar(user.uid, nextUrl);
      setAvatarUrl(nextUrl);
      setAccountMsg('Profile picture updated.');
      onProfileUpdated();
    } catch (err) {
      setAccountErr(formatAuthOrFirestoreError(err, 'Could not update profile picture.'));
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleRemoveAvatar = async () => {
    if (!avatarUrl || uploadingAvatar) return;
    setAccountMsg(null);
    setAccountErr(null);
    setUploadingAvatar(true);
    try {
      await updateUserAvatar(user.uid, null);
      setAvatarUrl(null);
      setAccountMsg('Profile picture removed.');
      onProfileUpdated();
    } catch (err) {
      setAccountErr(formatAuthOrFirestoreError(err, 'Could not remove profile picture.'));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleEvidenceUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setLeaderErr(null);
    const remaining = LIMITS.MAX_EVIDENCE_FILES - evidenceFileUrls.length;
    if (remaining <= 0) {
      setLeaderErr(`Maximum ${LIMITS.MAX_EVIDENCE_FILES} evidence files allowed.`);
      return;
    }

    setUploadingEvidence(true);
    try {
      const uploaded: string[] = [];
      for (const file of files.slice(0, remaining)) {
        const url = await uploadFileToServer(file);
        uploaded.push(url);
      }
      setEvidenceFileUrls((prev) => [...prev, ...uploaded].slice(0, LIMITS.MAX_EVIDENCE_FILES));
    } catch (err) {
      setLeaderErr(formatAuthOrFirestoreError(err, 'Evidence upload failed.'));
    } finally {
      setUploadingEvidence(false);
      e.target.value = '';
    }
  };

  const handleSubmitLeaderApp = async (e: FormEvent) => {
    e.preventDefault();
    setLeaderMsg(null);
    setLeaderErr(null);

    if (leadershipTitle.trim().length < 2 || leaderArea.trim().length < 2) {
      setLeaderErr('Please enter your leadership title and geographical area of responsibility.');
      return;
    }
    if (evidenceSummary.trim().length < 10) {
      setLeaderErr('Please describe your supporting evidence (at least 10 characters).');
      return;
    }

    setSubmittingLeader(true);
    try {
      await submitLeaderApplication({
        user,
        leadershipTitle,
        tier: isUpdatingOpenApp && latestApp ? latestApp.tier : tier,
        country: isUpdatingOpenApp && latestApp ? latestApp.country : leaderCountry,
        areaOfResponsibility: leaderArea,
        institution,
        evidenceSummary,
        evidenceFileUrls,
        existingApplicationId: isUpdatingOpenApp && latestApp ? latestApp.id : undefined,
      });
      setLeaderMsg(
        user.leaderStatus === 'verified'
          ? 'Leadership details updated. Verified status has been paused pending human administrator re-verification.'
          : 'Leader application submitted for human administrator review. You can continue using ECHO normally while pending.',
      );
      setShowLeaderForm(false);
      onProfileUpdated();
    } catch (err) {
      setLeaderErr(formatAuthOrFirestoreError(err, 'Could not submit application.'));
    } finally {
      setSubmittingLeader(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      // Anonymize personal data on reported issues while preserving civic records
      const myIssuesSnap = await getDocs(
        query(collection(db, 'issues'), where('reporterUid', '==', user.uid), limit(50)),
      );
      for (const d of myIssuesSnap.docs) {
        await updateDoc(doc(db, 'issues', d.id), {
          reporterName: 'Former ECHO User',
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }
      await cleanupLocalPushOnSignOut();
      await deleteDoc(doc(db, 'regionalRecipients', user.uid)).catch(() => undefined);
      await deleteDoc(doc(db, 'users', user.uid, 'private', 'contact')).catch(() => undefined);
      await deleteDoc(doc(db, 'users', user.uid)).catch(() => undefined);
      await signOut(auth);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Account &amp; Leadership</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Manage your theme appearance, preferred community map location, private contact number, or apply for human-verified leader status.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start shrink-0">
          <PWAInstallButton variant="compact" />
          <button
            type="button"
            onClick={() => (onSignOut ? onSignOut() : void signOut(auth))}
            className="min-h-[40px] px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#11203d] rounded-lg hover:bg-slate-50 dark:hover:bg-[#172a50] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
          >
            Sign Out
          </button>
        </div>
      </div>

      {/* Verified Leader Credential Card */}
      {isVerifiedLeader && (
        <div className="bg-emerald-50/75 dark:bg-[#0d2224] border border-emerald-200 dark:border-emerald-800/70 rounded-xl p-6 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Verified Community Leader</span>
              </div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                {verifiedTitle}
              </h2>
              <p className="text-xs text-slate-700 dark:text-slate-300">
                {TIER_LABELS[verifiedTier]}
                <span className="mx-1.5 text-slate-400" aria-hidden="true">·</span>
                {verifiedArea}, {verifiedCountry}
                {verifiedInstitution ? (
                  <>
                    <span className="mx-1.5 text-slate-400" aria-hidden="true">·</span>
                    {verifiedInstitution}
                  </>
                ) : null}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowLeaderForm(true)}
              className="min-h-[38px] px-3.5 py-1.5 text-xs font-medium text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700/80 bg-white/80 dark:bg-[#0b162c] rounded-lg hover:bg-white dark:hover:bg-[#11203d] transition-colors whitespace-nowrap shrink-0 self-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              Update Leader Details
            </button>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed pt-1 border-t border-emerald-200/70 dark:border-emerald-800/50">
            Your account is verified for <span className="font-medium text-slate-900 dark:text-white">{verifiedArea}</span>. Open any community issue to view the <span className="font-medium text-slate-900 dark:text-white">About Reporter</span> section and access reporter contact details.
          </p>
        </div>
      )}

      {/* Flagged Phone Alert */}
      {(user.phoneStatus === 'unreachable_flagged' || privateContact?.phoneStatus === 'unreachable_flagged') && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Your saved telephone number was flagged as unreachable</div>
            <p className="mt-0.5">
              Please verify and save a reachable telephone number below so local leaders can contact you regarding your community reports.
            </p>
          </div>
        </div>
      )}

      {/* Theme & Appearance Setting */}
      <div className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Appearance &amp; Theme</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Switch ECHO between clean light mode and deep navy dark mode across the map, forms, and lists.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onChangeTheme('light')}
            className={`min-h-[40px] px-3.5 py-2 text-xs font-medium rounded-lg border flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
              theme === 'light'
                ? 'bg-[#0f295c] text-white border-[#0f295c] dark:bg-sky-400 dark:text-slate-950 dark:border-sky-400'
                : 'bg-white dark:bg-[#11203d] text-slate-700 dark:text-slate-300 border-slate-300 dark:border-[#2a436e] hover:bg-slate-50 dark:hover:bg-[#172a50]'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            <span>Light</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTheme('dark')}
            className={`min-h-[40px] px-3.5 py-2 text-xs font-medium rounded-lg border flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
              theme === 'dark'
                ? 'bg-[#0f295c] text-white border-[#0f295c] dark:bg-sky-400 dark:text-slate-950 dark:border-sky-400'
                : 'bg-white dark:bg-[#11203d] text-slate-700 dark:text-slate-300 border-slate-300 dark:border-[#2a436e] hover:bg-slate-50 dark:hover:bg-[#172a50]'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            <span>Dark Navy</span>
          </button>
        </div>
      </div>

      {/* Push Notifications Settings */}
      <PushNotificationSettings userUid={user.uid} />

      {/* Account Settings Form */}
      <form onSubmit={handleSaveAccount} className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Personal Profile &amp; Map Location</h2>
          <button
            type="button"
            onClick={() => setCustomLocation(!customLocation)}
            className="text-xs font-medium text-blue-700 dark:text-sky-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 rounded"
          >
            {customLocation ? 'Use country list' : 'Enter another country/city'}
          </button>
        </div>

        {accountMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200">
            {accountMsg}
          </div>
        )}
        {accountErr && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
            {accountErr}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-slate-50/80 dark:bg-[#11203d]/60 border border-slate-200 dark:border-[#1e3358]">
          <div className="flex items-center gap-3.5 min-w-0">
            <UserAvatar
              name={fullName || user.fullName}
              avatarUrl={avatarUrl}
              size="xl"
            />
            <div className="min-w-0 space-y-0.5">
              <div className="text-sm font-medium text-slate-900 dark:text-white">
                Profile Picture
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                JPEG, PNG, or WebP. Automatically cropped square (max 2.5 MB).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <label
              className={`min-h-[38px] px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#0b162c] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#172a50] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors focus-within:ring-2 focus-within:ring-blue-600 dark:focus-within:ring-sky-400 ${
                uploadingAvatar ? 'opacity-60 pointer-events-none' : ''
              }`}
            >
              {uploadingAvatar ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Camera className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{uploadingAvatar ? 'Uploading...' : avatarUrl ? 'Change Photo' : 'Upload Photo'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploadingAvatar}
                onChange={handleAvatarUpload}
                className="sr-only"
              />
            </label>
            {avatarUrl && (
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={handleRemoveAvatar}
                className="min-h-[38px] px-3 py-2 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900/70 bg-white dark:bg-[#0b162c] text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
              >
                Remove
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Full name *</label>
            <input
              type="text"
              required
              maxLength={LIMITS.MAX_NAME_LEN}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Telephone number * <span className="text-slate-400 dark:text-slate-400 font-normal">(Self-reported, not OTP verified)</span>
            </label>
            <input
              type="tel"
              required
              maxLength={LIMITS.MAX_PHONE_LEN}
              value={telephone}
              onChange={(e) => setTelephone(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
            />
          </div>

          {!customLocation ? (
            <>
              <div>
                <label
                  htmlFor="account-country"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Country *
                </label>
                <SearchableCountrySelect
                  id="account-country"
                  value={country}
                  onSelect={(nextC) => {
                    setCountry(nextC);
                    setSelectedCommunityCoords(null);
                    const cEntry = INTERNATIONAL_LOCATIONS.find((c) => c.name === nextC);
                    const r = cEntry?.regions[0];
                    const d = r?.districts[0];
                    setRegion(r?.name || '');
                    setDistrict(d?.name || '');
                    setPreferredCommunity(d?.communities[0]?.name || '');
                  }}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Region / State *</label>
                {selectedCountryEntry && selectedCountryEntry.regions.length > 0 ? (
                  <select
                    value={region}
                    onChange={(e) => {
                      const nextR = e.target.value;
                      setRegion(nextR);
                      setSelectedCommunityCoords(null);
                      const r = selectedCountryEntry?.regions.find((item) => item.name === nextR);
                      const d = r?.districts[0];
                      setDistrict(d?.name || '');
                      setPreferredCommunity(d?.communities[0]?.name || '');
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                  >
                    {selectedCountryEntry.regions.map((r) => (
                      <option key={r.name} value={r.name}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    placeholder="e.g., State / Region / Province"
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                  />
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">District / Municipality *</label>
                {selectedRegionEntry && selectedRegionEntry.districts.length > 0 ? (
                  <select
                    value={district}
                    onChange={(e) => {
                      const nextD = e.target.value;
                      setDistrict(nextD);
                      setSelectedCommunityCoords(null);
                      const d = selectedRegionEntry?.districts.find((item) => item.name === nextD);
                      setPreferredCommunity(d?.communities[0]?.name || '');
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                  >
                    {selectedRegionEntry.districts.map((d) => (
                      <option key={d.name} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    placeholder="e.g., District / City / Municipality"
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                  />
                )}
              </div>
              <div>
                <label
                  htmlFor="account-preferred-community"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Preferred community *
                </label>
                <SearchableCommunitySelect
                  id="account-preferred-community"
                  country={country}
                  region={region}
                  district={district}
                  value={preferredCommunity}
                  onSelect={(sel) => {
                    setPreferredCommunity(sel.community);
                    if (!selectedCountryEntry && sel.region && !region.trim()) {
                      setRegion(sel.region);
                    }
                    if (
                      sel.district &&
                      selectedRegionEntry?.districts.some((d) => d.name === sel.district)
                    ) {
                      setDistrict(sel.district);
                    } else if (!selectedRegionEntry && sel.district && !district.trim()) {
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
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Country *</label>
                <input
                  type="text"
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Region / State *</label>
                <input
                  type="text"
                  required
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">District / Municipality *</label>
                <input
                  type="text"
                  required
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Preferred community *</label>
                <input
                  type="text"
                  required
                  value={preferredCommunity}
                  onChange={(e) => setPreferredCommunity(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                />
              </div>
            </>
          )}
        </div>

        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Updating your preferred community moves your dashboard&apos;s default map center without moving previously submitted reports.
          </p>
          <button
            type="submit"
            disabled={savingAccount}
            className="min-h-[42px] px-4 py-2 text-sm font-medium text-white dark:text-slate-950 bg-[#0f295c] dark:bg-sky-400 rounded-lg hover:bg-[#173b82] dark:hover:bg-sky-300 whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
          >
            {savingAccount ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* Register as a Leader Section */}
      <div className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-blue-600 dark:text-sky-400" />
              <span>{isVerifiedLeader ? 'Leadership Verification & Jurisdiction' : 'Register as a Leader'}</span>
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Verified leaders receive notifications for their geographical area and can access reporter telephone numbers for follow-up. All verification is performed by human administrators.
            </p>
          </div>
          {!showLeaderForm && (
            <button
              type="button"
              onClick={() => setShowLeaderForm(true)}
              className="min-h-[40px] px-4 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#11203d] rounded-lg hover:bg-slate-50 dark:hover:bg-[#172a50] whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              {isVerifiedLeader ? 'Update Leader Details' : 'Apply / Update Application'}
            </button>
          )}
        </div>

        {leaderMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200">
            {leaderMsg}
          </div>
        )}
        {leaderErr && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
            {leaderErr}
          </div>
        )}

        {/* Current Leader Verification Status Summary */}
        {latestApp && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#11203d]/70 border border-slate-200 dark:border-[#1e3358] space-y-1.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-900 dark:text-white">
                Status:{' '}
                {latestApp.status === 'verified'
                  ? 'Verified'
                  : latestApp.status === 'more_info'
                    ? 'More Information Required'
                    : latestApp.status === 'not_verified'
                      ? 'Not Verified (Ordinary account retained)'
                      : latestApp.status === 'revoked'
                        ? 'Revoked'
                        : 'Pending Human Review'}
              </span>
              <span className="text-slate-500 dark:text-slate-400 font-mono-tabular">
                Updated {formatShortDate(latestApp.updatedAt)}
              </span>
            </div>
            <div className="text-slate-700 dark:text-slate-300">
              {latestApp.leadershipTitle} · {TIER_LABELS[latestApp.tier]} · {latestApp.areaOfResponsibility},{' '}
              {latestApp.country}
            </div>
            {latestApp.reviewNote && (
              <div className="text-slate-600 dark:text-slate-400 pt-1">
                Reviewer note: <span className="font-medium text-slate-900 dark:text-white">{latestApp.reviewNote}</span>
              </div>
            )}
          </div>
        )}

        {showLeaderForm && (
          <form onSubmit={handleSubmitLeaderApp} className="space-y-4 pt-2 border-t border-slate-200 dark:border-[#1e3358]">
            {user.leaderStatus === 'verified' && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200">
                Note: Changing your verified leadership title, country, or geographical area requires human admin re-verification and pauses verified privileges until reviewed.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Leadership title *</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={leadershipTitle}
                  onChange={(e) => setLeadershipTitle(e.target.value)}
                  placeholder="e.g., Assembly Member, Traditional Chief, Municipal Engineer"
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Responsibility level *</label>
                <select
                  value={isUpdatingOpenApp && latestApp ? latestApp.tier : tier}
                  disabled={isUpdatingOpenApp}
                  onChange={(e) => setTier(e.target.value as EscalationTier)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                >
                  {ESCALATION_TIERS.map((t) => (
                    <option key={t} value={t}>
                      {TIER_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Country *</label>
                <input
                  type="text"
                  required
                  disabled={isUpdatingOpenApp}
                  maxLength={LIMITS.MAX_COUNTRY_LEN}
                  value={isUpdatingOpenApp && latestApp ? latestApp.country : leaderCountry}
                  onChange={(e) => setLeaderCountry(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                />
                {isUpdatingOpenApp && (
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Country and responsibility level cannot be changed after initial submission.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Exact geographical area of responsibility *
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.MAX_AREA_LEN}
                  value={leaderArea}
                  onChange={(e) => setLeaderArea(e.target.value)}
                  placeholder="e.g., Cape Coast, Ikeja, Central Region"
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Institution or organisation (where applicable)
              </label>
              <input
                type="text"
                maxLength={120}
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="e.g., Cape Coast Metropolitan Assembly, Traditional Council"
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Supporting evidence details *</label>
              <textarea
                rows={3}
                required
                minLength={10}
                maxLength={1000}
                value={evidenceSummary}
                onChange={(e) => setEvidenceSummary(e.target.value)}
                placeholder="Reference your appointment letter, institutional ID, public announcement link, or authorised representative confirmation. You may cover unnecessary sensitive details on uploaded documents."
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Upload supporting documents (optional, up to {LIMITS.MAX_EVIDENCE_FILES})
                </span>
                <span className="text-slate-500 dark:text-slate-400 font-mono-tabular">
                  {evidenceFileUrls.length}/{LIMITS.MAX_EVIDENCE_FILES}
                </span>
              </div>

              {evidenceFileUrls.length > 0 && (
                <div className="space-y-1.5">
                  {evidenceFileUrls.map((url, idx) => (
                    <div
                      key={`${url}-${idx}`}
                      className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#11203d] border border-slate-200 dark:border-[#1e3358] text-xs"
                    >
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-700 dark:text-sky-400 hover:underline truncate"
                      >
                        Supporting Document {idx + 1}
                      </a>
                      <button
                        type="button"
                        onClick={() => setEvidenceFileUrls((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 ml-2"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {evidenceFileUrls.length < LIMITS.MAX_EVIDENCE_FILES && (
                <label className="flex items-center justify-center gap-2 py-2.5 px-4 border border-dashed border-slate-300 dark:border-[#2a436e] rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#11203d] cursor-pointer">
                  <FileUp className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  <span>{uploadingEvidence ? 'Uploading document...' : 'Attach appointment letter, ID, or PDF'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    multiple
                    disabled={uploadingEvidence}
                    onChange={handleEvidenceUpload}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                <span>Reviewed solely by human verification administrators.</span>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowLeaderForm(false)}
                  className="min-h-[40px] px-3 py-2 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingLeader || uploadingEvidence}
                  className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-medium text-white dark:text-slate-950 bg-[#0f295c] dark:bg-sky-400 rounded-lg hover:bg-[#173b82] dark:hover:bg-sky-300 disabled:opacity-50"
                >
                  {submittingLeader ? 'Submitting...' : 'Submit for Human Verification'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Safe Account Deletion */}
      <div className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Delete Account</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Removes your personal profile and private telephone number. Public community issue reports stay archived anonymously.
          </p>
        </div>
        {!confirmDelete ? (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="min-h-[40px] px-4 py-2 text-xs font-medium text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900/80 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/50 whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            Delete Account
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="min-h-[40px] px-3 py-2 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleDeleteAccount}
              className="min-h-[40px] px-4 py-2 text-xs font-medium text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-50"
            >
              {deleting ? 'Deleting...' : 'Confirm Permanent Deletion'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
