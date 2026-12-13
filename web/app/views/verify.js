import { getAuthModule } from '../firebase.js';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function renderVerifyEmail(container, { user, onVerified, onSignOut }) {
  let cooldownUntil = 0;
  let stopped = false;

  container.innerHTML = `
    <div class="auth-stage view-enter">
      <div class="auth-topbar">
        <span class="brand" style="font-size:15px;">
          <span class="brand-mark"><img src="icons/Icon-192.png" alt="POS Podda"></span>
          <span>Email Verification</span>
        </span>
        <button type="button" id="ver-signout" class="btn btn-ghost" style="padding:8px 14px;font-size:12.5px;">Sign Out</button>
      </div>

      <div class="app-card app-card--accent auth-card" style="text-align:center;">
        <div class="auth-3d-head">
          <img src="assets/3d/shield-pay.png" alt="Verify Email">
          <h1 style="font-family:var(--font-display);font-size:24px;margin:0 0 6px;">Verify Your Email Address</h1>
          <p style="margin:0;font-size:13.5px;color:var(--text-muted);line-height:1.55;">
            We sent a verification link to <strong>${esc(user.email || '')}</strong>.<br>
            Click the link in your inbox (check Spam too) — this screen will continue automatically once verified.
          </p>
        </div>

        <div id="ver-msg" style="margin-bottom:14px;"></div>

        <button type="button" id="ver-check-btn" class="btn btn-primary" style="width:100%;padding:13px;margin-bottom:10px;">
          I've Verified — Continue
        </button>
        <button type="button" id="ver-resend-btn" class="btn btn-ghost" style="width:100%;padding:12px;">
          Resend Verification Email
        </button>
      </div>
    </div>
  `;

  const msgEl = container.querySelector('#ver-msg');
  const checkBtn = container.querySelector('#ver-check-btn');
  const resendBtn = container.querySelector('#ver-resend-btn');

  function showMsg(text, isOk = false) {
    msgEl.innerHTML = `<div class="${isOk ? 'alert-ok' : 'alert-err'}"></div>`;
    msgEl.firstElementChild.textContent = text;
  }

  async function checkAndAdvance(isAuto = false) {
    if (stopped) return;
    try {
      await user.reload();
      if (user.emailVerified) {
        stopped = true;
        clearInterval(pollTimer);
        await user.getIdToken(true);
        if (onVerified) await onVerified();
        return;
      }
      if (!isAuto) {
        showMsg('Email not verified yet. Please click the link in your inbox (check Spam too) and try again.');
      }
    } catch (err) {
      if (!isAuto) {
        showMsg((err && err.message ? err.message : 'Could not verify status.').replace(/Firebase:\s*/i, ''));
      }
    }
  }

  const pollTimer = setInterval(() => { checkAndAdvance(true); }, 4000);

  container.querySelector('#ver-signout').addEventListener('click', () => {
    stopped = true;
    clearInterval(pollTimer);
    onSignOut();
  });

  checkBtn.addEventListener('click', async () => {
    msgEl.innerHTML = '';
    checkBtn.disabled = true;
    checkBtn.textContent = 'Checking...';
    await checkAndAdvance(false);
    if (!stopped) {
      checkBtn.disabled = false;
      checkBtn.textContent = "I've Verified — Continue";
    }
  });

  resendBtn.addEventListener('click', async () => {
    const now = Date.now();
    if (now < cooldownUntil) {
      const secs = Math.ceil((cooldownUntil - now) / 1000);
      showMsg(`Please wait ${secs}s before requesting another email.`);
      return;
    }
    msgEl.innerHTML = '';
    resendBtn.disabled = true;
    try {
      const { sendEmailVerification } = await getAuthModule();
      await sendEmailVerification(user);
      cooldownUntil = Date.now() + 60000;
      showMsg('Verification email sent! Check your inbox and Spam folder.', true);
    } catch (err) {
      showMsg((err && err.message ? err.message : 'Could not resend email.').replace(/Firebase:\s*/i, ''));
    } finally {
      resendBtn.disabled = false;
    }
  });

  return () => {
    stopped = true;
    clearInterval(pollTimer);
  };
}
