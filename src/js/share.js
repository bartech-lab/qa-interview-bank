// ---------- share a set of questions by link (idea 73, docs/phase8-spec.md, session B) ----------
// A link names bank ids as runs (q0001-q0003,q0005) and always points at the hosted copy: a file path means nothing on
// another computer. Own cards never go into a link. Opening one shows a list; nothing is saved.
const SITE = 'https://bartech-lab.github.io/qa-interview-bank/';
const idOf = n => 'q' + String(n).padStart(4, '0');
function setParts(ids) {
  const ns = [...new Set(ids.map(id => +id.slice(1)))].sort((a, b) => a - b), out = [];
  for (let i = 0; i < ns.length; i++) {
    const from = ns[i];
    while (ns[i + 1] === ns[i] + 1) i++;
    out.push(ns[i] > from ? `${idOf(from)}-${idOf(ns[i])}` : idOf(from));
  }
  return out.join(',');
}
// Every id the text names: qNNNN, or qAAAA-qBBBB with AAAA <= BBBB. Other parts are ignored.
function readSet(text) {
  let s = text;
  try { s = decodeURIComponent(text); } catch (e) {}
  const ids = new Set();
  for (const p of s.split(',')) {
    const m = /^q(\d{4})(?:-q(\d{4}))?$/.exec(p.trim());
    if (m) for (let n = +m[1]; n <= +(m[2] || m[1]); n++) ids.add(idOf(n));
  }
  return [...ids];
}
let shared = [];  // the ids the open link names, known or not
const sharedList = () => { const want = new Set(shared); return bankQ().filter(q => want.has(q.k)); };
function openShared(text) { shared = readSet(text); go('shared'); }
function renderShared() {
  const list = sharedList(), miss = shared.length - list.length;
  setAddress('set=' + setParts(shared));
  $('shared').innerHTML = `<div class="wrap shared"><h1 class="sec-title">Shared questions</h1>
    ${list.length ? `<div class="gs-head"><p id="shared-count">${plural(list.length, 'question')}</p>
      <button class="btn primary" id="shared-quiz" onclick="startQuiz(sharedList())">Quiz these ${list.length}</button></div>`
      : '<p id="shared-empty">This link holds no questions this page knows.</p>'}
    ${miss ? `<p id="shared-missing" class="muted">${miss === 1 ? '1 question in the link is' : `${miss} questions in the link are`} not in this version of the bank.</p>` : ''}
    ${list.length ? `<div class="rq-list ruled">${list.map(rqRow).join('')}</div>` : ''}
    <p class="shared-foot"><button class="btn" id="shared-home" onclick="go('home')">All topics</button></p></div>`;
}
function shareSearch() {
  const link = SITE + '#set=' + setParts(gsearchRun(gq).list.filter(q => !q.own).map(q => q.k));
  $('share-box').innerHTML = `<input id="share-link" class="share-link" type="text" readonly aria-label="Link to these questions" value="${esc(link)}">
    <p id="share-status" class="small" role="status"></p>`;
  copyOut(link, $('share-link'), $('share-status'), 'Link copied.', 'Copy the link above.');
}
// Selects the text in its field and tries the clipboard; the status line says which worked.
function copyOut(text, field, status, ok, no) {
  field.focus(); field.select();
  const say = t => { status.textContent = t; };
  try { navigator.clipboard.writeText(text).then(() => say(ok), () => say(no)); } catch (e) { say(no); }
}

// ---------- Copy prompt for a chat (idea 77) ----------
// The question, the model answer and the learner's answer as one Markdown text for any chat. Nothing is sent anywhere.
const PROMPT_ASK = 'I am practising for a QA job interview. Compare my answer with the model answer below. Tell me what I got right, what is missing or wrong, and how to say it better in an interview. Keep it short.';
const asWritten = s => (s || '').replace(/^(\s*```.*?)(?: play)?(?: run(?: seed=\S+)?)?$/gm, '$1').trim();  // without the build's play and run marks
function promptMine(q, box) {
  const typed = round === 'mock' && view === 'quiz' && deck[pos]?.k === q.k ? (mock.texts[q.k] || '').trim() : '';
  if (typed) return typed;
  const ed = box.querySelector('.editor');
  if (ed) { const code = editorCode(ed); if (code !== starterCode(q) && code.trim()) return code.trim(); }
  const guess = box.querySelector('.prediction');
  if (guess && guess.value.trim()) return guess.value.trim();
  return '(write your answer here)';
}
function promptText(q, mine) {
  const f = q.f, model = [f.extra, f.Say, f['In the slot']].map(asWritten).filter(Boolean).join('\n\n');
  const blocks = q.own ? [['Question', q.q], ['Model answer', f.Say]]
    : [['Question', q.q], ['Given', f.Starter || f['What you receive']], ['Model answer', model], ['Common trap', f.Trap], ['Full explanation', f['Full process']]];
  return [PROMPT_ASK, ...[...blocks, ['My answer', mine]].map(([l, t]) => [l, asWritten(t)]).filter(([, t]) => t).map(([l, t]) => `${l}:\n${t}`)].join('\n\n');
}
const promptBtn = q => `<div class="prompt"><button class="btn small prompt-btn" onclick="copyPrompt(this, ${q.i})">Copy prompt for a chat</button><div class="prompt-out"></div></div>`;
function copyPrompt(btn, i) {
  const q = Q[i], box = btn.closest('article, .qcard') || document, out = btn.parentElement.querySelector('.prompt-out');
  const text = promptText(q, promptMine(q, box));
  out.innerHTML = `<textarea class="prompt-text" aria-label="Prompt for a chat" rows="8" readonly></textarea><p class="prompt-status small" role="status"></p>`;
  const field = out.querySelector('.prompt-text');
  field.value = text;
  copyOut(text, field, out.querySelector('.prompt-status'), 'Prompt copied. Paste it into any chat.', 'Copy the text above.');
}
