import { getFirestoreModule } from '../firebase.js';

export function renderSetup(container, { user, onComplete, onSignOut }) {
  container.innerHTML = `
    <div class="auth-stage view-enter">
      <div class="auth-topbar">
        <span class="brand" style="font-size:15px;">
          <span class="brand-mark"><img src="icons/Icon-192.png" alt="POS Podda"></span>
          <span>Shop Setup</span>
        </span>
        <button type="button" id="setup-signout" class="btn btn-ghost" style="padding:8px 14px;font-size:12.5px;">Sign Out</button>
      </div>

      <div class="app-card app-card--accent auth-card">
        <div class="auth-3d-head">
          <img src="assets/3d/naya-book.png" alt="Setup Shop">
          <h1 style="font-family:var(--font-display);font-size:24px;margin:0 0 4px;">Create Your Shop</h1>
          <p style="margin:0;font-size:13.5px;color:var(--text-muted);">Start your 14-day free POS Podda trial.</p>
        </div>

        <div id="setup-err"></div>

        <form id="setup-form">
          <div class="field">
            <label for="shop-name">Shop / Business Name</label>
            <input id="shop-name" class="input" type="text" required placeholder="e.g. Perera Super Mart">
          </div>
          <div class="field">
            <label for="owner-name">Your Name</label>
            <input id="owner-name" class="input" type="text" required value="${(user.displayName || '').replace(/"/g, '&quot;')}" placeholder="Full name">
          </div>
          <div class="field">
            <label for="shop-mobile">Mobile Number (Sri Lanka)</label>
            <input id="shop-mobile" class="input" type="tel" required placeholder="0771234567">
          </div>
          <div class="field">
            <label for="shop-addr">Shop Address (Optional, printed on bills)</label>
            <input id="shop-addr" class="input" type="text" placeholder="No. 12, Main Street, Colombo">
          </div>
          <button type="submit" id="setup-submit" class="btn btn-primary" style="width:100%;padding:13px;">Launch My POS Counter</button>
        </form>
      </div>
    </div>
  `;

  container.querySelector('#setup-signout').addEventListener('click', onSignOut);

  container.querySelector('#setup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = container.querySelector('#setup-submit');
    const errBox = container.querySelector('#setup-err');
    errBox.innerHTML = '';
    btn.disabled = true;
    btn.textContent = 'Setting up shop...';

    try {
      const { db, doc, getDoc, setDoc, writeBatch, Timestamp } = await getFirestoreModule();
      const shopName = container.querySelector('#shop-name').value.trim();
      const ownerName = container.querySelector('#owner-name').value.trim();
      const mobile = container.querySelector('#shop-mobile').value.trim();
      const address = container.querySelector('#shop-addr').value.trim();

      const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
      const arr = new Uint8Array(6);
      if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(arr);
      else for (let i = 0; i < 6; i++) arr[i] = Math.floor(Math.random() * 256);
      const shopCode = Array.from(arr, (b) => chars[b % chars.length]).join('');

      const emailLower = (user.email || '').trim().toLowerCase();
      let trialDoc = null;
      if (emailLower) {
        try { trialDoc = await getDoc(doc(db, 'trial_history', emailLower)); } catch {}
      }
      const deviceClaimed = Boolean(localStorage.getItem('pospodda_trial_claimed_v1'));
      const canClaimTrial = Boolean(emailLower) && !(trialDoc && trialDoc.exists()) && !deviceClaimed;

      const baseProfile = {
        uid: user.uid,
        email: user.email || '',
        name: ownerName,
        mobile,
        role: 'owner',
        shopId: user.uid,
        shopCode,
        permissions: {},
        shopName,
        shopAddress: address,
        shopMobile: mobile,
        isVatRegistered: false,
        vatPercentage: 18.0,
        isActive: true,
        isDeleted: false,
        isVerified: true,
        welcomeSent: false
      };

      let profileData;
      if (canClaimTrial) {
        const trialExpiryTs = Timestamp.fromDate(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000));
        profileData = {
          ...baseProfile,
          plan: 'trial',
          currentPlan: 'trial',
          subscriptionStatus: 'active',
          billingCycle: 'trial',
          expiryDate: trialExpiryTs
        };
        const batch = writeBatch(db);
        batch.set(doc(db, 'users', user.uid), profileData);
        batch.set(doc(db, 'trial_history', emailLower), {
          email: emailLower,
          uid: user.uid,
          hasUsedTrial: true,
          accountDeleted: false,
          trialExpiryDate: trialExpiryTs
        });
        await batch.commit();
        try { localStorage.setItem('pospodda_trial_claimed_v1', emailLower); } catch {}
      } else {
        profileData = {
          ...baseProfile,
          plan: 'free',
          currentPlan: 'free',
          subscriptionStatus: 'expired',
          billingCycle: 'trial',
          expiryDate: null
        };
        await setDoc(doc(db, 'users', user.uid), profileData);
        if (window.showAppToast) {
          window.showAppToast('A free trial was already used on this email or device. Choose a plan to activate your shop.', true);
        }
      }

      onComplete(profileData);
    } catch (err) {
      errBox.innerHTML = '<div class="alert-err"></div>';
      errBox.firstElementChild.textContent = err && err.message ? err.message : 'Failed to create shop profile.';
      btn.disabled = false;
      btn.textContent = 'Launch My POS Counter';
    }
  });
}
