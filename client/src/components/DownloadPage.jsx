import React, { useEffect, useState } from 'react';
import { ROLLSYNC_LOGO_LIGHT } from '../assets/rollsyncLogoLight.js';

/* Public app download page — rollsync.malac.pp.ua/download
   No login required. One big Install button where the browser
   supports the install prompt (Android + Windows Chrome/Edge);
   clear step-by-step instructions for every platform, including
   iPhone Safari which has no prompt API. Same account, same live
   data as the website — the installed app IS RollSync. */

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  window.navigator.standalone === true;

function detectPlatform() {
  const ua = window.navigator.userAgent;
  if (/iphone|ipad|ipod/i.test(ua) ||
      (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1)) return 'ios';
  if (/android/i.test(ua)) return 'android';
  return 'desktop';
}

function Card({ icon, title, current, children }) {
  return (
    <section className={`card download-card ${current ? 'download-card-current' : ''}`}>
      <div className="download-card-head">
        <span className="download-card-icon" aria-hidden="true">{icon}</span>
        <div className="download-card-title">
          <h2>{title}</h2>
          {current && <span className="download-device-badge">Aap ka device</span>}
        </div>
      </div>
      {children}
    </section>
  );
}

export default function DownloadPage() {
  const [promptEvent, setPromptEvent] = useState(() => window.__rollsyncInstallPrompt || null);
  const [installed, setInstalled] = useState(isStandalone);
  const [platform] = useState(detectPlatform);

  useEffect(() => {
    document.title = 'Download RollSync App — Desktop + Mobile';
    const onAvailable = () => setPromptEvent(window.__rollsyncInstallPrompt || null);
    const onInstalled = () => { setInstalled(true); setPromptEvent(null); };
    window.addEventListener('rollsync-install-available', onAvailable);
    window.addEventListener('rollsync-installed', onInstalled);
    return () => {
      window.removeEventListener('rollsync-install-available', onAvailable);
      window.removeEventListener('rollsync-installed', onInstalled);
      document.title = 'RollSync — Smart Attendance System';
    };
  }, []);

  async function install() {
    if (!promptEvent) return;
    promptEvent.prompt();
    const choice = await promptEvent.userChoice.catch(() => null);
    window.__rollsyncInstallPrompt = null;
    setPromptEvent(null);
    if (choice && choice.outcome === 'accepted') setInstalled(true);
  }

  return (
    <div className="download-page">
      <header className="download-hero">
        <div className="download-hero-inner">
          <img className="download-logo" src={ROLLSYNC_LOGO_LIGHT} alt="RollSync — Smart Attendance System" />
          <h1>RollSync App Download karen</h1>
          <p className="download-hero-sub">
            Desktop aur mobile dono ke liye ek hi app — wahi account, wahi live data.
            Teacher camera se QR scan bhi app me kar sakta hai. Browser se seedha
            install karen, ya Android ke liye APK file download karen — bilkul free.
          </p>

          {installed ? (
            <p className="download-installed">✓ App install ho chuki hai — home screen / desktop se RollSync kholen.</p>
          ) : (
            <div className="download-cta-row">
              {promptEvent && (
                <button type="button" className="btn download-install-btn" onClick={install}>
                  ⬇ Install RollSync App
                </button>
              )}
              <a
                className={`btn download-apk-hero-btn ${promptEvent ? 'download-apk-hero-btn-ghost' : ''}`}
                href="/RollSync.apk"
                download="RollSync.apk"
              >
                🤖 Android APK Download karen
              </a>
            </div>
          )}

          {!installed && !promptEvent && (
            <p className="download-hint">
              {platform === 'ios'
                ? 'iPhone/iPad par neeche diye gaye steps se install karen (Apple khud prompt nahi deta).'
                : 'Agar Install button nazar na aye to neeche apne device ke steps follow karen — browser menu me "Install app" / "Add to Home Screen" milega.'}
            </p>
          )}

          <ul className="download-perks">
            <li>✓ Wahi account, wahi live data</li>
            <li>✓ Camera se QR scan</li>
            <li>✓ Bilkul free, chand MB</li>
          </ul>

          <p className="download-login-link">
            Pehle se account hai? <a href="/">Login karen →</a>
          </p>
        </div>
      </header>

      <main className="download-grid">
        <Card icon="💻" title="Windows Desktop (Chrome / Edge)" current={platform === 'desktop'}>
          <ol className="help-steps">
            <li>Chrome ya Edge me <strong>rollsync.malac.pp.ua/download</strong> kholen.</li>
            <li>Upar wala <strong>Install RollSync App</strong> button dabayen — ya address bar ke right side install icon (⊕ / monitor wala) dabayen.</li>
            <li><strong>Install</strong> confirm karen.</li>
            <li>App alag window me khul jayegi; Desktop, Start menu aur taskbar par pin bhi kar sakte hain.</li>
          </ol>
        </Card>

        <Card icon="📱" title="Android (Chrome)" current={platform === 'android'}>
          <ol className="help-steps">
            <li>Chrome me <strong>rollsync.malac.pp.ua/download</strong> kholen.</li>
            <li><strong>Install RollSync App</strong> button dabayen, phir <strong>Install</strong> confirm karen.</li>
            <li>Button na aye to Chrome menu (⋮) → <strong>Install app</strong> / <strong>Add to Home Screen</strong> chunen.</li>
            <li>RollSync ka icon home screen par aa jayega — tap karen aur login karen.</li>
          </ol>
        </Card>

        <Card icon="🤖" title="Android APK (asal app file)" current={platform === 'android'}>
          <p>
            Browser install ke ilawa RollSync ki <strong>APK file</strong> bhi hai —
            download kar ke install karen, camera se QR scan app ke andar hota hai.
            Size sirf takreeban 0.2 MB hai.
          </p>
          <a className="btn download-apk-btn" href="/RollSync.apk" download="RollSync.apk">
            ⬇ RollSync.apk Download karen (v1.0.0 · 0.18 MB)
          </a>
          <ol className="help-steps">
            <li>Upar wale button se <strong>RollSync.apk</strong> download karen.</li>
            <li>Download hui file par tap karen.</li>
            <li>Android pehli dafa ijazat mangega — <strong>“Install unknown apps”</strong> me apne browser ko allow karen, phir <strong>Install</strong> dabayen. Ye warning har Play Store se bahar wali app par ati hai.</li>
            <li>Google Play Protect roke to <strong>“Install anyway”</strong> chunen.</li>
            <li>RollSync ka icon home screen par aa jayega — khol kar wahi account se login karen.</li>
          </ol>
        </Card>

        <Card icon="🍎" title="iPhone / iPad (Safari)" current={platform === 'ios'}>
          <ol className="help-steps">
            <li>Safari me <strong>rollsync.malac.pp.ua/download</strong> kholen.</li>
            <li>Neeche wala <strong>Share</strong> button dabayen (square + upar arrow).</li>
            <li>List me <strong>“Add to Home Screen”</strong> chunen.</li>
            <li><strong>Add</strong> dabayen — RollSync ka icon home screen par aa jayega.</li>
          </ol>
        </Card>

        <Card icon="🔧" title="System Requirements">
          <ul className="help-steps">
            <li><strong>Desktop:</strong> Windows 10/11, Chrome ya Edge browser.</li>
            <li><strong>Android:</strong> Android 8 ya naya, Chrome browser.</li>
            <li><strong>iPhone/iPad:</strong> iOS 14 ya naya, Safari browser.</li>
            <li><strong>Internet:</strong> lazmi hai — attendance aur data live server se aata hai, offline attendance save nahi hoti.</li>
            <li><strong>Camera:</strong> QR scan ke liye teacher ke device me camera + permission chahiye.</li>
            <li>App ki size bohat chhoti hai (chand MB) aur naya version khud update ho jata hai.</li>
          </ul>
        </Card>
      </main>

      <footer className="download-footer">
        <p>RollSync — Smart Attendance System • Govt. Graduate College Samanabad, Faisalabad</p>
        <p><a href="/">rollsync.malac.pp.ua</a> par wapas jayen aur apne account se login karen.</p>
      </footer>
    </div>
  );
}
