import {useEffect, useRef} from 'react';
import {createPortal} from 'react-dom';
import {AnimatePresence, motion} from 'motion/react';
import {Check} from 'lucide-react';

interface StatusToastProps {
  message: string | null;
  onDismiss: () => void;
  durationMs?: number;
}

export function StatusToast({message, onDismiss, durationMs = 2600}: StatusToastProps) {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => onDismissRef.current(), durationMs);
    return () => window.clearTimeout(timer);
  }, [message, durationMs]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {message && (
        <div className="fixed bottom-5 inset-x-0 z-[740] flex justify-center px-4 pointer-events-none">
          <motion.div
            role="status"
            aria-live="polite"
            initial={{opacity: 0, y: 10, scale: 0.96}}
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={{opacity: 0, y: 8, scale: 0.96}}
            transition={{duration: 0.16, ease: 'easeOut'}}
            onClick={onDismiss}
            className="pointer-events-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/95 dark:bg-[#0f2347] text-white border border-slate-700/70 dark:border-sky-400/30 shadow-lg text-xs font-medium w-fit max-w-full cursor-pointer"
          >
            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{message}</span>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
