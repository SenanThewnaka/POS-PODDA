import { getAuthModule, getFirestoreModule } from '../firebase.js';
import { esc, validateText, validatePhone } from '../validation.js?v=20261224c';

const EYE_OPEN_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c6.4 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3.6 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>';

export async function renderProfile(container, { profile, onRefreshProfile }) {
  const { auth, updateProfile, updatePassword, EmailAuthProvider, reauthenticateWithCredential, sendPasswordResetEmail } = await getAuthModule();
  const { db, doc, updateDoc } = await getFirestoreModule();

  const user = auth.currentUser;
  const hasPasswordProvider = Boolean(user && (user.providerData || []).some((p) => p.providerId === 'password'));
  const isSyntheticStaffEmail = String(profile.email || '').toLowerCase().endsWith('.sme');
  const roleLabel = String(profile.role || 'owner').toUpperCase();
  const displayName = profile.name || profile.shopName || 'User';
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || 'U';
  const loginDisplay = isSyntheticStaffEmail
    ? `${profile.username || 'staff'} (Shop Code: ${profile.shopCode || '—'})`
    : (profile.email || user?.email || '');

  container.innerHTML = `
    <div class="view-enter">
      <div style="margin-bottom:18px;">
        <h1 style="font-family:var(--font-display);font-size:24px;margin:0;">My Profile &amp; Security</h1>
        <p style="margin:2px 0 0;font-size:13px;color:var(--text-muted);">Update your personal name, contact number, and account password.</p>
      </div>

      <div class="app-card app-card--accent" style="padding:18px 22px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;margin-bottom:18px;">
        <div style="display:flex;align-items:center;gap:14px;">
          <div style="width:52px;height:52px;border-radius:14px;background:var(--brand-cerulean);color:#fff;display:flex;align-items:center;justify-content:center;font-family:var(--font-display);font-weight:800;font-size:19px;">${esc(initials)}</div>
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong style="font-family:var(--font-display);font-size:18px;">${esc(displayName)}</strong>
              <span class="pill-badge">${esc(roleLabel)}</span>
            </div>
            <div style="font-size:12.5px;color:var(--text-muted);margin-top:2px;">
              ${esc(loginDisplay)}${profile.shopName ? ` · ${esc(profile.shopName)}` : ''}
            </div>
          </div>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px;align-items:start;">
        <form id="prof-info-form" class="app-card app-card--accent" style="padding:24px;">
          <h2 style="font-family:var(--font-display);font-size:18px;margin:0 0 14px;">Personal Information</h2>
          <div id="prof-info-err"></div>
          <div class="field">
            <label for="prof-name">Full Name</label>
            <input id="prof-name" class="input" type="text" required minlength="2" maxlength="100" value="${esc(profile.name || '')}" placeholder="Your full name">
          </div>
          <div class="field">
            <label for="prof-mobile">Personal Mobile / Phone Number</label>
            <input id="prof-mobile" class="input" type="tel" maxlength="25" value="${esc(profile.mobile || '')}" placeholder="0771234567 or +61412345678">
          </div>
          <div class="field">
            <label for="prof-login-id">${isSyntheticStaffEmail ? 'Staff Login' : 'Email Address'}</label>
            <input id="prof-login-id" class="input" type="text" readonly value="${esc(loginDisplay)}" style="opacity:0.75;cursor:not-allowed;">
          </div>
          <button type="submit" id="prof-info-save" class="btn btn-primary" style="width:100%;padding:12px;">Save Personal Info</button>
        </form>

        <div class="app-card app-card--accent" style="padding:24px;">
          <h2 style="font-family:var(--font-display);font-size:18px;margin:0 0 6px;">Password &amp; Security</h2>
          ${hasPasswordProvider ? `
            <p style="margin:0 0 14px;font-size:12.5px;color:var(--text-muted);">Enter your current password to set a new password (minimum 6 characters).</p>
            <div id="prof-pass-msg"></div>
            <form id="prof-pass-form">
              <div class="field">
                <label for="prof-cur-pass">Current Password</label>
                <div class="pw-wrap">
                  <input id="prof-cur-pass" class="input" type="password" autocomplete="current-password" required placeholder="Enter current password">
                  <button type="button" class="pw-toggle" data-target="prof-cur-pass" aria-label="Show password" aria-pressed="false">${EYE_OPEN_SVG}</button>
                </div>
              </div>
              <div class="field">
                <label for="prof-new-pass">New Password</label>
                <div class="pw-wrap">
                  <input id="prof-new-pass" class="input" type="password" autocomplete="new-password" required minlength="6" placeholder="Minimum 6 characters">
                  <button type="button" class="pw-toggle" data-target="prof-new-pass" aria-label="Show password" aria-pressed="false">${EYE_OPEN_SVG}</button>
                </div>
              </div>
              <div class="field">
                <label for="prof-new-pass2">Confirm New Password</label>
                <div class="pw-wrap">
                  <input id="prof-new-pass2" class="input" type="password" autocomplete="new-password" required minlength="6" placeholder="Re-enter new password">
                  <button type="button" class="pw-toggle" data-target="prof-new-pass2" aria-label="Show password" aria-pressed="false">${EYE_OPEN_SVG}</button>
                </div>
              </div>
              <button type="submit" id="prof-pass-save" class="btn btn-primary" style="width:100%;padding:12px;">Update Password</button>
            </form>
            ${!isSyntheticStaffEmail ? `
              <button type="button" id="prof-reset-email" class="btn btn-ghost" style="width:100%;margin-top:10px;padding:10px;font-size:12.5px;">Send Password Reset Email</button>
            ` : ''}
          ` : `
            <p style="margin:6px 0 0;font-size:13.5px;color:var(--text-muted);line-height:1.6;">
              This account is signed in with <strong>Google Sign-In</strong>. Manage your password and 2-step verification directly in your Google Account settings.
            </p>
          `}
        </div>
      </div>

      <div class="app-card" style="padding:20px 24px;margin-top:16px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:14px;">
        <div>
          <h2 style="font-family:var(--font-display);font-size:17px;margin:0 0 4px;">Privacy &amp; Data Rights (Sri Lanka PDPA)</h2>
          <p style="margin:0;font-size:12.5px;color:var(--text-muted);line-height:1.5;">
            You can edit your details above, export business reports from <strong>Reports &amp; P&amp;L</strong>, or request permanent account &amp; data deletion.
          </p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <a href="/privacy" target="_blank" rel="noopener" class="btn btn-ghost" style="font-size:12px;">Privacy Policy</a>
          <a href="mailto:info@synthora.lk?subject=${encodeURIComponent(`POS Podda Account Deletion Request (${profile.shopName || profile.uid})`)}&body=${encodeURIComponent(`Hello Synthora Software,\n\nPlease delete my POS Podda account and associated personal data.\nAccount Email/ID: ${loginDisplay}\nUser ID: ${profile.uid}\n`)}" class="btn btn-soft" style="font-size:12px;color:#DC2626;">Request Account Deletion</a>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#prof-info-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = container.querySelector('#prof-info-save');
    const errEl = container.querySelector('#prof-info-err');
    errEl.innerHTML = '';
    btn.disabled = true;
    btn.textContent = 'Saving...';

    try {
      const nameCheck = validateText(container.querySelector('#prof-name').value, { label: 'Full name', required: true, min: 2, max: 100 });
      if (!nameCheck.ok) throw new Error(nameCheck.error);
      const mobCheck = validatePhone(container.querySelector('#prof-mobile').value, { label: 'Mobile number', required: false });
      if (!mobCheck.ok) throw new Error(mobCheck.error);

      await updateDoc(doc(db, 'users', profile.uid), {
        name: nameCheck.value,
        mobile: mobCheck.value
      });
      if (user) {
        try { await updateProfile(user, { displayName: nameCheck.value }); } catch {}
      }
      if (window.showAppToast) window.showAppToast('Profile updated!');
      if (onRefreshProfile) await onRefreshProfile();
    } catch (err) {
      errEl.innerHTML = `<div class="alert-err">${esc(err && err.message ? err.message : 'Could not update profile.')}</div>`;
      btn.disabled = false;
      btn.textContent = 'Save Personal Info';
    }
  });

  if (hasPasswordProvider) {
    const passMsg = container.querySelector('#prof-pass-msg');
    const resetToggles = () => {
      container.querySelectorAll('.pw-toggle').forEach((btn) => {
        const target = container.querySelector('#' + btn.dataset.target);
        if (target) target.type = 'password';
        btn.innerHTML = EYE_OPEN_SVG;
        btn.setAttribute('aria-label', 'Show password');
        btn.setAttribute('aria-pressed', 'false');
      });
    };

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

    container.querySelector('#prof-pass-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      passMsg.innerHTML = '';
      const curPass = container.querySelector('#prof-cur-pass').value;
      const newPass = container.querySelector('#prof-new-pass').value;
      const newPass2 = container.querySelector('#prof-new-pass2').value;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        passMsg.innerHTML = '<div class="alert-err">Changing your password requires an internet connection.</div>';
        return;
      }
      if (newPass.length < 6) {
        passMsg.innerHTML = '<div class="alert-err">New password must be at least 6 characters.</div>';
        return;
      }
      if (newPass !== newPass2) {
        passMsg.innerHTML = '<div class="alert-err">New passwords do not match.</div>';
        return;
      }
      if (newPass === curPass) {
        passMsg.innerHTML = '<div class="alert-err">New password must be different from your current password.</div>';
        return;
      }

      const btn = container.querySelector('#prof-pass-save');
      btn.disabled = true;
      btn.textContent = 'Updating...';
      try {
        if (!user || !user.email) throw new Error('Session expired. Please sign in again.');
        const cred = EmailAuthProvider.credential(user.email, curPass);
        await reauthenticateWithCredential(user, cred);
        await updatePassword(user, newPass);
        container.querySelector('#prof-pass-form').reset();
        resetToggles();
        passMsg.innerHTML = '<div class="alert-ok">Password updated successfully!</div>';
        if (window.showAppToast) window.showAppToast('Password updated!');
      } catch (err) {
        const code = err && err.code ? err.code : '';
        const text = (code === 'auth/wrong-password' || code === 'auth/invalid-credential')
          ? 'Current password is incorrect.'
          : (err && err.message ? err.message : 'Could not update password.').replace(/Firebase:\s*/i, '');
        passMsg.innerHTML = `<div class="alert-err">${esc(text)}</div>`;
      } finally {
        btn.disabled = false;
        btn.textContent = 'Update Password';
      }
    });

    const resetBtn = container.querySelector('#prof-reset-email');
    if (resetBtn) {
      resetBtn.addEventListener('click', async () => {
        passMsg.innerHTML = '';
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          passMsg.innerHTML = '<div class="alert-err">Password reset email requires an internet connection.</div>';
          return;
        }
        resetBtn.disabled = true;
        try {
          await sendPasswordResetEmail(auth, user.email);
          passMsg.innerHTML = '<div class="alert-ok">Password reset email sent. Check your inbox.</div>';
        } catch (err) {
          passMsg.innerHTML = `<div class="alert-err">${esc((err?.message || 'Could not send reset email.').replace(/Firebase:\s*/i, ''))}</div>`;
        } finally {
          resetBtn.disabled = false;
        }
      });
    }
  }
}
