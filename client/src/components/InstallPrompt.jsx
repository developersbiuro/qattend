import React, { useEffect, useState } from 'react';

/* Install App banner + offline/update notices (PWA).
   - Android + desktop Chrome/Edge: real install prompt
     (beforeinstallprompt captured early in main.jsx).
   - iPhone/iPad Safari has no prompt API: step-by-step
     "Add to Home Screen" instructions instead.
   - Already installed (standalone display) or dismissed within the
     last 7 days: stay hidden — never nag.
   - Offline: honest message; attendance needs the live server, there
     is no fake offline marking. */

const SNOOZE_KEY = 'rollsync_install_dismissed_at';
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  window.navigator.standalone === true;

const isIos = () =>
  /iphone|ipad|ipod/i.test(window.navigator.userAgent) ||
  (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);

const snoozed = () => {
  try {
    const at = Number(localStorage.getItem(SNOOZE_KEY) || 0);
    return at > 0 && Date.now() - at < SNOOZE_MS;
  } catch { return false; }
};

export default function InstallPrompt() {
  const [promptEvent, setPromptEvent] = useState(() => window.__rollsyncInstallPrompt || null);
  const [installed, setInstalled] = useState(isStandalone);
  const [dismissed, setDismissed] = useState(snoozed);
  const [showIosSteps, setShowIosSteps] = useState(false);
  const [offline, setOffline] = useState(!window.navigator.onLine);
  const [updateReady, setUpdateReady] = useState(false);

  useEffect(() => {
    const onAvailable = () => setPromptEvent(window.__rollsyncInstallPrompt || null);
    const onInstalled = () => { setInstalled(true); setPromptEvent(null); };
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    const onUpdate = () => setUpdateReady(true);
    window.addEventListener('rollsync-install-available', onAvailable);
    window.addEventListener('rollsync-installed', onInstalled);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('rollsync-update-available', onUpdate);
    return () => {
      window.removeEventListener('rollsync-install-available', onAvailable);
      window.removeEventListener('rollsync-installed', onInstalled);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('rollsync-update-available', onUpdate);
    };
  }, []);

  async function install() {
    if (!promptEvent) return;
    promptEvent.prompt();
    const choice = await promptEvent.userChoice.catch(() => null);
    window.__rollsyncInstallPrompt = null;
    setPromptEvent(null);
    if (choice && choice.outcome === 'accepted') setInstalled(true);
    else dismiss();
  }

  function dismiss() {
    try { localStorage.setItem(SNOOZE_KEY, String(Date.now())); } catch { /* private mode */ }
    setDismissed(true);
    setShowIosSteps(false);
  }

  function applyUpdate() {
    const worker = window.__rollsyncUpdateWorker;
    if (worker) worker.postMessage({ type: 'SKIP_WAITING' });
    let reloaded = false;
    navigator.serviceWorker?.addEventListener('controllerchange', () => {
      if (!reloaded) { reloaded = true; window.location.reload(); }
    });
    setTimeout(() => { if (!reloaded) window.location.reload(); }, 1500);
  }

  const showInstall = !installed && !dismissed && (promptEvent || isIos());

  return (
    <>
      {offline && (
        <div className="pwa-banner pwa-offline no-print" role="alert">
          <span><strong>Internet nahi hai.</strong> RollSync ka data live server se aata hai — attendance, login aur reports ke liye internet zaroori hai. Connection wapas aate hi ye message khud hat jayega.</span>
        </div>
      )}
      {updateReady && (
        <div className="pwa-banner no-print" role="status">
          <span><strong>Naya version tayyar hai.</strong> Refresh karen taake latest RollSync chale.</span>
          <button type="button" className="btn small" onClick={applyUpdate}>Refresh karen</button>
          <button type="button" className="btn small ghost" onClick={() => setUpdateReady(false)} aria-label="Band karen">✕</button>
        </div>
      )}
      {showInstall && (
        <div className="pwa-banner no-print" role="status">
          <span><strong>RollSync App install karen</strong> — desktop aur mobile dono par, wahi account aur wahi live data. Camera se QR scan bhi app me chalega.</span>
          {promptEvent
            ? <button type="button" className="btn small" onClick={install}>Install App</button>
            : <button type="button" className="btn small" onClick={() => setShowIosSteps(true)}>Install App</button>}
          <button type="button" className="btn small ghost" onClick={dismiss} aria-label="Abhi nahi">✕</button>
        </div>
      )}
      {showIosSteps && (
        <div className="help-overlay" role="dialog" aria-modal="true" aria-label="iPhone par RollSync install karen"
          onClick={() => setShowIosSteps(false)}>
          <div className="help-modal" onClick={(e) => e.stopPropagation()}>
            <div className="help-head">
              <h3 style={{ margin: 0 }}>iPhone / iPad par Install karen</h3>
              <button type="button" className="btn small ghost" onClick={() => setShowIosSteps(false)} aria-label="Close">✕</button>
            </div>
            <p className="muted">Apple Safari khud install prompt nahi deta, is liye ye 3 steps khud karne honge:</p>
            <ol className="help-steps">
              <li>Safari me neeche wala <strong>Share</strong> button dabayen (square + upar arrow).</li>
              <li>List me <strong>“Add to Home Screen”</strong> chunen.</li>
              <li><strong>Add</strong> dabayen — RollSync ka icon home screen par aa jayega, wahi account aur live data chalega.</li>
            </ol>
            <button type="button" className="btn" onClick={() => setShowIosSteps(false)}>Samajh gaya — Close</button>
          </div>
        </div>
      )}
    </>
  );
}
