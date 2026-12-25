// ---------------------------------------------------------------- formatting
function fmt(cmd) {
  ensureEditorFocus();
  if (cmd === 'bold' && !closestSel('b,strong')) {      // headings and header cells already look bold
    const hc = navLive() ? navRect().r0 === 0 && navRect().r1 === 0 && nav.t.classList.contains('hdr') : !!closestSel('table.t.hdr tr:first-child > td');
    if (hc) { toast('머리글 행은 이미 굵게 보여요 · 끄려면 오른쪽 클릭 › 머리글 행 끄기'); return; }
    if (!navLive() && closestSel('h1,h2,h3')) { toast('제목은 이미 굵게 보여요'); return; }
  }
  let on = null;                                  // on cells: follow the first cell's state so the range ends up uniform
  if (onCells(() => { const s = document.queryCommandState(cmd); if (on === null) on = s; if (s === on) exec(cmd); })) return;
  edit(() => exec(cmd)); updateToolbar();
}
function rgbOf(hex) { const v = parseInt(hex.slice(1), 16); return `rgb(${v >> 16 & 255}, ${v >> 8 & 255}, ${v & 255})`; }
function keepSel(fn) {
  const r = selRange();
  const k = r && [r.startContainer, r.startOffset, r.endContainer, r.endOffset];
  fn();
  if (!k) return;
  try { const nr = document.createRange(); nr.setStart(k[0], k[1]); nr.setEnd(k[2], k[3]); const s = getSelection(); s.removeAllRanges(); s.addRange(nr); } catch (e) { /* node moved */ }
}
// Text colour / highlight: the pen picked in the menu stays the toolbar's pen (shown on its bar, saved) until another
// is picked - the A / marker button applies that pen. Black is a colour like the others; '형광펜 없음' is a pen too
// (the button then takes highlights off).
function applyFg(v, choose) {
  ensureEditorFocus();
  if (choose && v) { st.fg = v; saveStateSoon(); updateSwatches(); }
  const strip = () => keepSel(() => {
    for (const f of $$('font[color]', editor)) if (f.getAttribute('color').toLowerCase() === '#010203') { f.removeAttribute('color'); if (!f.attributes.length) unwrap(f); }
    for (const sp of $$('span[style*="color"]', editor)) if (sp.style.color === 'rgb(1, 2, 3)') { sp.style.removeProperty('color'); if (!sp.getAttribute('style')) unwrap(sp); }
  });
  // no colour = apply a sentinel colour, then strip it
  if (onCells(() => exec('foreColor', v || '#010203'), v ? null : strip)) return;
  edit(() => { exec('foreColor', v || '#010203'); if (!v) strip(); });
}
function applyHl(v, choose) {
  ensureEditorFocus();
  if (choose) { st.hl = v || ''; saveStateSoon(); updateSwatches(); }
  if (onCells(() => exec('hiliteColor', v || 'rgb(1, 2, 3)'), v ? null : () => keepSel(stripSentinelBg))) return;
  const r = selRange();
  // no highlight at a bare caret: what is typed next gets none (a see-through background beats the one around it;
  // the old way left a near-black background on it)
  if (!v && r && r.collapsed) { edit(() => exec('hiliteColor', 'transparent')); return; }
  edit(() => { exec('hiliteColor', v || 'rgb(1, 2, 3)'); if (!v) keepSel(stripSentinelBg); });
}
function stripSentinelBg() {
  for (const el of $$('[style*="background"]', editor)) {
    if (el.style.backgroundColor !== 'rgb(1, 2, 3)') continue;
    el.style.removeProperty('background-color');
    if (!el.getAttribute('style')) { el.removeAttribute('style'); if (el.nodeName === 'SPAN' && !el.attributes.length) unwrap(el); }
  }
}
function toggleHl() {
  ensureEditorFocus();
  if (!st.hl) { applyHl(null); return; }          // pen '형광펜 없음': the button takes highlights off
  const want = rgbOf(st.hl).replace(/\s/g, '');
  let has;
  if (navLive()) {                                // selected cells: is the first cell already highlighted?
    const c = cellAt(nav.t, Math.min(nav.ar, nav.fr), Math.min(nav.ac, nav.fc));
    has = !!c && Array.from(c.querySelectorAll('[style*="background"]')).some(x => x.style.backgroundColor.replace(/\s/g, '') === want);
  } else has = (document.queryCommandValue('backColor') || '').replace(/\s/g, '') === want;
  applyHl(has ? null : st.hl);
}
function clearFmt() {
  ensureEditorFocus();
  if (onCells(() => { exec('removeFormat'); exec('hiliteColor', 'rgb(1, 2, 3)'); }, () => keepSel(stripSentinelBg))) return;
  const r = selRange(), bare = !!r && r.collapsed;   // at a bare caret: the next letters plain (no near-black background)
  edit(() => { exec('removeFormat'); exec('hiliteColor', bare ? 'transparent' : 'rgb(1, 2, 3)'); if (!bare) keepSel(stripSentinelBg); });
  updateToolbar();
}
function setBlock(tag) {
  ensureEditorFocus();
  edit(() => {
    lineAtCaret();
    const curTag = (document.queryCommandValue('formatBlock') || '').toLowerCase();
    exec('formatBlock', curTag === tag && tag !== 'div' ? 'div' : tag);
  });
  updateToolbar();
}
// ---- list lines (글머리 / 번호 / 체크): Backspace and Tab work line by line, like a word processor
const isList = n => !!n && (n.nodeName === 'UL' || n.nodeName === 'OL');
// the list item the caret sits at the very start of (nothing typed before it on that line)
function liAtLineStart() {
  const r = selRange();
  if (!r || !r.collapsed) return null;
  const li = closestSel('li');
  if (!li || !editor.contains(li)) return null;
  const pre = document.createRange();
  pre.setStart(li, 0); pre.setEnd(r.startContainer, r.startOffset);
  return pre.toString() || pre.cloneContents().querySelector('img') ? null : li;
}
// Backspace at the start of a list line, the way back up:
//  - a sub-item goes up one level at once, bullet and all (like Shift+Tab): it becomes the next item of the
//    level above - numbered on from it - and the lines below it become its sub-items
//  - a top-level line: the 1st press takes its bullet off (the text stays where it is, the numbers below carry
//    on), the next press makes it a normal line; an empty top-level line leaves the list at once (under a line
//    without its bullet it takes the bullet off first)
function listBackspace() {
  const li = liAtLineStart();
  if (!li) return false;
  const up = li.parentElement.parentElement, nested = isList(up) || (up && up.nodeName === 'LI');
  if (!nested && up && up.nodeName === 'TD') { edit(() => cellUnlist(li)); return true; }
  edit(() => {
    if (nested) {
      li.classList.remove('nob');
      liftItem(li);
      const L = li.parentElement;
      if (L && !L.classList.contains('checklist')) delete li.dataset.checked;
      else if (L && !li.dataset.checked) li.dataset.checked = 'false';
    } else if (!li.classList.contains('nob') && (!emptyHtml(li.innerHTML) || (li.previousElementSibling && li.previousElementSibling.classList.contains('nob')))) {
      // (an empty line under a line without its number too: Enter gave it the number back, Backspace takes it off
      // for one more line of that text)
      li.classList.add('nob'); delete li.dataset.checked;
      placeCaret(li, false);
    } else liftItem(li);
  });
  return true;
}
// Shift+↑/↓ from the start (or end) of a line: Chrome keeps the caret's x from line to line, so a selection made
// line by line ran a few characters into a less indented line (a sub-item -> the item below it: 2 Hangul / 3 Latin
// letters). Crossing into another line it now lands on that line's start (or end), like a word processor.
function lineEdge(node, off) {                    // 'start' / 'end' of its visual line, or null in the middle
  const blk = blockOf(node);
  if (!blk || blk.nodeName === 'TD') return null;
  const t = textOffset(blk, node, off), len = blk.textContent.length;
  if (t === 0) return 'start';
  if (t >= len) return 'end';
  const at = k => { const [n, o] = textPos(blk, k), r = document.createRange(); r.setStart(n, o); r.setEnd(...textPos(blk, k + 1)); return r.getBoundingClientRect(); };
  const before = at(t - 1), after = at(t);
  return after.top > before.top + 2 ? 'start' : null;    // the character after it starts the next visual line
}
function lineSelect(down) {
  const s = getSelection();
  if (!s.rangeCount || !s.focusNode || !editor.contains(s.focusNode)) return false;
  const edge = lineEdge(s.focusNode, s.focusOffset);
  if (!edge) return false;
  const b0 = blockOf(s.focusNode);
  s.modify('extend', down ? 'forward' : 'backward', 'line');
  if (blockOf(s.focusNode) !== b0) s.modify('extend', edge === 'start' ? 'backward' : 'forward', 'lineboundary');
  return true;
}
// a list item straight in a table cell: one Backspace and it is the cell's plain text again (no bullet-less step -
// an indented line in a narrow cell only looks broken); lines before / after it stay list items
function cellUnlist(li) {
  const list = li.parentElement, after = [];
  for (let n = li.nextSibling; n; n = n.nextSibling) after.push(n);
  let tail = null;
  if (after.length) { tail = list.cloneNode(false); tail.removeAttribute('start'); after.forEach(n => tail.appendChild(n)); }
  const frag = document.createDocumentFragment();
  Array.from(li.childNodes).forEach(n => frag.appendChild(n));
  const first = frag.firstChild, at = document.createTextNode('');
  list.after(at);
  li.remove();
  if (!list.querySelector('li')) list.remove();
  at.before(frag);                                // its text where the item was (a list is a block: lines stay apart)
  if (tail) at.after(tail);
  const td = at.parentNode, r = document.createRange();
  if (first && first.isConnected) r.setStartBefore(first); else r.setStartBefore(at);
  r.collapse(true);
  at.remove();
  if (!td.firstChild) { td.innerHTML = '<br>'; r.setStart(td, 0); r.collapse(true); }
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
}
// one level out; from the top level the line leaves the list as a normal line
function liftItem(li) {
  const list = li.parentElement, holder = list.parentElement;
  const after = [];
  for (let n = li.nextSibling; n; n = n.nextSibling) after.push(n);
  let tail = null;
  if (after.length) { tail = list.cloneNode(false); tail.removeAttribute('start'); after.forEach(n => tail.appendChild(n)); }
  let moved;
  if (isList(holder)) {                           // Chrome nests a list straight inside its parent list
    list.after(li);
    if (tail) li.after(tail);                     // the lines below become this line's sub-items
    moved = li;
  } else if (holder.nodeName === 'LI') {          // pasted HTML: list inside a list item
    holder.after(li);
    if (tail) li.appendChild(tail);
    moved = li;
  } else {                                        // top level: a normal line between the two halves
    if (tail) {
      list.after(tail);
    }
    const d = document.createElement('div');
    while (li.firstChild) d.appendChild(li.firstChild);
    if (!d.firstChild) d.innerHTML = '<br>';
    list.after(d);
    li.remove();
    moved = d;
    // the lines below go on numbering from the ones above (the copy of a typed "1." list carried its "start at 1":
    // taking an empty line out of the middle of 1. 2. 3. made the rest 1. 2.); at the top they start it as before
    if (tail && tail.nodeName === 'OL' && list.querySelector('li')) tail.dataset.start = lastNum(list) + 1;
  }
  if (!list.querySelector('li')) list.remove();
  placeCaret(moved, false);
  return moved;
}
// two lists that show their lines the same way (bullets, dashes, to-dos, or the same numbering) at the same depth
function sameKind(A, B) {
  return A.nodeName === B.nodeName && A.classList.contains('checklist') === B.classList.contains('checklist') &&
    (A.nodeName === 'OL' ? olKind(A) === olKind(B) : (A.dataset.type || '') === (B.dataset.type || ''));
}
// one level in: the line joins the sub-list right above it (or starts one). Its own sub-items stay where they are -
// on the level it moves to - as the lines after it in that list, numbered on with it, the way word processors do it
// ("2." added under "1." above 가. 나. and moved in: 가. 나. 다., not 가. with 1) 2) under it). Done here rather
// than by the browser's indent, which wraps a line it doesn't take for a list item (a list split by earlier edits)
// in a quote box.
function sinkItem(li) {
  // its sub-items: the list right after it (Chrome's shape) or inside it (pasted shape) - taken out after it
  let kids = isList(li.nextElementSibling) ? li.nextElementSibling : null;
  if (!kids && isList(li.lastElementChild)) { kids = li.lastElementChild; li.after(kids); }
  const L = li.parentElement, prev = li.previousElementSibling;
  let T = null;
  if (prev && isList(prev)) T = prev;                                            // Chrome's shape: a list after its item
  else if (prev && prev.nodeName === 'LI' && isList(prev.lastElementChild)) T = prev.lastElementChild;   // pasted shape
  // the first line of a list right after another list (one a typed "1) " split off): the line above is that list's
  // last line - it goes under it, in the kind it was typed with. (Indented inside its own list it stood under no
  // line, and Shift+Tab later took the lines below it into that list: "라. 마." showed "1) 2)".)
  const P = !prev && L.previousElementSibling;
  const up = isList(P) && [...P.children].reverse().find(c => c.nodeName === 'LI');
  if (!T && up) {
    if (isList(up.nextElementSibling)) T = up.nextElementSibling;
    else if (isList(up.lastElementChild)) T = up.lastElementChild;
    else {
      T = document.createElement(L.nodeName);
      if (L.classList.contains('checklist')) T.className = 'checklist';
      if (L.dataset.type) T.dataset.type = L.dataset.type;
      if (L.dataset.start) T.dataset.start = L.dataset.start;
      up.after(T);
    }
    delete L.dataset.start;                         // what stays behind carries on its numbers
  }
  if (T) {
    T.appendChild(li);
    if (kids) {                                   // lines above and below it at that level: one list, numbered through
      if (sameKind(T, kids)) { while (kids.firstChild) T.appendChild(kids.firstChild); kids.remove(); }
      else if (T.nextElementSibling !== kids) T.after(kids);   // another kind: its own list right after
    }
  } else if (kids) { kids.prepend(li); T = kids; }  // nothing above at that level: the first line of its sub-items' list, in their kind
  else {
    T = document.createElement(L.nodeName === 'OL' ? 'OL' : 'UL');
    if (L.classList.contains('checklist')) T.className = 'checklist';
    li.before(T);
    T.appendChild(li);
  }
  if (up && !L.children.length) L.remove();
  const nx = T.nextElementSibling;                // the rest of a sub-list that was split off: one list again
  if (nx && isList(nx) && sameKind(T, nx)) { while (nx.firstChild) T.appendChild(nx.firstChild); nx.remove(); }
  if (T.classList.contains('checklist')) { if (!li.dataset.checked) li.dataset.checked = 'false'; } else delete li.dataset.checked;
}
// The list lines a selection covers, as it shows them: each one with some of its own text selected (a line in
// between with no text too). A selection that starts at the very end of the line above or ends at the very start
// of the line below (Shift+↓ from a line start, a triple click) leaves that line out - it moved along, unlit. It may
// start or end on a normal line ("3. 가설" with its sub-items under it).
function selLis(r) {
  const out = $$('li', editor).filter(li => {
    if (li.closest('td') || !r.intersectsNode(li)) return false;
    const q = document.createRange(); q.selectNodeContents(li);
    const sub = [...li.children].find(isList);      // pasted shape: its sub-items inside it are lines of their own
    if (sub) q.setEndBefore(sub);
    const a = q.comparePoint(r.startContainer, r.startOffset), z = q.comparePoint(r.endContainer, r.endOffset);
    if (a > 0 || z < 0) return false;
    if (!q.toString() && !q.cloneContents().querySelector('img')) return a < 0 && z > 0;   // an empty line: inside the selection
    if (a === 0) q.setStart(r.startContainer, r.startOffset);
    if (z === 0) q.setEnd(r.endContainer, r.endOffset);
    return !!q.toString() || !!q.cloneContents().querySelector('img');
  });
  if (!out.length) {                               // only the break between two lines: the line it starts on
    const n = r.startContainer, li = (n.nodeType === 3 ? n.parentNode : n).closest('li');
    if (li && editor.contains(li) && !li.closest('td')) out.push(li);
  }
  return out;
}
// Tab / Shift+Tab on a list line: indent / outdent the line, keeping checklists checklists
function listIndent(out) {
  const li = closestSel('li'), r = selRange();
  const endLi = r && (r.endContainer.nodeType === 3 ? r.endContainer.parentNode : r.endContainer).closest('li');
  if (li && r && endLi === li && !li.closest('td')) {   // one line: done by hand,
    const k = [textOffset(li, r.startContainer, r.startOffset), textOffset(li, r.endContainer, r.endOffset)];   // caret kept
    edit(() => {
      const moved = out ? liftItem(li) : (sinkItem(li), li);
      if (moved) setSelOffsets(moved, k[0], k[1]);
    });
    updateToolbar();
    return;
  }
  // several lines: each list line in the selection moves one level (top to bottom in, bottom to top out); the
  // selection then covers the same lines again
  if (!r) return;
  const lis = selLis(r);
  if (!lis.length) return;
  edit(() => {
    const moved = [];
    if (out) for (let i = lis.length - 1; i >= 0; i--) moved.unshift(liftItem(lis[i]) || lis[i]);
    else for (const x of lis) { sinkItem(x); moved.push(x); }
    const a = moved[0], z = moved[moved.length - 1];
    if (a && z && a.isConnected && z.isConnected) {
      const nr = document.createRange(); nr.selectNodeContents(a); const e2 = document.createRange(); e2.selectNodeContents(z);
      nr.setEnd(e2.endContainer, e2.endOffset);
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(nr);
    }
  });
  updateToolbar();
}
// Numbers of numbered lists, in one pass from the top of the note (the way word processors do it). A line keeps
// no number of its own: only its depth (list nesting) and its list's kind (data-type: number / hangul / alpha, or
// none = the depth's default 1. 가. 1) ...). For each list line, top to bottom, counters[depth] goes up by one and
// every deeper counter starts again; a normal line between lists ends the run (all counters start again). A list
// split in two by edits carries on its numbers (its start), and a list made without a kind takes the kind of the
// list before it at the same depth - so deleting or adding a line in the middle never jumps back to '1.'.
// The ways a numbered list can show its numbers, chosen by what was typed to start it (see mdShortcut). Each has its
// CSS counter style (style.css) and the same label as text (olLabel - copying a list as text).
const KO_ORDER = '가나다라마바사아자차카타파하';
const koNum = n => { let t = ''; for (n--; n >= 0; n = Math.floor(n / 14) - 1) t = KO_ORDER[n % 14] + t; return t; };
const azNum = n => { let t = ''; for (n--; n >= 0; n = Math.floor(n / 26) - 1) t = String.fromCharCode(97 + n % 26) + t; return t; };
const LIST_LOOK = {
  'number': n => n + '. ', 'hangul': n => koNum(n) + '. ', 'alpha': n => azNum(n) + '. ', 'upper': n => azNum(n).toUpperCase() + '. ',
  'num-paren': n => n + ') ', 'ga-paren': n => koNum(n) + ') ', 'alpha-paren': n => azNum(n) + ') ', 'upper-paren': n => azNum(n).toUpperCase() + ') ',
  'num-wrap': n => '(' + n + ') ', 'ga-wrap': n => '(' + koNum(n) + ') ',
  'circle': n => n <= 20 ? String.fromCharCode(0x2460 + n - 1) + ' ' : '(' + n + ') ',
  'ga-circle': n => n <= 14 ? String.fromCharCode(0x326E + n - 1) + ' ' : '(' + koNum(n) + ') ',
};
const LIST_KINDS = new Set(Object.keys(LIST_LOOK));
// the kind a list has by its depth alone (1. 가. 1) 가) (1) (가) ① ㉮), when it wasn't started by a typed marker
const DEPTH_KINDS = ['number', 'hangul', 'num-paren', 'ga-paren', 'num-wrap', 'ga-wrap', 'circle', 'ga-circle'];
function relist() {
  if (!editor.querySelector('ol')) return;
  const counters = new Array(10).fill(0), kinds = new Array(10).fill(null), shows = new Array(10).fill('');
  // where each numbered list ended, by depth and the kind it shows ("0|number" -> 3): a list carried on below it
  // (a typed "4." after other lines) goes on from there
  const ended = new Map();
  const keep = d => { if (counters[d] > 0 && shows[d]) ended.set(d + '|' + shows[d], counters[d]); };
  const run = (L, d) => {
    d = Math.min(d, 9);
    let kind = 'bullet';
    if (L.nodeName === 'OL') {
      kind = LIST_KINDS.has(L.dataset.type) ? L.dataset.type : '';
      if (!kind && kinds[d] && kinds[d] !== 'bullet') { kind = kinds[d]; L.dataset.type = kind; }   // inherited
    }
    const before = kinds[d], counted = counters[d];
    if (before !== null && before !== kind) { keep(d); counters[d] = 0; }   // another kind at this depth counts again
    kinds[d] = kind;
    shows[d] = L.nodeName === 'OL' ? olKind(L) : '';
    // Started by typing its number. "1." starts again. A later number ("4. ", "라. ") was typed as the next one of
    // a list of that kind above it: it carries that list on from wherever it ends now - a line added or taken out
    // up there renumbers it too (it used to keep the number it was typed with: 1. 2. new 3. / text / 3.). Right
    // under a list of another kind ("2)" typed on a "2." line) it goes on from that list's count; with no list to
    // carry on any more it starts at the number typed.
    const from = L.nodeName === 'OL' ? parseInt(L.dataset.start, 10) : 0;
    if (from === 1) counters[d] = 0;
    else if (from > 1 && !counters[d]) {
      const at = before === null || before === 'bullet' ? ended.get(d + '|' + shows[d]) : counted || undefined;
      counters[d] = at !== undefined ? at : from - 1;
    }
    if (L.nodeName === 'OL') {
      const first = counters[d] + 1;
      if (first > 1) { if (L.getAttribute('start') !== String(first)) L.setAttribute('start', first); }
      else if (L.hasAttribute('start')) L.removeAttribute('start');
    }
    for (const c of L.children) {
      if (c.nodeName === 'LI') {
        if (!c.classList.contains('nob')) { counters[d]++; for (let k = d + 1; k < 10; k++) counters[k] = 0; }
        for (const sub of c.children) if (isList(sub)) run(sub, d + 1);   // pasted shape: a list inside its item
      } else if (isList(c)) run(c, d + 1);                               // Chrome's shape: a list after its item
    }
  };
  let open = false;
  for (const b of editor.children) {
    if (isList(b)) { run(b, 0); open = true; continue; }
    if (open) { for (let d = 0; d < 10; d++) keep(d); open = false; }   // the lists still open where the run ends
    counters.fill(0); kinds.fill(null); shows.fill('');               // a normal line: the list run ends
  }
}
// what number a numbered line shows (1. 가. 1) 가) (1) (가) ① ㉮ by depth, or its list's own kind) - for copying as text
function olLabel(li) {
  const ol = li.parentElement;
  let n = ol.start || 1, depth = 0;
  for (let s = li.previousElementSibling; s; s = s.previousElementSibling) if (s.nodeName === 'LI' && !s.classList.contains('nob')) n++;
  for (let p = ol; p && p !== editor; p = p.parentElement) if (p.nodeName === 'OL') depth++;
  const kind = LIST_KINDS.has(ol.dataset.type) ? ol.dataset.type : DEPTH_KINDS[(depth - 1) % 8];
  return LIST_LOOK[kind](n);
}
// the caret as character offsets inside a block, so it can be put back after the block is rebuilt
function textOffset(root, node, off) { const r = document.createRange(); r.setStart(root, 0); r.setEnd(node, off); return r.toString().length; }
function setSelOffsets(root, a, b) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), at = [null, 0, null, 0];
  let n, pos = 0, last = null;
  while ((n = w.nextNode())) {
    const len = n.nodeValue.length;
    if (!at[0] && a <= pos + len) { at[0] = n; at[1] = a - pos; }
    if (!at[2] && b <= pos + len) { at[2] = n; at[3] = b - pos; break; }
    pos += len; last = n;
  }
  if (!at[0]) { placeCaret(root, true); return; }
  if (!at[2]) { at[2] = last || at[0]; at[3] = at[2].nodeValue.length; }
  const r = document.createRange(); r.setStart(at[0], at[1]); r.setEnd(at[2], at[3]);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
}
function caretKeep() {                            // [block, start, end] for a caret inside one non-list line
  const r = selRange(), b = r && blockOf(r.startContainer);
  if (!b || /^(LI|TD)$/.test(b.nodeName) || !b.contains(r.endContainer)) return null;
  return [textOffset(b, r.startContainer, r.startOffset), textOffset(b, r.endContainer, r.endOffset)];
}
// A heading line ("# 제목") made a list: Chrome puts the list inside the <h1> - a list line can't be a heading here,
// so the list takes the heading's place (any other text in the heading stays a heading of its own, above / below)
function headOut(li) {
  const L = li && li.parentElement, h = L && L.parentElement;
  if (!h || !/^H[1-6]$/.test(h.nodeName)) return;
  const parts = [];
  let run = null;
  for (const c of [...h.childNodes]) {
    if (isList(c)) { run = null; parts.push(c); continue; }
    if (c.nodeType === 3 && !c.data.trim() || c.nodeName === 'BR' && !run) continue;
    if (!run) { run = document.createElement(h.nodeName); parts.push(run); }
    run.appendChild(c);
  }
  for (const x of parts) h.before(x);
  h.remove();
}
// Lines selected together with a table (Ctrl+A, then the list key): Chrome would make the table a list line of its
// own and list the text of the cells the selection touches - and a second press couldn't take the list off again.
// The lines above, between and below the tables are listed each on their own; the tables stay as they are. The
// selection then covers the same text again. false: no table in the selection.
function listAroundTables(kind) {
  const r = selRange();
  if (!r || r.collapsed) return false;
  const ts = $$(':scope > table', editor).filter(t => r.intersectsNode(t));
  if (!ts.length) return false;
  const k = [textOffset(editor, r.startContainer, r.startOffset), textOffset(editor, r.endContainer, r.endOffset)];
  const segs = [], a = r.cloneRange();          // live ranges: they follow the changes the earlier parts make
  for (const t of ts) {
    const s = a.cloneRange();
    s.setEndBefore(t);
    if (!s.collapsed && !t.contains(s.startContainer)) segs.push(s);
    if (t.contains(r.endContainer)) { a.collapse(true); break; }
    a.setStartAfter(t);
  }
  if (!a.collapsed) segs.push(a);
  // one on / off for the whole selection, as without a table: the key takes the list off only when every part is
  // that list already - otherwise the parts that are already it stay (a second toggle per part took them off)
  const same = L => isList(L) && (kind === 'ol' ? L.nodeName === 'OL' : L.nodeName === 'UL' && (kind === 'chk') === L.classList.contains('checklist') && (kind === 'chk' || L.dataset.type !== 'dash'));
  const done = segs.map(s => { const bs = [...editor.children].filter(b => s.intersectsNode(b)); return bs.length > 0 && bs.every(same); });
  const off = done.every(Boolean);
  const outT = n => !(n.nodeType === 1 ? n : n.parentNode).closest('table');
  const free = [outT(r.startContainer), outT(r.endContainer)];   // ends outside a table stay outside it
  const sel = getSelection();
  segs.forEach((s, i) => {
    if (s.collapsed || !off && done[i]) return;
    sel.removeAllRanges(); sel.addRange(s);
    const plain = !closestSel('li');
    listInner(kind);
    lineForBr();
    const li = closestSel('li');
    if (li) { liftList(); headOut(li); }
    if (i && plain && kind === 'ol' && li && li.parentElement.nodeName === 'OL') carryAbove(li.parentElement);   // one list across the table
  });
  setSelOffsets(editor, k[0], k[1]);
  const q = selRange(), tOf = n => (n.nodeType === 1 ? n : n.parentNode).closest('table');
  if (q) {
    const a0 = free[0] && tOf(q.startContainer), b0 = free[1] && tOf(q.endContainer);
    if (a0 || b0) { const z = q.cloneRange(); if (a0) z.setStartBefore(a0); if (b0) z.setEndAfter(b0); sel.removeAllRanges(); sel.addRange(z); }
  }
  return true;
}
// (list keys) A selection ending in the note itself, between blocks: it ends at the end of the line before - Chrome
// took the block after it (a table) into the list too
function selEndInLine() {
  const r = selRange();
  if (!r || r.collapsed || r.endContainer !== editor || !r.endOffset) return;
  let n = editor.childNodes[r.endOffset - 1];
  if (!n || n.nodeType !== 1 || !/^(DIV|P|H[1-6]|BLOCKQUOTE|PRE|UL|OL)$/.test(n.nodeName)) return;
  while (n.lastChild && (n.lastChild.nodeType === 3 || /^(DIV|P|H[1-6]|BLOCKQUOTE|PRE|UL|OL|LI|B|I|U|S|SPAN|STRONG|EM|A|CODE|MARK)$/.test(n.lastChild.nodeName))) n = n.lastChild;
  const z = r.cloneRange();
  z.setEnd(n, n.nodeType === 3 ? n.nodeValue.length : n.childNodes.length);
  const s = getSelection(); s.removeAllRanges(); s.addRange(z);
}
// The whole cell selected by its own edges (where Ctrl+Z put the selection): its text selected instead - Chrome made
// the whole table a list line, and a list already in the cell wasn't seen
function cellSelIn(td) {
  const r = selRange();
  if (!r || r.startContainer !== td || r.endContainer !== td || r.startOffset || r.endOffset < td.childNodes.length) return;
  const w = document.createTreeWalker(td, NodeFilter.SHOW_TEXT);
  let first = null, last = null;
  for (let n; (n = w.nextNode());) { if (!first) first = n; last = n; }
  if (!first) return;
  const z = document.createRange(); z.setStart(first, 0); z.setEnd(last, last.nodeValue.length);
  const s = getSelection(); s.removeAllRanges(); s.addRange(z);
}
// A line Chrome took out of a list as bare text right in the note (under a line that ends in a line break): each run
// of bare text / inline bits there gets a line box of its own (a line break ends one)
function wrapBare() {
  const r = selRange(), keep = r && [r.startContainer, r.startOffset, r.endContainer, r.endOffset];
  let did = false;
  for (let n = editor.firstChild; n; n = n.nextSibling) {
    if (!loose(n) || (n.nodeType === 3 && !n.data.trim())) continue;
    const w = document.createElement('div');
    editor.insertBefore(w, n);
    while (w.nextSibling && loose(w.nextSibling) && !(w.nextSibling.nodeType === 3 && !w.nextSibling.data.trim())) {
      const x = w.nextSibling;
      w.appendChild(x);
      if (x.nodeName === 'BR') break;
    }
    n = w; did = true;
  }
  if (did && keep && keep[0] !== editor && keep[2] !== editor && keep[0].isConnected && keep[2].isConnected) {
    try { const z = document.createRange(); z.setStart(keep[0], keep[1]); z.setEnd(keep[2], keep[3]); const s = getSelection(); s.removeAllRanges(); s.addRange(z); } catch (e) { /* as it is */ }
  }
}
// Chrome builds a list made from a top-level line inside that line's <div>: lift it out (the caret stays put)
function liftList() {
  const li = closestSel('li'), L = li && li.closest('ul,ol'), w = L && L.parentNode;
  if (!w || w === editor || w.nodeName !== 'DIV' || w.parentNode !== editor || w.childNodes.length !== 1) return;
  const r = selRange(), k = r && li.contains(r.startContainer) ? [textOffset(li, r.startContainer, r.startOffset), textOffset(li, r.endContainer, r.endOffset)] : null;
  unwrap(w);
  if (k) setSelOffsets(li, k[0], k[1]);
}
function toggleList(kind) {
  // A Korean syllable still being typed is finished first, and a first line typed as bare text gets its line box:
  // the list made around a syllable the IME was still composing came apart (the box gone, the letters doubled)
  finishIme();
  ensureEditorFocus();
  // selected cells (not being edited): each whole cell, they stay selected. Chrome copies the selected cell's look
  // (no caret, clear background) onto the text it takes out of a list: that wrapper goes
  const oneCell = navLive() && nav.ar === nav.fr && nav.ac === nav.fc;
  if (onCells(c => { editor.classList.remove('cellnav'); cellSelIn(c); listInner(kind); plainSpans(c); })) {
    // One cell: you are about to write in it. It opens for editing with the caret at the end of its last line, so the
    // next key goes on in the bullet - a key on a selected cell starts it over, which took the new bullet (and the
    // cell's text) away again. Several cells stay selected: the list went on each of them.
    const td = oneCell && cellAt(nav.t, nav.fr, nav.fc), li = td && [...td.querySelectorAll('li')].pop();
    if (li) {
      startEdit('f2', td, true);
      const [n, o] = endPoint(li), r = document.createRange();
      r.setStart(n, o); r.collapse(true);
      getSelection().removeAllRanges(); getSelection().addRange(r);
      updateToolbar();
    }
    return;
  }
  selIntoLine(); selEndInLine();                  // a selection that starts / ends between blocks (Shift+arrow past a table): in the lines
  if (needsRoot()) ensureRoot();
  if ((kind === 'ol' || kind === 'ul') && typedMarker(kind)) return;   // "3. 가설" / "- 참고" written as text: listed by that mark
  const keep = caretKeep();                       // making a list keeps the caret where you were typing
  // in a cell being edited: the caret's place in the cell's text, kept the same way
  // (a selection from a cell on past its table is lines, not the cell)
  const td0 = !keep && closestSel('td'), rq = td0 && selRange();
  const td = rq && td0.closest('table').contains(rq.endContainer) ? td0 : null;
  if (td) cellSelIn(td);
  const r0 = td && selRange();
  const keepTd = r0 ? [textOffset(td, r0.startContainer, r0.startOffset), textOffset(td, r0.endContainer, r0.endOffset)] : null;
  const plain = kind === 'ol' && !td && !closestSel('li');   // a normal line made a numbered one
  let carried = false;
  edit(() => {
    lineAtCaret();
    const r1 = plain && selRange(), nb = r1 ? neighbours(r1.startContainer, r1.endContainer) : null;
    if (td || !listAroundTables(kind)) { listInner(kind); lineForBr(); }
    const li = closestSel('li');
    if (li) { liftList(); headOut(li); if (keep) setSelOffsets(li, keep[0], keep[1]); }
    if (nb && li && li.parentElement.nodeName === 'OL') keepTop(nb, li.parentElement, n => n.tag === 'OL');
    if (keepTd && td.isConnected) setSelOffsets(td, keepTd[0], keepTd[1]);
    if (plain && li) carried = carryAbove(li.parentElement);
    wrapBare();
  });
  updateToolbar();
  if (carried && !st.tipOlCarry) { st.tipOlCarry = 1; saveStateSoon(); toast('위 번호에 이어서 매겼어요 · 1부터 시작하려면 오른쪽 클릭 › 1부터 다시 시작'); }
}
// The number button on a normal line under a numbered list further up (blank lines, text, a table between it) carries
// that list on, the way word processors do: "3." under "2. 현황" and its sub-items, not "1.". A heading between
// starts a new section: a list of its own from 1. (Right under a list Chrome joins the line to it anyway.)
function carryAbove(L) {
  if (!L || L.nodeName !== 'OL' || L.parentNode !== editor) return false;
  const r = selRange();
  if (!r || !L.firstElementChild || !r.intersectsNode(L.firstElementChild)) return false;   // joined to the list above
  for (let b = L.previousElementSibling; b; b = b.previousElementSibling) {
    if (/^H[1-6]$/.test(b.nodeName)) return false;
    if (b.nodeName !== 'OL') continue;
    const last = lastNum(b);
    if (!last) return false;
    L.dataset.type = olKind(b);
    L.dataset.start = last + 1;
    return true;
  }
  return false;
}
// Chrome joins a list it makes to the list right above or below it, whatever kind that one is: "[] " typed under
// bullets turned all of them into to-dos, a bullet under to-dos became a to-do, "1) " over a "1." list made it
// 2) 3). (Backspace right after it then put the line back above the whole list - the caret jumped up there.) The
// lists next to the line(s) are noted first; their lines go back to a list of their own, as they were, unless they
// are the same kind (same(n): one list, as typed).
function neighbours(a, b) {
  const note = L => isList(L) ? { kids: [...L.children], tag: L.nodeName, cls: L.className, type: L.dataset.type, start: L.dataset.start, shows: L.nodeName === 'OL' ? olKind(L) : '' } : null;
  const ta = topLevel(a), tb = topLevel(b);
  return [note(ta && ta.previousElementSibling), note(tb && tb.nextElementSibling)];
}
function unjoin(nb, mine, same) {
  nb.forEach((n, i) => {
    if (!n || !mine || same(n)) return;
    const kids = n.kids.filter(c => c.parentElement === mine);
    if (!kids.length) return;
    const E = document.createElement(n.tag);
    if (n.cls) E.className = n.cls;
    if (n.type || n.shows) E.dataset.type = n.type || n.shows;   // its own kind (else it takes the kind of the list before it)
    if (n.start) E.dataset.start = n.start;
    if (i === 0) mine.before(E); else mine.after(E);
    for (const c of kids) E.appendChild(c);
  });
}
// Chrome joins the lists above and below a line it makes a list line into one, keeping the lower list's element - and
// with it that list's "carry on from 2." (given when the line was taken out of the middle). The joined list then
// started at 2: "2. A 3. B 4. C" after taking "2. B" out and putting its number back. It goes on as the list above.
function keepTop(nb, mine, same) {
  const n = nb && nb[0];
  if (!n || !mine || !same(n) || !n.kids.length || n.kids[0].parentElement !== mine) return;
  if (n.start) mine.dataset.start = n.start; else delete mine.dataset.start;
  if (n.type) mine.dataset.type = n.type; else delete mine.dataset.type;
}
// bullets ('ul'), dashes ('dash', typed "- ") or to-dos ('chk')
const ulKind = (cls, type) => /\bchecklist\b/.test(cls || '') ? 'chk' : type === 'dash' ? 'dash' : 'ul';
function setUlKind(L, kind) {
  L.classList.toggle('checklist', kind === 'chk');
  if (!L.className) L.removeAttribute('class');
  if (kind === 'dash') L.dataset.type = 'dash'; else delete L.dataset.type;
  delete L.dataset.start;
  for (const x of L.children) if (x.nodeName === 'LI') { if (kind !== 'chk') delete x.dataset.checked; else if (!x.dataset.checked) x.dataset.checked = 'false'; }
}
// the selected normal line(s) made a list of that kind - not joined to a list of another kind next to them
function makeUl(kind) {
  const r = selRange(), nb = r ? neighbours(r.startContainer, r.endContainer) : [];
  exec('insertUnorderedList');
  const li = closestSel('li'), L = li && li.parentElement;
  if (!L || L.nodeName !== 'UL') return null;
  unjoin(nb, L, n => n.tag === 'UL' && ulKind(n.cls, n.type) === kind);
  setUlKind(L, kind);
  return li;
}
// <span style="background-color: rgba(0, 0, 0, 0); caret-color: transparent"> left by an edit command: nothing to keep
function plainSpans(root) {
  for (const sp of root.querySelectorAll('span[style]')) {
    const st = sp.style;
    if (/^(transparent|rgba\(0, 0, 0, 0\))$/.test(st.backgroundColor)) st.removeProperty('background-color');
    st.removeProperty('caret-color');
    if (!sp.getAttribute('style').trim()) unwrap(sp);
  }
}
function listInner(kind) {
  const li = closestSel('li');
  const list = li && li.parentElement;
  const isChk = list && list.classList.contains('checklist');
  if (li && li.classList.contains('nob')) {     // a line whose bullet was taken off: the button puts it back
    li.classList.remove('nob');
    if (!li.className) li.removeAttribute('class');
    const same = kind === 'chk' ? isChk : kind === 'ol' ? list.nodeName === 'OL' : list.nodeName === 'UL' && !isChk;
    if (same) return;
  }
  if (kind === 'chk') {
    if (isChk) { exec('insertUnorderedList'); return; }
    if (list && list.nodeName === 'UL') { setUlKind(list, 'chk'); return; }   // bullets -> to-dos (that whole list)
    if (!li) { makeUl('chk'); return; }
    exec('insertUnorderedList');
    const l2 = closestSel('li');
    if (l2 && l2.parentElement.nodeName === 'UL') setUlKind(l2.parentElement, 'chk');
    return;
  }
  if (kind === 'ul' && isChk) { setUlKind(list, 'ul'); return; }
  // the bullet key on a dash list ("- " typed): bullets "•" for that list, as with to-dos - it took the dashes off,
  // so the line pressed showed neither (a second press takes the list off). On the empty line Enter just made at its
  // end it ends the list, as on any list.
  const endLine = li && !li.textContent.trim() && !li.querySelector('img,table') && li.previousElementSibling && !li.nextElementSibling;
  if (kind === 'ul' && list && list.nodeName === 'UL' && list.dataset.type === 'dash' && !endLine) { setUlKind(list, 'ul'); return; }
  if (kind === 'ul' && !li) { makeUl('ul'); return; }
  exec(kind === 'ul' ? 'insertUnorderedList' : 'insertOrderedList');
}
function stamp() {
  ensureEditorFocus();
  const d = new Date(), p = x => String(x).padStart(2, '0');
  edit(() => exec('insertText', `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} (${'일월화수목금토'[d.getDay()]}) ${p(d.getHours())}:${p(d.getMinutes())}`));
}
function insertHr() {
  ensureEditorFocus();
  clearObj();
  edit(() => { const hr = document.createElement('hr'); placeBlock(hr); placeCaret(hr.nextElementSibling, false); });
}
function blockOf(n) {
  while (n && n !== editor) {
    if (n.nodeType === 1 && /^(DIV|P|H[1-6]|LI|BLOCKQUOTE|PRE|TD)$/.test(n.nodeName)) return n;
    n = n.parentNode;
  }
  return null;
}
// "# ", "- ", "1. ", "[] ", "> ", "``` " at the start of a line
// A typed marker: "1." "가." "a." "A." "1)" "가)" "a)" "A)" "(1)" "(가)" "①" "㉮" -> its kind and number, else null
function parseMarker(t) {
  let m;
  const ko = c => KO_ORDER.indexOf(c) + 1, az = c => c.toLowerCase().charCodeAt(0) - 96;
  if ((m = /^(\d{1,3})([.)])$/.exec(t))) return { kind: m[2] === '.' ? 'number' : 'num-paren', n: +m[1] };
  if ((m = /^\((\d{1,3})\)$/.exec(t))) return { kind: 'num-wrap', n: +m[1] };
  if ((m = /^([가나다라마바사아자차카타파하])([.)])$/.exec(t))) return { kind: m[2] === '.' ? 'hangul' : 'ga-paren', n: ko(m[1]) };
  if ((m = /^\(([가나다라마바사아자차카타파하])\)$/.exec(t))) return { kind: 'ga-wrap', n: ko(m[1]) };
  if ((m = /^([a-z])([.)])$/.exec(t))) return { kind: m[2] === '.' ? 'alpha' : 'alpha-paren', n: az(m[1]) };
  if ((m = /^([A-Z])([.)])$/.exec(t))) return { kind: m[2] === '.' ? 'upper' : 'upper-paren', n: az(m[1]) };
  if (/^[①-⑳]$/.test(t)) return { kind: 'circle', n: t.charCodeAt(0) - 0x2460 + 1 };
  if (/^[㉮-㉻]$/.test(t)) return { kind: 'ga-circle', n: t.charCodeAt(0) - 0x326E + 1 };
  return null;
}
// the last number a list shows (its top-level lines)
function lastNum(L) { let n = (L.start || 1) - 1; for (const c of L.children) if (c.nodeName === 'LI' && !c.classList.contains('nob')) n++; return n; }
// the kind a numbered list shows: its own, or its depth's (1. 가. 1) ...)
function olKind(L) {
  if (LIST_KINDS.has(L.dataset.type)) return L.dataset.type;
  let depth = 0;
  for (let p = L; p && p !== editor; p = p.parentElement) if (p.nodeName === 'OL') depth++;
  return DEPTH_KINDS[(depth - 1) % 8];
}
// the numbered lists still open at the end of list B: the one its last line is in, then each one around it, up to
// B (deepest first) - after "3. / 가.~마." both the 가나다 list and the 1. 2. 3. list are open
function openLists(B) {
  const lis = B.querySelectorAll('li'), td = B.closest('td'), out = [];
  let last = null;
  for (let i = lis.length - 1; i >= 0 && !last; i--) if (lis[i].closest('td') === td) last = lis[i];
  for (let L = last && last.parentElement; L && L !== B.parentElement; L = L.parentElement) if (L.nodeName === 'OL') out.push(L);
  return out;
}
// a typed marker after list B: B's open lists of that kind (none: undefined), and the one it carries on (the number
// right after its last one) or null
function carryOn(B, mk) {
  const same = openLists(B).filter(L => olKind(L) === mk.kind);
  return same.length ? same.find(L => lastNum(L) + 1 === mk.n) || null : undefined;
}
// a numbered list of its own from this line on (the lines before it stay as they were), started at the typed number
function startListAt(li, kind, num) {
  let L = li.parentElement;
  if (L.firstElementChild !== li) {
    // moving the line out took the caret off it (it stayed at the end of the list above - typing went there): kept
    const r = selRange(), k = r && li.contains(r.startContainer) ? textOffset(li, r.startContainer, r.startOffset) : null;
    const nl = document.createElement('ol');
    L.after(nl);
    while (li.nextSibling) nl.appendChild(li.nextSibling);   // the lines after it (and their sub-items) go along
    nl.prepend(li);
    L = nl;
    if (k !== null) setSelOffsets(li, k, k);
  }
  L.dataset.type = kind;
  L.dataset.start = num;
}
// ---- the right-click menu of a numbered line (as in word processors): start again from 1 here, carry on the numbers
// of the list above, or how its list numbers (1. 가. 1) ...)
const OL_LOOKS = [['number', '1.'], ['hangul', '가.'], ['num-paren', '1)'], ['ga-paren', '가)'], ['num-wrap', '(1)'],
  ['ga-wrap', '(가)'], ['circle', '①'], ['ga-circle', '㉮'], ['alpha', 'a.'], ['upper', 'A.']];
