// ---------------------------------------------------------------- settings / help
function applyTheme() {
  app.dataset.theme = st.theme;
  if (typeof updateSwatches === 'function') updateSwatches();
  $('#btnTheme').innerHTML = ic(st.theme === 'dark' ? 'i-sun' : 'i-moon');
  $('#btnTheme').title = st.theme === 'dark' ? '라이트 모드로 바꾸기' : '다크 모드로 바꾸기';
}
// zoom moves in round steps (never 107% or 113%); an old stored size snaps to the nearest one
const ZOOMS = [70, 80, 90, 100, 110, 125, 150, 175, 200];
const zoomPct = () => Math.round(st.fontSize / 15 * 100);
function zoomIdx() { const p = st.fontSize / 15 * 100; let b = 3; ZOOMS.forEach((z, i) => { if (Math.abs(z - p) < Math.abs(ZOOMS[b] - p)) b = i; }); return b; }
function applyZoom() {
  st.fontSize = 15 * ZOOMS[zoomIdx()] / 100;
  document.documentElement.style.setProperty('--fs', st.fontSize + 'px');
  const z = $('#stZoom'); z.textContent = zoomPct() + '%'; z.hidden = zoomPct() === 100;
  posOvSoon();
}
// Nanum Square lists all 11,172 Hangul syllables but draws only 2,479 of them; the rest are blanks (not missing, so the
// browser doesn't look in the next font). Typing 하자 passes through 핮: the syllable vanished and came back, a blink.
// This face, in front of it, holds just those blanks, from Nanum Gothic made as wide (or Malgun Gothic).
let squareFilled = false;
function fillSquare() {
  if (squareFilled) return; squareFilled = true;
  const two = new Uint8Array(25 * 94 * 2); let i = 0;    // the everyday 2,350 (KS X 1001), which it does draw
  for (let a = 0xB0; a <= 0xC8; a++) for (let b = 0xA1; b <= 0xFE; b++) { two[i++] = a; two[i++] = b; }
  const has = new Set(new TextDecoder('euc-kr').decode(two) + '괞굥궴긜꺆꺍꺠꾤꾺꿹꿿끨뉌뉍뉑댤댬댱됀됏됑됬됭땨떄떙똠뙝뜛뜽띡랼롹뢀뢔먄뭥믜벩봣봥봵뵹붹뷁뺭뺴뻵뽜뽱뾸쀍쁌샾셂숖쉅쉟슌슙슠쌰쌸썌썻쎕쎙쎵쎼쏼쑐쑝쒝쓍쓔쓘씡앜앻왤왴웟웱윾읃읎읶잌쟙좐죨줵줸쥥즁즤즨쨜쨰쬬쯥쳡쵝췍췝췟츕캌캮캴컄켘쿜쿽큮큿킄퉷풰핱핳햏햝헳헿홤횽훃훕');
  const gaps = []; let from = 0;
  for (let c = 0xAC00; c <= 0xD7A4; c++) {
    const gap = c < 0xD7A4 && !has.has(String.fromCharCode(c));
    if (gap && !from) from = c;
    else if (!gap && from) { gaps.push('U+' + from.toString(16) + '-' + (c - 1).toString(16)); from = 0; }
  }
  const face = (w, src) => `@font-face{font-family:"SSN Square Fill";font-weight:${w};size-adjust:96.8%;src:${src.map(n => `local("${n}")`).join(',')};unicode-range:${gaps.join(',')}}`;
  const el = document.createElement('style');
  el.textContent = face('100 500', ['NanumGothic', '나눔고딕', 'Malgun Gothic', '맑은 고딕']) + face('600 900', ['NanumGothicBold', '나눔고딕 Bold', 'Malgun Gothic Bold', '맑은 고딕 Bold']);
  document.head.append(el);
}
function applyFont() { if (st.font === 'square') requestIdleCallback(fillSquare, { timeout: 500 }); document.documentElement.style.setProperty('--ef', (FONTS[st.font] || FONTS.ui)[1]); }
function zoom(d) { st.fontSize = 15 * ZOOMS[d === 0 ? 3 : clamp(zoomIdx() + d, 0, ZOOMS.length - 1)] / 100; applyZoom(); saveStateSoon(); }
function swapTheme(t) {                           // the whole window in one frame: cards, buttons and lines fading over each at its own pace looked patchy (and took longer)
  st.theme = t; grid.classList.add('swap'); applyTheme();
  for (const a of document.getAnimations()) if (a instanceof CSSTransition) a.finish();
  grid.classList.remove('swap');
  host.send('theme', t);
}
function setTheme(t) { swapTheme(t); saveStateSoon(); }
function setOnTop(on) {
  st.onTop = on; const b = $('#btnTop'); b.classList.toggle('on', on); b.title = `항상 위에 표시 · ${on ? '켜짐' : '꺼짐'}`;
  host.send('top', on ? '1' : '0'); saveStateSoon();
}
// a list being narrowed down keeps its dialog's size: nothing jumps under the pointer while you type
function steadyDlg() { const d = modal.querySelector('.dlg'); if (d && !d.style.height) d.style.height = d.offsetHeight + 'px'; }
function openSettings(tab, keep) {              // keep: back from the key recorder, at the same scroll
  tab = tab || 'general';
  if (!keep) keysScroll = 0;
  const sw = (k, on, name) => `<button class="switch${on ? ' on' : ''}" role="switch" aria-checked="${!!on}" aria-label="${name}" data-sw="${k}"></button>`;
  const row = (b, s, c) => `<div class="row"><div class="lbl"><b>${b}</b>${s ? `<small>${s}</small>` : ''}</div>${c}</div>`;
  const chip = (k, attr, bad) => `<button class="hk-chip${k ? ' set' : ''}${bad ? ' bad' : ''}" ${attr}${bad ? ' title="다른 프로그램이 이 키를 쓰고 있어 동작하지 않아요 · 눌러서 다른 키로 바꿔 주세요"' : ''}>${ic('i-key')}${k ? esc(k.label) : '지정 안 함'}${bad ? '<small>사용 중</small>' : ''}</button>`;
  let body;
  if (tab === 'keys') {
    const krow = (name, sub, c) => `<div class="krow"><div class="kname">${name}${sub ? `<small>${sub}</small>` : ''}</div><div class="kbtns">${c}</div></div>`;
    const hkNotes = S.notes.filter(n => n.hotkey);
    let h = `<label class="sbox kfilter">${ic('i-search')}<input id="kFilter" placeholder="동작이나 키로 찾기 (예: 표, Ctrl+K)" spellcheck="false" autocomplete="off"></label>` +
      `<h4 class="kh">어디서든 · 전역 단축키 <small>다른 프로그램을 쓰다가 눌러도 동작</small></h4>` +
      krow('앱 부르기 / 원래 창으로', '', chip(st.appHotkey, 'id="setAppHk"', hkFailed.has('@app'))) +
      krow('한 줄 찾아 바로 붙여넣기', '쓰던 창 위에 검색창이 떠요', chip(st.findHotkey, 'id="setFindHk"', hkFailed.has('@find'))) +
      krow('빠른 메모', '화면 구석에 새 메모 · 한 번 더 누르면 닫기', chip(st.quickHotkey, 'id="setQuickHk"', hkFailed.has('@quick'))) +
      krow('최근 메모 열기', '마지막으로 쓴 메모를 바로 열어요 · 한 번 더 누르면 원래 창으로', chip(st.recentHotkey, 'id="setRecentHk"', hkFailed.has('@recent'))) +
      hkNotes.map(n => krow(`메모 · ${esc(titleOf(n) || '제목 없음')}`, '', chip(n.hotkey, `data-note="${n.id}"`, hkFailed.has(n.id)))).join('') +
      `<div class="khint">메모마다 단축키는 메모 제목 옆 [단축키 지정]으로 정해요.</div>`;
    let g = '';
    for (const a of ACTIONS) {
      if (a.g !== g) { g = a.g; h += `<h4 class="kh">${esc(g)}${a.s === 'ed' ? ' <small>메모에 글을 쓰는 중에 동작</small>' : ''}</h4>`; }
      const k = keyOf(a.id), d = defKey(a), changed = !(k === d || (k && d && k.mods === d.mods && k.code === d.code));
      h += krow(esc(a.n), '', (changed ? `<button class="kreset" data-reset="${a.id}" title="기본값(${d ? esc(d.label) : '지정 안 함'})으로">${ic('i-reset')}</button>` : '') + chip(k, `data-act="${a.id}"`));
    }
    h += `<div class="khint">바꿀 수 없는 키: 복사·붙여넣기·실행 취소 (Ctrl+C/V/X/Z/Y/A) · Ctrl+1~9 메모 열기 · Esc · F2 · 표 안의 Enter / Tab / 방향키</div>`;
    body = h;
  } else {
    const pct = zoomPct() + '%';
    body = `<h4 class="kh">보기</h4>
    ${row('테마', '눈이 편한 쪽으로 · 제목 표시줄 버튼으로도 바꿔요', `<div class="seg" id="setTheme"><button data-v="light">라이트</button><button data-v="dark">다크</button></div>`)}
    ${row('에디터 글꼴', `<span class="font-sample" id="fontSample" style="font-family:${(FONTS[st.font] || FONTS.ui)[1]}">가나다 ABC 123 — 빠른 메모</span>`, `<button class="pick-btn" id="setFont" aria-haspopup="menu"><span>${(FONTS[st.font] || FONTS.ui)[0]}</span>${ic('i-chev')}</button>`)}
    ${row('글자 크기', 'Ctrl + 마우스 휠로도 조절', `<div class="seg"><button data-z="-1">−</button><span class="val" id="setZ">${pct}</span><button data-z="1">+</button></div>`)}
    ${row('항상 위에 표시', '', sw('onTop', st.onTop, '항상 위에 표시'))}
    <h4 class="kh">실행</h4>
    ${row('단축키', `앱 부르기 ${esc(kl0(st.appHotkey))} · 한 줄 찾아 붙여넣기 ${esc(kl0(st.findHotkey))} · 빠른 메모 ${esc(kl0(st.quickHotkey))}`, `<button class="btn" id="setGoKeys">단축키 설정</button>`)}
    ${row('빠른 메모 위치', '빠른 메모가 뜨는 모니터 모서리 · 지금 쓰고 있는 화면에 떠요', `<div class="cpick-row"><span class="cpick-l" id="setCornerL">${CORNERS[st.quickCorner] || CORNERS.br}</span><div class="cpick" id="setCorner">${Object.entries(CORNERS).map(([c, n]) => `<button data-q="${c}" title="${n}" aria-label="${n}"${(st.quickCorner || 'br') === c ? ' class="on"' : ''}></button>`).join('')}</div></div>`)}
    ${row('닫기(X) → 트레이로 숨기기', '켜 두면 다음에 부를 때 바로 열려요 (권장) · 끄면 X가 앱을 끄고 단축키만 대기해요', sw('closeToTray', st.closeToTray, '닫으면 트레이로 숨기기'))}
    ${startMode() === 'package'
      ? row('Windows 시작 시', '<span class="wrap">로그인하면 <b>단축키 대기</b>로 켜져서 꺼져 있어도 단축키가 동작해요.<br>끄려면 작업 관리자 › 시작 앱(또는 설정 › 앱 › 시작 프로그램)에서 Super Speed Note를 끄세요.</span>', '')
      : row('Windows 시작 시', '<span id="setStartL"></span>', `<div class="seg" id="setStart">${Object.entries(STARTS).map(([k, [n, t]]) => `<button data-v="${k}" title="${t}">${n}</button>`).join('')}</div>`)
        .replace('<div class="row">', '<div class="row col">').replace('<b>', '<b title="exe 파일을 옮기거나 이름을 바꿔도 계속 켜져요">')}
    <h4 class="kh">데이터</h4>
    ${row('데이터 폴더 · 백업', `매일 자동 백업 (14일)${startMode() === 'package' ? ' · 앱을 지우면 이 폴더도 지워져요' : ''}<span class="path" title="${esc(boot.dataDir || '')}">${esc(boot.dataDir || '')}</span>`, `<div class="row-btns"><button class="btn" id="setOpen"${HOST ? '' : ' disabled'}>폴더 열기</button><button class="btn" id="setBackup">지금 백업</button></div>`)}
    <div class="row col obk"><div class="obk-top">${row('앱을 지워도 남는 백업', `<span id="outerDesc">${HOST ? '확인 중…' : '브라우저 미리보기에서는 쓰지 않아요'}</span>`, '').replace(/^<div class="row">|<\/div>$/g, '').replace('<b>', '<b title="메모를 고치면 1분 뒤 · 앱을 끌 때 자동으로 · 날짜별로 14일 보관">')}<button class="switch" role="switch" aria-checked="false" aria-label="앱을 지워도 남는 백업" id="outerOn"${HOST ? '' : ' disabled'}></button></div>` +
    `<div class="row-btns"><button class="btn" id="outerOpen">폴더 열기</button><button class="btn" id="outerPick">폴더 바꾸기</button><button class="btn" id="outerNow">지금 백업</button><button class="btn" id="outerRestore">백업에서 복원</button></div></div>
    ${row('끌어서 꺼내기', '메모를 바탕화면·폴더로 끌어다 놓으면 메모 이름으로 된 파일이 돼요 · 텍스트·HTML 파일을 앱에 끌어 넣으면 메모가 돼요', `<div class="seg" id="setDrag"><button data-v="html">HTML (서식 그대로)</button><button data-v="txt">텍스트 (.txt)</button></div>`)}
    ${row('휴지통', '삭제한 메모는 휴지통을 비우기 전까지 보관해요 · 빈 메모는 바로 없어져요', `<button class="btn" id="setTrash">휴지통 열기</button>`)}`;
  }
  openModal(`<div class="dlg wide set"><div class="dlg-head">${ic('i-gear')}<h3>설정</h3><span style="flex:1"></span><div class="seg" id="setTabs"><button data-v="general"${tab === 'general' ? ' class="on"' : ''}>일반</button><button data-v="keys"${tab === 'keys' ? ' class="on"' : ''}>단축키</button></div></div><div class="dlg-body" id="setBody">${body}</div>` +
    `<div class="dlg-foot">${tab === 'keys' ? '<button class="btn ghost" id="setResetKeys">앱 안 단축키 모두 기본값으로</button>' : `<span class="ver">Super Speed Note ${esc(boot.version || '')} · 자동 저장 · 매일 자동 백업(14일)</span>`}<span style="flex:1"></span><button class="btn primary" id="setDone">완료</button></div></div>`);
  $('#setTabs').onclick = e => { const b = e.target.closest('button'); if (b && b.dataset.v !== tab) openSettings(b.dataset.v); };
  $('#setDone').onclick = closeModal;
  const back = () => openSettings(tab, true);
  if (tab === 'keys') {
    const sb = $('#setBody'), kf = $('#kFilter');
    sb.scrollTop = keysScroll;
    sb.addEventListener('scroll', () => { keysScroll = sb.scrollTop; });
    kf.addEventListener('input', () => {          // find an action by its name or its key
      const q = kf.value.trim().toLowerCase();
      steadyDlg();
      for (const r of $$('.krow', sb)) r.hidden = !!q && !r.textContent.toLowerCase().includes(q);
      for (const h of $$('.kh', sb)) { let n = h.nextElementSibling, any = false; while (n && !n.matches('.kh')) { if (n.matches('.krow') && !n.hidden) any = true; n = n.nextElementSibling; } h.hidden = !!q && !any; }
      for (const t of $$('.khint', sb)) t.hidden = !!q;
      const none = !$$('.krow', sb).some(r => !r.hidden);
      let e = $('#kNone');
      if (none && !e) { e = document.createElement('p'); e.id = 'kNone'; e.className = 'qs-empty'; e.textContent = '찾는 단축키가 없어요'; sb.append(e); }
      if (e) e.hidden = !none;
    });
    $('#setRecentHk').onclick = () => recordHotkey('최근 메모 열기', st.recentHotkey, '@recent', c => { takeKey(c, '@recent'); st.recentHotkey = c; hkJustSet = c ? '@recent' : null; saveStateSoon(); applyHotkeys(); rerender(); }, back);
    $('#setQuickHk').onclick = () => recordHotkey('빠른 메모', st.quickHotkey, '@quick', c => { takeKey(c, '@quick'); st.quickHotkey = c; st.quickHotkeyMine = true; hkJustSet = c ? '@quick' : null; saveStateSoon(); applyHotkeys(); rerender(); }, back);
    $('#setFindHk').onclick = () => recordHotkey('한 줄 찾아 바로 붙여넣기', st.findHotkey, '@find', c => { takeKey(c, '@find'); st.findHotkey = c; st.findHotkeyMine = true; hkJustSet = c ? '@find' : null; saveStateSoon(); applyHotkeys(); rerender(); }, back);
    $('#setAppHk').onclick = () => recordHotkey('앱 부르기 / 원래 창으로', st.appHotkey, '@app', c => { takeKey(c, '@app'); st.appHotkey = c; hkJustSet = c ? '@app' : null; saveStateSoon(); applyHotkeys(); rerender(); }, back);
    for (const b of $$('[data-note]', modal)) b.onclick = () => setNoteHotkey(b.dataset.note, back);
    for (const b of $$('[data-act]', modal)) b.onclick = () => {
      const a = ACT.get(b.dataset.act);
      recordHotkey(a.n, keyOf(a.id), a.id, c => setLocalKey(a.id, c), back, true);
    };
    for (const b of $$('[data-reset]', modal)) b.onclick = () => {
      const a = ACT.get(b.dataset.reset), d = defKey(a), g = d && hkOwner(d, null);
      if (g) { toast(`${josa(d.label, '은', '는')} 지금 전역 단축키 ‘${g}’에 쓰고 있어요`); return; }
      setLocalKey(a.id, d); back();
    };
    $('#setResetKeys').onclick = () => {
      const prev = st.keys;
      st.keys = {};
      for (const a of ACTIONS) { const d = defKey(a); if (d && hkOwner(d, null)) st.keys[a.id] = null; }   // a global hotkey still owns those keys
      saveStateSoon(); rebuildKeys(); updateKeyHints(); back();
      toast('앱 안 단축키를 기본값으로 돌렸어요', '되돌리기', () => { st.keys = prev; saveStateSoon(); rebuildKeys(); updateKeyHints(); if (modalOpen() && $('#setResetKeys')) back(); });
    };
    return;
  }
  const cp = $('#setCorner');
  if (cp) cp.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    st.quickCorner = b.dataset.q; host.send('quickCorner', st.quickCorner); saveStateSoon();
    for (const x of cp.children) x.classList.toggle('on', x === b);
    $('#setCornerL').textContent = CORNERS[st.quickCorner];
  };
  const segD = $('#setDrag');
  if (segD) {
    const paintD = () => { for (const b of segD.children) b.classList.toggle('on', b.dataset.v === (st.dragFormat === 'txt' ? 'txt' : 'html')); };
    paintD();
    segD.onclick = e => { const b = e.target.closest('button'); if (b) { st.dragFormat = b.dataset.v; saveStateSoon(); paintD(); } };
  }
  const segT = $('#setTheme');
  const paintSeg = () => { for (const b of segT.children) b.classList.toggle('on', b.dataset.v === st.theme); };
  paintSeg();
  segT.onclick = e => { const b = e.target.closest('button'); if (b) { setTheme(b.dataset.v); paintSeg(); } };
  for (const b of $$('[data-sw]', modal)) b.onclick = () => {
    const k = b.dataset.sw, on = !b.classList.contains('on');
    turn(b, on);
    if (k === 'closeToTray') { st.closeToTray = on; host.send('closeToTray', on ? '1' : '0'); saveStateSoon(); }
    else if (k === 'onTop') setOnTop(on);
  };
  const segS = $('#setStart');
  if (segS) {                                     // not in the Store version (Windows handles its startup)
    const paintStart = () => { const m = startMode(); for (const b of segS.children) b.classList.toggle('on', b.dataset.v === m); $('#setStartL').textContent = (STARTS[m] || STARTS.off)[1]; };
    paintStart();
    segS.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      const prev = startMode();
      boot.autostart = b.dataset.v; host.send('autostart', b.dataset.v); paintStart(); syncQuitLabel();
      if (!HOST) toast('브라우저 미리보기에서는 적용되지 않아요');
      else if (b.dataset.v === 'off' && prev !== 'off') toast('이제 앱을 끄면 메모 단축키도 꺼져요', '되돌리기', () => { boot.autostart = prev; host.send('autostart', prev); syncQuitLabel(); if ($('#setStart')) paintStart(); });
    };
  }
  const fb = $('#setFont');                        // the app's own menu, each font shown in itself
  const fontMenu = () => {
    const r = fb.getBoundingClientRect(), cur = FONTS[st.font] ? st.font : 'ui';
    popAnchorTop = r.top;
    showMenu(r.left, r.bottom + 6, Object.entries(FONTS).map(([k, v]) => ({ label: v[0], face: v[1], on: k === cur, glyph: k === cur ? '✓' : '', action: () => {
      st.font = k; applyFont(); saveStateSoon();
      fb.firstElementChild.textContent = v[0]; $('#fontSample').style.fontFamily = v[1];
    } })));
    pop.style.left = Math.max(8, r.right - pop.offsetWidth) + 'px';
    const on = pop.querySelector('.mit.on');
    if (on) on.classList.add('cur');
    popKey = e => { const c = e.key === ' ' && pop.querySelector('.mit.cur'); if (c) c.click(); return !!c; };   // Space picks, as in any drop-down
  };
  let fontShut = false;                           // this press just closed its menu: the click doesn't open it again
  fb.addEventListener('mousedown', () => { fontShut = popShutAt === fb; });
  fb.onclick = () => { if (!fontShut) fontMenu(); fontShut = false; };
  fb.onkeydown = e => { if (pop.hidden && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); fontMenu(); } };
  $('#setBody').addEventListener('scroll', closePop);
  for (const b of $$('[data-z]', modal)) b.onclick = () => { zoom(+b.dataset.z); $('#setZ').textContent = zoomPct() + '%'; };
  $('#setOpen').onclick = () => host.send('openData');
  $('#setBackup').onclick = e => {
    if (!HOST) { toast('브라우저 미리보기에서는 백업하지 않아요'); return; }
    const b = e.currentTarget; b.disabled = true; b.textContent = '백업 중…';
    flushAll(); host.send('backup');               // the host answers with backupDone (folder, or "!" + why not)
  };
  // the outside backup: what it is now comes from the host (outerInfo -> paintOuter)
  if (HOST && $('#outerDesc')) {
    host.send('outerInfo');
    $('#outerOn').onclick = e => host.send('outerSet', e.currentTarget.classList.contains('on') ? 'off' : 'on');   // (it turns once the answer is here)
    $('#outerOpen').onclick = () => host.send('outerOpen');
    $('#outerPick').onclick = () => host.send('outerPick');
    $('#outerNow').onclick = e => { const b = e.currentTarget; b.disabled = true; b.textContent = '백업 중…'; flushAll(); host.send('outerNow'); };
    $('#outerRestore').onclick = e => {           // asked twice: the notes now are put aside, the backup's come in
      const b = e.currentTarget;
      if (!b.classList.contains('arm')) {
        b.classList.add('arm'); b.textContent = '한 번 더 누르면 복원 (앱 다시 시작)';
        setTimeout(() => { if (b.isConnected) { b.classList.remove('arm'); b.textContent = '백업에서 복원'; } }, 5000);
        return;
      }
      flushAll(); host.send('outerRestore');
    };
  }
  $('#setGoKeys').onclick = () => openSettings('keys');
  $('#setTrash').onclick = () => openTrash(() => openSettings('general'));
}
let keysScroll = 0;
const turn = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-checked', on); };   // a switch
const STARTS = {                                  // how it starts with Windows: its name, what that means
  standby: ['단축키 대기 (권장)', '앱이 꺼져 있어도 단축키로 열려요 · 메모리를 거의 쓰지 않고, 첫 호출만 1초쯤 걸려요'],
  tray: ['트레이 상주', '늘 켜져 있어서 언제 불러도 바로 열려요 · 메모리를 조금 더 써요'],
  open: ['창 열기', '로그인하면 앱 창이 바로 열려요'],
  off: ['끔', '자동으로 켜지지 않아요 · 앱을 끄면 메모 단축키도 함께 꺼져요']
};
const kl0 = k => k ? k.label : '지정 안 함';
// Korean particles that fit the word before them: josa('Ctrl+F', '은', '는') → 'Ctrl+F는', josa('‘찾기’', '과', '와') → '‘찾기’와'
const josa = (w, a, b) => {
  const c = String(w).replace(/[^가-힣A-Za-z0-9]+$/, '').slice(-1), k = c.charCodeAt(0);
  const f = k >= 0xAC00 && k <= 0xD7A3 ? (k - 0xAC00) % 28 : /[013678LMNR]$/i.test(c) ? (/[178LR]$/i.test(c) ? 8 : 1) : 0;
  if (a === '으로') return w + (f && f !== 8 ? '으로' : '로');
  return w + (f ? a : b);
};
function showHelp() {
  const isKey = v => /^(Ctrl|Alt|Shift|Win|F\d|Esc|Enter|Tab|Del|Delete|Backspace|Space|Home|End|PgUp|PgDn|[←↑→↓]|Num|#|-|1\.$|\[\]|>$|```)/.test(v);
  const cap = v => isKey(v) ? `<kbd>${esc(v)}</kbd>` : `<em>${esc(v)}</em>`;
  const caps = v => v.split(' / ').map(p => p.split(isKey(p) && !/^[←↑→↓]/.test(p) ? ' → ' : /$^/).map(cap).join('<em>→</em>')).join(' ');   // "Ctrl+Z / Ctrl+Y": two caps
  const g = (title, rows) => `<h4>${title}</h4>` + rows.filter(r => r[1]).map(([a, b]) => `<div><span>${a}</span><span class="ks">${caps(b)}</span></div>`).join('');
  const k = id => kl(id, '');
  const join = (...ids) => ids.map(k).filter(Boolean).join(' / ');
  openModal(`<div class="dlg helpd"><div class="dlg-head">${ic('i-help')}<h3>단축키</h3><label class="sbox" id="helpBox">${ic('i-search')}<input id="helpQ" data-autofocus placeholder="단축키 찾기 (예: 표, 형광펜)" spellcheck="false" autocomplete="off"></label></div><div class="dlg-body"><div class="help" id="helpList">
    ${g('어디서든 (전역)', [['앱 부르기 / 원래 창으로', kl0(st.appHotkey)], ['한 줄 찾아 바로 붙여넣기', kl0(st.findHotkey)], ['빠른 메모 (화면 구석에 새 메모 / 닫기)', kl0(st.quickHotkey)], ['최근 메모 열기 (마지막으로 쓴 메모)', st.recentHotkey ? kl0(st.recentHotkey) : '설정에서 지정'], ['메모별 단축키', '누르면 열기 · 다시 누르면 이전 창']])}
    ${g('한 줄 찾아 붙여넣기 검색창', [['원래 창에 바로 붙여넣기', 'Enter / 클릭'], ['N번째 결과 바로 붙여넣기', 'Alt+1~9'], ['칸 · 단어만 골라 붙여넣기', 'Tab / Shift+Tab'], ['복사만 하고 돌아가기', 'Shift+Enter'], ['그 메모 열기', 'Ctrl+Enter'], ['그냥 돌아가기', 'Esc'], ['초성으로 찾기', 'ㄱㅊㅅ → 김철수']])}
    ${g('메모 보드', [['선택 이동', '← ↑ → ↓'], ['열기', 'Enter / 더블클릭'], ['이름 바꾸기', 'F2'], ['삭제 (되돌리기 · 휴지통에서 복원)', 'Del'], ['여러 개 선택', 'Shift+클릭·방향키 / Ctrl+클릭 / Ctrl+A'], ['새 메모', k('newNote')], ['N번째 메모 열기', 'Ctrl+1~9'], ['빠른 이동', k('switcher')], ['검색', k('find')], ['고른 메모 창으로 띄우기', CAN_FLOAT && k('float')], ['고른 메모 인쇄', k('print')]])}
    ${g('편집', [['굵게 / 밑줄 / 기울임', join('bold', 'underline', 'italic')], ['취소선', k('strike')], ['글자색', k('fgColor')], ['형광펜', k('hl')], ['서식 지우기', k('clearFmt')], ['천 단위 쉼표 (선택한 부분 · 현재 줄의 금액)', k('numComma')], ['글머리 / 번호 목록', join('ul', 'ol')], ['체크리스트', k('chk')], ['체크 표시 / 해제', 'Ctrl+Enter'], ['제목 1 / 2 / 3', join('h1', 'h2', 'h3')], ['구분선', k('hr')], ['날짜·시간', k('stamp')], ['서식 없이 붙여넣기', 'Ctrl+Shift+V'], ['찾기', k('find')], ['창으로 띄우기', CAN_FLOAT && k('float')], ['인쇄', k('print')], ['확대 / 축소', ['Ctrl+휠', join('zoomIn', 'zoomOut')].filter(Boolean).join(' / ')], ['보드로', 'Esc'], ['다음 / 이전 메모', join('nextNote', 'prevNote')], ['실행 취소 / 다시', 'Ctrl+Z / Ctrl+Y'], [ACT.get('quit').n, k('quit')]])}
    ${g('표 (엑셀처럼)', [['칸 선택·이동', '클릭 / 방향키'], ['범위 선택', 'Shift+방향키 / 드래그'], ['선택한 칸에 바로 입력', '기존 값을 새로 씀'], ['칸 편집 (끝에 커서)', 'F2 / 더블클릭'], ['편집 취소', 'Esc'], ['칸 지우기', 'Delete'], ['아래 칸 / 마지막 행이면 행 추가', 'Enter'], ['칸 안 줄바꿈', 'Shift+Enter / Alt+Enter'], ['다음 / 이전 칸 (마지막 열이면 열 추가)', 'Tab / Shift+Tab'], ['모든 칸 선택 (한 번 더: 메모 전체)', 'Ctrl+A'], ['표 넣기 / 빠져나가기', [k('table'), 'Ctrl+Enter'].filter(Boolean).join(' / ')], ['위 / 아래에 행 삽입', join('rowAbove', 'rowBelow')], ['왼쪽 / 오른쪽에 열 삽입', join('colBefore', 'colAfter')], ['행 / 열 삭제', join('delRow', 'delCol')], ['칸 정렬 왼쪽 / 가운데 / 오른쪽', join('alignL', 'alignC', 'alignR')], ['칸 천 단위 쉼표 (켜면 오른쪽 정렬)', k('numComma')],['중간에 행·열 넣기', '표 왼쪽·위쪽 여백의 +'], ['끝에 행·열 추가 (끌면 여러 개)', '표 아래·오른쪽 막대'], ['끝의 빈 행·열 지우기', '그 막대를 표 쪽으로 끌기'], ['엑셀 붙여넣기 · 범위 복사', 'Ctrl+V / Ctrl+C']])}
    ${g('개체 (그림 · 구분선 · 표)', [['선택', '클릭 (표는 왼쪽 위 손잡이)'], ['삭제', 'Delete / Backspace'], ['선택 풀기', 'Esc / 다른 곳 클릭']])}
    ${g('꺼내 쓰기', [['한 줄 찾아 붙여넣기 (앱 안)', k('palette')], ['복사 → 원래 창에 바로 붙여넣기', k('sendPaste')], ['복사 → 원래 창으로', k('sendCopy')], ['보낼 내용', '선택 > 칸 > 현재 줄 (보드: 메모 전체)'], ['메모 전체 복사 (보드)', 'Ctrl+C / 카드 복사 버튼'], ['검색한 곳으로 바로 이동', (k('switcher') || '빠른 이동') + ' → Enter']])}
    ${g('빠른 서식 (줄 맨 앞에서 입력 후 Space)', [['제목 1 / 2 / 3', '# / ## / ###'], ['글머리 목록', '-'], ['번호 목록', '1.'], ['체크리스트', '[]'], ['인용', '>'], ['코드', '```'], ['구분선 (입력하고 Enter)', '---']])}
    </div></div><div class="dlg-foot"><span style="flex:1"></span><button class="btn" id="helpKeys">단축키 바꾸기</button><button class="btn primary" id="helpDone">닫기</button></div></div>`);
  $('#helpDone').onclick = closeModal;
  $('#helpKeys').onclick = () => openSettings('keys');
  const list = $('#helpList'), q = $('#helpQ');
  if (quickOn) {                                  // the small memo window: only what works there, the useful groups first
    const keep = ['편집', '표 (엑셀처럼)', '빠른 서식 (줄 맨 앞에서 입력 후 Space)', '꺼내 쓰기', '어디서든 (전역)'];
    const groups = [];
    for (const h of $$('h4', list)) { const rows = []; let n = h.nextElementSibling; while (n && n.nodeName !== 'H4') { rows.push(n); n = n.nextElementSibling; } groups.push([h, rows]); }
    groups.sort((a, b) => keep.indexOf(a[0].textContent) - keep.indexOf(b[0].textContent));
    for (const [h, rows] of groups) { if (keep.includes(h.textContent)) list.append(h, ...rows); else { h.remove(); rows.forEach(r => r.remove()); } }
    $('#helpKeys').hidden = true;
  }
  q.addEventListener('input', () => {             // filter rows; a heading goes when none of its rows is left
    const t = q.value.trim().toLowerCase();
    steadyDlg();
    let shown = 0;
    for (const d of $$('div', list)) { d.hidden = !!t && !d.textContent.toLowerCase().includes(t); if (!d.hidden) shown++; }   // (a row's text: its name and its keys)
    for (const h of $$('h4', list)) { let n = h.nextElementSibling, any = false; while (n && n.nodeName !== 'H4') { if (!n.hidden) any = true; n = n.nextElementSibling; } h.hidden = !!t && !any; }
    let e = $('#helpNone');
    if (!shown && !e) { e = document.createElement('p'); e.id = 'helpNone'; e.className = 'qs-empty'; e.textContent = '찾는 단축키가 없어요'; list.after(e); }
    if (e) e.hidden = !!shown;
  });
}

// the outside backup's line in settings › 데이터
function paintOuter(o) {
  const d = $('#outerDesc');
  if (!d) return;
  turn($('#outerOn'), !!o.on);
  const now = $('#outerNow'), r = $('#outerRestore');
  if (now) now.disabled = !o.on;
  if (r) r.disabled = !o.notes;
  // short: the state and the folder (the whole path on hover); how it works is in the title's tooltip
  d.innerHTML = (o.on ? `자동 백업 중 · 마지막 ${o.last ? esc(o.last) + ' · 메모 ' + o.notes + '개' : '아직 없음'}${o.error ? ' · <b class="bad">' + esc(o.error) + '</b>' : ''}` : '꺼져 있어요')
    + `<span class="path" title="${esc(o.dir)}">${esc(o.dir)}</span>`;
}
