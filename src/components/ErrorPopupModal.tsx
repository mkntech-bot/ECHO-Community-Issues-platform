import {useEffect} from 'react';
import {createPortal} from 'react-dom';
import {AlertCircle, X} from 'lucide-react';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';

interface ErrorPopupModalProps {
  message: string | null;
  title?: string;
  onClose: () => void;
}

export function ErrorPopupModal({
  message,
  title = 'Unable to Complete Action',
  onClose,
}: ErrorPopupModalProps) {
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!message) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [message, onClose]);

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <AnimatePresence>
      {message && (
        <motion.div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="echo-error-popup-title"
          aria-describedby="echo-error-popup-desc"
          initial={{opacity: 0}}
          animate={{opacity: 1}}
          exit={{opacity: 0}}
          transition={{duration: prefersReducedMotion ? 0 : 0.18}}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onClose();
            }
          }}
          className="fixed inset-0 z-[760] bg-slate-950/55 dark:bg-[#020617]/75 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <motion.div
            initial={prefersReducedMotion ? {opacity: 1} : {opacity: 0, y: 10, scale: 0.95}}
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={prefersReducedMotion ? {opacity: 0} : {opacity: 0, y: 8, scale: 0.96}}
            transition={{
              duration: prefersReducedMotion ? 0 : 0.22,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200/80 dark:border-red-900/70 flex items-center justify-center shrink-0">
                  <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400" />
                </div>
                <div className="space-y-1 min-w-0 pt-0.5">
                  <h3
                    id="echo-error-popup-title"
                    className="text-base font-semibold text-slate-900 dark:text-white leading-snug"
                  >
                    {title}
                  </h3>
                  <p
                    id="echo-error-popup-desc"
                    className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed break-words"
                  >
                    {message}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close popup"
                className="min-h-[36px] min-w-[36px] -mr-1 -mt-1 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#11203d] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto min-h-[40px] px-5 py-2 rounded-xl bg-[#0f295c] dark:bg-sky-400 text-white dark:text-slate-950 text-xs sm:text-sm font-semibold hover:bg-[#173b82] dark:hover:bg-sky-300 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
              >
                Got It
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
