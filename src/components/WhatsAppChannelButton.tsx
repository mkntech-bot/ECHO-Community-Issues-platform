import {ArrowUpRight} from 'lucide-react';

export const ECHO_WHATSAPP_CHANNEL_URL =
  'https://whatsapp.com/channel/0029VbEZunGADTODg6KOnX3G';

function WhatsAppGlyph({className = 'w-5 h-5'}: {className?: string}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12.03 2C6.51 2 2.02 6.48 2.02 12c0 1.77.46 3.49 1.34 5.01L2 22l5.12-1.34A9.96 9.96 0 0 0 12.03 22C17.55 22 22 17.52 22 12S17.55 2 12.03 2Zm0 18.2a8.18 8.18 0 0 1-4.18-1.15l-.3-.18-3.04.8.81-2.96-.19-.31A8.16 8.16 0 0 1 3.84 12c0-4.51 3.67-8.18 8.19-8.18 4.51 0 8.17 3.67 8.17 8.18 0 4.52-3.66 8.2-8.17 8.2Zm4.49-6.13c-.25-.12-1.46-.72-1.69-.8-.22-.08-.39-.12-.55.12-.17.25-.64.8-.78.96-.14.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.38-1.72-.15-.25-.02-.38.11-.5.11-.11.25-.29.37-.44.12-.14.17-.25.25-.41.08-.17.04-.31-.02-.44-.06-.12-.55-1.33-.76-1.82-.2-.48-.4-.41-.55-.42h-.47c-.17 0-.44.06-.66.31-.23.25-.87.85-.87 2.07s.89 2.4 1.01 2.57c.13.16 1.75 2.67 4.24 3.74.59.26 1.05.41 1.41.52.6.19 1.14.16 1.57.1.48-.07 1.46-.6 1.67-1.17.2-.58.2-1.07.14-1.17-.06-.11-.23-.17-.47-.3Z" />
    </svg>
  );
}

interface WhatsAppChannelButtonProps {
  variant?: 'header' | 'drawer';
  onClick?: () => void;
}

export function WhatsAppChannelButton({
  variant = 'header',
  onClick,
}: WhatsAppChannelButtonProps) {
  if (variant === 'drawer') {
    return (
      <a
        href={ECHO_WHATSAPP_CHANNEL_URL}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onClick}
        aria-label="Join ECHO WhatsApp Channel (opens in a new tab)"
        className="group w-full min-h-[46px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 border border-emerald-500/30 dark:border-[#25D366]/30 bg-emerald-50/80 dark:bg-[#0d2622]/70 text-emerald-800 dark:text-[#4ade80] hover:bg-gradient-to-r hover:from-[#25D366] hover:to-[#128C7E] hover:text-white dark:hover:text-slate-950 hover:border-transparent transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25D366]"
      >
        <span className="flex items-center gap-3 min-w-0">
          <WhatsAppGlyph className="w-5 h-5 shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6 motion-reduce:transform-none" />
          <span className="text-sm font-semibold truncate">Join WhatsApp Channel</span>
        </span>
        <ArrowUpRight className="w-4 h-4 shrink-0 opacity-75 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transform-none" />
      </a>
    );
  }

  return (
    <a
      href={ECHO_WHATSAPP_CHANNEL_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Join ECHO WhatsApp Channel"
      title="Join ECHO WhatsApp Channel"
      className="group relative h-9 w-9 sm:h-10 sm:w-10 xl:w-auto xl:px-3.5 rounded-full border border-emerald-500/35 dark:border-[#25D366]/35 bg-gradient-to-b from-emerald-50/95 to-emerald-100/75 dark:from-[#12382f]/80 dark:to-[#0a211c]/88 backdrop-blur-md text-emerald-700 dark:text-[#4ade80] shadow-[0_5px_14px_-6px_rgba(16,185,129,0.28),inset_0_1px_1px_rgba(255,255,255,0.8)] dark:shadow-[0_6px_18px_-8px_rgba(37,211,102,0.25),inset_0_1px_1px_rgba(187,247,208,0.22)] hover:bg-gradient-to-br hover:from-[#25D366] hover:to-[#128C7E] hover:text-white dark:hover:text-slate-950 hover:border-[#128C7E] dark:hover:border-[#25D366] hover:shadow-md hover:shadow-emerald-500/25 dark:hover:shadow-[#25D366]/25 inline-flex items-center justify-center gap-2 shrink-0 whitespace-nowrap transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-0.5 active:scale-95 motion-reduce:transition-none motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25D366] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0b162c]"
    >
      <WhatsAppGlyph className="w-[18px] h-[18px] sm:w-[19px] sm:h-[19px] shrink-0 transition-transform duration-200 ease-out group-hover:scale-110 group-hover:-rotate-6 motion-reduce:transform-none" />
      <span className="hidden xl:inline text-xs font-semibold tracking-tight">
        WhatsApp Channel
      </span>
      <span
        role="tooltip"
        className="hidden md:block xl:hidden pointer-events-none absolute top-full right-0 mt-2 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-[#081124] border border-slate-800 dark:border-[#1e3358] text-white text-[11px] font-medium whitespace-nowrap shadow-lg opacity-0 -translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 group-focus-visible:opacity-100 group-focus-visible:translate-y-0 transition-all duration-150 motion-reduce:transition-none z-[520]"
      >
        Join ECHO WhatsApp Channel
      </span>
    </a>
  );
}
