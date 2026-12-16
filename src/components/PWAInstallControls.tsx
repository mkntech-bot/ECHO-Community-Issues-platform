import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {Check, Copy, Download, ExternalLink, MoreVertical, Share, Smartphone, WifiOff, X} from 'lucide-react';
import {useOnlineStatus, usePWAInstall} from '../lib/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'drawer' | 'compact';
  onAction?: () => void;
}

export function PWAInstallButton({variant = 'header', onAction}: PWAInstallButtonProps) {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowGuide(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showGuide]);

  if (isInstalled) {
    return null;
  }

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const handleInstallClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        onAction?.();
      }
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    if (!appUrl) return;
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const guideModal =
    showGuide && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="echo-pwa-install-title"
            className="fixed inset-0 z-[750] bg-slate-950/65 dark:bg-[#020617]/80 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setShowGuide(false);
              }
            }}
          >
            <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <h3
                    id="echo-pwa-install-title"
                    className="text-base font-semibold text-slate-900 dark:text-white"
                  >
                    Install ECHO Mobile App
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Install ECHO directly onto your phone or desktop home screen—no app store needed.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install instructions"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#11203d] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isInIframe && (
                <div className="rounded-xl border border-blue-200 dark:border-[#1e3358] bg-blue-50/70 dark:bg-[#11203d] p-3 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  You are viewing ECHO inside an embedded preview. Copy the app link below and open it directly in{' '}
                  <strong className="font-semibold text-slate-900 dark:text-white">Chrome</strong> (Android/Desktop) or{' '}
                  <strong className="font-semibold text-slate-900 dark:text-white">Safari</strong> (iPhone/iPad) to install.
                </div>
              )}

              {appUrl && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-[#1e3358] bg-slate-50 dark:bg-[#060d1f] p-2">
                    <a
                      href={appUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 min-w-0 truncate px-2 text-xs font-mono text-blue-700 dark:text-sky-400 hover:underline"
                    >
                      {appUrl}
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopyUrl()}
                      className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-[#2a436e] bg-white dark:bg-[#11203d] text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 hover:bg-slate-100 dark:hover:bg-[#172a50] transition-colors cursor-pointer"
                    >
                      {copiedUrl ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Link</span>
                        </>
                      )}
                    </button>
                  </div>
                  {isInIframe && (
                    <a
                      href={appUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[40px] px-4 rounded-xl border border-blue-200 dark:border-sky-500/40 bg-blue-50/70 dark:bg-[#11203d] text-blue-700 dark:text-sky-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-blue-100/80 dark:hover:bg-[#172a50] transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span>Open App Link in New Tab</span>
                    </a>
                  )}
                </div>
              )}

              <div className="space-y-3 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                {!isIOS && (
                  <div className="space-y-1.5 border-t border-slate-100 dark:border-[#1e3358] pt-3">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      Android (Chrome) &amp; Desktop
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Open the app link in Chrome, then tap <strong className="font-semibold">Install App</strong> or open the{' '}
                      <span className="inline-flex items-center font-semibold">
                        <MoreVertical className="w-3.5 h-3.5 inline" />
                      </span>{' '}
                      browser menu and select <strong className="font-semibold">Add to Home screen / Install app</strong>.
                    </p>
                  </div>
                )}

                <div className="space-y-1.5 border-t border-slate-100 dark:border-[#1e3358] pt-3">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    iPhone &amp; iPad (Safari)
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Open the app link in Safari, tap the{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-white">
                      <Share className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                      Share
                    </span>{' '}
                    button, then choose <strong className="font-semibold">Add to Home Screen</strong>.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowGuide(false);
                  onAction?.();
                }}
                className="w-full min-h-[42px] rounded-xl bg-[#0f295c] dark:bg-sky-400 text-white dark:text-slate-950 text-sm font-semibold hover:bg-[#173b82] dark:hover:bg-sky-300 transition-colors cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      {variant === 'drawer' ? (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-semibold text-blue-700 dark:text-sky-400 bg-blue-50/75 dark:bg-[#11203d] hover:bg-blue-100/80 dark:hover:bg-[#172a50] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
        >
          {isInstallable ? (
            <Download className="w-4 h-4 shrink-0" />
          ) : (
            <Smartphone className="w-4 h-4 shrink-0" />
          )}
          <span>Install Mobile App</span>
        </button>
      ) : variant === 'compact' ? (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          className="min-h-[40px] px-4 py-2 text-xs font-semibold text-blue-700 dark:text-sky-300 border border-blue-200 dark:border-sky-500/40 bg-blue-50/75 dark:bg-[#11203d] rounded-lg hover:bg-blue-100/80 dark:hover:bg-[#172a50] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
        >
          {isInstallable ? (
            <Download className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>Install Mobile App</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          className="echo-install-btn group hidden sm:inline-flex relative overflow-hidden h-9 sm:h-10 px-3.5 rounded-lg border border-blue-300/85 dark:border-sky-400/45 bg-gradient-to-r from-sky-50 via-blue-50 to-indigo-50 dark:from-[#0e2347] dark:via-[#122e5d] dark:to-[#0c335c] text-xs sm:text-sm font-semibold text-[#0f295c] dark:text-sky-200 shadow-[0_2px_10px_-2px_rgba(29,78,216,0.16)] dark:shadow-[0_2px_14px_-2px_rgba(56,189,248,0.22)] items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
        >
          <span
            aria-hidden="true"
            className="echo-install-sheen pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-transparent via-white/75 dark:via-sky-300/30 to-transparent"
          />
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className="relative z-10 w-4 h-4 shrink-0 text-blue-600 dark:text-sky-400 transition-transform duration-200 group-hover:scale-110"
            aria-hidden="true"
          >
            <rect
              x="6"
              y="3"
              width="12"
              height="18"
              rx="2.5"
              stroke="currentColor"
              strokeWidth="1.8"
            />
            <line
              x1="10"
              y1="18"
              x2="14"
              y2="18"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
            <g className="echo-install-arrow">
              <path
                d="M12 7.5V13.5M12 13.5L9.75 11.25M12 13.5L14.25 11.25"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
            <path
              d="M19.5 4.5C20.6 5.5 21.1 6.8 21 8.2"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              className="echo-install-signal"
            />
          </svg>
          <span className="relative z-10">Install App</span>
        </button>
      )}

      {guideModal}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-3 sm:left-4 z-[640] inline-flex items-center gap-2 rounded-xl bg-amber-600 dark:bg-amber-500 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Showing cached app data</span>
    </div>
  );
}
