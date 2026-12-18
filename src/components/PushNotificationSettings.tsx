import {useCallback, useEffect, useState} from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Loader2,
  Send,
  Smartphone,
  Trash2,
} from 'lucide-react';
import {
  deriveLocalSubscriptionId,
  disablePushNotificationsOnThisDevice,
  enablePushNotificationsOnDevice,
  fetchPushStatus,
  getLocalBrowserSubscription,
  getPushEnvironmentInfo,
  removeRegisteredPushDevice,
  sendTestPushNotification,
  type PushEnvironmentInfo,
  type RegisteredPushDevice,
} from '../lib/pushClient';

interface PushNotificationSettingsProps {
  userUid: string;
}

export function PushNotificationSettings({userUid}: PushNotificationSettingsProps) {
  const [env, setEnv] = useState<PushEnvironmentInfo>(() => getPushEnvironmentInfo());
  const [isSubscribedHere, setIsSubscribedHere] = useState(false);
  const [devices, setDevices] = useState<RegisteredPushDevice[]>([]);
  const [serverConfigured, setServerConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<'enable' | 'disable' | 'test' | string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    const nextEnv = getPushEnvironmentInfo();
    setEnv(nextEnv);
    try {
      const [localSub, remote] = await Promise.all([
        getLocalBrowserSubscription(),
        fetchPushStatus(),
      ]);
      setServerConfigured(remote.configured);
      setDevices(remote.devices);
      if (localSub && nextEnv.permission === 'granted' && remote.configured) {
        const localSubId = await deriveLocalSubscriptionId(localSub.endpoint);
        const registeredOnServer = localSubId
          ? remote.devices.some((d) => d.id === localSubId)
          : remote.devices.length > 0;
        setIsSubscribedHere(registeredOnServer);
      } else {
        setIsSubscribedHere(false);
      }
    } catch {
      const localSub = await getLocalBrowserSubscription();
      setIsSubscribedHere(Boolean(localSub && nextEnv.permission === 'granted'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void refreshStatus();
  }, [userUid, refreshStatus]);

  const handleEnable = async () => {
    setFeedback(null);
    setErrorMsg(null);
    setBusyAction('enable');
    try {
      const {device} = await enablePushNotificationsOnDevice();
      setFeedback(`Push notifications enabled on ${device.deviceLabel}.`);
      await refreshStatus();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not enable push notifications on this device.',
      );
      setEnv(getPushEnvironmentInfo());
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisable = async () => {
    setFeedback(null);
    setErrorMsg(null);
    setBusyAction('disable');
    try {
      await disablePushNotificationsOnThisDevice();
      setFeedback('Push notifications disabled for this device.');
      await refreshStatus();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not disable push notifications on this device.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendTest = async () => {
    setFeedback(null);
    setErrorMsg(null);
    setBusyAction('test');
    try {
      const res = await sendTestPushNotification();
      if (res.sent > 0) {
        setFeedback(
          `Test notification sent to ${res.sent} registered device${res.sent === 1 ? '' : 's'}.`,
        );
      } else {
        setErrorMsg(
          'Your browser push subscription may have expired. Try clicking Disable Notifications and enabling again.',
        );
      }
      await refreshStatus();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send test notification.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRemoveDevice = async (subId: string) => {
    setFeedback(null);
    setErrorMsg(null);
    setBusyAction(subId);
    try {
      await removeRegisteredPushDevice(subId);
      setFeedback('Device removed from push notifications.');
      await refreshStatus();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not remove device.');
    } finally {
      setBusyAction(null);
    }
  };

  const statusText = env.needsIOSInstall
    ? 'Install App Required (iOS / iPadOS)'
    : !env.supported
      ? 'Not Supported on This Browser'
      : env.permission === 'denied'
        ? 'Blocked in Browser Settings'
        : isSubscribedHere
          ? 'Enabled on This Device'
          : env.permission === 'granted'
            ? 'Permission Granted (Device Not Registered)'
            : 'Not Enabled Yet';

  const statusColorClass = env.needsIOSInstall || env.permission === 'denied'
    ? 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-900'
    : !env.supported
      ? 'text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-[#11203d] border-slate-200 dark:border-[#1e3358]'
      : isSubscribedHere
        ? 'text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-900'
        : 'text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-[#11203d] border-slate-200 dark:border-[#1e3358]';

  return (
    <div className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <BellRing className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
              <span>Push Notifications</span>
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-[11px] font-medium ${statusColorClass}`}
            >
              {isSubscribedHere ? (
                <CheckCircle2 className="w-3 h-3 shrink-0" />
              ) : (
                <Bell className="w-3 h-3 shrink-0" />
              )}
              <span>{statusText}</span>
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
            Receive real-time device alerts when someone confirms your report, posts a comment or reply,
            updates an issue&apos;s resolution status, or posts an update on community issues you follow—even
            when ECHO is running in the background or closed (while online and supported by your browser).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {env.supported && env.permission !== 'denied' && (
            isSubscribedHere ? (
              <>
                <button
                  type="button"
                  disabled={busyAction !== null || loading}
                  onClick={handleSendTest}
                  className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#11203d] rounded-lg hover:bg-slate-50 dark:hover:bg-[#172a50] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
                >
                  {busyAction === 'test' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <Send className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{busyAction === 'test' ? 'Sending...' : 'Send Test'}</span>
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null || loading}
                  onClick={handleDisable}
                  className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/70 bg-white dark:bg-[#11203d] rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                >
                  {busyAction === 'disable' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <BellOff className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{busyAction === 'disable' ? 'Disabling...' : 'Disable Notifications'}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={busyAction !== null || loading || !serverConfigured}
                onClick={handleEnable}
                className="min-h-[40px] px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-[#0f295c] dark:bg-sky-400 rounded-lg hover:bg-[#173b82] dark:hover:bg-sky-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
              >
                {busyAction === 'enable' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <BellRing className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{busyAction === 'enable' ? 'Enabling...' : 'Enable Notifications'}</span>
              </button>
            )
          )}
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200">
          {feedback}
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
          {errorMsg}
        </div>
      )}

      {!serverConfigured && (
        <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200">
          Push notification delivery is not yet configured on this server (missing VAPID keys). In-app Notification Centre alerts continue working normally.
        </div>
      )}

      {env.needsIOSInstall && (
        <div className="p-4 rounded-xl bg-blue-50/75 dark:bg-[#11203d] border border-blue-200 dark:border-[#2a436e] text-xs text-slate-800 dark:text-slate-200 space-y-1.5">
          <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Smartphone className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
            <span>iPhone &amp; iPad Installation Required for Push Notifications</span>
          </div>
          <p className="leading-relaxed text-slate-700 dark:text-slate-300">
            Apple requires Web Apps on iPhone and iPad (iOS/iPadOS 16.4 or later) to be installed on your Home Screen before push notifications can be enabled:
          </p>
          <ol className="list-decimal list-inside space-y-1 text-slate-700 dark:text-slate-300">
            <li>Tap the <span className="font-medium text-slate-900 dark:text-white">Share</span> button in Safari.</li>
            <li>Select <span className="font-medium text-slate-900 dark:text-white">Add to Home Screen</span> and confirm.</li>
            <li>Open ECHO from the new Home Screen icon, then return here to tap <span className="font-medium text-slate-900 dark:text-white">Enable Notifications</span>.</li>
          </ol>
        </div>
      )}

      {!env.needsIOSInstall && !env.supported && env.unsupportedReason && (
        <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#11203d] border border-slate-200 dark:border-[#1e3358] text-xs text-slate-700 dark:text-slate-300">
          {env.unsupportedReason}
        </div>
      )}

      {env.supported && env.permission === 'denied' && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 text-xs text-amber-950 dark:text-amber-200 space-y-1.5">
          <div className="font-semibold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Notifications are currently blocked for ECHO</span>
          </div>
          <p className="leading-relaxed">
            To enable push alerts, update site permissions in your browser or device settings:
          </p>
          <ul className="list-disc list-inside space-y-0.5">
            <li>Desktop Chrome / Edge: Click the lock or settings icon in the address bar → Site settings → Notifications → Allow, then reload.</li>
            <li>Android Chrome: Tap the menu (⋮) → Settings → Site settings → Notifications, allow ECHO, and reload.</li>
            <li>iPhone / iPad App: Open Settings → Notifications → ECHO → enable Allow Notifications.</li>
          </ul>
          <button
            type="button"
            onClick={() => void refreshStatus()}
            className="mt-1 inline-flex items-center px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white/80 dark:bg-[#0b162c] text-xs font-medium hover:bg-white dark:hover:bg-[#11203d] cursor-pointer"
          >
            Re-check Permission Status
          </button>
        </div>
      )}

      {/* Multi-Device Registered Subscriptions */}
      {devices.length > 0 && (
        <div className="pt-2 border-t border-slate-200 dark:border-[#1e3358] space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-800 dark:text-slate-200">
              Registered Devices ({devices.length})
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Notifications are delivered to all active devices on your account
            </span>
          </div>
          <div className="space-y-1.5">
            {devices.map((device) => (
              <div
                key={device.id}
                className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#11203d]/70 border border-slate-200 dark:border-[#1e3358] text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Smartphone className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                  <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                    {device.deviceLabel}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleRemoveDevice(device.id)}
                  aria-label={`Remove ${device.deviceLabel}`}
                  className="text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 p-1 rounded transition-colors cursor-pointer disabled:opacity-50"
                >
                  {busyAction === device.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
