// Reusable accessible in-app confirmation & prompt dialogs

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function confirmDialog({ title = 'Confirm Action', message = '', confirmText = 'Confirm', cancelText = 'Cancel', danger = false } = {}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.style.zIndex = '1300';
    backdrop.innerHTML = `
      <div class="app-card app-card--accent modal-card view-enter" role="dialog" aria-modal="true" style="max-width:400px;">
        <h2 style="font-family:var(--font-display);font-size:19px;margin:0 0 8px;">${esc(title)}</h2>
        ${message ? `<p style="margin:0 0 18px;font-size:13.5px;color:var(--text-muted);line-height:1.5;">${esc(message)}</p>` : ''}
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <button type="button" class="btn btn-ghost js-dlg-cancel">${esc(cancelText)}</button>
          <button type="button" class="btn ${danger ? 'btn-soft' : 'btn-primary'} js-dlg-ok" style="${danger ? 'background:#FEE2E2;color:#B91C1C;border:1px solid #FCA5A5;' : ''}">${esc(confirmText)}</button>
        </div>
      </div>
    `;

    function close(val) {
      window.removeEventListener('keydown', onKey);
      backdrop.remove();
      resolve(val);
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(false); }
    }

    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(false); });
    backdrop.querySelector('.js-dlg-cancel').addEventListener('click', () => close(false));
    backdrop.querySelector('.js-dlg-ok').addEventListener('click', () => close(true));
    window.addEventListener('keydown', onKey);
    document.body.appendChild(backdrop);
    backdrop.querySelector('.js-dlg-ok').focus();
  });
}

export function promptDialog({ title = 'Enter Value', label = '', placeholder = '', defaultValue = '', confirmText = 'Save', cancelText = 'Cancel' } = {}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.style.zIndex = '1300';
    backdrop.innerHTML = `
      <div class="app-card app-card--accent modal-card view-enter" role="dialog" aria-modal="true" style="max-width:400px;">
        <h2 style="font-family:var(--font-display);font-size:19px;margin:0 0 12px;">${esc(title)}</h2>
        <form class="js-dlg-form">
          <div class="field">
            ${label ? `<label for="dlg-input">${esc(label)}</label>` : ''}
            <input id="dlg-input" class="input" type="text" value="${esc(defaultValue)}" placeholder="${esc(placeholder)}" autocomplete="off">
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;">
            <button type="button" class="btn btn-ghost js-dlg-cancel">${esc(cancelText)}</button>
            <button type="submit" class="btn btn-primary js-dlg-ok">${esc(confirmText)}</button>
          </div>
        </form>
      </div>
    `;

    const input = backdrop.querySelector('#dlg-input');
    function close(val) {
      window.removeEventListener('keydown', onKey);
      backdrop.remove();
      resolve(val);
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(null); }
    }

    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(null); });
    backdrop.querySelector('.js-dlg-cancel').addEventListener('click', () => close(null));
    backdrop.querySelector('.js-dlg-form').addEventListener('submit', (e) => {
      e.preventDefault();
      close(input.value);
    });
    window.addEventListener('keydown', onKey);
    document.body.appendChild(backdrop);
    input.focus();
    input.select();
  });
}
