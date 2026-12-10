import { getAuthModule } from '../firebase.js';

export function renderLogin(container, { onThemeToggle, themeIconHtml }) {
  let mode = 'signin'; // 'signin' | 'signup'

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
          <button type="button" class="auth-tab" data-mode="signup">Start 14-Day Trial</button>
        </div>

        <div id="auth-feedback"></div>

        <form id="auth-form">
          <div class="field">
            <label for="auth-email">Email Address</label>
            <input id="auth-email" class="input" type="email" autocomplete="email" required placeholder="shop@example.lk">
          </div>
          <div class="field">
            <label for="auth-pass">Password</label>
            <input id="auth-pass" class="input" type="password" autocomplete="current-password" required minlength="6" placeholder="Minimum 6 characters">
          </div>
          <div id="forgot-row" style="text-align:right;margin:-4px 0 14px;">
            <button type="button" id="forgot-btn" style="background:none;border:none;color:var(--brand-cerulean);font-size:12.5px;font-weight:700;cursor:pointer;">Forgot Password?</button>
          </div>
          <button type="submit" id="auth-submit" class="btn btn-primary" style="width:100%;padding:13px;">Sign In to Shop</button>
        </form>

        <div class="divider-or">OR</div>

        <button type="button" id="google-btn" class="btn btn-ghost" style="width:100%;padding:12px;">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-3l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.8-5H1.2v3.1C3.2 21.3 7.3 24 12 24z"/><path fill="#FBBC05" d="M5.2 14.2c-.2-.7-.4-1.5-.4-2.2s.2-1.5.4-2.2V6.7H1.2C.4 8.3 0 10.1 0 12s.4 3.7 1.2 5.3l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.7l4 3.1c1-2.9 3.7-5 6.8-5z"/></svg>
          <span>Continue with Google</span>
        </button>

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

  function showMsg(text, isOk = false) {
    feedback.innerHTML = `<div class="${isOk ? 'alert-ok' : 'alert-err'}"></div>`;
    feedback.firstElementChild.textContent = text;
  }

  container.querySelectorAll('.auth-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      container.querySelectorAll('.auth-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      mode = tab.dataset.mode;
      feedback.innerHTML = '';
      submitBtn.textContent = mode === 'signin' ? 'Sign In to Shop' : 'Create Free Trial Account';
      forgotRow.style.display = mode === 'signin' ? 'block' : 'none';
    });
  });

  container.querySelector('#auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    feedback.innerHTML = '';
    const email = container.querySelector('#auth-email').value.trim();
    const pass = container.querySelector('#auth-pass').value;
    submitBtn.disabled = true;
    submitBtn.textContent = mode === 'signin' ? 'Signing in...' : 'Creating account...';

    try {
      const { auth, signInWithEmailAndPassword, createUserWithEmailAndPassword } = await getAuthModule();
      if (mode === 'signin') {
        await signInWithEmailAndPassword(auth, email, pass);
      } else {
        await createUserWithEmailAndPassword(auth, email, pass);
      }
    } catch (err) {
      const msg = (err && err.message ? err.message : 'Authentication failed').replace(/Firebase:\s*/i, '');
      showMsg(msg);
      submitBtn.disabled = false;
      submitBtn.textContent = mode === 'signin' ? 'Sign In to Shop' : 'Create Free Trial Account';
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
