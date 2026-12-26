/**
 * Warn before leaving a form with unsaved changes.
 *
 *   UnsavedGuard.watch('#edit-pet-form', "You haven't finished editing your pet details.");
 *   UnsavedGuard.markSaved();   // call right before redirecting after a successful save
 *   UnsavedGuard.markDirty("You haven't saved the safe zone you drew.");   // changes that aren't typing
 *
 * - Links inside the site (navbar, back buttons...) show a custom pop-up with the message.
 * - Closing the tab, refreshing or typing a new address shows the browser's own warning
 *   (browsers don't allow custom text there).
 */
const UnsavedGuard = (() => {
  let dirty = false;
  let message = "You haven't finished your changes.";
  let modal = null;

  const css = `
  .ug-backdrop {
    position: fixed; inset: 0; z-index: 3000; background: rgba(0, 0, 0, .6);
    display: flex; align-items: center; justify-content: center; padding: 16px;
    animation: ug-fade .15s ease-out;
  }
  .ug-box {
    background: var(--surface); color: var(--text); border: 1px solid var(--line); border-radius: var(--r-panel);
    width: 100%; max-width: 420px; box-shadow: var(--overlay-shadow); padding: 22px;
    animation: ug-pop .18s cubic-bezier(.2,.8,.2,1); font-family: var(--font);
  }
  .ug-title { font-weight: 700; font-size: 1.15rem; margin-bottom: 6px; }
  .ug-text  { color: var(--muted); font-size: .95rem; margin-bottom: 20px; }
  .ug-actions { display: flex; gap: 10px; }
  .ug-btn { flex: 1; border-radius: var(--r-control); padding: 10px 12px; font-weight: 600; font-size: .95rem; cursor: pointer; border: 1px solid transparent; }
  .ug-stay  { background: var(--action); color: white; }
  .ug-stay:hover { background: var(--action-hover); }
  .ug-leave { background: transparent; color: var(--bad); border-color: var(--line-strong); }
  .ug-leave:hover { background: var(--bad-tint); }
  @keyframes ug-fade { from { opacity: 0; } }
  @keyframes ug-pop  { from { opacity: 0; transform: scale(.95); } }`;

  function injectCss() {
    if (document.getElementById('ug-css')) return;
    const s = document.createElement('style');
    s.id = 'ug-css';
    s.textContent = css;
    document.head.appendChild(s);
  }

  function confirmLeave() {
    return new Promise(resolve => {
      injectCss();
      modal = document.createElement('div');
      modal.className = 'ug-backdrop';
      modal.innerHTML = `
        <div class="ug-box" role="alertdialog" aria-modal="true" aria-labelledby="ug-title" aria-describedby="ug-text">
          <div class="ug-title" id="ug-title">Leave this page?</div>
          <div class="ug-text" id="ug-text"></div>
          <div class="ug-actions">
            <button type="button" class="ug-btn ug-leave">Leave page</button>
            <button type="button" class="ug-btn ug-stay">Keep editing</button>
          </div>
        </div>`;
      modal.querySelector('.ug-text').textContent = `${message} Are you sure you want to leave?`;
      const close = (leave) => {
        document.removeEventListener('keydown', onKey);
        modal.remove(); modal = null;
        resolve(leave);
      };
      const onKey = e => { if (e.key === 'Escape') close(false); };
      modal.querySelector('.ug-stay').onclick  = () => close(false);
      modal.querySelector('.ug-leave').onclick = () => close(true);
      modal.addEventListener('click', e => { if (e.target === modal) close(false); });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(modal);
      modal.querySelector('.ug-stay').focus();
    });
  }

  // Links that leave the page
  document.addEventListener('click', async e => {
    if (!dirty || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href]');
    if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
    const href = a.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
    e.preventDefault();
    if (await confirmLeave()) {
      dirty = false;
      window.location.href = a.href;
    }
  }, true);

  // Close tab / refresh / back / typed address: browser's own dialog
  window.addEventListener('beforeunload', e => {
    if (!dirty) return;
    e.preventDefault();
    e.returnValue = '';   // required by some browsers to show the dialog
  });

  return {
    watch(formSelector, msg) {
      if (msg) message = msg;
      const form = document.querySelector(formSelector);
      if (!form) return;
      // Only real user edits count (not values filled in by the page when it loads)
      const markDirty = e => { if (e.isTrusted) dirty = true; };
      form.addEventListener('input', markDirty);
      form.addEventListener('change', markDirty);
    },
    // For changes that are not form typing (e.g. a shape drawn on a map)
    markDirty(msg) { if (msg) message = msg; dirty = true; },
    markSaved() { dirty = false; },
    isDirty() { return dirty; },
    // For buttons that navigate with JavaScript: await UnsavedGuard.confirm() before leaving
    async confirm() {
      if (!dirty) return true;
      const ok = await confirmLeave();
      if (ok) dirty = false;
      return ok;
    }
  };
})();