function listDepth(L) { let d = 0; for (let p = L; p && p !== editor; p = p.parentElement) if (isList(p)) d++; return d; }
function shownNum(li) {                           // the number a line shows now (0: its number was taken off)
  if (li.classList.contains('nob')) return 0;
  let n = li.parentElement.start || 1;
  for (let s = li.previousElementSibling; s; s = s.previousElementSibling) if (s.nodeName === 'LI' && !s.classList.contains('nob')) n++;
  return n;
}
// the nearest numbered list above L numbering the same way at the same depth - the one to carry on
function sameAbove(L) {
  const k = olKind(L), d = listDepth(L);
  let found = null;
  for (const M of editor.querySelectorAll('ol')) {
    if (M === L) break;
    if (!M.contains(L) && !M.closest('td') && listDepth(M) === d && olKind(M) === k && lastNum(M) > 0) found = M;
  }
  return found;
}
function olMenu(li) {                             // the menu rows for a numbered line ([] for any other line)
  const L = li && li.parentElement;
  if (!L || L.nodeName !== 'OL' || li.closest('td') || li.classList.contains('nob')) return [];
  const n = shownNum(li), kind = olKind(L), above = n === 1 ? sameAbove(L) : null;
  const run = fn => () => {                       // one step (Ctrl+Z), the caret where it was in the line
    const r = selRange(), k = r && li.contains(r.startContainer) && li.contains(r.endContainer)
      ? [textOffset(li, r.startContainer, r.startOffset), textOffset(li, r.endContainer, r.endOffset)] : null;
    edit(() => { fn(); if (k && li.isConnected) setSelOffsets(li, k[0], k[1]); });
    updateToolbar();
  };
  return [
    { label: '1부터 다시 시작', icon: 'i-olist', disabled: n === 1, action: run(() => startListAt(li, kind, 1)) },
    { label: above ? `위 번호에 이어서 (${LIST_LOOK[kind](lastNum(above) + 1).trim()})` : '위 번호에 이어서', icon: 'i-up', disabled: !above,
      action: run(() => startListAt(li, kind, lastNum(above) + 1)) },
    { title: '번호 모양', chips: OL_LOOKS.map(([k, t]) => ({ label: t, on: k === kind })), pick: j => run(() => { L.dataset.type = OL_LOOKS[j][0]; })() }
  ];
}
// Typing a marker at the start of a line makes a numbered line only where that number belongs - otherwise what was
// typed stays as text (a "3) 결론" with no list before it is just text):
//  - the first of its kind ("1.", "1)", "(1)", "①", "가.", "가)", "(가)", "㉮", "a." ...) starts a list (again);
//  - the number right after the last one of a list of that kind still open above carries it on, at that list's
//    depth ("바." under a "3." with 가.~마. under it) - also several lines, a picture or a table after it ("2)"
//    after a "1)" list);
//  - at the start of a line that is already numbered: the next number of a deeper list ending right above it goes
//    on that list ("바." on the "4." line after 가.~마.); "1..." starts again from it; its own number in another
//    kind ("2)" on a "2." line) changes the kind from it on.
// Backspace right after it turns the line back into the text that was typed (see undoAutoList).
let autoList = null;                              // { li, text, after? | wrap? }: the line a typed marker just turned into a list item
function mdShortcut() {
  const r = selRange();
  if (!r || !r.collapsed) return false;
  const blk = blockOf(r.startContainer);
  if (blk && blk.nodeName === 'LI' && blk.parentElement.nodeName === 'OL' && !blk.closest('td')) {   // "가. " typed in a numbered line
    const pre0 = document.createRange(); pre0.setStart(blk, 0); pre0.setEnd(r.startContainer, r.startOffset);
    const m0 = parseMarker(pre0.toString());
    if (!m0) return false;
    let depth = 0;
    for (let q = blk.parentElement; q && q !== editor; q = q.parentElement) if (q.nodeName === 'OL') depth++;
    const L0 = blk.parentElement, k0 = m0.kind;
    const nowKind = LIST_KINDS.has(L0.dataset.type) ? L0.dataset.type : DEPTH_KINDS[(depth - 1) % 8];
    let nowNum = (L0.start || 1) - 1;               // the number this line shows now
    for (const c of L0.children) { if (c.nodeName === 'LI' && !c.classList.contains('nob')) nowNum++; if (c === blk) break; }
    // the next number of a deeper list that ends right above it ("바. " typed on the "4." line after 가.~마.): the
    // line goes on that list - before this line's own rules ("다." on a "3." line under 가. 나. carries them on)
    const above = blk.previousElementSibling;
    const sub = above && (isList(above) ? above : above.nodeName === 'LI' && isList(above.lastElementChild) ? above.lastElementChild : null);
    const into = sub && carryOn(sub, m0);
    if (!into && !(m0.n === 1 || (m0.n === nowNum && k0 !== nowKind))) return false;   // not where that number belongs: text
    exec('insertText', ' '); histCommit();
    edit(() => {
      const r2 = selRange(), p2 = document.createRange(); p2.setStart(blk, 0); p2.setEnd(r2.startContainer, r2.startOffset);
      const s0 = getSelection(); s0.removeAllRanges(); s0.addRange(p2);
      exec('delete');
      if (into) {
        const kids = isList(blk.nextElementSibling) ? blk.nextElementSibling : null;   // its own sub-items go along
        into.appendChild(blk);
        if (kids) blk.after(kids);
        if (!L0.querySelector('li')) L0.remove();
        placeCaret(blk, false);
      } else startListAt(blk, k0, m0.n);
    });
    return true;
  }
  if (!blk || blk === editor || /^(LI|TD|PRE)$/.test(blk.nodeName)) return false;   // (not in any line: the note's text is no line's)
  const pre = document.createRange();
  pre.setStart(blk, 0); pre.setEnd(r.startContainer, r.startOffset);
  const typed = pre.toString();
  return markLine(blk, typed, parseMarker(typed), null);
}
// The number button (Ctrl+Shift+7) on a normal line that starts with a number written as text - "3. 가설", left as
// text by Backspace right after typing it: that number becomes the line's own, the way typing it does. Under a list
// it carries on ("3." under "2. 현황" and its sub-items, numbered on from it), else the list starts at it. (It made
// "1. 3. 가설", and the only way back was deleting "3. " and typing it again.) The bullet button on "- 참고" /
// "-- 참고" the same way: a dash / a bullet.
function typedMarker(kind) {
  const r = selRange(), blk = r && blockOf(r.startContainer);
  if (!blk || blk === editor || !blk.contains(r.endContainer)) return false;
  const m = /^(\S{1,5})(?:[ \xa0]+|$)/.exec(blk.textContent), mk = m && kind === 'ol' ? parseMarker(m[1]) : null;
  if (!m || (kind === 'ol' ? !mk : !/^(-|--|\*|•)$/.test(m[1]))) return false;
  return markLine(blk, m[1], mk, { cut: m[0].length, k: [textOffset(blk, r.startContainer, r.startOffset), textOffset(blk, r.endContainer, r.endOffset)] });
}
// a line starting with a marker - just typed (again: null), or already there and the number button pressed (again:
// how many characters it takes with its spaces, and the caret to keep)
function markLine(blk, typed, mk, again) {
  // "- " a dash list ("-" in front of each line, as typed), "-- " (or "* ") a bullet list ("•")
  const map = { '#': 'h1', '##': 'h2', '###': 'h3', '-': 'dash', '--': 'ul', '*': 'ul', '•': 'ul', '[]': 'chk', '[ ]': 'chk', '>': 'blockquote', '```': 'pre' };
  const numKind = mk ? mk.kind : null;
  const kind = numKind ? 'ol' : map[typed];
  if (!kind) return false;
  // Only a 본문 line turns into a list (or a quote / code) by what is typed at its start. A heading, a quote's line
  // keep it as their text: "1. 개요", "- 참고". (In a heading "# ", "## " still change its level.)
  const body = /^(DIV|P)$/.test(blk.nodeName) && !blk.closest('blockquote, pre, td, li');
  if (!body && !(/^H[1-6]$/.test(blk.nodeName) && /^h\d$/.test(kind))) return false;
  let into = null, deep = null;
  if (mk && mk.n !== 1) {                          // carrying on a list above? the number right after its last one
    const top = topLevel(blk), above = top.previousElementSibling;
    let prev;
    // the nearest list above with a list of that kind still open at its end - also one inside it ("바. " after a
    // "3." with 가.~마. under it), not only the outermost one (made by the button: 1. 2. 3.)
    for (let b = above; b && prev === undefined; b = b.previousElementSibling) if (isList(b)) prev = carryOn(b, mk);
    if (!prev && !again) return false;             // not where that number belongs: it stays as typed (the button: a list from it)
    // a list inside a list above: the line stands at its depth, where 마. stands - right under that list it joins
    // it as its next line, after other lines it starts a list of its own there
    if (prev && prev.parentElement !== editor && top === blk) { if (above.contains(prev)) into = prev; else deep = prev; }
  }
  if (!again) { exec('insertText', ' '); histCommit(); }   // Ctrl+Z brings back what you typed ("# "), not an empty line
  edit(() => {
    // the marker and its space go - and a space that was there already (Space typed after the "3." of "3. 가설")
    const r2 = selRange(), pre2 = document.createRange(), t = blk.textContent;
    let e = again ? again.cut : textOffset(blk, r2.startContainer, r2.startOffset);
    while (e < t.length && (t[e] === ' ' || t[e] === '\xa0')) e++;
    pre2.setStart(blk, 0); pre2.setEnd(...textPos(blk, e));
    const s = getSelection(); s.removeAllRanges(); s.addRange(pre2);
    exec('delete');
    if (into || deep) {
      const li = document.createElement('li');
      while (blk.firstChild) li.appendChild(blk.firstChild);
      if (!li.textContent && !li.querySelector('img,br')) li.innerHTML = '<br>';
      if (into) { into.appendChild(li); blk.remove(); autoList = { li, text: typed + ' ', after: topLevel(into) }; }
      else {
        // the lists around that one again, with no lines of their own: each level numbers on from where it stopped
        // (a line moved out of it later with Shift+Tab is "4." after "3.")
        const chain = [];
        for (let L = deep; L && L !== editor; L = L.parentElement) if (isList(L)) chain.unshift(L);
        let wrap = null, at = null;
        for (const L of chain) {
          const w = document.createElement(L.nodeName);
          if (L.classList.contains('checklist')) w.className = 'checklist';
          if (L.nodeName === 'OL') { w.dataset.type = L === deep ? mk.kind : olKind(L); w.dataset.start = L === deep ? mk.n : lastNum(L) + 1; }
          else if (L.dataset.type) w.dataset.type = L.dataset.type;   // dashes stay dashes
          if (at) at.appendChild(w); else wrap = w;
          at = w;
        }
        at.appendChild(li); blk.replaceWith(wrap);
        autoList = { li, text: typed + ' ', wrap };
      }
      placeCaret(li, false);
    } else if (kind === 'ol') {
      const nb = neighbours(blk, blk);
      exec('insertOrderedList'); liftList();
      const li = closestSel('li');
      if (li && li.parentElement.nodeName === 'OL') {
        keepTop(nb, li.parentElement, n => n.tag === 'OL' && n.shows === numKind);
        startListAt(li, numKind, mk.n);                // the pass gives the numbers
        unjoin(nb, li.parentElement, n => n.tag === 'OL' && n.shows === numKind);   // a list of another kind below stays as it was
      }
      if (li) autoList = { li, text: typed + ' ' };
    } else if (kind === 'ul' || kind === 'dash' || kind === 'chk') {
      const li = makeUl(kind);
      liftList();
      if (li) autoList = { li, text: typed + ' ' };
    }
    else exec('formatBlock', kind);
    if (again) { const li = closestSel('li'); if (li) setSelOffsets(li, Math.max(0, again.k[0] - e), Math.max(0, again.k[1] - e)); }   // the caret where it was in the text
  });
  updateToolbar();
  if (autoList && !st.tipAutoList) { st.tipAutoList = 1; saveStateSoon(); toast('목록으로 바꿨어요 · 바로 Backspace를 누르면 입력한 글자 그대로'); }
  return true;
}
// Backspace right after a typed marker made a list line (the caret still at its start): the line goes back to plain
// text with what was typed ("1) ", "- ", "[] ") in front of the line's own text, for writing it as it is. It stays
// where it was: a line joined to the end of the list above went to the top of that list, the caret with it.
function undoAutoList() {
  const a = autoList;
  autoList = null;
  if (!a || !a.li.isConnected || liAtLineStart() !== a.li) return false;
  edit(() => {
    const L = a.li.parentElement, d = document.createElement('div'), t = document.createTextNode(a.text);
    d.appendChild(t);
    if (a.li.textContent || a.li.querySelector('img')) while (a.li.firstChild) d.appendChild(a.li.firstChild);   // "- " typed in front of "회의"
    if (a.wrap) a.wrap.replaceWith(d);              // a list of its own at a list's depth: the line again
    else if (a.after) { a.li.remove(); a.after.after(d); }   // it had joined a list inside the one above: back under it
    else {
      const rest = [];                              // lines of that list after it: a list of their own below it
      for (let n = a.li.nextSibling; n; n = n.nextSibling) rest.push(n);
      if (rest.length) { const tail = L.cloneNode(false); tail.removeAttribute('start'); rest.forEach(n => tail.appendChild(n)); L.after(tail); }
      L.after(d);
      a.li.remove();
      if (!L.querySelector('li')) L.remove();
    }
    const r = document.createRange(); r.setStart(t, t.length); r.collapse(true);   // the caret right after what was typed
    const g = getSelection(); g.removeAllRanges(); g.addRange(r);
  });
  updateToolbar();
  // once: how to make it a list line again later (see typedMarker)
  const num = !!parseMarker(a.text.trim()), dash = /^(-|--|\*)$/.test(a.text.trim());
  if ((num || dash) && !st.tipMarkAgain) {
    st.tipMarkAgain = 1; saveStateSoon();
    toast('글자로 되돌렸어요 · 나중에 다시 목록으로: 그 줄에서 ' + (num ? kl('ol') || '번호 목록 버튼' : kl('ul') || '글머리 목록 버튼'));
  }
  return true;
}
// Code blocks and quotes stay ONE box while you type (Enter = a new line inside it); Enter on an empty last line
// leaves the box, like most editors. (Chrome split each Enter into a new <pre>, with no way out.)
function textPos(root, k) {                       // [text node, offset] k characters into root
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n, pos = 0, last = null;
  while ((n = w.nextNode())) { if (k <= pos + n.nodeValue.length) return [n, k - pos]; pos += n.nodeValue.length; last = n; }
  return last ? [last, last.nodeValue.length] : [root, 0];
}
// A quote holds its lines as <div>s: Enter starts a new <div> line inside it with the caret at its very start. (A <br>
// line break put the caret after a <br>, where Windows' Korean IME types the first consonant twice: "ㄱ가".) An
// older quote whose lines are split by <br> is turned into <div> lines first. Enter on an empty last line leaves.
function quoteLines(box) {
  const kids = [...box.childNodes];
  if (!kids.some(n => n.nodeType === 3 || (n.nodeType === 1 && !BLOCK_TAGS.test(n.nodeName)))) return;
  const lines = [];
  let cur = [];
  for (const n of kids) {
    if (n.nodeName === 'BR') { lines.push(cur); cur = []; }
    else if (n.nodeType === 1 && BLOCK_TAGS.test(n.nodeName)) { if (cur.length) lines.push(cur); lines.push(n); cur = []; }
    else cur.push(n);
  }
  if (cur.length || !lines.length) lines.push(cur);
  else if (Array.isArray(lines[lines.length - 1]) && !lines[lines.length - 1].length && kids[kids.length - 1].nodeName === 'BR' && lines.length > 1) lines.pop();   // the closing <br> only shows the line before it
  box.textContent = '';
  for (const l of lines) {
    if (!Array.isArray(l)) { box.appendChild(l); continue; }
    const d = document.createElement('div');
    l.forEach(n => d.appendChild(n));
    if (!d.textContent && !d.querySelector('img,br')) d.appendChild(document.createElement('br'));
    box.appendChild(d);
  }
}
function quoteEnter(box) {
  edit(() => {
    const r = selRange(), mk = document.createElement('span');
    r.insertNode(mk);
    quoteLines(box);
    let line = mk;
    while (line && line.parentNode !== box) line = line.parentNode;
    const empty = n => !n.textContent.replace(/​/g, '').trim() && !n.querySelector('img,table,hr');
    if (!line || !/^(DIV|P)$/.test(line.nodeName)) {   // somewhere unexpected: a plain line break as before
      const c = document.createRange(); c.setStartBefore(mk); c.collapse(true); mk.remove();
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(c);
      exec('insertLineBreak');
      return;
    }
    if (empty(box)) {                              // an empty quote: Enter makes it a normal line
      mk.remove();
      const d = document.createElement('div'); d.innerHTML = '<br>';
      box.replaceWith(d); placeCaret(d, false);
      return;
    }
    if (empty(line) && line === box.lastElementChild) {   // empty last line: out of the quote
      mk.remove(); line.remove();
      const d = document.createElement('div'); d.innerHTML = '<br>';
      box.after(d); placeCaret(d, false);
      return;
    }
    const rest = document.createRange(); rest.setStartAfter(mk); rest.setEnd(line, line.childNodes.length);
    const tail = rest.extractContents();
    mk.remove();
    const nl = document.createElement(line.nodeName === 'P' ? 'P' : 'DIV');
    nl.appendChild(tail);
    for (const x of [line, nl]) if (!x.textContent && !x.querySelector('img')) x.innerHTML = '<br>';
    line.after(nl);
    placeCaret(nl, false);                        // the very start of the new line (in front of its <br>)
  });
}
function boxEnter() {
  const r = selRange();
  if (!r || !r.collapsed) return false;
  const box = closestSel('pre') || closestSel('blockquote');
  if (!box || box.closest('td')) return false;
  if (box.nodeName === 'BLOCKQUOTE') {            // a list inside a quote: its own Enter
    const li = closestSel('li');
    if (li && box.contains(li)) return false;
    quoteEnter(box);
    return true;
  }
  const before = document.createRange(); before.setStart(box, 0); before.setEnd(r.startContainer, r.startOffset);
  const after = document.createRange(); after.setStart(r.startContainer, r.startOffset); after.setEnd(box, box.childNodes.length);
  const tb = before.toString();
  if (after.toString().replace(/\n$/, '') === '' && (tb === '' || tb.endsWith('\n'))) {   // empty last line: out of the box
    edit(() => {
      if (tb) { const [n, o] = textPos(box, tb.length - 1), cut = document.createRange(); cut.setStart(n, o); cut.setEnd(box, box.childNodes.length); cut.deleteContents(); }
      const d = document.createElement('div'); d.innerHTML = '<br>';
      if (box.textContent.trim()) box.after(d); else box.replaceWith(d);
      placeCaret(d, false);
    });
  } else edit(() => exec('insertLineBreak'));
  return true;
}
// A code block (or quote) at the very end of a note had no way out below it. ↓ on its last line now goes to the
// line under it - made when there is none - and so does a click in the empty space under the note's last block.
function lineBelow(box) {
  let n = box.nextElementSibling;
  if (!n || !/^(DIV|P|H[1-6])$/.test(n.nodeName)) edit(() => { n = document.createElement('div'); n.innerHTML = '<br>'; box.after(n); });
  placeCaret(n, false);
  scrollCaretIntoView();
}
function boxDown() {
  const r = selRange();
  if (!r || !r.collapsed) return false;
  const box = closestSel('pre') || closestSel('blockquote');
  if (!box || box.closest('td')) return false;       // also a code block inside a list item / a wrapping line
  const rest = document.createRange(); rest.setStart(r.startContainer, r.startOffset); rest.setEnd(box, box.childNodes.length);
  const tail = document.createElement('div');
  tail.appendChild(rest.cloneContents());
  if (toPlain(tail).replace(/\n+$/, '').includes('\n')) return false;     // another line still follows: the browser's own ↓
  const s = getSelection(), top0 = r.getBoundingClientRect().top, at = [s.focusNode, s.focusOffset];
  s.modify('move', 'forward', 'line');
  const f = s.focusNode;
  if (f && !box.contains(f)) {                    // the browser went down by itself - onto a real line below?
    const b = blockOf(f);
    if (b && !b.contains(box)) return true;
  } else {
    const r1 = selRange(), top1 = r1 ? r1.getBoundingClientRect().top : 0;
    if (top0 && top1 > top0 + 2) return true;     // a long last line wraps: down within it
  }
  // stuck, or somewhere with no line (beside the block, or the list item holding it): a line under it all
  try { s.collapse(at[0], at[1]); } catch (e) { /* moved */ }
  lineBelow(topLevel(box) || box);
  return true;
}
editor.addEventListener('mousedown', e => {
  if (e.button !== 0 || e.target !== editor || e.shiftKey || e.detail > 1) return;
  const last = editor.lastElementChild;
  // under the last block when it isn't a plain line (a code block, quote, table, divider, a list - or a line or
  // list item holding a code block / table)
  if (!last || e.clientY <= last.getBoundingClientRect().bottom) return;
  if (/^(DIV|P|H[1-6])$/.test(last.nodeName) && !last.querySelector('pre,table,blockquote')) return;
  e.preventDefault();
  ensureEditorFocus();
  lineBelow(last);
});
// Backspace at the start of the line after a table (Delete at the end of the line before one) used to do nothing:
// an empty line goes away into the table's last cell, otherwise the table gets selected (pressed again: deleted)
function besideTable(back) {
  const r = selRange();
  if (!r || !r.collapsed || cellOf(r.startContainer)) return false;
  const blk = topLevel(r.startContainer);
  if (!blk || blk.nodeType !== 1 || /^(TABLE|HR|UL|OL)$/.test(blk.nodeName)) return false;
  const t = back ? blk.previousElementSibling : blk.nextElementSibling;
  if (!t || t.nodeName !== 'TABLE' || !t.rows.length) return false;
  const off = textOffset(blk, r.startContainer, r.startOffset);
  if (back ? off !== 0 : off !== blk.textContent.length) return false;
  if (back && !blk.textContent && !blk.querySelector('img,hr') && blk.nextElementSibling) {
    edit(() => blk.remove());
    setNav(t, t.rows.length - 1, t.rows[t.rows.length - 1].cells.length - 1);
    return true;
  }
  selectObj(t);
  return true;
}
function blockBackspace() {
  const r = selRange();
  if (!r || !r.collapsed) return false;
  const blk = blockOf(r.startContainer);
  if (!blk || blk.parentNode !== editor || !/^(H1|H2|H3|BLOCKQUOTE|PRE)$/.test(blk.nodeName) || textOffset(blk, r.startContainer, r.startOffset)) return false;
  edit(() => exec('formatBlock', 'div'));
  updateToolbar();
  return true;
}
function hrShortcut() {
  const blk = blockOf(selNode());
  if (!blk || blk.nodeName !== 'DIV' || blk.textContent !== '---') return false;
  const w = blk.parentNode;                       // a line inside an older list wrapper <div>: split it out first
  if (w !== editor && !(w.nodeName === 'DIV' && w.parentNode === editor)) return false;
  edit(() => {
    if (w !== editor) {
      const tail = document.createElement('div');
      while (blk.nextSibling) tail.appendChild(blk.nextSibling);
      w.after(blk);
      if (tail.firstChild) blk.after(tail);
      if (!w.firstChild) w.remove();
    }
    const hr = document.createElement('hr');
    const d = document.createElement('div'); d.innerHTML = '<br>';
    blk.replaceWith(hr); hr.after(d); placeCaret(d, false);
  });
  return true;
}
function updateToolbar() {
  if (view !== 'editor' || document.activeElement !== editor) return;
  const boldShown = closestSel('h1,h2,h3') || closestSel('table.t.hdr tr:first-child > td');   // bold by style: only a real <b> counts
  for (const b of $$('[data-cmd]', toolbar)) b.classList.toggle('on', b.dataset.cmd === 'bold' && boldShown ? !!closestSel('b,strong') : document.queryCommandState(b.dataset.cmd));
  const blk = (document.queryCommandValue('formatBlock') || 'div').toLowerCase();
  $('#tbBlockLbl').textContent = (BLOCKS.find(x => x[0] === blk) || BLOCKS[0])[1];
  const li = closestSel('li'), L = li && li.parentElement;
  const chk = !!(L && L.classList.contains('checklist'));
  toolbar.querySelector('[data-list=ul]').classList.toggle('on', !!L && L.nodeName === 'UL' && !chk);
  toolbar.querySelector('[data-list=ol]').classList.toggle('on', !!L && L.nodeName === 'OL');
  toolbar.querySelector('[data-list=chk]').classList.toggle('on', chk);
}
function updateSwatches() {                      // the bars show the pen as it looks in the note (dark theme too)
  const c = FG.find(x => x.v === st.fg);
  $('#fgBar').style.background = st.theme === 'dark' && c && c.d ? c.d : st.fg || 'var(--ink)';
  $('#hlBar').style.background = st.hl || 'repeating-linear-gradient(135deg, var(--line-2) 0 2px, transparent 2px 4px)';
}
toolbar.addEventListener('mousedown', e => { if (!e.target.closest('#findbar')) e.preventDefault(); });
toolbar.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || b.closest('#findbar')) return;
  finishIme();                                    // the button keeps the focus, so a syllable may still be open
  if (b.dataset.cmd) fmt(b.dataset.cmd);
  else if (b.dataset.list) toggleList(b.dataset.list);
  else if (b.dataset.pop) toolPop(b.dataset.pop, b);
  else if (b.id === 'tbFg') applyFg(st.fg);
  else if (b.id === 'tbHl') toggleHl();
  else if (b.id === 'tbHr') insertHr();
  else if (b.id === 'tbStamp') stamp();
  else if (b.id === 'tbClear') clearFmt();
  else if (b.id === 'tbFind') openFind();
});
function toolPop(kind, anchor) {
  ensureEditorFocus();
  const r = anchor.getBoundingClientRect();
  popAnchorTop = r.top;
  if (kind === 'block') {
    const look = { div: 'font-size:13.5px', h1: 'font-size:19px;font-weight:800', h2: 'font-size:16.5px;font-weight:750', h3: 'font-size:14.5px;font-weight:700', blockquote: 'font-size:13.5px;border-left:3px solid var(--accent);padding-left:8px', pre: 'font:12.5px var(--mono)' };
    const now0 = (document.queryCommandValue('formatBlock') || 'div').toLowerCase();
    // what to type at a line's start for each (easy to forget): "# + Space" right beside it
    showPop(r.left, r.bottom + 6, '<div class="mlabel">줄 맨 앞에서 입력 + Space로도 바뀌어요</div>' + BLOCKS.map(([t, l, k]) => `<button class="mit blk${t === now0 ? ' on' : ''}" data-v="${t}"${t === 'blockquote' || t === 'pre' ? ' title="빈 줄에서 Enter를 누르면 빠져나가요"' : ''}><i class="mg">${t === now0 ? '✓' : ''}</i><span style="${look[t]}">${l}</span><kbd>${k.trim() ? esc(k.trim()) + ' + Space' : ''}</kbd></button>`).join(''),
      b => { setBlock(b.dataset.v); });
    menuOn = true;                                 // ↑ / ↓ / Enter / Esc, like the other menus
  } else if (kind === 'fg') {
    showPop(r.left, r.bottom + 6, `<div class="mlabel">글자색 · 잘 보이는 색만 골랐어요</div><div class="swatches">${FG.map(c => c.v
      ? `<button class="sw txt${st.fg === c.v ? ' on' : ''}" data-v="${c.v}" title="${c.n}" style="color:${st.theme === 'dark' && c.d ? c.d : c.v}">A</button>`
      : '').join('')}</div>`, b => { applyFg(b.dataset.v, true); });
  } else if (kind === 'hl') {
    showPop(r.left, r.bottom + 6, `<div class="mlabel">형광펜</div><div class="swatches"><button class="sw none${st.hl ? '' : ' on'}" data-v="" title="형광펜 없음"></button>${HL.map(c => `<button class="sw${st.hl === c.v ? ' on' : ''}" data-v="${c.v}" title="${c.n}" style="background:${c.v}"></button>`).join('')}</div>`,
      b => { applyHl(b.dataset.v || null, true); });
  } else if (kind === 'table') {
    let cells = '';
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) cells += `<i data-x="${x}" data-y="${y}"></i>`;
    showPop(r.left, r.bottom + 6, `<div class="tgrid">${cells}</div><div class="tglabel" id="tgl"></div><div class="tghint">방향키로 크기, Enter로 넣기 · 엑셀·구글시트에서 복사한 셀을 붙여넣어도 표가 돼요.</div>`, null);
    const tg = pop.querySelector('.tgrid');
    let X = 2, Y = 2;                              // starts on 3 × 3, the size most tables begin with
    const hl = (x, y) => {
      X = clamp(x, 0, 7); Y = clamp(y, 0, 7);
      for (const i of tg.children) i.classList.toggle('on', +i.dataset.x <= X && +i.dataset.y <= Y);
      $('#tgl').textContent = `${Y + 1}행 × ${X + 1}열`;
    };
    hl(2, 2);
    popKey = e => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (d) { hl(X + d[0], Y + d[1]); return true; }
      if (e.key === 'Enter') { closePop(); insertTable(Y + 1, X + 1); return true; }
      return false;
    };
    tg.addEventListener('mousemove', e => {
      const c = e.target.closest('i');
      if (c) hl(+c.dataset.x, +c.dataset.y);
    });
    tg.addEventListener('click', e => {
      const c = e.target.closest('i');
      if (!c) return;
      closePop();
      insertTable(+c.dataset.y + 1, +c.dataset.x + 1);
    });
  }
}

