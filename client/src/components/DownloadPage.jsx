import React, { useEffect, useState } from 'react';
import { ROLLSYNC_LOGO_STACKED } from '../assets/rollsyncLogoLight.js';
import { ROLLSYNC_APP_PREVIEW } from '../assets/downloadPreview.js';

/* Public app download landing page — rollsync.malac.pp.ua/download
   No login required. Big APK + Install buttons, real dashboard
   screenshot inside a CSS phone frame, feature highlights, clean
   per-device install steps and a small FAQ. Same account, same
   live data as the website — the installed app IS RollSync. */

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

const FEATURES = [
  { icon: '▦', title: 'QR Attendance', text: 'Teacher camera se student ke college card ka QR scan kare — attendance foran lag jati hai, duplicate scan khud ruk jata hai.' },
  { icon: '📊', title: 'Live Reports', text: 'Class-wise, subject-wise aur defaulter reports har waqt tayyar — 75% se neeche wale students saaf nazar ate hain.' },
  { icon: '✉️', title: 'Leave Requests', text: 'Student app se leave apply kare, teacher approve ya reject kare — status dono ko foran mil jata hai.' },
  { icon: '🔔', title: 'Notifications & News', text: 'College ki khabrein, timetable tabdeeli aur attendance ki warning — sab kuch app ke andar, bell me.' },
];

const FAQS = [
  { q: 'Kya app bilkul free hai?', a: 'Ji haan — app, APK aur install, sab bilkul free hai. Koi charges nahi.' },
  { q: 'Kya app ka data website se alag hoga?', a: 'Nahi. App aur website ek hi system hain — wahi account, wahi attendance, wahi reports. Jahan se login karen, data ek hi milega.' },
  { q: 'iPhone par app kaise lagegi?', a: 'Safari me ye page kholen, Share button dabayen aur "Add to Home Screen" chunen — icon home screen par aa jayega.' },
  { q: 'Kya internet lazmi hai?', a: 'Ji, attendance aur data live server se ata hai, is liye internet chahiye. Bina internet ke attendance save nahi hoti.' },
];

