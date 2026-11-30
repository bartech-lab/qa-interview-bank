// ---------- home ----------
function renderHome() {
  if (!store.mix || store.mix.day !== today()) update(() => {});  // save today's daily mix, so every tab and reload sees the same set
  $('home').innerHTML = `${todayCard()}${planSection()}${readySection()}
    <section class="toc ${gq.trim() ? 'searching' : ''}" aria-labelledby="toc-title"><h2 id="toc-title" class="sec-title">Topics</h2>${gsearchBox()}
      <div class="toc-list ruled">${files.map(topicRow).join('')}</div>
      <div class="toc-note">Each bar shows the questions you know, find shaky or didn't know, out of all questions in the topic. ${tierBadge('Core')} questions are the most asked in QA job ads. ${infoTiers()}</div></section>
    ${activitySection()}${myCardsSection()}
    <footer class="homefoot"><div id="backuprow">${backupRow()}</div><div class="resetrow" id="resetrow">${resetRow(false)}</div>
      <p class="muted small" id="data-version" data-version="${esc(DATA_VERSION)}" title="Question set ${esc(DATA_VERSION)}">${versionText()}</p>
      ${APP_VERSION ? `<p class="muted small" id="app-version"><a href="${REPO}/releases/tag/${esc(APP_VERSION.tag)}" target="_blank" rel="noopener">Version ${esc(APP_VERSION.tag.slice(1))}${APP_VERSION.ahead ? ' and later changes' : ''}</a></p>` : ''}
      <p class="muted small" id="repo-link">Source, downloads and how to contribute: <a href="${REPO}" target="_blank" rel="noopener">GitHub</a></p>${offlineNote()}</footer>`;
  spreadDone = null;  // the "Spread N reviews" line shows once
}
// "1057 questions, updated 27 November 2026." for people; the full data version stays in the attribute and tooltip.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// Public copy rounds counts above 100 down to two significant digits: 1057 -> "1,000+", 2280 -> "2,200+".
function rounded(n) {
  if (n < 100) return String(n);
  const step = 10 ** (String(n).length - 2), r = Math.floor(n / step) * step;
  return r.toLocaleString('en-US') + (r === n ? '' : '+');
}
function versionText() {
  const d = /^(\d{4})\.(\d{2})\.(\d{2})\+/.exec(DATA_VERSION);
  return `${rounded(BANK)} questions${d ? `, updated ${+d[3]} ${MONTHS[d[2] - 1]} ${d[1]}` : ''}.`;
}
function topicRow(f) {
  const qs = Q.filter(q => q.file === f), n = m => qs.filter(q => store[m][q.k]).length, w = m => (100 * n(m) / qs.length).toFixed(1) + '%';
  return `<button class="topic" onclick="go('learn','${f}')"><span class="t-name">${esc(fileMeta(f))}</span>
    <span class="bar" aria-hidden="true"><i class="k" style="width:${w('known')}"></i><i class="s" style="width:${w('shaky')}"></i><i class="m" style="width:${w('missed')}"></i></span>
    <span class="t-n">${n('known')} / ${qs.length}</span></button>`;
}
// Reset is confirmed in the page: a browser confirm() dialog is blocked in some embedded viewers.
function resetRow(asking) {
  const n = k => Object.keys(store[k]).length;
  if (!hasProgress(store)) return '';
  const parts = [[n('known'), 'known mark'], [n('shaky'), 'shaky mark'], [n('missed'), 'question', " you didn't know"], [n('notes'), 'note'], [n('code'), 'saved code edit'],
    [n('cards'), 'card'], [n('companies'), 'company note']];
  const what = parts.filter(([c]) => c).map(([c, w, tail = '']) => plural(c, w) + tail).join(', ').replace(/, ([^,]*)$/, ' and $1');
  return asking
    ? `<span id="reset-ask">Delete ${what}? This cannot be undone.</span>
       <button class="btn miss" id="reset-yes" onclick="resetProgress()">Yes, reset</button>
       <button class="btn" id="reset-no" onclick="$('resetrow').innerHTML = resetRow(false)">Cancel</button>`
    : `<button class="btn small" id="reset-btn" onclick="$('resetrow').innerHTML = resetRow(true)">Reset my progress</button>`;
}
// Reset deletes the saved progress, so a stale second tab cannot bring it back. The theme stays.
function resetProgress() {
  try { localStorage.removeItem(STORE_KEY); saveFailed = false; } catch (e) {}
  store = blank(); importState = { msg: null, kind: '', pending: null }; syncCards();
  showSaveError(); overall(); renderHome();
}


// ---------- study plans (idea 24, docs/phase7-spec.md) ----------
const PLANS = { 7: ['1 week', '1-week plan', ['Core'], 'Core'], 30: ['1 month', '1-month plan', ['Core', 'Standard'], 'Core + Standard'],
  90: ['3 months', '3-month plan', ['Core', 'Standard', 'Niche'], 'everything'] };
