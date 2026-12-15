import {useEffect, useRef} from 'react';
import {EchoWordmark} from './EchoWordmark';

interface WelcomeSummaryModalProps {
  open: boolean;
  onConfirm: () => void;
}

export function WelcomeSummaryModal({open, onConfirm}: WelcomeSummaryModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const confirmRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const dialog = dialogRef.current;
    const getFocusableElements = () =>
      dialog?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );

    confirmRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onConfirm();
        return;
      }

      if (event.key !== 'Tab') return;

      const focusable = getFocusableElements();
      if (!focusable?.length) {
        event.preventDefault();
        dialog?.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && (document.activeElement === first || !dialog?.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog?.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocusRef.current?.isConnected) previousFocusRef.current.focus();
    };
  }, [open, onConfirm]);

  if (!open) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-summary-title"
      aria-describedby="welcome-summary-description"
      tabIndex={-1}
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
          <p id="welcome-summary-description" className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            ECHO is a public civic issue platform where people can report community problems, confirm nearby reports, and follow their progress.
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
                Verified local leaders can review reports within their areas of responsibility and share status updates.
              </p>
            </div>
            <div className="py-2.5">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Open Public History
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Follow available updates and evidence as an issue moves from report to resolution.
              </p>
            </div>
            <div className="py-2.5">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                In-app Notifications
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Check your notification center for updates and activity related to your reports and the issues you follow.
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
            ref={confirmRef}
            className="w-full sm:w-auto min-h-[44px] px-7 py-2.5 rounded-lg bg-[#0f295c] dark:bg-sky-400 text-white dark:text-slate-950 text-sm font-semibold hover:bg-[#173b82] dark:hover:bg-sky-300 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0b162c]"
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
}
