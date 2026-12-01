// ---------- spaced review: boxes wait 1, 3, 7, 14 and 30 days (docs/phase2-spec.md) ----------
const BOX_DAYS = [1, 3, 7, 14, 30];
const markOf = (s, id) => MARKS.find(m => s[m][id]) || null;
// g is 'known' (knew it), 'shaky' or 'missed' (didn't know). s is the progress being changed inside update().
// conf is the quiz's confidence pick ('sure', 'unsure', 'guess' or null): Sure then Didn't know is a confident miss (docs/phase7-spec.md).
const LEECH = 3;  // Didn't know this many times since the last Knew it: the page asks for a slow read and a note
function grade(s, id, g, conf = null) {
  const t = today(), e = s.srs[id];
  const box = g === 'known' ? (e ? Math.min(e.box + 1, 4) : 1) : g === 'shaky' ? (e ? Math.max(e.box - 1, 0) : 0) : 0;
  let due = addDays(t, BOX_DAYS[box]);
  if (s.exam && daysBetween(t, s.exam) >= 2 && addDays(s.exam, -1) < due) due = addDays(s.exam, -1);  // last review a day before the interview
  MARKS.forEach(m => delete s[m][id]);
  s[g][id] = 1; s.srs[id] = { box, last: t, due };
  if (g === 'missed' && conf === 'sure') s.sure[id] = 1; else delete s.sure[id];
  if (g === 'missed') s.fails[id] = Math.min((s.fails[id] || 0) + 1, 1000000); else if (g === 'known') delete s.fails[id];
  s.days[t] = Math.min((s.days[t] || 0) + 1, 1000000);  // the activity heatmap; days more than 370 days back are dropped
  const oldest = addDays(t, -370);
  for (const d of Object.keys(s.days)) if (d < oldest) delete s.days[d];
}
function unmark(s, id) { MARKS.forEach(m => delete s[m][id]); delete s.srs[id]; delete s.sure[id]; delete s.fails[id]; }
const isDue = (s, id, t) => !!s.srs[id] && s.srs[id].due <= t;
// Due order: confident misses first, then the oldest due date (sort is stable, so ties keep bank order).
const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
const byDue = s => (a, b) => (!!s.sure[b.k] - !!s.sure[a.k]) || cmp(s.srs[a.k].due, s.srs[b.k].due);
// Weakest first, used only to spread a backlog: confident misses, then the lowest box, then the oldest due date.
const byWeak = s => (a, b) => (!!s.sure[b.k] - !!s.sure[a.k]) || s.srs[a.k].box - s.srs[b.k].box || cmp(s.srs[a.k].due, s.srs[b.k].due);
const dueList = (s, t) => Q.filter(q => isDue(s, q.k, t)).sort(byDue(s));

// ---------- daily mix ----------
function seeded(text) {  // FNV-1a hash of the text seeds mulberry32
  let a = 2166136261;
  for (const c of text) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  return () => { a = (a + 0x6D2B79F5) >>> 0; let x = a; x = Math.imul(x ^ x >>> 15, x | 1); x ^= x + Math.imul(x ^ x >>> 7, x | 61); return ((x ^ x >>> 14) >>> 0) / 4294967296; };
}
function shuffled(list, rnd) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
// The order of picking: due first, then shaky, then missed, then unseen questions of each tier taken one topic at a time.
// The shuffle is seeded by the day, so the same day and progress give the same order.
function pickOrder(s, t, tiers) {
  const rnd = seeded(t), unseen = q => !markOf(s, q.k) && !s.srs[q.k], picked = dueList(s, t).map(q => q.k);
  picked.push(...Q.filter(q => s.shaky[q.k]).map(q => q.k), ...Q.filter(q => s.missed[q.k]).map(q => q.k));
  for (const tier of tiers) {
    const piles = shuffled(files, rnd).map(f => shuffled(Q.filter(q => q.file === f && q.tier === tier && unseen(q)), rnd));
    for (let n = 0; piles.some(p => p.length > n); n++) piles.forEach(p => { if (p[n]) picked.push(p[n].k); });
  }
  return [...new Set(picked)];
}
const buildMix = (s, t) => pickOrder(s, t, ['Core', 'Standard']).slice(0, s.mixSize);
let byId = {};  // id -> question, set by prepare()
function todayMix() {
  const t = today(), ids = store.mix && store.mix.day === t ? store.mix.ids : buildMix(store, t);
  return ids.map(id => byId[id]).filter(Boolean);
}
const doneToday = q => !!store.srs[q.k] && store.srs[q.k].last === today();
// Keep going: the next question in the order of picking (Niche last) not rated today and not in `skip` (asked this round).
function nextExtra(skip = new Set()) {
  const t = today(), id = pickOrder(store, t, ['Core', 'Standard', 'Niche']).find(k => !skip.has(k) && !(store.srs[k] && store.srs[k].last === t));
  return id ? byId[id] : null;
}
// Questions outside today's mix rated today: Keep going, other quizzes and Learn marks.
function extraToday() {
  const mix = new Set(todayMix().map(q => q.k)), t = today();
  return Q.filter(q => !mix.has(q.k) && store.srs[q.k] && store.srs[q.k].last === t).length;
}

