// ---------------------------------------------------------------- messages from the shell
// The page is in the app window, in front: a search box left open for the search window (or for a memo that is gone)
// is closed. Its look hides the whole app - in the dark theme a page of plain navy that takes no clicks - and the
// app can bring the page home without the box being closed first (the search window tidied away, the memo put away).
function homeAgain(memoOpen) {
  if (paletteOn && (palMode === 'pop' || (palMode === 'quick' && !quickOn && !memoOpen))) closeModal();
  if (!paletteOn) app.classList.remove('pal-pop');
}
if (HOST) window.chrome.webview.addEventListener('message', e => {
  const m = String(e.data);
  const i = m.indexOf(SEP);
  const cmd = i < 0 ? m : m.slice(0, i), arg = i < 0 ? '' : m.slice(i + 1);
  switch (cmd) {
    case 'open': { const id = arg === '@recent' ? recentId() : arg; if (noteById(id)) { closeModal(); closePop(); openNote(id); } break; }
    case 'recent': {                              // "recent note" hotkey with the app in front: open it, or back if it's already open
      const id = recentId();
      if (!id) break;
      if (view === 'editor' && cur === id && !modalOpen()) host.send('recentBack');
      else { closeModal(); closePop(); openNote(id); }
      break;
    }
    case 'board': closeModal(); goHome(); break;
    case 'new': closeModal(); newNote(); break;
    case 'focus': homeAgain(); refocus(); break;   // the app window shown: never its hidden pop-up look
    case 'hidden': flushAll(); closePop(); if (recording || (paletteOn && palMode !== 'pop')) closeModal(); break;
    case 'winState': app.classList.toggle('maxed', arg === '1'); break;
    case 'round': app.classList.toggle('round', arg === '1'); break;   // Windows 10: the app window is cut round now, or square (snapped, maximized)
    case 'hotkeyStatus': onHotkeyStatus(arg); break;
    case 'flush': if (freshIds.has(cur)) leaveNote(); flushAll(); host.send('flushed'); break;   // quit / standby: an untouched new note goes too
    case 'toast': toast(arg); break;
    case 'noteBody': onNoteBody(arg); break;
    case 'backupDone': {
      const b = $('#setBackup');
      if (b) { b.disabled = false; b.textContent = '지금 백업'; }
      if (arg.startsWith('!')) toast('백업하지 못했어요 · ' + arg.slice(1));
      else toast('백업했어요', '폴더 열기', () => host.send('openData'));
      break;
    }
    case 'outerInfo': try { paintOuter(JSON.parse(arg)); } catch (e) { /* settings closed */ } break;
    case 'outerDone': {
      const b = $('#outerNow');
      if (b) { b.disabled = false; b.textContent = '지금 백업'; }
      if (arg.startsWith('!')) toast('백업하지 못했어요 · ' + arg.slice(1));
      else toast('백업했어요', '폴더 열기', () => host.send('outerOpen'));
      break;
    }
    case 'trash': onTrash(arg); break;
    case 'trashRestored': onTrashRestored(arg); break;
    case 'dragOutDone': if (noteDrag) { dragDone(); if (view === 'board') boardSearch.focus({ preventScroll: true }); } break;
    case 'quick':                                 // global quick memo hotkey
      if (arg === 'open') quickStart();
      else if (arg === 'close' || arg === 'main' || arg === 'app') quickEnd(arg);
      else if (arg === 'focus') refocus();
      break;
    case 'floats': onFloats(arg); break;           // notes open in windows of their own (24b-float)
    case 'floatOpen': onFloatOpen(arg); break;
    case 'floatMeta': onFloatMeta(arg); break;
    case 'noteChanged': onNoteChanged(arg); break;
    case 'ping': host.send('pong'); break;        // the app checks the page still answers
    case 'paint': {                               // the app window lifts its picture once the page is drawn at its size (arg: "w h scale")
      const [w, h, sc] = arg.split(' ').map(Number), tok = arg.split(' ')[3] || '';   // tok: which window asked
      const fits = () => !w || (Math.abs(innerWidth * devicePixelRatio - w) < 3 && Math.abs(innerHeight * devicePixelRatio - h) < 3 && (!sc || Math.abs(devicePixelRatio - sc) < 0.02));
      const t0 = performance.now();               // a size that never comes: answer anyway after a moment
      const wait = () => fits() || performance.now() - t0 > 400 ? requestAnimationFrame(() => requestAnimationFrame(() => host.send('painted', tok))) : requestAnimationFrame(wait);
      requestAnimationFrame(wait);
      break;
    }
    case 'settle':                                // the app window came to the front: no left-over pop-up / memo-window look
      homeAgain(arg === 'quick');
      if (!quickOn && arg !== 'quick') app.classList.remove('quick');
      if (modalOpen() && !modal.querySelector('.dlg')) closeModal();
      break;
    case 'palette':                               // global "find & paste" hotkey
      if (arg === 'close') { if (paletteOn) closeModal(); }
      else if (arg === 'focus') { const i = $('#palIn'); if (i) i.focus(); }
      else openPalette(arg === 'pop' || arg === 'quick' ? arg : arg === 'popq' ? 'pop' : 'in', arg === 'popq');   // popq: the search window, opened from the quick memo
      break;
  }
});

