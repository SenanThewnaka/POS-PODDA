import { getAuthModule } from '../firebase.js';

const EYE_OPEN_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c6.4 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3.6 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>';

export function renderLogin(container, { onThemeToggle, themeIconHtml }) {
  const hash = (window.location.hash || '').toLowerCase();
  const qs = new URLSearchParams(window.location.search || '');
  let mode = (hash === '#signup' || qs.get('mode') === 'signup')
    ? 'signup'
    : (hash === '#staff-login' || qs.get('mode') === 'staff' ? 'staff' : 'signin');

  container.innerHTML = `
    <div class="auth-stage view-enter">
      <div class="auth-topbar">
        <a href="/" class="brand" style="font-size:15px;">
          <span class="brand-mark"><img src="icons/Icon-192.png" alt="POS Podda"></span>
          <span>&larr; Back to Home</span>
        </a>
        <div style="display:flex;gap:8px;align-items:center;">
          <a href="/pricing" class="btn btn-ghost" style="padding:8px 14px;font-size:12.5px;">Prices</a>
          <button type="button" id="auth-theme-btn" class="theme-toggle" aria-label="Toggle color theme">${themeIconHtml()}</button>
        </div>
      </div>

      <div class="app-card app-card--accent auth-card">
        <div class="auth-3d-head">
          <img src="assets/3d/pos-terminal.png" alt="POS Podda Cloud Terminal">
          <h1 style="font-family:var(--font-display);font-size:26px;margin:0 0 4px;">POS Podda</h1>
          <p style="margin:0;font-size:13.5px;color:var(--text-muted);">Cloud &amp; Mobile POS · Sri Lanka</p>
        </div>

        <div class="auth-tabs" role="tablist">
          <button type="button" class="auth-tab active" data-mode="signin">Sign In</button>
          <button type="button" class="auth-tab" data-mode="signup">Sign Up</button>
          <button type="button" class="auth-tab" data-mode="staff">Staff Login</button>
        </div>

        <div id="auth-feedback"></div>

        <form id="auth-form">
          <div id="email-field" class="field">
            <label for="auth-email">Email Address</label>
            <input id="auth-email" class="input" type="email" autocomplete="email" required placeholder="shop@example.lk">
          </div>
          <div id="staff-fields" style="display:none;">
            <div class="field">
              <label for="auth-shopcode">Shop Code</label>
              <input id="auth-shopcode" class="input" type="text" autocomplete="off" placeholder="e.g. mysuper">
            </div>
            <div class="field">
              <label for="auth-username">Staff Username</label>
              <input id="auth-username" class="input" type="text" autocomplete="username" placeholder="e.g. kasun">
            </div>
          </div>
          <div class="field">
            <label for="auth-pass">Password</label>
            <div class="pw-wrap">
              <input id="auth-pass" class="input" type="password" autocomplete="current-password" required minlength="6" placeholder="Minimum 6 characters">
              <button type="button" class="pw-toggle" data-target="auth-pass" aria-label="Show password" aria-pressed="false">${EYE_OPEN_SVG}</button>
            </div>
          </div>
          <div id="confirm-pass-field" class="field" style="display:none;">
            <label for="auth-pass2">Confirm Password</label>
            <div class="pw-wrap">
              <input id="auth-pass2" class="input" type="password" autocomplete="new-password" minlength="6" placeholder="Re-enter password">
              <button type="button" class="pw-toggle" data-target="auth-pass2" aria-label="Show password" aria-pressed="false">${EYE_OPEN_SVG}</button>
            </div>
          </div>
          <div id="signup-consent-field" style="display:none;margin:0 0 14px;">
            <label style="display:flex;align-items:flex-start;gap:8px;font-size:12.5px;color:var(--text-secondary);cursor:pointer;line-height:1.45;">
              <input id="auth-consent" type="checkbox" style="margin-top:3px;width:16px;height:16px;flex-shrink:0;">
              <span>I agree to the <a href="/terms" target="_blank" rel="noopener" style="color:var(--brand-cerulean);text-decoration:underline;">Terms &amp; Conditions</a> and <a href="/privacy" target="_blank" rel="noopener" style="color:var(--brand-cerulean);text-decoration:underline;">Privacy Policy</a> (Sri Lanka PDPA).</span>
            </label>
          </div>
          <div id="forgot-row" style="text-align:right;margin:-4px 0 14px;">
            <button type="button" id="forgot-btn" style="background:none;border:none;color:var(--brand-cerulean);font-size:12.5px;font-weight:700;cursor:pointer;">Forgot Password?</button>
          </div>
          <button type="submit" id="auth-submit" class="btn btn-primary" style="width:100%;padding:13px;">Sign In to Shop</button>
        </form>

        <div id="auth-or-sep" class="divider-or">OR</div>

        <button type="button" id="google-btn" class="btn btn-ghost" style="width:100%;padding:12px;">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-3l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.8-5H1.2v3.1C3.2 21.3 7.3 24 12 24z"/><path fill="#FBBC05" d="M5.2 14.2c-.2-.7-.4-1.5-.4-2.2s.2-1.5.4-2.2V6.7H1.2C.4 8.3 0 10.1 0 12s.4 3.7 1.2 5.3l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.7l4 3.1c1-2.9 3.7-5 6.8-5z"/></svg>
          <span>Continue with Google</span>
        </button>

        <div id="auth-switch-prompt" style="margin-top:14px;text-align:center;font-size:13px;"></div>

        <p style="margin:18px 0 0;text-align:center;font-size:12px;color:var(--text-muted);line-height:1.7;">
          Protected by Firebase Auth<br>
          <a href="/about" style="text-decoration:underline;">About</a> ·
          <a href="/terms" style="text-decoration:underline;">Terms</a> ·
          <a href="/privacy" style="text-decoration:underline;">Privacy</a> ·
          <a href="/refund" style="text-decoration:underline;">Refund Policy</a>
        </p>
      </div>
    </div>
  `;

  const themeBtn = container.querySelector('#auth-theme-btn');
  themeBtn.addEventListener('click', () => {
    onThemeToggle();
    themeBtn.innerHTML = themeIconHtml();
  });

  const feedback = container.querySelector('#auth-feedback');
  const submitBtn = container.querySelector('#auth-submit');
  const forgotRow = container.querySelector('#forgot-row');
  const emailField = container.querySelector('#email-field');
  const emailInput = container.querySelector('#auth-email');
  const staffFields = container.querySelector('#staff-fields');
  const shopCodeInput = container.querySelector('#auth-shopcode');
  const usernameInput = container.querySelector('#auth-username');
  const confirmField = container.querySelector('#confirm-pass-field');
  const confirmInput = container.querySelector('#auth-pass2');
  const consentField = container.querySelector('#signup-consent-field');
  const consentInput = container.querySelector('#auth-consent');
  const passInput = container.querySelector('#auth-pass');
  const switchPrompt = container.querySelector('#auth-switch-prompt');
  const orSep = container.querySelector('#auth-or-sep');
  const googleBtn = container.querySelector('#google-btn');

  function showMsg(text, isOk = false) {
    feedback.innerHTML = `<div class="${isOk ? 'alert-ok' : 'alert-err'}"></div>`;
    feedback.firstElementChild.textContent = text;
  }

  function resetPasswordToggles() {
    container.querySelectorAll('.pw-toggle').forEach((btn) => {
      const target = container.querySelector('#' + btn.dataset.target);
      if (target) target.type = 'password';
      btn.innerHTML = EYE_OPEN_SVG;
      btn.setAttribute('aria-label', 'Show password');
      btn.setAttribute('aria-pressed', 'false');
    });
  }

  container.querySelectorAll('.pw-toggle').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = container.querySelector('#' + btn.dataset.target);
      if (!target) return;
      const show = target.type === 'password';
      target.type = show ? 'text' : 'password';
      btn.innerHTML = show ? EYE_OFF_SVG : EYE_OPEN_SVG;
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      btn.setAttribute('aria-pressed', show ? 'true' : 'false');
    });
  });

  function applyMode(nextMode) {
    resetPasswordToggles();
    mode = nextMode;
    container.querySelectorAll('.auth-tab').forEach((t) => {
      t.classList.toggle('active', t.dataset.mode === mode);
    });
    feedback.innerHTML = '';
    const isStaff = mode === 'staff';
    const isSignup = mode === 'signup';
    emailField.style.display = isStaff ? 'none' : 'flex';
    emailInput.required = !isStaff;
    staffFields.style.display = isStaff ? 'block' : 'none';
    shopCodeInput.required = isStaff;
    usernameInput.required = isStaff;
    confirmField.style.display = isSignup ? 'flex' : 'none';
    confirmInput.required = isSignup;
    consentField.style.display = isSignup ? 'block' : 'none';
    consentInput.required = isSignup;
    if (!isSignup) consentInput.checked = false;
    passInput.autocomplete = isSignup ? 'new-password' : 'current-password';
    orSep.style.display = isStaff ? 'none' : 'flex';
    googleBtn.style.display = isStaff ? 'none' : 'inline-flex';
    forgotRow.style.display = mode === 'signin' ? 'block' : 'none';
    submitBtn.textContent = mode === 'signin' ? 'Sign In to Shop' : (isSignup ? 'Create Free 14-Day Trial Account' : 'Sign In as Staff');

    if (mode === 'signin') {
      switchPrompt.innerHTML = `Don't have an account? <button type="button" id="sw-mode-link" data-to="signup" style="background:none;border:none;color:var(--brand-cerulean);font-weight:700;cursor:pointer;text-decoration:underline;padding:0;">Sign Up Free (14-Day Trial)</button>`;
    } else if (isSignup) {
      switchPrompt.innerHTML = `Already have an account? <button type="button" id="sw-mode-link" data-to="signin" style="background:none;border:none;color:var(--brand-cerulean);font-weight:700;cursor:pointer;text-decoration:underline;padding:0;">Sign In</button>`;
    } else {
      switchPrompt.innerHTML = `Shop owner? <button type="button" id="sw-mode-link" data-to="signin" style="background:none;border:none;color:var(--brand-cerulean);font-weight:700;cursor:pointer;text-decoration:underline;padding:0;">Sign In</button>`;
    }
    const linkBtn = switchPrompt.querySelector('#sw-mode-link');
    if (linkBtn) linkBtn.addEventListener('click', () => applyMode(linkBtn.dataset.to));
  }

  container.querySelectorAll('.auth-tab').forEach((tab) => {
    tab.addEventListener('click', () => applyMode(tab.dataset.mode));
  });
  applyMode(mode);

  container.querySelector('#auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    feedback.innerHTML = '';
    const pass = passInput.value;
    if (mode === 'signup' && pass !== confirmInput.value) {
      showMsg('Passwords do not match.');
      return;
    }
    if (mode === 'signup' && !consentInput.checked) {
      showMsg('Please agree to the Terms & Conditions and Privacy Policy to create an account.');
      return;
    }
    submitBtn.disabled = true;
    submitBtn.textContent = mode === 'signup' ? 'Creating account...' : 'Signing in...';

    try {
      const { auth, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification } = await getAuthModule();
      if (mode === 'staff') {
        const code = shopCodeInput.value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        const uname = usernameInput.value.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
        if (!code || !uname) throw new Error('Enter your Shop Code and Staff Username.');
        await signInWithEmailAndPassword(auth, `${uname}@${code}.sme`, pass);
      } else if (mode === 'signin') {
        await signInWithEmailAndPassword(auth, emailInput.value.trim(), pass);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, emailInput.value.trim(), pass);
        try { await sendEmailVerification(cred.user); } catch {}
      }
    } catch (err) {
      const msg = (err && err.message ? err.message : 'Authentication failed').replace(/Firebase:\s*/i, '');
      showMsg(msg);
      submitBtn.disabled = false;
      submitBtn.textContent = mode === 'signin' ? 'Sign In to Shop' : (mode === 'signup' ? 'Create Free 14-Day Trial Account' : 'Sign In as Staff');
    }
  });

  container.querySelector('#forgot-btn').addEventListener('click', async () => {
    const email = container.querySelector('#auth-email').value.trim();
    if (!email || !email.includes('@')) {
      showMsg('Enter your valid email address first.');
      return;
    }
    try {
      const { auth, sendPasswordResetEmail } = await getAuthModule();
      await sendPasswordResetEmail(auth, email);
      showMsg('Password reset email sent. Check your inbox.', true);
    } catch (err) {
      showMsg((err && err.message ? err.message : 'Could not send reset email').replace(/Firebase:\s*/i, ''));
    }
  });

  container.querySelector('#google-btn').addEventListener('click', async () => {
    feedback.innerHTML = '';
    const gBtn = container.querySelector('#google-btn');
    gBtn.disabled = true;
    try {
      const { auth, GoogleAuthProvider, signInWithPopup } = await getAuthModule();
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (err) {
      const code = err && err.code ? err.code : '';
      if (!code.includes('popup-closed-by-user') && !code.includes('cancelled')) {
        showMsg((err && err.message ? err.message : 'Google Sign-In failed').replace(/Firebase:\s*/i, ''));
      }
      gBtn.disabled = false;
    }
  });
}