function DeviceCard({ icon, title, current, children }) {
  return (
    <section className={`dl-device ${current ? 'dl-device-current' : ''}`} style={{ order: current ? -1 : 0 }}>
      <div className="dl-device-head">
        <span className="dl-device-icon" aria-hidden="true">{icon}</span>
        <div>
          <h3>{title}</h3>
          {current && <span className="dl-device-badge">Aap ka device</span>}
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
    <div className="dl-page">
      {/* ---------- HERO ---------- */}
      <header className="dl-hero">
        <div className="dl-hero-glow dl-hero-glow-a" aria-hidden="true" />
        <div className="dl-hero-glow dl-hero-glow-b" aria-hidden="true" />
        <div className="dl-hero-inner">
          <div className="dl-hero-copy">
            <img className="dl-logo" src={ROLLSYNC_LOGO_STACKED} alt="RollSync — Smart Attendance System" />
            <p className="dl-eyebrow">Govt. Graduate College Samanabad, Faisalabad</p>
            <h1>RollSync <span className="dl-grad">App</span><br />Download karen</h1>
            <p className="dl-hero-sub">
              Smart attendance ab aap ke phone aur desktop par — QR scan,
              live reports, leave aur college news, sab ek hi app me.
              Wahi account, wahi live data jo website par hai.
            </p>

            {installed ? (
              <p className="dl-installed">✓ App install ho chuki hai — home screen / desktop se RollSync kholen.</p>
            ) : (
              <div className="dl-cta-row">
                {platform === 'desktop' && (
                  <>
                    <a className="dl-btn dl-btn-primary" href="/RollSync-Setup.exe" download="RollSync-Setup.exe">
                      <span className="dl-btn-icon" aria-hidden="true">🪟</span>
                      <span className="dl-btn-text">
                        <strong>.exe File Download karen</strong>
                        <small>Windows setup · RollSync-Setup.exe · 81 MB</small>
                      </span>
                    </a>
                    {promptEvent ? (
                      <button type="button" className="dl-btn dl-btn-ghost" onClick={install}>
                        <span className="dl-btn-icon" aria-hidden="true">⬇</span>
                        <span className="dl-btn-text">
                          <strong>Browser me Install karen</strong>
                          <small>Install RollSync App · Chrome/Edge</small>
                        </span>
                      </button>
                    ) : (
                      <a className="dl-btn dl-btn-ghost" href="#install">
                        <span className="dl-btn-icon" aria-hidden="true">⬇</span>
                        <span className="dl-btn-text">
                          <strong>Browser me Install karen</strong>
                          <small>Install RollSync App ke steps</small>
                        </span>
                      </a>
                    )}
                  </>
                )}
                {platform === 'android' && (
                  <>
                    <a className="dl-btn dl-btn-primary" href="/RollSync.apk" download="RollSync.apk">
                      <span className="dl-btn-icon" aria-hidden="true">🤖</span>
                      <span className="dl-btn-text">
                        <strong>Android APK</strong>
                        <small>Download karen · v1.0.1 · 0.19 MB</small>
                      </span>
                    </a>
                    {promptEvent && (
                      <button type="button" className="dl-btn dl-btn-ghost" onClick={install}>
                        <span className="dl-btn-icon" aria-hidden="true">⬇</span>
                        <span className="dl-btn-text">
                          <strong>Install RollSync App</strong>
                          <small>Browser se seedha install</small>
                        </span>
                      </button>
                    )}
                  </>
                )}
                {platform === 'ios' && (
                  <a className="dl-btn dl-btn-primary" href="#install">
                    <span className="dl-btn-icon" aria-hidden="true">🍎</span>
                    <span className="dl-btn-text">
                      <strong>Add to Home Screen</strong>
                      <small>iPhone par lagane ke steps dekhen</small>
                    </span>
                  </a>
                )}
              </div>
            )}

            <ul className="dl-perks">
              <li>✓ Bilkul free</li>
              <li>✓ Wahi account, wahi data</li>
              <li>✓ Camera se QR scan</li>
              <li>✓ Chand MB, tez update</li>
            </ul>

            <p className="dl-login-link">
              Pehle se account hai? <a href="/">Login karen →</a>
            </p>
          </div>

          <div className="dl-hero-visual" aria-hidden="true">
            <div className="dl-phone">
              <div className="dl-phone-notch" />
              <img src={ROLLSYNC_APP_PREVIEW} alt="" />
            </div>
            <div className="dl-float dl-float-a"><span>▦</span> QR Attendance</div>
            <div className="dl-float dl-float-b"><span>📊</span> Live Reports</div>
          </div>
        </div>
      </header>

      {/* ---------- FEATURES ---------- */}
      <section className="dl-section">
        <div className="dl-wrap">
          <p className="dl-kicker">App me kya milega</p>
          <h2 className="dl-h2">College attendance, ab jeb me</h2>
          <div className="dl-features">
            {FEATURES.map((f) => (
              <article className="dl-feature" key={f.title}>
                <span className="dl-feature-icon" aria-hidden="true">{f.icon}</span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- INSTALL STEPS ---------- */}
      <section className="dl-section dl-section-alt" id="install">
        <div className="dl-wrap">
          <p className="dl-kicker">Install karna asaan hai</p>
          <h2 className="dl-h2">Apne device ke steps follow karen</h2>
          <p className="dl-devices-note">Aap ke device ka option sab se pehle hai — doosre device ke liye neeche wale options bhi maujood hain.</p>
          <div className="dl-devices">
            <DeviceCard icon="💻" title="Desktop" current={platform === 'desktop'}>
              <div className="dl-card-btns">
                {promptEvent ? (
                  <button type="button" className="dl-card-btn dl-card-btn-primary" onClick={install}>
                    ⬇ Browser me Install karen
                  </button>
                ) : (
                  <span className="dl-card-btn dl-card-btn-primary dl-card-btn-note">
                    ⬇ Browser me Install karen
                    <small>Chrome/Edge address bar ke install icon se</small>
                  </span>
                )}
                <a className="dl-card-btn dl-card-btn-ghost" href="/RollSync-Setup.exe" download="RollSync-Setup.exe">
                  🪟 .exe File Download karen
                  <small>Windows ke liye setup file · 81 MB</small>
                </a>
              </div>
              <ol className="dl-steps">
                <li><strong>Browser install:</strong> Chrome ya Edge me ye page khol kar <strong>Install RollSync App</strong> dabayen, phir <strong>Install</strong> confirm karen — app alag window me khulegi, taskbar par pin bhi ho sakti hai.</li>
                <li><strong>.exe file:</strong> <strong>RollSync-Setup.exe</strong> download kar ke chalayen aur setup mukammal karen.</li>
                <li>Windows warning de to <strong>“More info” → “Run anyway”</strong> chunen — ye har nayi app par ata hai.</li>
              </ol>
            </DeviceCard>

            <DeviceCard icon="🤖" title="Android" current={platform === 'android'}>
              <div className="dl-card-btns">
                <a className="dl-card-btn dl-card-btn-primary" href="/RollSync.apk" download="RollSync.apk">
                  🤖 APK Download karen
                  <small>RollSync.apk · v1.0.1 · 0.19 MB</small>
                </a>
              </div>
              <ol className="dl-steps">
                <li>Upar wale button se <strong>RollSync.apk</strong> download karen.</li>
                <li>Download hui file par tap karen.</li>
                <li>Android ijazat mange to <strong>“Install unknown apps”</strong> me browser ko allow karen, phir <strong>Install</strong> dabayen.</li>
                <li>Play Protect roke to <strong>“Install anyway”</strong> chunen — ye warning har Play Store se bahar wali app par ati hai.</li>
                <li>Icon home screen par aa jayega — wahi account se login karen.</li>
              </ol>
            </DeviceCard>


            <DeviceCard icon="🍎" title="iPhone / iPad" current={platform === 'ios'}>
              <ol className="dl-steps">
                <li>Safari me <strong>rollsync.malac.pp.ua/download</strong> kholen.</li>
                <li>Neeche wala <strong>Share</strong> button dabayen (square + upar arrow).</li>
                <li>List me <strong>“Add to Home Screen”</strong> chunen.</li>
                <li><strong>Add</strong> dabayen — icon home screen par aa jayega.</li>
              </ol>
            </DeviceCard>
          </div>

          <p className="dl-requirements">
            <strong>System Requirements:</strong> Windows 10/11 (Chrome/Edge) · Android 8+ · iOS 14+ (Safari) ·
            Internet lazmi hai · QR scan ke liye camera + permission chahiye.
          </p>
        </div>
      </section>

      {/* ---------- FAQ ---------- */}
      <section className="dl-section">
        <div className="dl-wrap">
          <p className="dl-kicker">Aam sawalat</p>
          <h2 className="dl-h2">Sawal jawab</h2>
          <div className="dl-faqs">
            {FAQS.map((f) => (
              <article className="dl-faq" key={f.q}>
                <h3>{f.q}</h3>
                <p>{f.a}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- FOOTER ---------- */}
      <footer className="dl-footer">
        <img className="dl-footer-logo" src={ROLLSYNC_LOGO_STACKED} alt="RollSync" />
        <p>RollSync — Smart Attendance System • Govt. Graduate College Samanabad, Faisalabad</p>
        <p><a href="/">rollsync.malac.pp.ua</a> par wapas jayen aur apne account se login karen.</p>
      </footer>
    </div>
  );
}
