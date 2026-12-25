// ---------------------------------------------------------------- tooltips
// The app's own in place of Windows' white boxes: the mouse rests on something with a title and its text comes up in a
// small dark label under it, its key as a key cap, always inside the window. Until the mouse leaves, the title is put
// aside (or Windows would show its own as well). Never for what is inside the note: that would be saved with it.
const tipEl = document.createElement('div');
tipEl.id = 'tip'; tipEl.hidden = true; tipEl.setAttribute('role', 'tooltip');
app.append(tipEl);
let tipOn = null, tipText = '', tipNamed = false, tipT = 0, tipLast = -1e4, tipX = 0, tipY = 0;   // tipOn: what the mouse is on; tipLast: when a label was last up
const titleNow = el => el === tipOn && !el.hasAttribute('title') ? tipText : el.title;   // its title, also while it is put aside
function tipHide() { clearTimeout(tipT); if (!tipEl.hidden) { tipEl.hidden = true; tipLast = performance.now(); } }
function tipOff() {
  tipHide();
  if (tipOn && !tipOn.hasAttribute('title')) tipOn.title = tipText;
  if (tipNamed) { tipOn.removeAttribute('aria-label'); tipNamed = false; }
  tipOn = null;
}
function tipTake() {
  tipText = tipOn.title; tipOn.removeAttribute('title');
  if (tipNamed || (!tipOn.hasAttribute('aria-label') && !tipOn.textContent.trim())) { tipOn.setAttribute('aria-label', tipText); tipNamed = true; }   // an icon: its name meanwhile
}
function tipShow() {
  const el = tipOn;
  if (!el || !el.isConnected || !tipText || (el.nodeName === 'INPUT' && el.value)) return;   // (a hint for an empty box)
  // "굵게 (Ctrl+B)", "표 넣기 · 엑셀 붙여넣기 지원 (Ctrl+Shift+T)": the name, its key, then the rest, fainter
  const m = /^(.*?\S) \(((?:Ctrl|Alt|Shift|Win|Esc|Enter|Del|F\d)[^()]*)\)(.*)$/.exec(tipText);
  const [name, ...more] = m ? m[1].split(' · ') : [tipText], rest = m ? more.concat(m[3].split(' · ')).filter(Boolean).join(' · ') : '';
  tipEl.innerHTML = `<span>${esc(name)}</span>${m ? `<kbd>${esc(m[2])}</kbd>` : ''}${rest ? `<small>${esc(rest)}</small>` : ''}`;
  tipEl.hidden = false;
  // under it, in its middle; under the mouse for something long (a table's bars, a folder's path); above when there is no room
  const r = el.getBoundingClientRect(), w = tipEl.offsetWidth, h = tipEl.offsetHeight, long = r.width > 180, tall = r.height > 90;
  const x = long ? clamp(tipX, r.left, r.right) : r.left + r.width / 2, y0 = tall ? tipY - 8 : r.top, y1 = tall ? tipY + 14 : r.bottom;
  tipEl.style.left = clamp(x - w / 2, 6, Math.max(6, innerWidth - w - 6)) + 'px';
  tipEl.style.top = (y1 + 8 + h <= innerHeight - 6 ? y1 + 8 : Math.max(6, y0 - 8 - h)) + 'px';
}
// from one button straight to the next: at once (you are looking for something), else after the usual moment
function tipSoon() { clearTimeout(tipT); tipT = setTimeout(tipShow, performance.now() - tipLast < 400 ? 40 : 450); }
document.addEventListener('mouseover', e => {
  const t = e.target, el = t.closest ? t.closest('[title]') : null;
  if (tipOn && tipOn.isConnected && tipOn.contains(t) && (!el || el === tipOn || !tipOn.contains(el))) return;   // still on it
  tipOff();
  if (!el || !el.title || editor.contains(el)) return;
  tipOn = el; tipTake(); tipX = e.clientX; tipY = e.clientY; tipSoon();
});
document.addEventListener('mousemove', e => {
  tipX = e.clientX; tipY = e.clientY;
  if (tipOn && tipOn.hasAttribute('title')) { tipTake(); tipHide(); tipSoon(); }   // it says something else now (항상 위에 표시 · 켜짐)
}, { capture: true, passive: true });
for (const ev of ['mousedown', 'keydown', 'wheel', 'dragstart']) document.addEventListener(ev, tipHide, { capture: true, passive: true });
document.addEventListener('scroll', tipHide, { capture: true, passive: true });
document.documentElement.addEventListener('mouseleave', tipOff);
window.addEventListener('blur', tipHide);

