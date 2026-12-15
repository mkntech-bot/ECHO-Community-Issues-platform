import {useEffect, useState, type ChangeEvent, type FormEvent} from 'react';
import {ImageOff, ImagePlus, Loader2, MapPin, Sparkles, Trash2, X} from 'lucide-react';
import {
  CATEGORY_HELPERS,
  type CommunityIssue,
  ISSUE_CATEGORIES,
  type IssueCategory,
  LIMITS,
  type UserProfile,
} from '../lib/echoTypes';
import {
  type DuplicateMatch,
  findPotentialDuplicates,
  formatShortDate,
  reverseGeocodePoint,
  uploadFileToServer,
} from '../lib/echoLogic';
import {createCommunityIssue} from '../lib/echoService';
import {analyzeIssueDraftWithAi, type DraftAnalysisResponse} from '../lib/echoAgentClient';
import {formatAuthOrFirestoreError} from '../lib/firebase';
import {INTERNATIONAL_LOCATIONS} from '../lib/locations';
import {SearchableCommunitySelect} from './SearchableCommunitySelect';
import {SearchableCountrySelect} from './SearchableCountrySelect';

interface ReportIssueModalProps {
  open: boolean;
  currentUser: UserProfile | null;
  telephone: string;
  existingIssues: CommunityIssue[];
  pickedCoords: {lat: number; lng: number} | null;
  onStartMapPick: () => void;
  onClose: () => void;
  onOpenExistingIssue: (issue: CommunityIssue) => void;
  onCreated: () => void;
}

