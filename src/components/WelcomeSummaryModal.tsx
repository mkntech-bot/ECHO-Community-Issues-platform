import {EchoWordmark} from './EchoWordmark';

interface WelcomeSummaryModalProps {
  open: boolean;
  onConfirm: () => void;
}

export function WelcomeSummaryModal({open, onConfirm}: WelcomeSummaryModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-summary-title"
      className="fixed inset-0 z-[550] bg-slate-950/55 dark:bg-[#020617]/80 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl max-w-md w-full max-h-[calc(100vh-2rem)] supports-[height:100dvh]:max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-slate-200 dark:border-[#1e3358] shrink-0">
          <div className="inline-flex items-center gap-0.5 text-[19px] leading-none font-bold tracking-[0.06em] text-slate-900 dark:text-white font-['Outfit',var(--font-display)]">
            <EchoWordmark gradientId="echo-e-swoop-welcome" />
          </div>
          <h2
            id="welcome-summary-title"
            className="mt-2.5 font-display text-lg sm:text-xl font-semibold text-slate-900 dark:text-white"
          >
            Welcome to ECHO
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            ECHO is a public civic issue platform that connects neighbors and verified local leaders to map, confirm, and resolve neighborhood problems transparently.
          </p>
        </div>

        <div className="px-5 sm:px-6 py-4 overflow-y-auto space-y-4">
          <div className="divide-y divide-slate-200 dark:divide-[#1e3358] border-y border-slate-200 dark:border-[#1e3358]">
            <div className="py-2.5">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Map &amp; Confirm Issues
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Pin road, water, power, sanitation, or safety issues on the live map and confirm reports from people nearby.
              </p>
            </div>
            <div className="py-2.5">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Verified Local Leaders
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Reports reach verified community, district, regional, and national leaders who post official status updates.
              </p>
            </div>
            <div className="py-2.5">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Open Public History
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Follow progress from initial report to verified completion with public timelines and photos.
              </p>
            </div>
          </div>

          <p className="rounded-lg border border-blue-200 dark:border-sky-500/30 bg-blue-50/75 dark:bg-[#11203d] px-3.5 py-2.5 text-sm font-semibold text-slate-900 dark:text-white">
            Sign in and report an issue in your community now.
          </p>
        </div>

        <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 dark:border-[#1e3358] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onConfirm}
            autoFocus
            className="w-full sm:w-auto min-h-[44px] px-7 py-2.5 rounded-lg bg-[#0f295c] dark:bg-sky-400 text-white dark:text-slate-950 text-sm font-semibold hover:bg-[#173b82] dark:hover:bg-sky-300 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0b162c]"
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
}