// ---------- backlog after a break (idea 23) ----------
// Due questions outside today's mix. Spread them gives each a day from tomorrow on, weakest first, at the daily goal per day,
// never past the day before an interview. An interview today or tomorrow leaves no room: no offer then.
function backlogPlan(s, t) {
  const mix = new Set(s.mix && s.mix.day === t ? s.mix.ids : []), list = dueList(s, t).filter(q => !mix.has(q.k)).sort(byWeak(s));
  const left = s.exam ? daysBetween(t, s.exam) : -1, n = list.length;
  if (n <= s.mixSize || left === 0 || left === 1) return null;
  let days = Math.ceil(n / s.mixSize), per = s.mixSize;
  if (left >= 2 && days > left - 1) { days = left - 1; per = Math.ceil(n / days); }
  return { list, n, days, per };
}
let spreadDone = null;  // what the last Spread them did, shown until home is drawn again
function spreadBacklog() {
  let done = null;
  update(s => { const t = today(), b = backlogPlan(s, t); if (!b) return;
    b.list.forEach((q, i) => { s.srs[q.k].due = addDays(t, 1 + Math.floor(i / b.per)); });
    done = b; });
  spreadDone = done; overall(); renderHome();
}
function backlogText() {
  if (spreadDone) return `<p>Spread ${plural(spreadDone.n, 'review')} over the next ${plural(spreadDone.days, 'day')}.</p>`;
  const b = backlogPlan(store, today());
  return b ? `<p>${b.n} more reviews are due beyond today's mix. Spread them over the next ${plural(b.days, 'day')}, weakest first?</p>
    <button class="btn" id="spread-btn" onclick="spreadBacklog()">Spread them</button>` : '';
}
function setMixSize(n) { update(s => { s.mixSize = n; s.mix = { day: today(), ids: buildMix(s, today()) }; }); renderHome(); }

// ---------- interview date ----------
function setExam(value) { update(s => { s.exam = isDay(value) ? value : null; pullForward(s); }); showExam(); }
// Updates the interview row in place. Chromium reports an empty value part-way through retyping one part of the date,
// so the field itself is never redrawn while it has focus, or the half-typed edit would be lost and the date cleared.
function showExam() {
  const field = $('exam-date'), [line, pace] = examLines();
  if (!field) return;
  $('exam-line').textContent = line;
  $('exam-pace').textContent = pace; $('exam-pace').hidden = !pace;
  $('exam-clear').disabled = !store.exam;
  if (document.activeElement !== field) field.value = store.exam || '';
}
// Reviews due after the interview are spread over tomorrow to the day before it; each keeps its old date in `was`,
// so the next date (or Clear) first puts every one back. A date field can report part-typed dates, so this must undo cleanly.
function pullForward(s) {
  for (const e of Object.values(s.srs)) if ('was' in e) { if (isDay(e.was)) e.due = e.was; delete e.was; }
  const t = today(), left = s.exam ? daysBetween(t, s.exam) : 0, last = s.exam && addDays(s.exam, -1);
  if (left < 2) return;
  Q.filter(q => s.srs[q.k] && s.srs[q.k].due > last).forEach((q, i) => { const e = s.srs[q.k]; e.was = e.due; e.due = addDays(t, 1 + i % (left - 1)); });
}
function examLines() {
  const e = store.exam, t = today();
  if (!e) return ['No interview date set', ''];
  const left = daysBetween(t, e);
  if (left < 0) return [`The interview on ${longDay(e)} has passed`, ''];
  if (left === 0) return [`Interview today, ${longDay(e)}`, ''];
  const unseenCore = Q.filter(q => q.tier === 'Core' && !markOf(store, q.k) && !store.srs[q.k]).length;
  return [left === 1 ? `Interview tomorrow, ${longDay(e)}` : `Interview on ${longDay(e)}, in ${left} days`,
    unseenCore ? `To see every unseen Core question: ${Math.ceil(unseenCore / left)} a day` : ''];
}

