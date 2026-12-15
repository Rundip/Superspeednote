// ---------------------------------------------------------------- editor events
const inputKind = t => t.startsWith('delete') ? 'del' : t === 'insertParagraph' || t === 'insertLineBreak' ? 'para'
  : t === 'insertText' || t === 'insertCompositionText' || t === 'insertReplacementText' ? 'ins' : 'other';
editor.addEventListener('beforeinput', e => {
  if (e.inputType === 'historyUndo') { e.preventDefault(); undo(); return; }
  if (e.inputType === 'historyRedo') { e.preventDefault(); redo(); return; }
  const kind = inputKind(e.inputType);
  // a new step: typing after deleting (or the other way round), Enter, a drop / anything else, or the caret was
  // moved since the last key (checked here too, in case its selectionchange hasn't come yet)
  if (burstSel && !composing && (kind === 'para' || kind === 'other' || (kind === 'del') !== (grpKind === 'del') || (grpAtKey && JSON.stringify(selSave()) !== grpAtKey))) histCommit();
  if (!histT && !burstSel) burstSel = selSave();
  grpKind = kind;
  if (e.inputType.startsWith('insert')) editor.classList.remove('is-empty');   // hide the hint on the first keystroke
  // Enter on an empty numbered line in the middle of a list: the browser makes it a normal line and splits the list
  // there - the lines below then numbered from 1 again (its copy of the list kept a typed "1." start)
  const li = e.inputType === 'insertParagraph' && closestSel('li'), L = li && li.parentElement;
  splitOl = L && L.nodeName === 'OL' && L.parentNode === editor && li.previousElementSibling && li.nextElementSibling && emptyHtml(li.innerHTML) ? L : null;
  // typing over a selection across lines joins them: numbered lines below count again (as after deleting)
  if (kind === 'ins') { const r = selRange(); if (r && !r.collapsed && blockOf(r.startContainer) !== blockOf(r.endContainer)) overLines = true; }
});
let splitOl = null, overLines = false;
function splitOn() {                              // ...so the lines below go on from the ones above
  const L = splitOl;
  splitOl = null;
  // (the browser may keep the list as either half: the line is now between the two)
  const r = selRange(), top = L && r && topLevel(r.startContainer), head = top && top.previousElementSibling, tail = top && top.nextElementSibling;
  if (top && !isList(top) && head && tail && head.nodeName === 'OL' && tail.nodeName === 'OL' && (head === L || tail === L)) tail.dataset.start = lastNum(head) + 1;
}
editor.addEventListener('input', e => {
  autoList = null;                                // something typed after a marker made a list: Backspace is Backspace again
  if (objSel && !objSel.isConnected) clearObj();
  if (!composing && needsRoot()) ensureRoot();
  if (editor.classList.contains('is-empty') && editor.textContent) editor.classList.remove('is-empty');
  if (e.inputType === 'insertParagraph') {
    const li = closestSel('ul.checklist > li');
    if (li && li.dataset.checked === 'true' && !li.textContent) li.dataset.checked = 'false';
    // Enter at the end of a line whose number was taken off (Backspace): the new line gets its number back - the
    // number was off for that line only. (Splitting such a line in the middle keeps both halves without it.)
    const nl = closestSel('li.nob'), up = nl && nl.previousElementSibling;
    if (nl && !nl.textContent && !nl.querySelector('img') && up && up.classList.contains('nob') && up.textContent) {
      nl.classList.remove('nob');
      if (!nl.className) nl.removeAttribute('class');
      if (nl.parentElement.classList.contains('checklist')) nl.dataset.checked = 'false';
    }
  }
  if (e.inputType === 'insertParagraph') splitOn(); else splitOl = null;
  // a list left with no line in it (Enter / deleting over a selection with a table in it): it goes
  if (/^(insertParagraph|insertLineBreak|delete)/.test(e.inputType || '')) {
    const sn = selNode();
    for (const L of editor.querySelectorAll('ul,ol')) if (L.isConnected && !L.querySelector('li') && !(sn && L.contains(sn))) L.remove();
  }
  if (overLines || !/^insert(Text|CompositionText|ReplacementText)$/.test(e.inputType)) relist();   // Enter, deleting, a drop: numbers again
  overLines = false;
  markDirty();
  histSoon();
  statsSoon();
  posOvSoon();
  if (findOpen) findSoon();
  if (arrowAfterTyping(e)) return;
  if (burstSel) {                                 // where the caret is now: moved away from here = the step ends
    grpAt = selSave(); grpAtKey = JSON.stringify(grpAt);
    if (/^insert(Text|CompositionText)$/.test(e.inputType) && e.data) {
      if (/\S/.test(e.data)) grpWord = true;
      else if (grpWord && !composing && e.inputType === 'insertText') histCommit();   // a word and its space: one step
    }
    if (grpKind === 'other') histCommit();        // a drop / an IME suggestion ... on its own
  }
});
// "->" typed in a note becomes "→" (not in code). Backspace right after it, or Ctrl+Z, gives "->" back.
let autoArrow = null;                             // { node, at }: the caret right after an arrow just made
function arrowAfterTyping(e) {
  // (the event's own isComposing: a note opened in the middle of a Korean syllable can leave `composing` set)
  if (e.isComposing || e.inputType !== 'insertText' || e.data !== '>') return false;
  const r = selRange();
  if (!r || !r.collapsed || r.startContainer.nodeType !== 3) return false;
  const n = r.startContainer, k = r.startOffset;
  if (k < 2 || n.nodeValue[k - 2] !== '-' || (n.parentNode.closest && n.parentNode.closest('pre,code'))) return false;
  histCommit();                                   // "->" as typed is a step of its own: Ctrl+Z brings it back
  edit(() => {
    const x = document.createRange(); x.setStart(n, k - 2); x.setEnd(n, k);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(x);
    exec('insertText', '→');
  });
  const r2 = selRange();
  autoArrow = r2 && r2.collapsed ? { node: r2.startContainer, at: r2.startOffset } : null;
  return true;
}
function arrowBack() {
  const a = autoArrow, r = selRange();
  autoArrow = null;
  if (!a || !r || !r.collapsed || r.startContainer !== a.node || r.startOffset !== a.at || a.node.nodeType !== 3 || a.node.nodeValue[a.at - 1] !== '→') return false;
  edit(() => {
    const x = document.createRange(); x.setStart(a.node, a.at - 1); x.setEnd(a.node, a.at);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(x);
    exec('insertText', '->');
  });
  return true;
}
editor.addEventListener('mousedown', () => { autoArrow = null; }, true);
editor.addEventListener('compositionstart', () => {
  if (burstSel && (grpKind === 'del' || (grpAtKey && JSON.stringify(selSave()) !== grpAtKey))) histCommit(true);   // Korean typing after deleting / somewhere else: a new step
  composing = true; editor.classList.remove('is-empty');
});
editor.addEventListener('compositionend', () => { composing = false; if (needsRoot()) ensureRoot(); histSoon(); if (tipAfterIme) { tipAfterIme = false; tipReplace(); } });
editor.addEventListener('keydown', e => {
  if (objSel && !e.isComposing && objKey(e)) return;   // a selected picture / divider / table
  if (!e.isComposing) {                           // table cells first (Excel-style navigation / editing)
    if (editCell) { if (!editCell.isConnected) clearNav(); else if (e.keyCode === 229) { if (editKind === 'loose') looseIme(); } else if (editKey(e)) return; }
    else if (navLive() && navKey(e)) return;
  }
  if (e.isComposing || e.keyCode === 229) { autoArrow = null; return; }
  if (e.key === 'Backspace' && !e.shiftKey && !e.ctrlKey && arrowBack()) { e.preventDefault(); return; }
  if (e.key !== 'Shift') autoArrow = null;
  // Enter with the caret in the note itself, between blocks (Ctrl+Home on a note that starts with a table): an empty
  // line there, the caret in it. Chrome made a line of a bare line break instead, and a list made on that line took
  // the table below into it.
  if (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.metaKey) { const r = selRange(); if (r && r.collapsed && r.startContainer === editor) { e.preventDefault(); edit(lineAtCaret); return; } }
  if (!e.ctrlKey && !e.altKey && !e.metaKey && (e.key === 'Enter' || e.key === 'Backspace' || e.key === 'Delete' || e.key.length === 1)) selIntoLine();
  const mod = e.ctrlKey || e.metaKey, code = e.code;
  const act = actionFor(e, 'ed');                   // editing shortcuts from Settings > 단축키
  if (act) { e.preventDefault(); e.stopPropagation(); act.run(); return; }
  if (mod && !e.altKey) {                           // fixed keys
    const sh = e.shiftKey;
    let done = true;
    if (code === 'KeyZ' && !sh) undo();
    else if (code === 'KeyY' || (code === 'KeyZ' && sh)) redo();
    else if (code === 'Enter' && !sh) {
      const td = closestSel('td'), chk = !td && closestSel('ul.checklist > li');
      if (td) { clearNav(); exitTable(td.closest('table')); }
      else if (chk) keepSel(() => edit(() => { chk.dataset.checked = chk.dataset.checked === 'true' ? 'false' : 'true'; }));   // tick a to-do
      else done = false;
    }
    else if (/^Key[BIU]$/.test(code) && !sh) { /* the browser's own bold/italic/underline would bypass undo: these keys were moved */ }
    else { done = false; if (code === 'KeyV' && sh) plainNext = true; }
    if (done) { e.preventDefault(); return; }
  }
  if (!mod && !e.shiftKey && (e.key === 'Escape' || (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')))) {
    const pre = closestSel('pre');                 // in a code block: Esc selects it as one block, Alt+↑/↓ moves it
    if (pre && !pre.closest('td')) {
      e.preventDefault(); e.stopPropagation();
      selectObj(pre);
      if (e.key !== 'Escape') moveObj(pre, e.key === 'ArrowUp');
      return;
    }
  }
  if (mod || e.altKey) return;
  if (e.shiftKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && lineSelect(e.key === 'ArrowDown')) { e.preventDefault(); return; }
  if (e.key === 'ArrowDown' && !e.shiftKey && boxDown()) { e.preventDefault(); return; }   // out of a code block / quote below
  const td = closestSel('td');
  if (td && (e.key === 'Enter' || e.key === 'Tab') && onTableKey(e, td)) return;
  if (e.key === 'Tab') {
    e.preventDefault();
    autoList = null;                              // the line moved in / out after its marker made it a list: Backspace is Backspace again
    // several lines selected: their list lines move, also when it starts on a normal line (it made all of it one tab
    // character); with no list line in it nothing happens to them
    const r = selRange(), many = r && !r.collapsed && blockOf(r.startContainer) !== blockOf(r.endContainer);
    if (closestSel('li') || (many && selLis(r).length)) listIndent(e.shiftKey);
    else if (!e.shiftKey && !many) edit(() => exec('insertText', '\t'));
    return;
  }
  if (e.key === ' ' || e.key === 'Enter') linkifyBefore();   // a typed address becomes a link (the key still goes in)
  if (e.key === 'Enter' && !e.shiftKey && boxEnter()) { e.preventDefault(); return; }
  if (e.key === 'Backspace' && !e.shiftKey && undoAutoList()) { e.preventDefault(); return; }   // just made by a typed marker: back to that text
  if (e.key === 'Backspace' && !e.shiftKey && blockBackspace()) { e.preventDefault(); return; }
  if (e.key === 'Backspace' && !e.shiftKey && listBackspace()) { e.preventDefault(); return; }
  if ((e.key === 'Backspace' || e.key === 'Delete') && !e.shiftKey && besideTable(e.key === 'Backspace')) { e.preventDefault(); return; }
  if (e.key === ' ' && mdShortcut()) { e.preventDefault(); return; }
  if (e.key === 'Enter' && !e.shiftKey && hrShortcut()) { e.preventDefault(); return; }
});
// A selection starting in the note itself, between blocks (Shift+arrow past a table): it starts at the start of the
// line after instead (the same place on screen), so the key works inside lines - Chrome's Enter there left a bare
// line break outside any line
function selIntoLine() {
  const r = selRange();
  if (!r || r.collapsed || r.startContainer !== editor) return;
  let n = editor.childNodes[r.startOffset];
  if (!n || n.nodeType !== 1 || !/^(DIV|P|H[1-6]|BLOCKQUOTE|PRE|UL|OL)$/.test(n.nodeName)) return;
  while (n.firstChild && (n.firstChild.nodeType === 3 || /^(DIV|P|H[1-6]|BLOCKQUOTE|PRE|UL|OL|LI|B|I|U|S|SPAN|STRONG|EM|A|CODE|MARK)$/.test(n.firstChild.nodeName))) n = n.firstChild;
  const z = r.cloneRange();
  z.setStart(n, 0);
  const s = getSelection(); s.removeAllRanges(); s.addRange(z);
}
function inNavRect(td) {
  if (!td || !navLive() || td.closest('table') !== nav.t) return false;
  const rc = navRect(), ri = td.parentElement.rowIndex, ci = td.cellIndex;
  return ri >= rc.r0 && ri <= rc.r1 && ci >= rc.c0 && ci <= rc.c1;
}
editor.addEventListener('mousedown', e => {
  if (e.button === 0) { mouseSel = true; dragFrom = !e.shiftKey && e.detail < 2 && e.target.closest ? e.target.closest('td') : null; }
  if (e.button === 2 && inNavRect(e.target.closest && e.target.closest('td'))) { e.preventDefault(); return; }   // right-click keeps the range
  const td = e.button === 0 && e.target.closest && e.target.closest('td');
  if (td && editor.contains(td) && td !== editCell) {
    if (e.shiftKey && nav && nav.t === td.closest('table')) {   // Shift+click extends the cell range
      e.preventDefault();
      setNav(nav.t, td.parentElement.rowIndex, td.cellIndex, true);
      return;
    }
    if (e.detail < 2) {                                         // a fresh click selects just that cell
      // the parked text is really selected: pressing on it would start a drag that moves it - drop it first
      if (parked) { const cr = document.caretRangeFromPoint(e.clientX, e.clientY); if (cr) { const s = getSelection(); s.removeAllRanges(); s.addRange(cr); } parked = null; }
      // a click on the cell that is already selected (just that one): the caret goes in where you clicked, for
      // editing - a drag from there selects text in it as usual
      if (navLive() && nav.ar === nav.fr && nav.ac === nav.fc && cellAt(nav.t, nav.fr, nav.fc) === td) { startEdit('f2', td, true); return; }
      nav = null; editCell = null;
    }
  }
  const li = e.target.closest && e.target.closest('ul.checklist > li:not(.nob)');
  if (li && e.target === li && e.offsetX < parseFloat(getComputedStyle(li).paddingLeft)) {
    e.preventDefault();
    edit(() => { li.dataset.checked = li.dataset.checked === 'true' ? 'false' : 'true'; });
  }
});
editor.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[href]');
  if (a && (e.ctrlKey || e.metaKey)) { e.preventDefault(); openUrl(a.getAttribute('href')); }
});
editor.addEventListener('mouseover', e => {
  const a = e.target.closest && e.target.closest('a[href]');
  if (a && !a.title) a.title = 'Ctrl+클릭으로 열기 · ' + a.getAttribute('href');
});
// Ctrl held: links look clickable
editor.addEventListener('keydown', e => { if (e.key === 'Control') editor.classList.add('ctrl'); });
document.addEventListener('keyup', e => { if (e.key === 'Control') editor.classList.remove('ctrl'); });
window.addEventListener('blur', () => editor.classList.remove('ctrl'));
function linkifyBefore() {
  const r = selRange();
  if (!r || !r.collapsed || r.startContainer.nodeType !== 3 || editCell || navLive()) return;
  const n = r.startContainer;
  if (n.parentNode.closest('a,pre,code')) return;
  const before = n.nodeValue.slice(Math.max(0, r.startOffset - 300), r.startOffset);
  const m = /(?:https?:\/\/|www\.)[^\s<>"]+$/i.exec(before);
  if (!m) return;
  const url = m[0].replace(/[.,)\]'"]+$/, '');
  if (url.length < 8) return;
  const start = r.startOffset - before.length + m.index, end = start + url.length, caret = r.startOffset;
  edit(() => {
    const rr = document.createRange(); rr.setStart(n, start); rr.setEnd(n, end);
    const a = document.createElement('a'); a.setAttribute('href', /^www\./i.test(url) ? 'https://' + url : url);
    rr.surroundContents(a);
    const nx = a.nextSibling, c = document.createRange();
    if (nx && nx.nodeType === 3) c.setStart(nx, Math.min(caret - end, nx.nodeValue.length)); else c.setStartAfter(a);
    c.collapse(true); const s2 = getSelection(); s2.removeAllRanges(); s2.addRange(c);
  });
}
function openUrl(u) { if (!/^(https?:|mailto:)/i.test(u)) return; if (HOST) host.send('openUrl', u); else window.open(u, '_blank'); }
document.addEventListener('selectionchange', () => {
  if (view !== 'editor') return;
  if (burstSel && grpAtKey && !composing && selRange() && JSON.stringify(selSave()) !== grpAtKey) histCommit();   // the caret moved: the typed step ends here
  if (selRange()) { lastSel = selSave(); syncNav(); }
  numWatch();
  if (!tbRaf) tbRaf = requestAnimationFrame(() => { tbRaf = 0; updateToolbar(); caretTable(); selCount(); });
});
let tbRaf = 0;
let statsT = 0;
function statsSoon() { clearTimeout(statsT); statsT = setTimeout(stats, isBig ? 1500 : 300); }
function stats() {
  const t = editor.textContent;
  const noSp = t.replace(/\s+/g, '').length;
  editor.classList.toggle('is-empty', !t && !editor.querySelector('img,table,hr,li'));
  statTxt = `${t.length.toLocaleString()}자 · 공백 제외 ${noSp.toLocaleString()}자`; statLen = t.length;
  selCount();
}
// a text selection shows its own size; cells walked with the keyboard (an invisible selection) do not
let statTxt = '', statLen = 0;
function selCount() {
  const r = selRange(), el = $('#stCount');
  const n = r && !r.collapsed && !isBig && !navLive() && editor.contains(r.commonAncestorContainer) ? r.toString().length : 0;
  const txt = n ? `선택 ${n.toLocaleString()}자 · 전체 ${statLen.toLocaleString()}자` : statTxt;
  if (el.textContent !== txt) el.textContent = txt;
}

