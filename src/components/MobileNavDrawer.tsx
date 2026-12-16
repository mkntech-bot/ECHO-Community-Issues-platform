import {useEffect} from 'react';
import {Bell, History, LogOut, MapPin, Moon, ShieldCheck, Sparkles, Sun, User, UserCheck, X} from 'lucide-react';
import {TIER_LABELS, type UserProfile, type VerifiedLeaderDirectory} from '../lib/echoTypes';
import {EchoWordmark} from './EchoWordmark';
import {UserAvatar} from './UserAvatar';
import {WhatsAppChannelButton} from './WhatsAppChannelButton';
import {PWAInstallButton} from './PWAInstallControls';

export type EchoTab = 'map' | 'history' | 'notifications' | 'account' | 'admin';

interface MobileNavDrawerProps {
  open: boolean;
  activeTab: EchoTab;
  unreadCount: number;
  userProfile: UserProfile | null;
  myLeaderDir?: VerifiedLeaderDirectory | null;
  isAdmin: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSignOut: () => void;
  onClose: () => void;
  onSelectTab: (tab: EchoTab) => void;
  onOpenAuth: () => void;
  onOpenAiAssistant?: () => void;
}

export function MobileNavDrawer({
  open,
  activeTab,
  unreadCount,
  userProfile,
  myLeaderDir,
  isAdmin,
  theme,
  onToggleTheme,
  onSignOut,
  onClose,
  onSelectTab,
  onOpenAuth,
  onOpenAiAssistant,
}: MobileNavDrawerProps) {
  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    const handleResize = () => {
      if (window.innerWidth >= 768) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [open, onClose]);

  const handleNavClick = (tab: EchoTab) => {
    if (tab === 'account' && !userProfile) {
      onClose();
      onOpenAuth();
      return;
    }
    onSelectTab(tab);
    onClose();
  };

  const navItems: Array<{
    id: EchoTab;
    label: string;
    icon: typeof MapPin;
    badge?: number;
    visible: boolean;
  }> = [
    {
      id: 'map',
      label: 'Live Map',
      icon: MapPin,
      visible: true,
    },
    {
      id: 'history',
      label: 'History',
      icon: History,
      visible: true,
    },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      badge: unreadCount > 0 ? unreadCount : undefined,
      visible: Boolean(userProfile),
    },
    {
      id: 'account',
      label: userProfile ? 'Account & Leadership' : 'Sign In',
      icon: User,
      visible: true,
    },
    {
      id: 'admin',
      label: 'Verification',
      icon: ShieldCheck,
      visible: Boolean(userProfile && isAdmin),
    },
  ];

  return (
    <div
      id="mobile-nav-drawer"
      role="dialog"
      aria-modal="true"
      aria-label="Mobile navigation"
      aria-hidden={!open}
      className={`md:hidden fixed inset-0 z-[480] ${open ? 'pointer-events-auto' : 'pointer-events-none'}`}
    >
      {/* Subtle dark backdrop overlay */}
      <div
        onClick={onClose}
        className={`fixed inset-0 bg-slate-950/50 dark:bg-[#020617]/80 backdrop-blur-[1px] transition-opacity duration-200 ease-out motion-reduce:transition-none ${
          open ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Slide-in Drawer Panel */}
      <aside
        className={`fixed top-0 bottom-0 left-0 w-72 max-w-[84vw] bg-white dark:bg-[#0b162c] border-r border-slate-200 dark:border-[#1e3358] shadow-2xl flex flex-col transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform motion-reduce:transition-none ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Drawer Header */}
        <div className="h-16 px-4 border-b border-slate-200 dark:border-[#1e3358] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            tabIndex={open ? 0 : -1}
            onClick={() => handleNavClick('map')}
            aria-label="ECHO — Live Map"
            className="group inline-flex items-center gap-0.5 text-[20px] leading-none font-bold tracking-[0.08em] text-slate-900 dark:text-white font-['Outfit',var(--font-display)] whitespace-nowrap rounded-lg py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
          >
            <EchoWordmark gradientId="echo-e-swoop-drawer" />
          </button>
          <button
            type="button"
            tabIndex={open ? 0 : -1}
            onClick={onClose}
            aria-label="Close navigation menu"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#11203d] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Optional User Identity Strip */}
        {userProfile && (
          <div className="px-4 py-3.5 border-b border-slate-100 dark:border-[#1e3358] bg-slate-50/70 dark:bg-[#081124] space-y-1.5">
            <div className="flex items-center gap-3 min-w-0">
              <UserAvatar
                size="md"
                name={userProfile.fullName}
                avatarUrl={userProfile.avatarUrl}
              />
              <div className="min-w-0 space-y-0.5">
                <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {userProfile.fullName}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {userProfile.preferredCommunity} · {userProfile.country}
                </div>
              </div>
            </div>
            {(myLeaderDir?.active || userProfile.leaderStatus === 'verified') && (
              <div className="pt-0.5 flex items-start gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                <UserCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span className="leading-snug">
                  Verified Leader ·{' '}
                  {myLeaderDir?.leadershipTitle || userProfile.leaderTitle || TIER_LABELS[myLeaderDir?.tier || 'community']}{' '}
                  ({myLeaderDir?.areaOfResponsibility || userProfile.leaderArea || userProfile.preferredCommunity})
                </span>
              </div>
            )}
          </div>
        )}

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems
            .filter((item) => item.visible)
            .map((item) => {
              const Icon = item.icon;
              const isActive =
                item.id === 'account' ? Boolean(userProfile && activeTab === 'account') : activeTab === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  tabIndex={open ? 0 : -1}
                  onClick={() => handleNavClick(item.id)}
                  className={`w-full min-h-[48px] px-3.5 py-3 rounded-xl flex items-center justify-between gap-3 text-sm font-medium transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
                    isActive
                      ? 'bg-[#0f295c] text-white dark:bg-sky-400 dark:text-slate-950'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#11203d] active:bg-slate-200 dark:active:bg-[#172a50]'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-5 h-5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono-tabular text-[11px] leading-none font-semibold shrink-0 ${
                        isActive
                          ? 'bg-white/20 text-white dark:bg-slate-950/20 dark:text-slate-950'
                          : 'bg-red-600 text-white'
                      }`}
                    >
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </button>
              );
            })}
        </nav>

        {/* Drawer Footer: ECHO AI + WhatsApp Channel + Theme Toggle + Sign Out */}
        <div className="p-3 border-t border-slate-200 dark:border-[#1e3358] space-y-1.5 shrink-0">
          {onOpenAiAssistant && (
            <button
              type="button"
              tabIndex={open ? 0 : -1}
              onClick={() => {
                onClose();
                onOpenAiAssistant();
              }}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium text-blue-700 dark:text-sky-300 bg-blue-50/70 dark:bg-[#11203d] hover:bg-blue-100/70 dark:hover:bg-[#172a50] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>ECHO AI Assistant</span>
            </button>
          )}
          <PWAInstallButton variant="drawer" onAction={onClose} />
          <WhatsAppChannelButton variant="drawer" onClick={onClose} />

          <button
            type="button"
            tabIndex={open ? 0 : -1}
            onClick={onToggleTheme}
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center justify-between text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#11203d] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
          >
            <span className="flex items-center gap-3">
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-sky-400 shrink-0" />
              ) : (
                <Moon className="w-4 h-4 text-blue-700 shrink-0" />
              )}
              <span>{theme === 'dark' ? 'Switch to Light' : 'Switch to Dark Navy'}</span>
            </span>
          </button>

          {userProfile && (
            <button
              type="button"
              tabIndex={open ? 0 : -1}
              onClick={() => {
                onClose();
                onSignOut();
              }}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