const planScope = len => bankQ().filter(q => PLANS[len][2].includes(q.tier));
const seenQ = (s, q) => !!(markOf(s, q.k) || s.srs[q.k]);
const longDay = day => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); };
function startPlan(len) { update(s => { s.plan = { len, start: today(), base: planScope(len).filter(q => seenQ(s, q)).length }; }); renderHome(); }
function stopPlan() { update(s => { s.plan = null; }); renderHome(); }
function planSection() {
  const p = store.plan, t = today(), num = n => n.toLocaleString('en');
  const starts = () => `<div class="plan-starts">${PLAN_LENS.map(len => `<button class="btn" id="plan-${len}" onclick="startPlan(${len})">${PLANS[len][0]}: ${PLANS[len][3]}, ${num(planScope(len).length)} questions</button>`).join('')}</div>`;
  const wrap = body => `<section id="plan" class="plan" aria-label="Study plan"><h2 class="sec-title">Study plan</h2>${body}</section>`;
  if (!p) return wrap(`<p class="muted ruled">Pick a length. The plan counts the questions you have seen and the ones you know, and tells you the pace to finish.</p>${starts()}`);
  const scope = planScope(p.len), n = scope.length, s = scope.filter(q => seenQ(store, q)).length, k = scope.filter(known).length, u = n - s;
  const end = addDays(p.start, p.len - 1);
  if (t > end) return wrap(`<p id="plan-title" class="ruled">The plan ended on ${longDay(end)}: ${num(s)} of ${num(n)} seen, ${num(k)} known.</p>${starts()}`);
  const d = Math.max(1, daysBetween(p.start, t) + 1), want = Math.min(n, p.base + Math.ceil((n - p.base) * d / p.len));
  const status = s > want ? `${num(s - want)} ahead of plan` : s === want ? 'On track' : `${num(want - s)} to go today to stay on track`;
  const w = x => (100 * x / n).toFixed(1) + '%';
  return wrap(`<p id="plan-title" class="plan-title ruled">${PLANS[p.len][1]}: ${PLANS[p.len][3]}, day ${d} of ${p.len}</p>
    <span id="plan-bar" class="bar" role="img" aria-label="${k} known, ${s - k} seen but not known, ${u} unseen"><i class="k" style="width:${w(k)}"></i><i class="seen" style="width:${w(s - k)}"></i></span>
    <p class="plan-txt"><span id="plan-line">${num(s)} of ${num(n)} seen, ${num(k)} known</span> <span id="plan-status">${status}</span></p>
    <p id="plan-pace" class="plan-txt" ${u ? '' : 'hidden'}>To finish by ${longDay(end)}: ${num(Math.ceil(u / (p.len - d + 1)))} new questions a day</p>
    <button class="btn small" id="plan-stop" onclick="stopPlan()">Stop the plan</button>`);
}

// ---------- readiness per topic (idea 27, docs/phase8-spec.md) ----------
// Ready: known and not due. Counted over each topic's Core and Standard questions; weakest topic first.
const readyScope = f => bankQ().filter(q => q.file === f && q.tier !== 'Niche');
const isReady = (s, q, t) => !!s.known[q.k] && !isDue(s, q.k, t);
function readyRows() {
  const t = today();
  return files.map((f, i) => { const sc = readyScope(f), r = sc.filter(q => isReady(store, q, t)).length;
    return { f, i, n: sc.length, r, v: sc.filter(q => seenQ(store, q)).length, p: Math.floor(100 * r / sc.length) }; })
    .sort((a, b) => a.p - b.p || a.v - b.v || a.i - b.i);
}
// Not-ready questions of a topic: due ones first in due order, then the rest in bank order; at most 20, shuffled by startQuiz.
function practiseTopic(f) {
  const t = today(), list = readyScope(f).filter(q => !isReady(store, q, t));
  startQuiz([...list.filter(q => isDue(store, q.k, t)).sort(byDue(store)), ...list.filter(q => !isDue(store, q.k, t))].slice(0, 20));
}
function readySection() {
  return `<section id="ready" class="ready" aria-label="Readiness"><h2 class="sec-title">Readiness</h2>
    <p id="ready-intro" class="muted ruled">Ready means known and not yet due again, counted over each topic's Core and Standard questions.</p>
    <div class="ready-list">${readyRows().map(r => `<div class="ready-row"><span class="ready-name">${esc(fileMeta(r.f))}</span>
      <span class="bar ready-bar" role="img" aria-label="${r.r} of ${r.n} ready"><i class="k" style="width:${(100 * r.r / r.n).toFixed(1)}%"></i></span>
      <span class="ready-pct">${r.v ? `${r.p}% ready` : 'Not started'}</span>
      <button class="btn small ready-go" aria-label="Practise ${esc(fileMeta(r.f))}" ${r.r === r.n ? 'disabled' : ''} onclick="practiseTopic('${r.f}')">Practise</button></div>`).join('')}</div></section>`;
}

// ---------- activity heatmap (idea 28, docs/phase8-spec.md) ----------
// 26 weeks, Monday to Sunday down each column, ending today. No streaks: only how much and on how many days.
const HM_WEEKS = 26;
const hmLevel = n => n === 0 ? 0 : n < 5 ? 1 : n < 10 ? 2 : n < 20 ? 3 : 4;
function activitySection() {
  const t = today(), [y, m, d] = t.split('-').map(Number), weekday = (new Date(y, m - 1, d).getDay() + 6) % 7;  // Monday 0
  let day = addDays(t, -weekday - (HM_WEEKS - 1) * 7), total = 0, active = 0;
  const cells = [];
  for (; day <= t; day = addDays(day, 1)) {
    const n = store.days[day] || 0;
    total += n; if (n) active++;
    cells.push(`<i class="hm-cell" data-day="${day}" data-n="${n}" data-level="${hmLevel(n)}" title="${n ? `${plural(n, 'question')} rated on ${longDay(day)}` : `No ratings on ${longDay(day)}`}"></i>`);
  }
  const line = total ? `${plural(total, 'question')} rated on ${plural(active, 'day')} in the last ${HM_WEEKS} weeks.` : `No ratings yet in the last ${HM_WEEKS} weeks.`;
  return `<section id="activity" class="activity" aria-label="Activity"><h2 class="sec-title">Activity</h2>
    <div id="heatmap" class="heatmap ruled" role="img" aria-label="${line}">${cells.join('')}</div>
    <p id="activity-line">${line}</p></section>`;
}