export function ReportIssueModal({
  open,
  currentUser,
  telephone,
  existingIssues,
  pickedCoords,
  onStartMapPick,
  onClose,
  onOpenExistingIssue,
  onCreated,
}: ReportIssueModalProps) {
  const [step, setStep] = useState<'form' | 'duplicates'>('form');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<IssueCategory>('Roads & Bridges');
  const [country, setCountry] = useState(currentUser?.country || 'Ghana');
  const [region, setRegion] = useState(currentUser?.region || 'Central Region');
  const [district, setDistrict] = useState(currentUser?.district || 'Cape Coast Metropolitan');
  const [community, setCommunity] = useState(currentUser?.preferredCommunity || 'Cape Coast');
  const [addressNote, setAddressNote] = useState('');
  const [digitalAddress, setDigitalAddress] = useState('');
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [failedPhotos, setFailedPhotos] = useState<Record<string, boolean>>({});
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateMatch[]>([]);
  const [aiAnalysis, setAiAnalysis] = useState<DraftAnalysisResponse | null>(null);
  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Sync readable location fields when user picks exact spot on the map
  useEffect(() => {
    if (!pickedCoords) return;
    let cancelled = false;
    reverseGeocodePoint(pickedCoords.lat, pickedCoords.lng).then((res) => {
      if (cancelled || !res.found) return;
      if (res.country) setCountry(res.country);
      if (res.region) setRegion(res.region);
      if (res.district) setDistrict(res.district);
      if (res.community) setCommunity(res.community);
      if (res.road && !addressNote) setAddressNote(res.road);
    });
    return () => {
      cancelled = true;
    };
  }, [pickedCoords?.lat, pickedCoords?.lng]);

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

  if (!open || !currentUser) return null;

  const selectedCountry = INTERNATIONAL_LOCATIONS.find(
    (c) => c.name.toLowerCase() === country.trim().toLowerCase(),
  );
  const selectedRegion = selectedCountry?.regions.find(
    (r) => r.name.toLowerCase() === region.trim().toLowerCase(),
  );

  const handleCountryChange = (nextCountry: string) => {
    setCountry(nextCountry);
    const entry = INTERNATIONAL_LOCATIONS.find(
      (c) => c.name.toLowerCase() === nextCountry.trim().toLowerCase(),
    );
    if (entry && entry.regions[0]) {
      const r = entry.regions[0];
      const d = r.districts[0];
      const cm = d?.communities[0];
      setRegion(r.name);
      setDistrict(d?.name || '');
      setCommunity(cm?.name || '');
    } else {
      setRegion('');
      setDistrict('');
      setCommunity('');
    }
  };

  const handleRegionChange = (nextRegion: string) => {
    setRegion(nextRegion);
    const r = selectedCountry?.regions.find((item) => item.name === nextRegion);
    const d = r?.districts[0];
    const cm = d?.communities[0];
    setDistrict(d?.name || '');
    setCommunity(cm?.name || '');
  };

  const handleDistrictChange = (nextDistrict: string) => {
    setDistrict(nextDistrict);
    const d = selectedRegion?.districts.find((item) => item.name === nextDistrict);
    setCommunity(d?.communities[0]?.name || '');
  };

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setError(null);

    const remaining = LIMITS.MAX_PHOTOS - photoUrls.length;
    if (remaining <= 0) {
      setError(`Maximum ${LIMITS.MAX_PHOTOS} photographs allowed.`);
      return;
    }

    setUploadingPhoto(true);
    try {
      const uploaded: string[] = [];
      for (const file of files.slice(0, remaining)) {
        const url = await uploadFileToServer(file);
        uploaded.push(url);
      }
      setPhotoUrls((prev) => [...prev, ...uploaded].slice(0, LIMITS.MAX_PHOTOS));
    } catch (err) {
      setError(formatAuthOrFirestoreError(err, 'Photo upload failed.'));
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const removePhoto = (index: number) => {
    setPhotoUrls((prev) => prev.filter((_, i) => i !== index));
  };

  const resetAndClose = () => {
    setStep('form');
    setTitle('');
    setDescription('');
    setAddressNote('');
    setDigitalAddress('');
    setPhotoUrls([]);
    setDuplicateMatches([]);
    setAiAnalysis(null);
    setAiError(null);
    setError(null);
    onClose();
  };

  const handleAnalyzeWithAi = async () => {
    setAiError(null);
    if (title.trim().length < 3 || description.trim().length < 5) {
      setAiError('Please enter at least a short title and description before analyzing your draft.');
      return;
    }
    setAiAnalyzing(true);
    try {
      const result = await analyzeIssueDraftWithAi({
        title: title.trim(),
        description: description.trim(),
        category,
        community: community.trim(),
        district: district.trim(),
        region: region.trim(),
        country: country.trim(),
        lat: pickedCoords?.lat,
        lng: pickedCoords?.lng,
        hasPhotos: photoUrls.length > 0,
        hasAddressNote: addressNote.trim().length > 0,
      });
      setAiAnalysis(result);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to analyze report draft right now.');
    } finally {
      setAiAnalyzing(false);
    }
  };

  const submitFinalIssue = async () => {
    if (!pickedCoords) {
      setError('Please select the exact problem location on the map.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await createCommunityIssue({
        reporter: currentUser,
        telephone,
        title,
        description,
        category,
        country,
        region,
        district,
        community,
        addressNote,
        digitalAddress,
        lat: pickedCoords.lat,
        lng: pickedCoords.lng,
        photoUrls,
      });
      onCreated();
      resetAndClose();
    } catch (err) {
      setError(formatAuthOrFirestoreError(err, 'Could not submit issue.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleContinueFromForm = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!pickedCoords) {
      setError('Please tap the exact problem location on the map first.');
      return;
    }
    if (title.trim().length < LIMITS.MIN_TITLE_LEN) {
      setError('Please enter a descriptive issue title.');
      return;
    }
    if (description.trim().length < LIMITS.MIN_DESC_LEN) {
      setError('Please provide at least 10 characters describing the community problem.');
      return;
    }
    if (!country.trim() || !region.trim() || !district.trim() || !community.trim()) {
      setError('Please complete Country, Region/State, District, and Community.');
      return;
    }

    const matches = findPotentialDuplicates(
      {
        title,
        description,
        category,
        lat: pickedCoords.lat,
        lng: pickedCoords.lng,
      },
      existingIssues,
    );

    if (matches.length > 0) {
      setDuplicateMatches(matches);
      setStep('duplicates');
      return;
    }

    await submitFinalIssue();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={step === 'form' ? 'Report a Community Issue' : 'Possible Duplicate Reports Found'}
      className="fixed inset-0 z-[500] bg-slate-950/50 dark:bg-[#020617]/80 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
    >
      <div className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl max-w-xl w-full max-h-[calc(100vh-1.5rem)] supports-[height:100dvh]:max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100vh-2rem)] sm:supports-[height:100dvh]:max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden shadow-2xl">
        {/* Pinned Modal Header */}
        <div className="px-4 sm:px-6 pt-4 sm:pt-5 pb-3.5 border-b border-slate-200 dark:border-[#1e3358] flex items-start justify-between gap-3 shrink-0">
          <div className="space-y-1 min-w-0">
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-white">
              {step === 'form' ? 'Report a Community Issue' : 'Possible Duplicate Reports Found'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              {step === 'form'
                ? 'Report public-space problems only. Personal or household repairs are not covered by ECHO.'
                : 'Unresolved issues nearby share similarities with your report. Please decide how to proceed.'}
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close report dialog"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-[#11203d] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {step === 'form' ? (
          <form onSubmit={handleContinueFromForm} className="flex-1 min-h-0 flex flex-col">
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 space-y-4">
              {error && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
                  {error}
                </div>
              )}

              {/* Step 1: Map Location */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#11203d]/70 border border-slate-200 dark:border-[#1e3358] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-900 dark:text-white flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                    <span>
                      {pickedCoords
                        ? `Location pinned (${community}, ${country})`
                        : 'No map location pinned yet'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {pickedCoords
                      ? 'You can refine the pin position on the map anytime before submitting.'
                      : 'Tap the exact location on the map (current GPS is not forced).'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onStartMapPick}
                  className="min-h-[40px] px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#0b162c] border border-slate-300 dark:border-[#2a436e] rounded-lg hover:bg-slate-100 dark:hover:bg-[#16294d] text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 self-start sm:self-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
                >
                  {pickedCoords ? 'Change Pin' : 'Pick on Map'}
                </button>
              </div>

              {/* Category */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Issue category *</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as IssueCategory)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                >
                  {ISSUE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{CATEGORY_HELPERS[category]}</p>
              </div>

              {/* Title */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Issue title *</label>
                <input
                  type="text"
                  required
                  minLength={LIMITS.MIN_TITLE_LEN}
                  maxLength={LIMITS.MAX_TITLE_LEN}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Broken storm drain flooding main junction"
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Description *</label>
                <textarea
                  rows={3}
                  required
                  minLength={LIMITS.MIN_DESC_LEN}
                  maxLength={LIMITS.MAX_DESC_LEN}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the community problem and how it affects residents..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                />
              </div>

              {/* Optional ECHO AI Draft Helper */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#11203d]/60 border border-slate-200 dark:border-[#1e3358] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                      ECHO AI Draft Check
                    </span>{' '}
                    <span className="text-slate-500 dark:text-slate-400">
                      (optional category, detail &amp; duplicate suggestions)
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={aiAnalyzing}
                    onClick={() => void handleAnalyzeWithAi()}
                    className="min-h-[34px] px-3 py-1 rounded-lg border border-blue-600/30 dark:border-sky-400/40 bg-white dark:bg-[#0b162c] text-xs font-medium text-blue-700 dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-[#172a50] inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {aiAnalyzing ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Analyzing...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Analyze Draft with ECHO AI</span>
                      </>
                    )}
                  </button>
                </div>

                {aiError && (
                  <div className="text-xs text-red-700 dark:text-red-300">{aiError}</div>
                )}

                {aiAnalysis && (
                  <div className="pt-2 border-t border-slate-200 dark:border-[#1e3358] space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">Suggested category: </span>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {aiAnalysis.suggestedCategory}
                        </span>
                      </div>
                      {category !== aiAnalysis.suggestedCategory && (
                        <button
                          type="button"
                          onClick={() => setCategory(aiAnalysis.suggestedCategory)}
                          className="px-2.5 py-1 rounded-md bg-[#0f295c] dark:bg-sky-400 text-white dark:text-slate-950 text-[11px] font-medium hover:bg-[#173b82] dark:hover:bg-sky-300"
                        >
                          Apply Category
                        </button>
                      )}
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">
                      {aiAnalysis.categoryConfidenceNote}
                    </p>

                    {aiAnalysis.conciseSummary && (
                      <div className="p-2 rounded-lg bg-white dark:bg-[#081124] border border-slate-200 dark:border-[#1e3358]">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          Concise summary:{' '}
                        </span>
                        <span className="text-slate-600 dark:text-slate-300">
                          {aiAnalysis.conciseSummary}
                        </span>
                      </div>
                    )}

                    {aiAnalysis.missingInformation.length > 0 && (
                      <div>
                        <div className="font-medium text-slate-800 dark:text-slate-200 mb-1">
                          Helpful details you could add:
                        </div>
                        <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-300">
                          {aiAnalysis.missingInformation.map((tip, idx) => (
                            <li key={idx}>{tip}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {aiAnalysis.similarUnresolvedReports.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          Potentially similar unresolved reports ({aiAnalysis.similarUnresolvedReports.length}):
                        </div>
                        {aiAnalysis.similarUnresolvedReports.map((sim) => {
                          const existingObj = existingIssues.find((item) => item.id === sim.id);
                          return (
                            <div
                              key={sim.id}
                              className="p-2 rounded-lg bg-white dark:bg-[#081124] border border-slate-200 dark:border-[#1e3358] flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-medium text-slate-900 dark:text-white truncate">
                                  {sim.title}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {sim.reasons.join(' · ')} · {sim.confirmationCount} confirmations
                                </div>
                              </div>
                              {existingObj && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    resetAndClose();
                                    onOpenExistingIssue(existingObj);
                                  }}
                                  className="px-2 py-1 rounded border border-slate-300 dark:border-[#2a436e] text-[11px] font-medium text-blue-700 dark:text-sky-400 hover:bg-slate-50 dark:hover:bg-[#11203d] shrink-0"
                                >
                                  Open
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {aiAnalysis.guidanceNote}
                    </div>
                  </div>
                )}
              </div>

              {/* Readable location details (supplementary to map pin) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="report-country"
                    className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Country *
                  </label>
                  <SearchableCountrySelect
                    id="report-country"
                    value={country}
                    onSelect={handleCountryChange}
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Region / State *</label>
                  {selectedCountry && selectedCountry.regions.length > 0 ? (
                    <select
                      value={region}
                      onChange={(e) => handleRegionChange(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                    >
                      {region &&
                        !selectedCountry.regions.some(
                          (r) => r.name.toLowerCase() === region.trim().toLowerCase(),
                        ) && (
                          <option value={region}>{region}</option>
                        )}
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
                      maxLength={LIMITS.MAX_REGION_LEN}
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      placeholder="e.g., State / Region / Province"
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">District / Municipality *</label>
                  {selectedRegion && selectedRegion.districts.length > 0 ? (
                    <select
                      value={district}
                      onChange={(e) => handleDistrictChange(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                    >
                      {district &&
                        !selectedRegion.districts.some(
                          (d) => d.name.toLowerCase() === district.trim().toLowerCase(),
                        ) && (
                          <option value={district}>{district}</option>
                        )}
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
                      maxLength={LIMITS.MAX_AREA_LEN}
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      placeholder="e.g., District / City / Municipality"
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                    />
                  )}
                </div>
                <div>
                  <label
                    htmlFor="report-community"
                    className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Community *
                  </label>
                  <SearchableCommunitySelect
                    id="report-community"
                    country={country}
                    region={region}
                    district={district}
                    value={community}
                    onSelect={(sel) => {
                      setCommunity(sel.community);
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
                    }}
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Street / landmark note (optional)</label>
                  <input
                    type="text"
                    maxLength={200}
                    value={addressNote}
                    onChange={(e) => setAddressNote(e.target.value)}
                    placeholder="Near central lorry station"
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Digital address (optional, e.g. GhanaPostGPS)</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={digitalAddress}
                    onChange={(e) => setDigitalAddress(e.target.value)}
                    placeholder="CC-004-1234"
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                  />
                </div>
              </div>

              {/* Optional Photographs (0 to 4) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Photographs (optional, 0–{LIMITS.MAX_PHOTOS})
                  </label>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                    {photoUrls.length}/{LIMITS.MAX_PHOTOS}
                  </span>
                </div>

                {photoUrls.length > 0 && (
                  <div className="grid grid-cols-4 gap-2">
                    {photoUrls.map((url, idx) => (
                      <div key={`${url}-${idx}`} className="relative aspect-square rounded-lg border border-slate-200 dark:border-[#1e3358] overflow-hidden bg-slate-100 dark:bg-[#11203d]">
                        {failedPhotos[url] ? (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-1 p-2 text-center">
                            <ImageOff className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                              Unavailable
                            </span>
                          </div>
                        ) : (
                          <img
                            src={url}
                            alt={`Upload preview ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            onError={() => setFailedPhotos((prev) => ({...prev, [url]: true}))}
                            className="w-full h-full object-cover"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => removePhoto(idx)}
                          aria-label={`Remove photograph ${idx + 1}`}
                          className="absolute top-1 right-1 p-1 bg-slate-900/80 text-white rounded-md hover:bg-slate-900"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {photoUrls.length < LIMITS.MAX_PHOTOS && (
                  <label className="flex items-center justify-center gap-2 py-2.5 px-4 border border-dashed border-slate-300 dark:border-[#2a436e] rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#11203d] cursor-pointer">
                    <ImagePlus className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    <span>{uploadingPhoto ? 'Uploading photograph...' : 'Add photographs (JPEG, PNG, WebP)'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      disabled={uploadingPhoto}
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
            </div>

            {/* Pinned Modal Footer */}
            <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 dark:border-[#1e3358] bg-white dark:bg-[#0b162c] flex items-center justify-end gap-3 shrink-0">
              <button
                type="button"
                onClick={resetAndClose}
                className="min-h-[44px] px-4 py-2 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || uploadingPhoto}
                className="min-h-[44px] px-5 py-2 text-sm font-medium text-white dark:text-slate-950 bg-[#0f295c] dark:bg-sky-400 rounded-lg hover:bg-[#173b82] dark:hover:bg-sky-300 disabled:opacity-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
              >
                {submitting ? 'Submitting...' : 'Check & Submit Report'}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 space-y-2.5">
              {error && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
                  {error}
                </div>
              )}
              {duplicateMatches.map((match) => (
                <div
                  key={match.issue.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-[#1e3358] bg-slate-50 dark:bg-[#11203d]/70 space-y-2"
                >
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {match.reasons.join(' · ')} · {match.issue.confirmationCount} confirmations · Reported{' '}
                    {formatShortDate(match.issue.createdAt)}
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">{match.issue.title}</div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{match.issue.description}</p>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        const target = match.issue;
                        resetAndClose();
                        onOpenExistingIssue(target);
                      }}
                      className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-white dark:text-slate-950 bg-[#0f295c] dark:bg-sky-400 rounded-lg hover:bg-[#173b82] dark:hover:bg-sky-300"
                    >
                      Option A: This is the same issue (Open &amp; Confirm)
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 dark:border-[#1e3358] bg-white dark:bg-[#0b162c] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setStep('form')}
                className="min-h-[44px] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              >
                Back to edit
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={submitFinalIssue}
                className="min-h-[44px] px-4 py-2 text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#11203d] hover:bg-slate-50 dark:hover:bg-[#172a50] rounded-lg disabled:opacity-50"
              >
                {submitting ? 'Submitting...' : 'Option B: This is a different issue — Submit New'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
