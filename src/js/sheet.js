// ---------- cheat sheet per topic (idea 30, docs/phase8-spec.md) ----------
// A printable page: title, short answer, trap and note per question. plainMd (backup.js) drops "run", so no Run button appears.
const sheet = { topic: null, tier: 'Standard', traps: true };
function openSheet() { sheet.topic = topic; go('sheet'); }
const sheetList = () => Q.filter(q => q.file === sheet.topic && (q.own || { Core: ['Core'], Standard: ['Core', 'Standard'], All: ['Core', 'Standard', 'Niche'] }[sheet.tier].includes(q.tier)));
function sheetItem(q) {
  const say = q.f.Say || q.f['In the slot'] || '', note = store.notes[q.k];
  return `<article class="sheet-item" data-id="${q.k}"><h3>${inline(q.q)}</h3>${say ? `<div class="sheet-say">${plainMd(say)}</div>` : ''}
    ${sheet.traps && q.f.Trap ? `<div class="sheet-trap"><b>Trap:</b> ${plainMd(q.f.Trap)}</div>` : ''}
    ${note ? `<p class="sheet-note"><b>My note:</b> ${esc(note)}</p>` : ''}</article>`;
}
function renderSheet() {
  const own = sheet.topic === CARDS, list = sheetList();
  $('sheet').innerHTML = `<div class="wrap sheet">
    <h1 class="sec-title">Cheat sheet: ${esc(fileMeta(sheet.topic))}</h1>
    <div class="sheet-ctl">${own ? '' : `<div class="chips" role="group" aria-label="Questions">${[['Core', 'Core'], ['Standard', 'Core + Standard'], ['All', 'Everything']]
      .map(([v, l]) => pressed(sheet.tier === v, '', l, `sheet.tier='${v}';renderSheet()`)).join('')}</div>`}
      <label class="switch"><input type="checkbox" id="sheet-traps" ${sheet.traps ? 'checked' : ''} onchange="sheet.traps=this.checked;renderSheet()"> Include common traps</label>
      <div class="sheet-btns"><button class="btn primary" id="sheet-print" onclick="window.print()">Print or save as PDF</button>
        <button class="btn" id="sheet-back" onclick="go('learn', sheet.topic)">Back to the topic</button></div></div>
    <p id="sheet-count" class="muted">${plural(list.length, 'question')}</p>
    ${list.map(sheetItem).join('')}</div>`;
}
