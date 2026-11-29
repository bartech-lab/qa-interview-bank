// ---------- navigation ----------
let view = 'home', topic = null, current = null;
const filter = { text: '', core: false };
function go(v, arg) {
  stopRuns();  // another view hides the old one without removing it, so its runs are stopped here
  mockStop();
  if (txActive() && v !== 'quiz') txEnd(false);  // leaving a timed exam ends it and saves its ratings
  if (rh && !rh.done && v !== 'rh') { rhSpend(); clearInterval(rh.tick); rh.tick = null; rh.done = true; }  // leaving ends a rehearsal
  view = v;
  $('tab-learn').classList.toggle('on', v === 'home' || v === 'learn' || v === 'locators' || v === 'sheet' || v === 'shared');  // the locator drill lives under Learn
  $('tab-quiz').classList.toggle('on', v === 'setup' || v === 'quiz' || v === 'rh');
  $('tab-review').classList.toggle('on', v === 'review');
  $('locators').classList.toggle('hidden', v !== 'locators');
  $('review').classList.toggle('hidden', v !== 'review');
  $('home').classList.toggle('hidden', v !== 'home');
  $('learn').classList.toggle('hidden', v !== 'learn');
  $('sheet').classList.toggle('hidden', v !== 'sheet');
  $('shared').classList.toggle('hidden', v !== 'shared');
  $('quiz').classList.toggle('hidden', v !== 'setup' && v !== 'quiz' && v !== 'rh');
  if (v === 'home') renderHome();
  if (v === 'learn') { topic = arg; current = null; filter.text = ''; cardEdit = null; cardAsk = false; renderLearn(); }
  if (v === 'setup') renderSetup();
  if (v === 'review') renderReview();
  if (v === 'quiz') renderQuiz();
  if (v === 'locators') renderLocators();
  if (v === 'rh') renderRh();
  if (v === 'sheet') renderSheet();
  if (v === 'shared') renderShared();
  if (v !== 'learn' && v !== 'shared') setAddress(v === 'locators' ? 'locators' : '');  // Learn sets it per question in renderArticle, the shared list to its #set=
  overall(); window.scrollTo(0, 0);
}
// The address names what is shown (docs/phase6-spec.md, section 1 rule 8). Replaced, not added, so Back does not step through questions.
function setAddress(h) {
  const want = h ? '#' + h : '';
  if (location.hash !== want) history.replaceState(history.state, '', want || location.pathname + location.search);
}

