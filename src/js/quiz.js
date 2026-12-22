// ---------- quiz ----------
const qs = { topics: new Set(), tier: 'Core', size: 20, onlyNew: true, mode: 'quiz', src: 'list', role: null };
let deck = [], pos = 0, shown = false, result = { hit: [], shaky: [], miss: [], sure: [] };
let conf = null;  // this question's confidence pick before reveal: 'sure', 'unsure', 'guess' or null (docs/phase7-spec.md)
// Which questions the topic source allows (docs/phase6-spec.md, section 3): the topic list, a role preset or a job ad.
function inSource(q) {
  if (qs.src === 'role') { const r = ROLES[qs.role]; return !!r && !q.own && (r.files.includes(q.file) || r.slugs.includes(q.slug)); }
  if (qs.src === 'job') return !q.own && ad.ticked.has(q.slug);
  return !qs.topics.size || qs.topics.has(q.file);
}
function pool() {
  const tiers = { Core: ['Core'], Standard: ['Core', 'Standard'], All: ['Core', 'Standard', 'Niche'] }[qs.tier];
  return Q.filter(q => inSource(q) && (q.own || tiers.includes(q.tier)) && (!qs.onlyNew || !known(q)));  // a tier choice never drops a card
}
// All topics is the empty pick. Picking every chip by hand is the same, so the picks are cleared (docs/phase8-spec.md).
const topicChips = () => [...files, ...(cardList().length ? [CARDS] : [])];
function toggleTopic(f) { qs.topics.has(f) ? qs.topics.delete(f) : qs.topics.add(f); if (topicChips().every(x => qs.topics.has(x))) qs.topics.clear(); renderSetup(); }
const pressed = (on, id, label, click, cls = 'chip') => `<button class="${cls} ${on ? 'on' : ''}"${id ? ` id="${id}"` : ''} aria-pressed="${on}" onclick="${click}">${label}</button>`;
function renderSetup() {
  const modes = `<div class="chips modes" role="group" aria-label="Mode">${[['quiz', 'Quiz'], ['mock', 'Mock interview'], ['timed', 'Timed exam'], ['code', 'Live-coding rehearsal']]
    .map(([m, l]) => pressed(qs.mode === m, `mode-${m}`, l, `qs.mode='${m}';renderSetup()`)).join('')}</div>`;
  const intro = { quiz: 'One question at a time. Say your answer out loud, reveal it, then be honest: did you know it?',
    timed: 'A set of questions against one clock. Move freely with the question map, rate each answer, and see a score per topic at the end.',
    mock: 'Like a real interview: a clock runs while you answer out loud or type. Then check the structure of your answer and the model answer.',
    code: 'Up to five coding tasks against one clock, with prompts to think out loud as you would in a live-coding round.' }[qs.mode];
  if (qs.mode === 'code') { $('quiz').innerHTML = `<div class="wrap"><div class="card panel setup"><h2 class="sec-title">Practise</h2>${modes}<p class="muted flush">${intro}</p>${rhSetup()}</div></div>`; return; }
  const n = pool().length, ready = qs.src !== 'role' || qs.role;
  const chips = [...files.map(f => [f, fileMeta(f)]), ...(cardList().length ? [[CARDS, 'My cards']] : [])];
  const source = {
    list: `<div class="chips">${pressed(!qs.topics.size, 'topic-all', 'All topics', 'qs.topics.clear();renderSetup()')}${chips.map(([f, l]) => pressed(qs.topics.has(f), '', esc(l), `toggleTopic('${f}')`)).join('')}</div>`,
    role: `<div class="chips">${Object.keys(ROLES).map(r => pressed(qs.role === r, '', r, `qs.role='${r}';renderSetup()`, 'chip role-btn')).join('')}</div>
      ${qs.role ? `<p id="role-count" class="small">${esc(qs.role)}: ${plural(n, 'question')}</p>` : '<p class="muted small">Pick the role you are interviewing for.</p>'}`,
    job: adPanel(),
  }[qs.src];
  $('quiz').innerHTML = `<div class="wrap"><div class="card panel setup">
    <h2 class="sec-title">Practise</h2>${modes}<p class="muted flush">${intro}</p>
    <h3 class="sub-title">Topics</h3>
    <div class="chips srcs" role="group" aria-label="Pick topics by">${[['list', 'Topic list'], ['role', 'Role'], ['job', 'Job ad']].map(([v, l]) => pressed(qs.src === v, `src-${v}`, l, `qs.src='${v}';renderSetup()`, 'chip src')).join('')}</div>
    ${source}
    <h3 class="sub-title">Which questions ${infoTiers()}</h3>
    <div class="chips">${[['Core', 'Core only (most asked)'], ['Standard', 'Core + Standard'], ['All', 'Everything']].map(([v, l]) => `<button class="chip ${qs.tier === v ? 'on' : ''}" onclick="qs.tier='${v}';renderSetup()">${l}</button>`).join('')}</div>
    ${qs.mode === 'timed' ? `<h3 class="sub-title">Time limit</h3><div class="chips">${[15, 30, 60].map(m => pressed(tx.min === m, `tx-min-${m}`, `${m} min`, `tx.min=${m};renderSetup()`)).join('')}</div>` : ''}
    <h3 class="sub-title">How many</h3>
    <div class="chips">${[10, 20, 50, 0].map(v => `<button class="chip ${qs.size === v ? 'on' : ''}" onclick="qs.size=${v};renderSetup()">${v || 'All'}</button>`).join('')}</div>
    <h3 class="sub-title">Options</h3>
    <label class="switch"><input type="checkbox" ${qs.onlyNew ? 'checked' : ''} onchange="qs.onlyNew=this.checked;renderSetup()"> Skip questions I already know</label>
    <div class="startrow"><button class="btn primary" id="start-btn" ${n && ready ? '' : 'disabled'} onclick="startQuiz()">${qs.mode === 'mock' ? `Start mock interview (${Math.min(n, qs.size || n)} questions)` : qs.mode === 'timed' ? `Start timed exam (${Math.min(n, qs.size || n)} questions, ${tx.min} min)` : `Start ${Math.min(n, qs.size || n)} questions`}</button>
      <span class="muted small">${n} match these settings</span></div></div></div>`;
}
// The daily mix keeps its order (reviews first, then new questions); every other quiz is shuffled.
// round: 'mix' (the daily mix, in order), 'more' (Keep going) or 'quiz' (anything else, shuffled).
let round = 'quiz';
function startQuiz(list, inOrder) {
  round = inOrder ? 'mix' : !list && qs.mode === 'mock' ? 'mock' : !list && qs.mode === 'timed' ? 'timed' : 'quiz';
  if (round === 'mock') mockReset();
  if (round === 'timed') txReset();
  deck = list ? list.slice() : pool();
  if (!inOrder) for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  if (!list && qs.size) deck = deck.slice(0, qs.size);
  pos = 0; shown = false; conf = null; result = { hit: [], shaky: [], miss: [], sure: [] }; go('quiz');
}
// Keep going: one question at a time in the order of picking, with no count, until End or until none is left.
function keepGoing() {
  const q = nextExtra();
  if (!q) return;
  round = 'more'; deck = [q]; pos = 0; shown = false; conf = null; result = { hit: [], shaky: [], miss: [], sure: [] }; go('quiz');
}
function endRound() { if (round !== 'more') return go('setup'); deck = deck.slice(0, pos); renderSummary(); }
function renderQuiz() {
  if (round === 'timed') return renderTimed();
  if (pos >= deck.length) return renderSummary();
  if (round === 'mock') return renderMock();
  const q = deck[pos];
  $('quiz').innerHTML = `<div class="qstage">
    <div class="qtop"><span>${round === 'more' ? `${pos} answered` : `${pos + 1} / ${deck.length}`}</span>${roundBar()}<button class="btn small" onclick="endRound()">End</button></div>
    <div class="card panel qcard">${crumbs(q)}<h2 class="q-title">${inline(q.q)}</h2>${given(q)}
      ${shown ? `${conf ? `<p id="conf-said" class="conf-said">You said: ${CONF[conf]}</p>` : ''}${leechNote(q, true)}${answer(q, true)}` : `<div class="reveal"><p class="muted">Answer out loud first. Then check yourself.</p>
        <div class="reveal-row"><button class="btn primary" onclick="reveal()">Show answer <span class="kbd">Space</span></button>
        <div class="conf" role="group" aria-label="How sure are you?"><span class="conf-lbl" aria-hidden="true">How sure are you?</span>${Object.entries(CONF).map(([c, l]) => `<button class="btn" onclick="conf='${c}';reveal()">${l}</button>`).join('')}</div></div></div>`}</div></div>
    ${shown ? `<div class="rate"><button class="btn miss" onclick="rate('missed')">Didn't know <span class="kbd">1</span></button>
      <button class="btn shaky" onclick="rate('shaky')">Shaky <span class="kbd">2</span></button>
      <button class="btn hit" onclick="rate('known')">Knew it <span class="kbd">3</span></button></div>` : ''}`;
  window.scrollTo(0, 0);
}
// The round so far: knew it, shaky and didn't know as parts of the whole round.
function roundBar() {
  const [h, s, m] = [result.hit.length, result.shaky.length, result.miss.length], all = round === 'more' ? Math.max(h + s + m, 1) : deck.length;
  const w = n => (100 * n / all).toFixed(1) + '%';
  return `<span class="bar" role="img" aria-label="${h} knew it, ${s} shaky, ${m} didn't know"><i class="k" style="width:${w(h)}"></i><i class="s" style="width:${w(s)}"></i><i class="m" style="width:${w(m)}"></i></span>`;
}
const CONF = { sure: 'Sure', unsure: 'Unsure', guess: 'Guess' };
// A question not known LEECH times or more asks for a slow read and a note (idea 22). In the quiz it carries a note box.
function leechNote(q, box) {
  const n = store.fails[q.k] || 0;
  if (n < LEECH) return '';
  return `<div class="leech callout bad" role="note"><p>You didn't know this ${n} times. Read the whole answer slowly, follow-ups included, and write a note in your own words.</p>
    ${box ? `<textarea class="note" aria-label="My note" rows="2" placeholder="My note" oninput="noteSave('${q.k}', this.value)">${esc(store.notes[q.k] || '')}</textarea>` : ''}</div>`;
}
function reveal() { if (round === 'timed') return txReveal(); if (round === 'mock') return mockShow(); fuShown = 0; shown = true; renderQuiz(); }
function rate(g) {
  if (round === 'timed') return txRate(g);
  const q = deck[pos];
  update(s => grade(s, q.k, g, conf));
  if (round === 'mock') mockRated(q);
  result[{ known: 'hit', shaky: 'shaky', missed: 'miss' }[g]].push(q);
  if (g === 'missed' && conf === 'sure') result.sure.push(q);
  overall(); pos++; shown = false; conf = null;
  if (round === 'more' && pos >= deck.length) { const n = nextExtra(new Set(deck.map(d => d.k))); if (n) deck.push(n); }
  renderQuiz();
}
function renderSummary() {
  const more = round !== 'quiz' && !todayMix().some(q => !doneToday(q)) && nextExtra();
  const h = result.hit.length, again = [...result.sure, ...result.shaky, ...result.miss.filter(q => !result.sure.includes(q))], m = again.length, pct = h + m ? Math.round(100 * h / (h + m)) : 0;
  $('quiz').innerHTML = `<div class="qstage"><div class="card panel summary">
    <h2 class="sec-title">Round finished</h2>
    <div class="stats3"><div><b>${h}</b><span class="muted">knew it</span></div><div><b>${m}</b><span class="muted">to review</span></div><div><b>${pct}%</b><span class="muted">score</span></div></div>
    ${m ? `<ul class="missed">${again.map(q => `<li>${result.shaky.includes(q) ? '<span class="tag Shaky">Shaky</span>' : `<span class="tag Missed">Didn't know</span>`}${result.sure.includes(q) ? '<span class="tag Was-sure">Was sure</span>' : ''}<span>${inline(q.q)}</span></li>`).join('')}</ul>` : ''}
    <div class="btn-row">
      ${more ? `<button class="btn primary" onclick="keepGoing()">Keep going</button>` : ''}
      ${m ? `<button class="btn ${more ? '' : 'primary'}" onclick="startQuiz([...result.shaky, ...result.miss])">Repeat the ${m} to review</button>` : ''}
      <button class="btn" onclick="go('setup')">New round</button></div>${round === 'mock' ? mockSummary() : ''}</div></div>`;
}

