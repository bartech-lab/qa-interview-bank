// ---------- keys ----------
document.addEventListener('keydown', e => {
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.target.isContentEditable || e.ctrlKey || e.metaKey || e.altKey) return;  // contenteditable: the code editor
  if (view === 'quiz' && pos < deck.length) {
    if (e.key === ' ' && !shown) { e.preventDefault(); reveal(); }
    if (shown && ['1', '2', '3'].includes(e.key)) rate(['missed', 'shaky', 'known'][e.key - 1]);
  }
  if (view === 'learn' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    const list = learnList(), n = list[list.findIndex(q => q.i === current) + (e.key === 'ArrowRight' ? 1 : -1)];
    if (n) pick(n.i);
  }
});
// Another tab saved: show its changes. Saving does not depend on this event (see update()).
window.addEventListener('storage', e => {
  if (e.key !== STORE_KEY && e.key !== null) return;
  if (!saveFailed) store = read() || store;
  syncCards();
  overall();
  if (view === 'home') renderHome();
  if (view === 'review') renderReview();
  if (view === 'learn') { if (current === null) refresh(); else renderSide(); }
});
// Two themes (docs/phase2-spec.md, "Light and dark"): a saved choice, else the system's theme when the page opens.
const THEME_ICONS = {  // sun, moon
  light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  dark: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
};
function theme() {
  let t = null;
  try { t = localStorage.getItem(THEME_KEY); } catch (e) {}
  return t === 'light' || t === 'dark' ? t : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function showTheme() {
  const t = theme(), b = $('theme-btn'), name = t === 'dark' ? 'Dark' : 'Light';
  document.documentElement.dataset.theme = t;
  b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">${THEME_ICONS[t]}</svg>`;
  b.setAttribute('aria-label', `Theme: ${name}`); b.title = `Theme: ${name}. Click for ${t === 'dark' ? 'light' : 'dark'}.`;
  locRetheme();  // the drill's frozen page follows
}
function cycleTheme() {
  try { localStorage.setItem(THEME_KEY, theme() === 'dark' ? 'light' : 'dark'); } catch (e) {}
  showTheme();
}
showTheme();
// The questions are packed in the page: unpack them, then draw home and flag the page as ready (docs/phase3-spec.md).
async function boot() {
  let list;
  try { list = JSON.parse(await unpackText('data')); } catch (e) {
    $('home').innerHTML = '<p class="boot-error" role="alert">This browser cannot unpack the questions. Use a current Chrome, Edge, Firefox or Safari.</p>';
    return;
  }
  prepare(list);
  showSaveError();
  const asked = location.hash.slice(1);  // read first: going home clears the address
  go('home');
  openFromAddress(asked);
  document.documentElement.dataset.ready = '1';
  offlineSetup();
}
// Addresses other pages link to (docs/phase4-spec.md): #q0158 opens that question in Learn, #locators the locator drill (under Learn),
// #set=q0001-q0003,q0005 a shared list (docs/phase8-spec.md, session B).
// Anything else, or an unknown id, leaves home open.
function openFromAddress(h = location.hash.slice(1)) {
  if (h === 'locators') { go('locators'); return; }
  if (h.startsWith('set=')) { openShared(h.slice(4)); return; }
  const i = /^q\d{4}$/.test(h) ? Q.findIndex(q => q.id === h) : -1;
  if (i < 0) return;
  go('learn', Q[i].file);
  pick(i);
}
addEventListener('hashchange', () => { if (document.documentElement.dataset.ready === '1') openFromAddress(); });
boot();
