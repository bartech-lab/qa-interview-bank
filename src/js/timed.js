// ---------- timed exam (idea 26, docs/phase8-spec.md) ----------
// The exam uses the quiz's deck, pos and shown, so the quiz keys (Space, 1 to 3) work; reveal() and rate() hand over here.
// Ratings stay in memory and are saved once, when the exam ends (Finish, time up or leaving the view).
const tx = { min: 30, start: 0, ended: 0, i: 0, rates: {}, open: new Set(), ask: false, done: true, tick: null, work: [] };
const RATED = { missed: "Didn't know", shaky: 'Shaky', known: 'Knew it' };
function txReset() { clearInterval(tx.tick); Object.assign(tx, { start: Date.now(), ended: 0, i: 0, rates: {}, open: new Set(), ask: false, done: false, tick: null, work: [] }); }
const txActive = () => round === 'timed' && !tx.done;
const txLeft = () => tx.start + tx.min * 60000 - Date.now();
function txPaint() {
  const el = $('tx-clock');
  if (!el || tx.done) { clearInterval(tx.tick); tx.tick = null; return; }
  const ms = txLeft();
  if (ms <= 0) return txEnd(true);
  el.textContent = clockText(Math.ceil(ms / 1000) * 1000);
  el.classList.toggle('over', ms <= 60000);
}
function renderTimed() {
  if (tx.done) return txSummary();
  const q = deck[tx.i], r = tx.rates[q.k], open = tx.open.has(q.k), left = deck.filter(x => !tx.rates[x.k]).length;
  pos = tx.i; shown = open;
  $('quiz').innerHTML = `<div class="qstage timed">
    <div class="qtop"><span>${tx.i + 1} / ${deck.length}</span><span class="grow"></span><span id="tx-clock" class="mock-timer" role="timer" aria-label="Time left"></span><button class="btn small" id="tx-finish" onclick="txFinish()">Finish</button></div>
    ${tx.ask ? `<div id="tx-ask" class="tx-ask callout warn"><span>${left === 1 ? '1 question has' : `${left} questions have`} no rating. Finish anyway?</span>
      <button class="btn miss" id="tx-yes" onclick="txEnd(true)">Yes, finish</button><button class="btn" id="tx-no" onclick="tx.ask=false;renderTimed()">Cancel</button></div>` : ''}
    <nav id="tx-map" class="tx-map" aria-label="Question map">${deck.map((x, k) => { const g = tx.rates[x.k];
      return `<button class="map-btn ${g ? 'r-' + g : ''}" aria-label="Question ${k + 1}, ${g ? RATED[g] : 'not rated'}"${k === tx.i ? ' aria-current="true"' : ''} onclick="txGo(${k})">${k + 1}</button>`; }).join('')}</nav>
    <div class="card panel qcard">${crumbs(q)}<h2 class="q-title">${inline(q.q)}</h2>${given(q)}
      ${open ? answer(q) : `<div class="reveal"><button class="btn primary" onclick="reveal()">Show answer <span class="kbd">Space</span></button></div>`}</div>
    ${open ? `<div class="rate">${[['missed', 'miss', 1], ['shaky', 'shaky', 2], ['known', 'hit', 3]].map(([g, c, n]) =>
      `<button class="btn ${c}" aria-pressed="${r === g}" onclick="rate('${g}')">${RATED[g]} <span class="kbd">${n}</span></button>`).join('')}</div>` : ''}
    ${left ? '' : '<p id="tx-done" class="tx-done">Every question is rated. Finish when you are ready.</p>'}
    <div class="navrow"><button class="btn" id="tx-prev" ${tx.i ? '' : 'disabled'} onclick="txGo(${tx.i - 1})">Previous</button><div class="grow"></div>
      <button class="btn" id="tx-next" ${tx.i < deck.length - 1 ? '' : 'disabled'} onclick="txGo(${tx.i + 1})">Next</button></div></div>`;
  txPaint();
  if (!tx.done && !tx.tick) tx.tick = setInterval(txPaint, 250);
}
function txGo(k) { if (k >= 0 && k < deck.length) { tx.i = k; renderTimed(); window.scrollTo(0, 0); } }
function txReveal() { tx.open.add(deck[tx.i].k); renderTimed(); }
// A rating can change until the end. The next question without a rating opens, counting on from this one and wrapping.
function txRate(g) {
  tx.rates[deck[tx.i].k] = g;
  for (let d = 1; d < deck.length; d++) { const k = (tx.i + d) % deck.length; if (!tx.rates[deck[k].k]) { tx.i = k; break; } }
  renderTimed();
}
function txFinish() { if (deck.every(q => tx.rates[q.k])) return txEnd(true); tx.ask = true; renderTimed(); }
// Saves each rated question once, in exam order, as one quiz rating. `show` false: the learner left the view, so no summary.
function txEnd(show) {
  if (tx.done) return;
  tx.done = true; clearInterval(tx.tick); tx.tick = null;
  tx.ended = Math.min(Date.now(), tx.start + tx.min * 60000);
  tx.work = deck.filter(q => tx.rates[q.k] !== 'known');
  const rated = deck.filter(q => tx.rates[q.k]);
  if (rated.length) update(s => rated.forEach(q => grade(s, q.k, tx.rates[q.k])));
  pos = deck.length; shown = false;
  overall();
  if (show) renderTimed();
}
function txSummary() {
  const n = deck.length, g = q => tx.rates[q.k], k = deck.filter(q => g(q) === 'known').length, order = f => f === CARDS ? Infinity : files.indexOf(f);
  const rows = [...new Set(deck.map(q => q.file))].map(f => {
    const qs = deck.filter(q => q.file === f), c = x => qs.filter(q => g(q) === x).length;
    return { f, n: qs.length, k: c('known'), s: c('shaky'), m: c('missed'), u: qs.filter(q => !g(q)).length, p: Math.round(100 * c('known') / qs.length) };
  }).sort((a, b) => a.p - b.p || order(a.f) - order(b.f));
  const w = tx.work.length;
  $('quiz').innerHTML = `<div class="qstage"><div class="card panel summary" id="tx-summary">
    <h2 class="sec-title">Exam finished</h2>
    <p id="tx-score" class="tx-score">Score: ${k} of ${n} (${Math.round(100 * k / n)}%)</p>
    <p id="tx-time" class="muted">Time used: ${clockText(tx.ended - tx.start)} of ${tx.min} min</p>
    <table id="tx-topics" class="tx-topics"><thead><tr><th>Topic</th><th>Knew it</th><th>Shaky</th><th>Didn't know</th><th>Not rated</th><th>Score</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td>${esc(fileMeta(r.f))}</td><td>${r.k}</td><td>${r.s}</td><td>${r.m}</td><td>${r.u}</td><td>${r.p}%</td></tr>`).join('')}</tbody></table>
    <div class="btn-row">
      ${w ? `<button class="btn primary" id="tx-again" onclick="startQuiz(tx.work)">Practise the ${w} to work on</button>` : ''}
      <button class="btn" id="tx-new" onclick="go('setup')">New exam</button></div></div></div>`;
  window.scrollTo(0, 0);
}