// ---------- Today on home: the daily mix as a deck of cards ----------
// What the rest of today's mix holds. A question to review has a mark or a review entry; a new one has neither.
function mixIntro(mix, next) {
  const left = mix.filter(q => !doneToday(q)), review = left.filter(q => markOf(store, q.k) || store.srs[q.k]).length;
  if (!left.length) return next ? "You reached today's goal. Keep going for more, or stop here." : 'Nothing left today. A new mix is ready tomorrow.';
  if (!hasProgress(store)) return `Today's ${mix.length} questions are Core questions, taken from the topics in turn.`;
  if (review === left.length) return "Today's mix is questions to review.";
  return review ? "Today's mix starts with questions to review, then new ones." : "Today's mix is new questions, taken from the topics in turn.";
}
function todayCard() {
  const mix = todayMix(), done = mix.filter(doneToday).length, inMix = mix.find(q => !doneToday(q)), next = inMix || nextExtra();
  const extra = extraToday(), [line, pace] = examLines(), backlog = backlogText();
  const button = inMix ? `onclick="startQuiz(todayMix().filter(q => !doneToday(q)), true)">${done ? 'Continue the daily mix' : 'Start the daily mix'}`
    : next ? `onclick="keepGoing()">Keep going` : 'disabled>Nothing left today';
  return `<section id="today" class="deck" aria-label="Today">
    <div class="deck-head"><h1>Daily mix</h1><p id="mix-intro">${mixIntro(mix, next)}</p></div>
    <div class="stack"><div id="mix-card" class="icard">${next
      ? `<div class="icard-head"><span>${esc(fileMeta(next.file))}</span>${tierBadge(next.tier)}</div><p class="icard-q">${inline(next.q)}</p>`
      : `<div class="icard-head"><span>Daily mix</span></div><p class="icard-q icard-done">That's every card for today.</p>`}</div></div>
    <div class="deck-act"><p class="mix-count"><span id="mix-progress">${done} / ${mix.length} done today</span> <span id="mix-extra" ${extra ? '' : 'hidden'}>plus ${extra} more</span></p>
      <div class="deck-ctl"><button class="btn primary large" id="mix-start" ${button}</button>
        <label class="goal">Daily goal <select id="mix-size" aria-label="Daily goal" onchange="setMixSize(+this.value)">${[5, 10, 20].map(n => `<option value="${n}" ${store.mixSize === n ? 'selected' : ''}>${n} a day</option>`).join('')}</select></label></div>
      <div class="exam"><label for="exam-date">Interview date</label>
        <input type="date" id="exam-date" value="${store.exam || ''}" onchange="setExam(this.value)">
        <button class="btn" id="exam-clear" ${store.exam ? '' : 'disabled'} onclick="setExam('')">Clear</button>
        <span class="exam-txt"><span id="exam-line">${line}</span><span id="exam-pace" ${pace ? '' : 'hidden'}>${pace}</span></span></div>
      ${backlog ? `<div id="backlog" class="backlog callout warn">${backlog}</div>` : ''}</div>
  </section>`;
}

// ---------- Review view ----------
const rf = { by: 'All', topic: '' };
const LABEL = { Missed: "Didn't know" }, label = w => LABEL[w] || w;  // the saved key stays `missed`
const WHY = { Due: (s, q, t) => isDue(s, q.k, t), Shaky: (s, q) => !!s.shaky[q.k], Missed: (s, q) => !!s.missed[q.k], 'With note': (s, q) => !!s.notes[q.k],
  'Was sure': (s, q) => !!s.sure[q.k], 'Keeps slipping': (s, q) => (s.fails[q.k] || 0) >= LEECH };
function queue() {
  const t = today(), test = rf.by === 'All' ? (s, q) => Object.values(WHY).some(w => w(s, q, t)) : WHY[rf.by];
  const list = Q.filter(q => (!rf.topic || q.file === rf.topic) && test(store, q, t));
  return [...list.filter(q => isDue(store, q.k, t)).sort(byDue(store)), ...list.filter(q => !isDue(store, q.k, t))];
}
function renderReview() {
  const list = queue(), t = today();
  const tags = q => Object.keys(WHY).filter(w => WHY[w](store, q, t)).map(w => `<span class="tag ${w.replace(/ /g, '-')}">${label(w)}</span>`).join('');
  $('review').innerHTML = `<div class="wrap"><div class="card panel setup review">
    <h2 class="sec-title">Review</h2><p class="muted flush">Questions that are due again, that you rated Shaky or Didn't know, or that carry your note. Was sure: you were sure, then didn't know. Keeps slipping: you didn't know it ${LEECH} times or more.</p>
    <div class="chips rq-filters">${['All', ...Object.keys(WHY)].map(w => `<button class="chip ${rf.by === w ? 'on' : ''}" aria-pressed="${rf.by === w}" onclick="rf.by='${w}';renderReview()">${label(w)}</button>`).join('')}</div>
    <select id="rq-topic" aria-label="Topic" onchange="rf.topic=this.value;renderReview()"><option value="">All topics</option>${files.map(f => `<option value="${f}" ${rf.topic === f ? 'selected' : ''}>${esc(fileMeta(f))}</option>`).join('')}</select>
    ${list.length ? `<div class="startrow"><button class="btn primary" onclick="startQuiz(queue())">Quiz these ${list.length}</button></div>
      <div class="rq-list ruled">${list.map(q => `<button class="rq-row" data-id="${q.k}" onclick="openQuestion(${q.i})"><span class="rq-q">${inline(q.q)}</span><span class="rq-meta">${tags(q)}<span class="muted small">${esc(fileMeta(q.file))}</span></span></button>`).join('')}</div>`
    : `<p class="empty">Nothing to review here yet. Questions you rate Shaky or Didn't know, or write a note on, show up here, and so do questions due again.</p>
       <button class="btn" onclick="go('setup')">Start a quiz</button>`}</div></div>`;
}
function openQuestion(i) { filter.core = false; go('learn', Q[i].file); pick(i); }
