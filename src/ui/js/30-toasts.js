// ---------------------------------------------------------------- toasts
// A short note at the bottom of the window. It stays up as long as its text takes to read: a toast with a button
// (되돌리기 ...) no longer waits 8 s - over the board it hid the notes, and Ctrl+Z still undoes after it goes.
// "되돌리기 (Ctrl+Z)" shows its key as a dim hint on the button; icon: an optional symbol id in front of the text;
// ms: a fixed time instead (the delete toast: a glance is enough, Ctrl+Z works without it).
function toast(msg, actLabel, act, icon, ms) {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast';
  const k = actLabel && /^(.*\S) \(([^()]+)\)$/.exec(actLabel);
  const btn = actLabel ? `<button>${esc(k ? k[1] : actLabel)}${k ? `<kbd>${esc(k[2])}</kbd>` : ''}</button>` : '';
  el.innerHTML = `${icon ? ic(icon) : ''}<span>${esc(msg)}</span>${btn}`;
  box.appendChild(el);
  const kill = () => { el.classList.add('out'); setTimeout(() => el.remove(), 200); };
  let t = setTimeout(kill, ms || clamp(2400 + msg.length * 45, actLabel ? 3500 : 2800, 7000));   // long enough to read it (and reach the button)
  el.onmouseenter = () => clearTimeout(t);        // reading it with the mouse on it: it waits
  el.onmouseleave = () => { t = setTimeout(kill, 2000); };
  if (actLabel) el.querySelector('button').onclick = () => { clearTimeout(t); kill(); act(); };
  while (box.children.length > 3) box.firstChild.remove();
}

