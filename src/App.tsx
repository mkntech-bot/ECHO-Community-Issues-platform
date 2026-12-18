import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Bell, ChevronDown, LogOut, Menu, Moon, Plus, ShieldCheck, Sparkles, Sun, User, UserCheck} from 'lucide-react';
import {signOut, type User as FirebaseUser} from 'firebase/auth';
import {collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, where} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  onIdTokenChanged,
  OperationType,
  testConnection,
} from './lib/firebase';
import {
  type AdminInvite,
  type AdminRecord,
  type AppNotification,
  type CommunityIssue,
  type LeaderApplication,
  type ModerationReport,
  TIER_LABELS,
  type UserPrivateContact,
  type UserProfile,
  type VerifiedLeaderDirectory,
} from './lib/echoTypes';
import {isIssueVisibleOnActiveMap, timestampToMs} from './lib/echoLogic';
import {
  ensureOverdueWeeklyCheckNotifications,
  fetchIssueById,
  fetchModerationReports,
  fetchMyAdminRecord,
  fetchUserPrivateContact,
  fetchUserProfile,
} from './lib/echoService';
import {cleanupLocalPushOnSignOut} from './lib/pushClient';
import {ErrorBoundary} from './components/ErrorBoundary';
import {CommunityMap} from './components/CommunityMap';
import {IssueDetailsDrawer} from './components/IssueDetailsDrawer';
import {ReportIssueModal} from './components/ReportIssueModal';
import {AuthOnboardingModal} from './components/AuthOnboardingModal';
import {IssueHistoryView} from './components/IssueHistoryView';
import {NotificationsView} from './components/NotificationsView';
import {AccountLeaderView} from './components/AccountLeaderView';
import {AdminVerificationView} from './components/AdminVerificationView';
import {MobileNavDrawer, type EchoTab} from './components/MobileNavDrawer';
import {EchoSplashScreen} from './components/EchoSplashScreen';
import {EchoWordmark} from './components/EchoWordmark';
import {UserAvatar} from './components/UserAvatar';
import {WhatsAppChannelButton} from './components/WhatsAppChannelButton';
import {EchoAssistantDrawer} from './components/EchoAssistantDrawer';
import {WelcomeSummaryModal} from './components/WelcomeSummaryModal';
import {
  SignOutGoodbyeOverlay,
  type GoodbyeUserSnapshot,
} from './components/SignOutGoodbyeOverlay';
import {OfflineIndicator, PWAInstallButton} from './components/PWAInstallControls';
import {GuestWalkthroughTour} from './components/GuestWalkthroughTour';

const WELCOME_SUMMARY_STORAGE_KEY = 'echo_welcome_summary_v1';
const GUEST_TOUR_STORAGE_KEY = 'echo_guest_tour_v1';

type ActiveTab = EchoTab;

function EchoWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [profileCheckedUid, setProfileCheckedUid] = useState<string | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [privateContact, setPrivateContact] = useState<UserPrivateContact | null>(null);
  const [myLeaderDir, setMyLeaderDir] = useState<VerifiedLeaderDirectory | null>(null);
  const [adminRecord, setAdminRecord] = useState<AdminRecord | null>(null);

  const [issues, setIssues] = useState<CommunityIssue[]>([]);
  const [issuesLoaded, setIssuesLoaded] = useState(false);
  const [minSplashElapsed, setMinSplashElapsed] = useState(false);
  const [splashExiting, setSplashExiting] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [hiddenIssues, setHiddenIssues] = useState<CommunityIssue[]>([]);
  const hiddenIssuesRef = useRef<CommunityIssue[]>([]);
  hiddenIssuesRef.current = hiddenIssues;

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notifLimit, setNotifLimit] = useState(100);
  const [myApplications, setMyApplications] = useState<LeaderApplication[]>([]);
  const [adminApplications, setAdminApplications] = useState<LeaderApplication[]>([]);
  const [moderationReports, setModerationReports] = useState<ModerationReport[]>([]);
  const [pendingInvites, setPendingInvites] = useState<AdminInvite[]>([]);
  const [allAdmins, setAllAdmins] = useState<AdminRecord[]>([]);
  const [allInvites, setAllInvites] = useState<AdminInvite[]>([]);

  const [activeTab, setActiveTab] = useState<ActiveTab>('map');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const [selectedIssue, setSelectedIssue] = useState<CommunityIssue | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('echo_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', theme === 'dark' ? '#0b162c' : '#ffffff');
    }
    try {
      localStorage.setItem('echo_theme', theme);
    } catch {
      // Ignore storage failures
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAccountMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [accountMenuOpen]);

  // Auth / Onboarding modal state
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authPromptReason, setAuthPromptReason] = useState<string | null>(null);

  // Issue reporting & map pin-picking state
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [pickLocationMode, setPickLocationMode] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<{lat: number; lng: number} | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [guestTourOpen, setGuestTourOpen] = useState(false);
  const [goodbyeInfo, setGoodbyeInfo] = useState<GoodbyeUserSnapshot | null>(null);

  const [refreshTick, setRefreshTick] = useState(0);

  // Startup connection check & launch splash timing
  useEffect(() => {
    testConnection();
    const minTimer = window.setTimeout(() => setMinSplashElapsed(true), 2200);
    const maxTimer = window.setTimeout(() => setSplashExiting(true), 5000);
    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
    };
  }, []);

  useEffect(() => {
    if (authReady && issuesLoaded && minSplashElapsed) {
      setSplashExiting(true);
    }
  }, [authReady, issuesLoaded, minSplashElapsed]);

  useEffect(() => {
    if (!splashExiting) return;
    const hideTimer = window.setTimeout(() => setShowSplash(false), 500);
    return () => window.clearTimeout(hideTimer);
  }, [splashExiting]);

  // Notification deep-link handler (both URL params on cold start and SW postMessage when open)
  const [pendingDeepLink, setPendingDeepLink] = useState<{
    issueId: string | null;
    tab: ActiveTab | null;
  } | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const issueId = params.get('issueId');
      const tab = params.get('tab');
      if (issueId || tab) {
        return {
          issueId: issueId ? issueId.trim() : null,
          tab:
            tab === 'notifications' || tab === 'history' || tab === 'account' || tab === 'map'
              ? tab
              : null,
        };
      }
    } catch {
      // Ignore malformed URL
    }
    return null;
  });

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const payload = event.data as {type?: unknown; url?: unknown; issueId?: unknown} | null;
      if (!payload || payload.type !== 'ECHO_PUSH_NAVIGATE') return;
      let nextIssueId = typeof payload.issueId === 'string' ? payload.issueId.trim() : null;
      let nextTab: ActiveTab | null = null;
      if (typeof payload.url === 'string' && payload.url.startsWith('/')) {
        try {
          const parsed = new URL(payload.url, window.location.origin);
          if (!nextIssueId && parsed.searchParams.get('issueId')) {
            nextIssueId = parsed.searchParams.get('issueId')!.trim();
          }
          const t = parsed.searchParams.get('tab');
          if (t === 'notifications' || t === 'history' || t === 'account' || t === 'map') {
            nextTab = t;
          }
        } catch {
          // Ignore parse errors
        }
      }
      setPendingDeepLink({
        issueId: nextIssueId || null,
        tab: nextTab || (nextIssueId ? null : 'notifications'),
      });
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  }, []);

  useEffect(() => {
    if (!pendingDeepLink || !authReady) return;
    let cancelled = false;

    const resolveLink = async () => {
      const {issueId, tab} = pendingDeepLink;
      if (tab === 'notifications') {
        if (userProfile) {
          setActiveTab('notifications');
          setPendingDeepLink(null);
        } else if (!firebaseUser) {
          setActiveTab('map');
          setAuthPromptReason('Sign in to view your notifications.');
          setAuthModalOpen(true);
          setPendingDeepLink(null);
        } else {
          return;
        }
      } else if (tab) {
        if (tab === 'account' && !userProfile && !firebaseUser) {
          setAuthPromptReason('Sign in to manage your account and notification settings.');
          setAuthModalOpen(true);
        } else if (tab !== 'account' || userProfile) {
          setActiveTab(tab);
        }
      }

      if (issueId) {
        const localMatch =
          issues.find((i) => i.id === issueId) ||
          hiddenIssuesRef.current.find((i) => i.id === issueId);
        if (localMatch) {
          setSelectedIssue(localMatch);
          setWelcomeOpen(false);
          setPendingDeepLink(null);
        } else if (issuesLoaded) {
          const remote = await fetchIssueById(issueId).catch(() => null);
          if (cancelled) return;
          if (remote) {
            setSelectedIssue(remote);
            setWelcomeOpen(false);
          }
          setPendingDeepLink(null);
        } else {
          return;
        }
      } else if (tab !== 'notifications') {
        setPendingDeepLink(null);
      }

      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('issueId') || url.searchParams.has('tab')) {
          url.searchParams.delete('issueId');
          url.searchParams.delete('tab');
          window.history.replaceState({}, '', url.pathname + url.search + url.hash);
        }
      } catch {
        // Ignore history errors
      }
    };

    void resolveLink();
    return () => {
      cancelled = true;
    };
  }, [pendingDeepLink, authReady, firebaseUser, userProfile, issues, issuesLoaded]);

  // Firebase Auth & ID token listener
  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, (user) => {
      setFirebaseUser(user);
      setEmailVerified(Boolean(user?.emailVerified));
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Load user profile, private contact, leader directory entry, and admin role
  const loadSignedInContext = useCallback(async () => {
    if (!authReady) return;
    if (!firebaseUser || !emailVerified) {
      setProfileCheckedUid(null);
      setUserProfile(null);
      setPrivateContact(null);
      setMyLeaderDir(null);
      setAdminRecord(null);
      setMyApplications([]);
      setAdminApplications([]);
      setModerationReports([]);
      setHiddenIssues([]);
      setPendingInvites([]);
      setAllAdmins([]);
      setAllInvites([]);
      return;
    }

    const targetUid = firebaseUser.uid;
    let profileFetchFailed = false;
    const [prof, priv, adm] = await Promise.all([
      fetchUserProfile(targetUid).catch(() => {
        profileFetchFailed = true;
        return null;
      }),
      fetchUserPrivateContact(targetUid).catch(() => null),
      fetchMyAdminRecord(targetUid, firebaseUser.email).catch(() => null),
    ]);

    if (auth.currentUser?.uid !== targetUid) return;

    const effectiveAdm = adm && !(adm.role === 'country_admin' && prof?.suspended) ? adm : null;

    setUserProfile(prof);
    setPrivateContact(priv);
    setAdminRecord(effectiveAdm);
    setProfileCheckedUid(targetUid);

    if (prof) {
      setAuthModalOpen(false);
      setAuthPromptReason(null);

      // Check verified leader directory entry
      const leaderSnap = await getDoc(doc(db, 'verifiedLeaders', targetUid)).catch(() => null);
      setMyLeaderDir(leaderSnap?.exists() ? (leaderSnap.data() as VerifiedLeaderDirectory) : null);

      // Load my leader applications
      const myAppsSnap = await getDocs(
        query(
          collection(db, 'leaderApplications'),
          where('applicantUid', '==', targetUid),
          limit(15),
        ),
      ).catch(() => null);
      const sortedMyApps = myAppsSnap
        ? myAppsSnap.docs
            .map((d) => d.data() as LeaderApplication)
            .sort((a, b) => timestampToMs(b.updatedAt) - timestampToMs(a.updatedAt))
        : [];
      setMyApplications(sortedMyApps);
    } else if (!profileFetchFailed) {
      setAuthModalOpen(true);
    }

    // Check pending Country Admin invites for this verified email (only when not suspended or already an active admin)
    if (firebaseUser.email && firebaseUser.emailVerified && !effectiveAdm && !prof?.suspended) {
      const invSnap = await getDocs(
        query(
          collection(db, 'adminInvites'),
          where('email', '==', firebaseUser.email.toLowerCase()),
          limit(10),
        ),
      ).catch(() => null);
      setPendingInvites(
        invSnap
          ? invSnap.docs.map((d) => d.data() as AdminInvite).filter((inv) => inv.status === 'pending')
          : [],
      );
    } else {
      setPendingInvites([]);
    }

    // Load Admin queues if authorized
    if (effectiveAdm && effectiveAdm.active) {
      const appQuery =
        effectiveAdm.role === 'global_admin'
          ? query(collection(db, 'leaderApplications'), orderBy('updatedAt', 'desc'), limit(50))
          : query(
              collection(db, 'leaderApplications'),
              where('country', '==', effectiveAdm.assignedCountry),
              limit(50),
            );
      const hiddenQuery =
        effectiveAdm.role === 'global_admin'
          ? query(collection(db, 'issues'), where('hiddenByModeration', '==', true), limit(60))
          : query(
              collection(db, 'issues'),
              where('country', '==', effectiveAdm.assignedCountry),
              where('hiddenByModeration', '==', true),
              limit(60),
            );

      const [appsSnap, hiddenSnap, modReports] = await Promise.all([
        getDocs(appQuery).catch(() => null),
        getDocs(hiddenQuery).catch(() => null),
        fetchModerationReports(
          effectiveAdm.role === 'global_admin' ? 'ALL' : effectiveAdm.assignedCountry,
        ).catch(() => [] as ModerationReport[]),
      ]);

      const sortedAdminApps = appsSnap
        ? appsSnap.docs
            .map((d) => d.data() as LeaderApplication)
            .sort((a, b) => timestampToMs(b.updatedAt) - timestampToMs(a.updatedAt))
        : [];
      setAdminApplications(sortedAdminApps);
      setHiddenIssues(hiddenSnap ? hiddenSnap.docs.map((d) => d.data() as CommunityIssue) : []);
      setModerationReports(modReports);

      if (effectiveAdm.role === 'global_admin') {
        const [adminsSnap, invitesSnap] = await Promise.all([
          getDocs(query(collection(db, 'admins'), limit(50))).catch(() => null),
          getDocs(query(collection(db, 'adminInvites'), orderBy('createdAt', 'desc'), limit(50))).catch(
            () => null,
          ),
        ]);
        setAllAdmins(adminsSnap ? adminsSnap.docs.map((d) => d.data() as AdminRecord) : []);
        setAllInvites(invitesSnap ? invitesSnap.docs.map((d) => d.data() as AdminInvite) : []);
      } else {
        setAllAdmins([]);
        setAllInvites([]);
      }
    } else {
      setAdminApplications([]);
      setHiddenIssues([]);
      setModerationReports([]);
      setAllAdmins([]);
      setAllInvites([]);
    }
  }, [authReady, firebaseUser, emailVerified, refreshTick]);

  useEffect(() => {
    loadSignedInContext();
  }, [loadSignedInContext]);

  // Live listener for public community issues (guests and registered users)
  useEffect(() => {
    const q = query(
      collection(db, 'issues'),
      where('hiddenByModeration', '==', false),
      limit(150),
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const rows = snapshot.docs
          .map((d) => d.data() as CommunityIssue)
          .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
        setIssues(rows);
        setIssuesLoaded(true);
        setSelectedIssue((prev) => {
          if (!prev) return null;
          const visibleMatch = rows.find((r) => r.id === prev.id);
          if (visibleMatch) return visibleMatch;
          const hiddenMatch = hiddenIssuesRef.current.find((r) => r.id === prev.id);
          if (hiddenMatch) return hiddenMatch;
          if (rows.length >= 150 || (prev.hiddenByModeration && prev.reporterUid === auth.currentUser?.uid)) {
            return prev;
          }
          return null;
        });
      },
      (error) => {
        setIssuesLoaded(true);
        const code =
          typeof error === 'object' && error !== null && 'code' in error
            ? String((error as {code?: unknown}).code)
            : '';
        if (code === 'unavailable' || code === 'aborted') {
          console.warn('Firestore issues listener temporarily unavailable; waiting to reconnect.');
          return;
        }
        handleFirestoreError(error, OperationType.LIST, 'issues');
      },
    );
    return unsubscribe;
  }, [refreshTick]);

  // Live listener for signed-in verified user's notifications
  useEffect(() => {
    if (!authReady || !firebaseUser?.uid || !emailVerified) {
      setNotifications([]);
      return;
    }
    const q = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', firebaseUser.uid),
      limit(notifLimit),
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const rows = snapshot.docs
          .map((d) => d.data() as AppNotification)
          .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
        setNotifications(rows);
      },
      (error) => {
        const code =
          typeof error === 'object' && error !== null && 'code' in error
            ? String((error as {code?: unknown}).code)
            : '';
        if (code === 'unavailable' || code === 'aborted') {
          console.warn('Firestore notifications listener temporarily unavailable; waiting to reconnect.');
          return;
        }
        handleFirestoreError(error, OperationType.LIST, 'notifications');
      },
    );
    return unsubscribe;
  }, [authReady, firebaseUser?.uid, emailVerified, notifLimit]);

  // Weekly check-in evaluation when user profile + issues + notifications load
  useEffect(() => {
    if (!userProfile || issues.length === 0) return;
    ensureOverdueWeeklyCheckNotifications(userProfile.uid, issues, notifications);
  }, [userProfile?.uid, issues.length]);

  const activeMapIssues = useMemo(
    () => issues.filter((issue) => isIssueVisibleOnActiveMap(issue)),
    [issues],
  );

  // Automatic dashboard map centering on saved preferred community (or global overview for guests)
  const mapCenter: [number, number] = userProfile
    ? [userProfile.preferredLat, userProfile.preferredLng]
    : [5.6037, -0.187];
  const mapZoom = userProfile ? 13 : 3;

  const unreadCount =
    notifications.filter((n) => !n.read).length + pendingInvites.length;

  const handleRequireAuth = (message: string) => {
    setAuthPromptReason(message);
    setAuthModalOpen(true);
  };

  const handleReportButtonClick = () => {
    if (!firebaseUser || !userProfile) {
      handleRequireAuth(
        'You need an account to report a community issue.\nPlease sign in or register to continue.',
      );
      return;
    }
    setActiveTab('map');
    setReportModalOpen(true);
  };

  const handleStartMapPick = () => {
    setReportModalOpen(false);
    setActiveTab('map');
    setPickLocationMode(true);
  };

  const handlePickCoords = useCallback((coords: {lat: number; lng: number}) => {
    setPickedCoords(coords);
    setPickLocationMode(false);
    setReportModalOpen(true);
  }, []);

  const checkingProfile = Boolean(
    authReady && firebaseUser && emailVerified && profileCheckedUid !== firebaseUser.uid,
  );
  const needsEmailVerification = Boolean(authReady && firebaseUser && !emailVerified);
  const needsOnboarding = Boolean(
    authReady &&
      firebaseUser &&
      emailVerified &&
      profileCheckedUid === firebaseUser.uid &&
      !userProfile,
  );

  // Track the welcome acknowledgement per account, with a separate guest key.
  // This prevents one person dismissing it for everyone who shares the same browser.
  const welcomeStorageKey = WELCOME_SUMMARY_STORAGE_KEY + ':' + (firebaseUser?.uid || 'guest');

  useEffect(() => {
    if (
      !authReady ||
      showSplash ||
      checkingProfile ||
      needsEmailVerification ||
      needsOnboarding ||
      authModalOpen ||
      goodbyeInfo !== null
    ) {
      return;
    }
    if (firebaseUser && userProfile?.uid !== firebaseUser.uid) return;

    try {
      if (localStorage.getItem(welcomeStorageKey) === '1') {
        setWelcomeOpen(false);
        return;
      }
    } catch {
      // If storage is unavailable, show the welcome summary for this visit.
    }

    setWelcomeOpen(true);
  }, [
    authReady,
    firebaseUser?.uid,
    userProfile?.uid,
    showSplash,
    checkingProfile,
    needsEmailVerification,
    needsOnboarding,
    authModalOpen,
    goodbyeInfo,
    welcomeStorageKey,
  ]);

  const handleConfirmWelcome = useCallback(() => {
    setWelcomeOpen(false);
    try {
      localStorage.setItem(welcomeStorageKey, '1');
    } catch {
      // Ignore storage failures
    }
  }, [welcomeStorageKey]);

  const handleCompleteGuestTour = useCallback(() => {
    setGuestTourOpen(false);
    try {
      localStorage.setItem(GUEST_TOUR_STORAGE_KEY, '1');
    } catch {
      // Ignore storage failures
    }
  }, []);

  useEffect(() => {
    const canShowGuestTour =
      authReady &&
      !firebaseUser &&
      !userProfile &&
      !showSplash &&
      !welcomeOpen &&
      !authModalOpen &&
      !reportModalOpen &&
      !assistantOpen &&
      !selectedIssue &&
      !mobileNavOpen &&
      !goodbyeInfo &&
      !pickLocationMode &&
      activeTab === 'map';

    if (!canShowGuestTour) {
      setGuestTourOpen(false);
      return;
    }

    try {
      if (localStorage.getItem(GUEST_TOUR_STORAGE_KEY) === '1') {
        return;
      }
    } catch {
      // Proceed if localStorage is restricted
    }

    const timer = window.setTimeout(() => {
      setGuestTourOpen(true);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [
    authReady,
    firebaseUser,
    userProfile,
    showSplash,
    welcomeOpen,
    authModalOpen,
    reportModalOpen,
    assistantOpen,
    selectedIssue,
    mobileNavOpen,
    goodbyeInfo,
    pickLocationMode,
    activeTab,
  ]);

  const handleSignOut = useCallback(async () => {
    const firstName =
      userProfile?.fullName?.trim().split(/\s+/)[0] ||
      firebaseUser?.displayName?.trim().split(/\s+/)[0] ||
      '';
    const community = userProfile?.preferredCommunity || '';
    const country = userProfile?.country || '';

    setAccountMenuOpen(false);
    setMobileNavOpen(false);
    setSelectedIssue(null);
    setReportModalOpen(false);
    setPickLocationMode(false);
    setAssistantOpen(false);
    setWelcomeOpen(false);
    setGoodbyeInfo({
      firstName,
      community,
      country,
    });

    await cleanupLocalPushOnSignOut();

    try {
      await signOut(auth);
    } catch {
      // Auth listener clears state cleanly if sign-out completes asynchronously
    }
    setActiveTab('map');
  }, [userProfile, firebaseUser]);

  const handleGoToLiveMapFromGoodbye = useCallback(() => {
    try {
      localStorage.setItem(WELCOME_SUMMARY_STORAGE_KEY + ':guest', '1');
    } catch {
      // Ignore storage failures
    }
    setWelcomeOpen(false);
    setActiveTab('map');
    setGoodbyeInfo(null);
  }, []);

  const handleSignBackInFromGoodbye = useCallback(() => {
    try {
      localStorage.setItem(WELCOME_SUMMARY_STORAGE_KEY + ':guest', '1');
    } catch {
      // Ignore storage failures
    }
    setWelcomeOpen(false);
    setActiveTab('map');
    setGoodbyeInfo(null);
    setAuthPromptReason(null);
    setAuthModalOpen(true);
  }, []);
  const isVerifiedLeader = Boolean(
    userProfile && (myLeaderDir?.active || userProfile.leaderStatus === 'verified'),
  );
  const verifiedLeaderTitle =
    myLeaderDir?.leadershipTitle ||
    userProfile?.leaderTitle ||
    TIER_LABELS[myLeaderDir?.tier || 'community'];
  const verifiedLeaderArea =
    myLeaderDir?.areaOfResponsibility ||
    userProfile?.leaderArea ||
    userProfile?.preferredCommunity ||
    '';

  const aiAuthIdentityKey = `${firebaseUser?.uid || 'guest'}:${adminRecord?.role || 'none'}:${adminRecord?.assignedCountry || ''}:${myLeaderDir?.active ? myLeaderDir.tier : 'none'}:${myLeaderDir?.areaOfResponsibility || ''}:${userProfile?.suspended ? 'suspended' : 'ok'}`;

  return (
    <div className="fixed inset-0 h-screen supports-[height:100dvh]:h-[100dvh] w-full overflow-hidden flex flex-col md:static md:inset-auto md:min-h-screen md:h-auto md:overflow-visible bg-slate-50 dark:bg-[#060d1f] text-slate-900 dark:text-slate-100">
      {/* Three-Zone Top Bar Contract */}
      <header className="h-16 shrink-0 bg-white/95 dark:bg-[#0b162c]/95 backdrop-blur-md border-b border-slate-200 dark:border-[#1e3358] px-2.5 sm:px-6 flex items-center justify-between gap-1.5 sm:gap-3 md:gap-6 sticky top-0 z-[460]">
        {/* Zone 1: Mobile hamburger (phone only) + single wordmark */}
        <div className="flex items-center gap-0.5 sm:gap-1.5 md:gap-0 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileNavOpen}
            aria-controls="mobile-nav-drawer"
            className="md:hidden min-h-[40px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] -ml-1 sm:-ml-1.5 flex items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#11203d] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setAccountMenuOpen(false);
              setActiveTab('map');
            }}
            aria-label="ECHO — Live Map"
            className="group inline-flex items-center gap-0.5 text-[17px] sm:text-[21px] leading-none font-bold tracking-[0.04em] sm:tracking-[0.08em] text-slate-900 dark:text-white font-['Outfit',var(--font-display)] whitespace-nowrap shrink-0 cursor-pointer py-1 px-0.5 sm:px-1 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
          >
            <EchoWordmark gradientId="echo-e-swoop-header" liveWave />
          </button>
        </div>

        {/* Zone 2: Concise single-line navigation links (tablet & desktop only) */}
        <nav
          aria-label="Main navigation"
          className="echo-header-nav hidden md:flex items-center gap-5 lg:gap-7 overflow-visible font-['Outfit',var(--font-display)] text-[15px] font-semibold tracking-[-0.01em]"
        >
          <button
            type="button"
            data-active={activeTab === 'map' ? 'true' : 'false'}
            onClick={() => setActiveTab('map')}
            className={`echo-nav-tab relative py-1.5 transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
              activeTab === 'map'
                ? 'text-blue-700 dark:text-white after:bg-blue-600 dark:after:bg-sky-400'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white after:bg-slate-900 dark:after:bg-sky-300'
            }`}
          >
            <span className="echo-nav-tab-label inline-block">
              Live Map
            </span>
          </button>
          <button
            type="button"
            data-active={activeTab === 'history' ? 'true' : 'false'}
            onClick={() => setActiveTab('history')}
            className={`echo-nav-tab relative py-1.5 transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
              activeTab === 'history'
                ? 'text-blue-700 dark:text-white after:bg-blue-600 dark:after:bg-sky-400'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white after:bg-slate-900 dark:after:bg-sky-300'
            }`}
          >
            <span className="echo-nav-tab-label inline-block">
              History
            </span>
          </button>
          {userProfile && (
            <button
              type="button"
              data-active={activeTab === 'notifications' ? 'true' : 'false'}
              onClick={() => setActiveTab('notifications')}
              aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
              className={`echo-nav-tab relative py-1.5 transition-colors duration-200 whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
                activeTab === 'notifications'
                  ? 'text-blue-700 dark:text-white after:bg-blue-600 dark:after:bg-sky-400'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white after:bg-slate-900 dark:after:bg-sky-300'
              }`}
            >
              <span className="echo-nav-tab-label inline-flex items-center gap-1.5">
                <Bell className="w-4 h-4 shrink-0" />
                <span>Notifications</span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-red-600 text-white font-mono-tabular text-[11px] leading-none font-semibold">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </span>
            </button>
          )}
          {userProfile && adminRecord?.active && (
            <button
              type="button"
              data-active={activeTab === 'admin' ? 'true' : 'false'}
              onClick={() => setActiveTab('admin')}
              className={`echo-nav-tab relative py-1.5 transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
                activeTab === 'admin'
                  ? 'text-blue-700 dark:text-white after:bg-blue-600 dark:after:bg-sky-400'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white after:bg-slate-900 dark:after:bg-sky-300'
              }`}
            >
              <span className="echo-nav-tab-label inline-block">
                Verification
              </span>
            </button>
          )}
        </nav>

        {/* Zone 3: Install App + WhatsApp Channel + Mobile bell + Desktop Account Menu / Sign In + Primary Report CTA */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <PWAInstallButton variant="header" />
          <WhatsAppChannelButton variant="header" />

          {userProfile && (
            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              aria-label={`Open notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
              className="md:hidden relative min-h-[42px] min-w-[42px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#11203d] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
            >
              <Bell className="w-[21px] h-[21px] sm:w-[22px] sm:h-[22px]" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white font-mono-tabular text-[10px] font-semibold flex items-center justify-center">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>
          )}

          {userProfile ? (
            <div ref={accountMenuRef} className="relative hidden md:block">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={accountMenuOpen}
                aria-label={isVerifiedLeader ? 'Account menu (Verified Leader)' : 'Account menu'}
                className={`h-10 px-3 rounded-lg border inline-flex items-center gap-2 text-xs sm:text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
                  activeTab === 'account' || accountMenuOpen
                    ? 'border-blue-600 dark:border-sky-400 bg-blue-50/70 dark:bg-[#11203d] text-blue-700 dark:text-white'
                    : 'border-slate-200 dark:border-[#1e3358] bg-white dark:bg-[#11203d]/70 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#11203d]'
                }`}
              >
                <UserAvatar
                  size="xs"
                  name={userProfile.fullName}
                  avatarUrl={userProfile.avatarUrl}
                />
                <span className="max-w-[110px] truncate">{userProfile.fullName.split(' ')[0]}</span>
                {isVerifiedLeader && (
                  <UserCheck
                    aria-hidden="true"
                    className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                  />
                )}
                <ChevronDown
                  className={`w-3.5 h-3.5 opacity-70 transition-transform duration-150 ${
                    accountMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {accountMenuOpen && (
                <div
                  role="menu"
                  aria-label="Account options"
                  className="absolute right-0 mt-2 w-64 rounded-xl bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] shadow-xl py-1.5 z-[520]"
                >
                  <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-[#1e3358] flex items-start gap-2.5">
                    <UserAvatar
                      size="md"
                      name={userProfile.fullName}
                      avatarUrl={userProfile.avatarUrl}
                    />
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {userProfile.fullName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {userProfile.preferredCommunity} · {userProfile.country}
                      </p>
                      {isVerifiedLeader && (
                        <p className="pt-0.5 flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 truncate">
                          <UserCheck className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            Verified Leader · {verifiedLeaderTitle} ({verifiedLeaderArea})
                          </span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="py-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setActiveTab('account');
                        setAccountMenuOpen(false);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#11203d] flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <User className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                      <span>Account &amp; Leadership</span>
                    </button>

                    {adminRecord?.active && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setActiveTab('admin');
                          setAccountMenuOpen(false);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#11203d] flex items-center gap-2.5 transition-colors cursor-pointer"
                      >
                        <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                        <span>Verification Dashboard</span>
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        toggleTheme();
                        setAccountMenuOpen(false);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#11203d] flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      {theme === 'dark' ? (
                        <Sun className="w-4 h-4 text-sky-400 shrink-0" />
                      ) : (
                        <Moon className="w-4 h-4 text-blue-700 shrink-0" />
                      )}
                      <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Navy'}</span>
                    </button>
                  </div>

                  <div className="pt-1 border-t border-slate-100 dark:border-[#1e3358]">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        void handleSignOut();
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-4 h-4 shrink-0" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : authReady && !firebaseUser ? (
            <button
              data-tour-id="tour-sign-in"
              type="button"
              onClick={() => {
                setAuthPromptReason(null);
                setAuthModalOpen(true);
              }}
              className="inline-flex h-9 sm:h-10 px-2 sm:px-3.5 rounded-lg border border-slate-200 dark:border-[#1e3358] bg-white dark:bg-[#11203d]/70 text-[11px] sm:text-sm font-semibold sm:font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#11203d] items-center whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
            >
              Sign In
            </button>
          ) : null}

          <button
            data-tour-id="tour-report-issue"
            type="button"
            onClick={handleReportButtonClick}
            className="h-9 sm:h-10 px-2 sm:px-4 text-[11px] sm:text-sm font-semibold text-white dark:text-slate-950 bg-[#0f295c] dark:bg-sky-400 rounded-lg hover:bg-[#173b82] dark:hover:bg-sky-300 shadow-sm inline-flex items-center gap-1 sm:gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0b162c]"
          >
            <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Report Issue</span>
          </button>
        </div>
      </header>

      {/* Main Content Viewport */}
      <main
        className={`flex-1 min-h-0 relative ${
          activeTab === 'map'
            ? 'overflow-hidden'
            : 'overflow-y-auto overscroll-y-contain md:overflow-visible'
        }`}
      >
        {activeTab === 'map' && (
          <div className="h-full md:h-[calc(100vh-4rem)] md:supports-[height:100dvh]:h-[calc(100dvh-4rem)] w-full">
            <CommunityMap
              issues={activeMapIssues}
              allIssues={issues}
              centerCoords={mapCenter}
              defaultZoom={mapZoom}
              selectedIssueId={selectedIssue?.id || null}
              pickLocationMode={pickLocationMode}
              pickedCoords={pickedCoords}
              theme={theme}
              myLeaderDir={myLeaderDir}
              adminRecord={adminRecord}
              onToggleTheme={toggleTheme}
              onSelectIssue={(issue) => setSelectedIssue(issue)}
              onPickCoords={handlePickCoords}
              onCancelPickMode={() => {
                setPickLocationMode(false);
                setReportModalOpen(true);
              }}
            />
          </div>
        )}

        {activeTab === 'history' && (
          <IssueHistoryView
            issues={issues}
            currentUser={userProfile}
            myLeaderDir={myLeaderDir}
            adminRecord={adminRecord}
            onSelectIssue={(issue) => setSelectedIssue(issue)}
            onIssueDeleted={() => setRefreshTick((t) => t + 1)}
          />
        )}

        {activeTab === 'notifications' && userProfile && (
          <NotificationsView
            notifications={notifications}
            pendingInvites={pendingInvites}
            issues={adminRecord?.active ? [...issues, ...hiddenIssues] : issues}
            currentUid={userProfile.uid}
            currentEmail={firebaseUser?.email ?? null}
            hasMoreNotifications={notifications.length >= notifLimit}
            onLoadOlder={() => setNotifLimit((l) => l + 100)}
            onOpenIssue={(issue) => setSelectedIssue(issue)}
            onRefreshData={() => setRefreshTick((t) => t + 1)}
          />
        )}

        {activeTab === 'account' && userProfile && (
          <AccountLeaderView
            user={userProfile}
            privateContact={privateContact}
            myLeaderDir={myLeaderDir}
            myApplications={myApplications}
            theme={theme}
            onChangeTheme={setTheme}
            onProfileUpdated={() => setRefreshTick((t) => t + 1)}
            onSignOut={() => {
              void handleSignOut();
            }}
          />
        )}

        {activeTab === 'admin' && userProfile && adminRecord?.active && (
          <AdminVerificationView
            currentUser={userProfile}
            adminRecord={adminRecord}
            applications={adminApplications}
            issues={issues}
            hiddenIssues={hiddenIssues}
            moderationReports={moderationReports}
            adminsList={allAdmins}
            invitesList={allInvites}
            onRefresh={() => setRefreshTick((t) => t + 1)}
            onSelectIssue={(issue) => setSelectedIssue(issue)}
          />
        )}
      </main>

      {/* Issue Details Drawer */}
      <IssueDetailsDrawer
        issue={selectedIssue}
        currentUser={userProfile}
        myLeaderDir={myLeaderDir}
        adminRecord={adminRecord}
        onClose={() => setSelectedIssue(null)}
        onRequireAuth={handleRequireAuth}
        onIssueUpdated={() => setRefreshTick((t) => t + 1)}
      />

      {/* Report Issue Modal */}
      <ReportIssueModal
        open={reportModalOpen}
        currentUser={userProfile}
        telephone={privateContact?.telephone || ''}
        existingIssues={issues}
        pickedCoords={pickedCoords}
        onStartMapPick={handleStartMapPick}
        onClose={() => {
          setReportModalOpen(false);
          setPickedCoords(null);
        }}
        onOpenExistingIssue={(existing) => setSelectedIssue(existing)}
        onCreated={() => setRefreshTick((t) => t + 1)}
      />

      {/* Sign In / Registration / Onboarding Modal */}
      <AuthOnboardingModal
        open={authModalOpen || needsEmailVerification || needsOnboarding}
        reasonMessage={authPromptReason}
        pendingFirebaseUser={needsEmailVerification || needsOnboarding ? firebaseUser : null}
        emailVerified={emailVerified}
        checkingProfile={checkingProfile}
        onEmailVerified={() => {
          setEmailVerified(Boolean(auth.currentUser?.emailVerified));
          setRefreshTick((t) => t + 1);
        }}
        onClose={() => {
          if (!needsEmailVerification && !needsOnboarding && !checkingProfile) {
            setAuthModalOpen(false);
            setAuthPromptReason(null);
          }
        }}
        onCompleted={() => {
          setAuthModalOpen(false);
          setAuthPromptReason(null);
          setRefreshTick((t) => t + 1);
        }}
      />
      {/* Mobile Slide-In Navigation Drawer (phones only) */}
      <MobileNavDrawer
        open={mobileNavOpen}
        activeTab={activeTab}
        unreadCount={unreadCount}
        userProfile={userProfile}
        myLeaderDir={myLeaderDir}
        isAdmin={Boolean(adminRecord?.active)}
        theme={theme}
        onToggleTheme={toggleTheme}
        onSignOut={() => {
          void handleSignOut();
        }}
        onClose={() => setMobileNavOpen(false)}
        onSelectTab={(tab) => setActiveTab(tab)}
        onOpenAuth={() => {
          setAuthPromptReason(null);
          setAuthModalOpen(true);
        }}
        onOpenAiAssistant={() => setAssistantOpen(true)}
      />

      {!pickLocationMode &&
        !assistantOpen &&
        !reportModalOpen &&
        !mobileNavOpen &&
        !selectedIssue &&
        !welcomeOpen &&
        !goodbyeInfo && (
        <button
          data-tour-id="tour-echo-ai"
          type="button"
          onClick={() => setAssistantOpen(true)}
          aria-label="Open ECHO AI Community Intelligence Assistant"
          className="fixed bottom-28 right-3 sm:top-[5.25rem] sm:right-4 sm:bottom-auto z-[430] h-10 px-3.5 rounded-xl bg-[#0f295c] dark:bg-sky-400 text-white dark:text-slate-950 border border-white/15 dark:border-sky-300 shadow-lg hover:bg-[#173b82] dark:hover:bg-sky-300 inline-flex items-center gap-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>ECHO AI</span>
        </button>
      )}

      <EchoAssistantDrawer
        open={assistantOpen}
        authIdentityKey={aiAuthIdentityKey}
        issues={adminRecord?.active ? [...issues, ...hiddenIssues] : issues}
        onClose={() => setAssistantOpen(false)}
        onOpenIssue={(issue) => setSelectedIssue(issue)}
      />

      <WelcomeSummaryModal open={welcomeOpen} onConfirm={handleConfirmWelcome} />

      <GuestWalkthroughTour open={guestTourOpen} onComplete={handleCompleteGuestTour} />

      <SignOutGoodbyeOverlay
        open={goodbyeInfo !== null}
        userInfo={goodbyeInfo}
        onGoToLiveMap={handleGoToLiveMapFromGoodbye}
        onSignBackIn={handleSignBackInFromGoodbye}
      />

      <OfflineIndicator />

      {showSplash && (
        <EchoSplashScreen
          exiting={splashExiting}
          ready={authReady && issuesLoaded}
          onDismiss={() => setSplashExiting(true)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <EchoWorkspace />
    </ErrorBoundary>
  );
}
