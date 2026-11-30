// ---------- search across all topics (idea 29, docs/phase8-spec.md) ----------
// Words must all appear in a question's search text; tier:, is: and topic: tokens are filters. Same key: any of them; a leading - negates.
let gq = '';  // the query, kept in memory while the page is open
const GS_MAX = 100;
const IS = {
  known: (s, q) => !!s.known[q.k], shaky: (s, q) => !!s.shaky[q.k], missed: (s, q) => !!s.missed[q.k], new: (s, q) => !seenQ(s, q),
  due: (s, q, t) => isDue(s, q.k, t), note: (s, q) => !!s.notes[q.k], sure: (s, q) => !!s.sure[q.k],
  slipping: (s, q) => (s.fails[q.k] || 0) >= LEECH, card: (s, q) => !!q.own,
};
const TIER_NAMES = ['core', 'standard', 'niche'];
// The matching questions in bank order, or an error for an unknown filter value.
function gsearchRun(text) {
  const keyed = { tier: [], is: [], topic: [] }, all = [], t = today();
  for (let tok of text.split(/\s+/)) {
    if (!tok || tok === '-') continue;
    const not = tok[0] === '-';
    if (not) tok = tok.slice(1);
    const m = /^(tier|is|topic):(.*)$/i.exec(tok);
    let test;
    if (!m) { const w = tok.toLowerCase(); test = q => searchText(q).includes(w); }
    else {
      const key = m[1].toLowerCase(), v = m[2].toLowerCase();
      if (!v) continue;
      if (key === 'tier' && !TIER_NAMES.includes(v)) return { error: `Unknown filter tier:${m[2]}. Use one of: ${TIER_NAMES.join(', ')}.` };
      if (key === 'is' && !Object.hasOwn(IS, v)) return { error: `Unknown filter is:${m[2]}. Use one of: ${Object.keys(IS).join(', ')}.` };
      test = key === 'tier' ? q => !q.own && q.tier.toLowerCase() === v
        : key === 'is' ? q => IS[v](store, q, t)
        : q => q.file.replace(/^\d+-/, '').startsWith(v) || q.slug === v;
      if (!not) { keyed[key].push(test); continue; }
    }
    all.push(not ? q => !test(q) : test);
  }
  const groups = Object.values(keyed).filter(g => g.length);
  return { list: Q.filter(q => groups.every(g => g.some(f => f(q))) && all.every(f => f(q))) };
}
function gsearchResults() {
  const r = gsearchRun(gq);
  if (r.error) return `<p id="gsearch-error" class="loc-error" role="alert">${esc(r.error)}</p>`;
  const n = r.list.length, bank = r.list.filter(q => !q.own).length, cards = n - bank;  // own cards never go into a share link
  return `<div class="gs-head"><p id="gsearch-count">${n ? plural(n, 'question') : 'No question matches.'}</p>
    ${n ? `<button class="btn" id="gsearch-quiz" onclick="startQuiz(gsearchRun(gq).list)">Quiz these ${n}</button>` : ''}
    ${bank ? `<button class="btn" id="gsearch-share" onclick="shareSearch()">Share these ${bank}</button>` : ''}</div>
    ${cards ? `<p id="gsearch-share-note" class="muted small">Your own cards stay in this browser: ${cards} left out of the link.</p>` : ''}
    <div id="share-box" class="share-box"></div>
    ${n ? `<div class="rq-list ruled">${r.list.slice(0, GS_MAX).map(rqRow).join('')}</div>` : ''}
    ${n > GS_MAX ? `<p id="gsearch-more" class="muted small">Showing the first ${GS_MAX}.</p>` : ''}`;
}
const rqRow = q => `<button class="rq-row" data-id="${q.k}" onclick="openQuestion(${q.i})"><span class="rq-q">${inline(q.q)}</span>
  <span class="rq-meta">${q.own ? '' : tierBadge(q.tier)}<span class="muted small">${esc(fileMeta(q.file))}</span></span></button>`;
// Only the results redraw while typing, so the field keeps focus.
function gsearchInput(value) {
  gq = value;
  const on = !!gq.trim(), box = $('gsearch-results');
  document.querySelector('.toc').classList.toggle('searching', on);
  box.hidden = !on; box.innerHTML = on ? gsearchResults() : '';
}
function gsearchBox() {
  const on = !!gq.trim();
  return `<input id="gsearch" class="search gsearch" type="search" aria-label="Search all topics" placeholder="Search all topics" value="${esc(gq)}" oninput="gsearchInput(this.value)">
    <p id="gsearch-help" class="muted small">Filters: tier:core, is:shaky, is:due, topic:sql. Put a minus sign (-) before a word or filter to leave it out.</p>
    <div id="gsearch-results" ${on ? '' : 'hidden'}>${on ? gsearchResults() : ''}</div>`;
}
