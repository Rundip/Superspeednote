// ---------------------------------------------------------------- notes in windows of their own (메모 › 창으로 띄우기)
// Any note in a small window of its own, several at once. Each window is a page of its own started on just that note
// (FLOAT); the app's page keeps the list. A save in either goes to the other (noteChanged), so the note reads the same
// wherever it is open - the copy being written in at that moment is never replaced, its own save follows.
const floating = new Set();                       // the app's page: notes open in a window of their own now
let floatSig = '', floatOnTop = true;
function floatNote(id) {
  const n = noteById(id);
  if (!n || !CAN_FLOAT) return;
  if (unread.has(id) || rechecking.has(id)) { toast('이 메모는 지금 창으로 띄울 수 없어요 · 앱을 다시 시작해 보세요'); return; }
  const here = cur === id && view === 'editor';
  if (here) { flushNote(); keepAt(); }            // its last keys and where the caret is: the window opens there
  host.send('float', id, JSON.stringify({ v: 1, notes: [plainNote(n)], settings: st }), here ? editor.innerHTML : bodies[id] || '');
}
// Ctrl+Shift+O: the open note, or the card picked on the board
function floatPicked() {
  const id = view === 'editor' ? cur : selId;
  if (noteById(id)) floatNote(id); else toast('창으로 띄울 메모를 먼저 골라 주세요');
}
// the button by the open note's title (its window is open already: it goes there)
function floatBtn() {
  const b = $('#hFloat');
  b.hidden = !CAN_FLOAT;
  if (!CAN_FLOAT) return;
  const on = floating.has(cur), k = kl('float');
  b.classList.toggle('on', on);
  b.title = (on ? '띄운 창으로 가기' : '창으로 띄우기') + (k ? ` (${k})` : '');
}
function onFloats(arg) { floating.clear(); for (const id of arg.split(',')) if (id) floating.add(id); floatSig = ''; floatSync(); floatBtn(); }
function onFloatOpen(arg) {                       // windows left open last time (or one whose page had to start over)
  for (const id of arg.split(',')) { if (!id) continue; if (noteById(id)) floatNote(id); else host.send('floatGone', id); }
}
// the windows hear what their notes are called and what colour they are, and the theme and font of the app
function floatSync() {
  if (FLOAT || !floating.size) return;
  const lines = [...floating].map(id => { const n = noteById(id); return n ? [id, (n.title || '').replace(/[\t\n]/g, ' '), n.color].join('\t') : ''; }).join('\n');
  const look = JSON.stringify({ theme: st.theme, font: st.font });
  if (lines + look === floatSig) return;
  floatSig = lines + look;
  host.send('floatSync', lines, look);
}
// A save of a note from the other page (a window, or the app). Shown at once unless it is being written in here.
function onNoteChanged(arg) {
  const k = arg.indexOf(SEP);
  if (k < 0) return;
  const id = arg.slice(0, k), h = arg.slice(k + 1), n = noteById(id);
  if (!n || unread.has(id)) return;
  const here = cur === id && view === 'editor';
  if (here && (dirty || composing)) return;       // being written in here: this copy goes out next (the last one written wins)
  if (here ? editor.innerHTML === h : bodies[id] === h) return;
  bodies[id] = h; missing.delete(id); textCache.delete(id); H.delete(id);
  const f = frag(h);
  n.preview = previewOf(f); n.line1 = firstLineOf(f); n.updated = now();
  staleCards.add(id); staleRows.add(id);
  if (here) {
    const mine = document.activeElement === editor, at = mine ? selSave() : null, top = scroller.scrollTop;
    clearNav(); clearObj(); hideOv();
    editor.innerHTML = h || '<div><br></div>';
    relist();
    setBig(h.length);
    histInit(id, isBig ? h : null);
    scroller.scrollTop = top;
    if (at) selRestore(at);
    titlePh(n); stats();
    if (findOpen) findSoon();                     // its matches were in the old lines
  }
  if (FLOAT) { floatHead(); return; }
  saveStateSoon();
  if (view === 'board') renderBoard(); else renderSidebarSoon();
}
// ---- the window's own page
function floatStart() {
  const n = noteById(FLOAT.id);
  if (n) n.line1 = firstLineOf(frag(bodies[n.id] || ''));   // its name in the bar, if it has no title
  quickOn = true;                                 // the small window's rules: no switching notes or views (32-keys)
  app.classList.add('quick', 'float');
  editor.dataset.ph = '바로 입력하세요 · 자동으로 저장돼요';
  $('#qbHint').textContent = '';
  $('#qbOpen').title = '앱에서 열기' + (st.appHotkey ? ` (${st.appHotkey.label})` : '');
  $('#qbClose').title = '창 닫기 · 내용은 자동으로 저장돼요';
  $('#qbOpen').onclick = () => { flushAll(); host.send('floatMain'); };
  $('#qbClose').onclick = () => { flushAll(); host.send('close'); };
  $('#qbTop').onclick = () => { floatTop(!floatOnTop); toast(floatOnTop ? '항상 위에 표시해요' : '항상 위에 표시하지 않아요'); };
  floatTop(FLOAT.top !== false, true);
  const away = () => app.classList.toggle('away', !document.hasFocus());   // you work elsewhere: the bar shows just the name
  addEventListener('focus', away); addEventListener('blur', away); away();
  if (n) openNote(n.id);
  floatHead();
}
function floatTop(on, quiet) {
  floatOnTop = on;
  const b = $('#qbTop');
  b.classList.toggle('on', on);
  b.title = `항상 위에 표시 · ${on ? '켜짐' : '꺼짐'}`;
  if (!quiet) host.send('top', on ? '1' : '0');
}
let floatName = null;
function floatHead() {
  const n = noteById(FLOAT && FLOAT.id);
  if (!n) return;
  const t = titleOf(n) || '제목 없음';
  $('#quickBar .qb-t').textContent = t;
  $('#quickBar .qb-t').title = t;
  app.style.setProperty('--nc', NOTE_COLORS[n.color] || NOTE_COLORS.navy);
  if (t !== floatName) { floatName = t; host.send('title', t); }
}
function onFloatMeta(arg) {                       // "title, colour, look" from the app's page
  const [title, color, look] = arg.split(SEP), n = noteById(FLOAT.id);
  if (!n) return;
  n.title = title || ''; if (NOTE_COLORS[color]) n.color = color;
  try {
    const l = JSON.parse(look || '{}');
    if (l.theme && l.theme !== st.theme) { st.theme = l.theme; applyTheme(); host.send('theme', st.theme); }
    if (l.font && l.font !== st.font) { st.font = l.font; applyFont(); }
  } catch (e) { /* keep the look it has */ }
  floatHead();
}
