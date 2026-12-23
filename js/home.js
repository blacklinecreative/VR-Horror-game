// The home screen: pick a world, then start it. It does not need three.js, so it appears before the game has loaded.
import { MODES, modeOf } from './modes.js';

const $ = (id) => document.getElementById(id), KEY = 'asylum.mode', PICTURES = 1;
const url = (m, small) => `assets/modes/${m.id}${small ? '_s' : ''}.webp?v=${PICTURES}`;
let current = null, rooms = 0;

function picture(m) {
  const id = `pic-${m.id}`;
  if ($(id)) return $(id);
  const img = new Image();
  img.id = id; img.alt = ''; img.decoding = 'async'; img.src = url(m);
  $('pics').append(img);
  return img;
}

function text() {
  const m = current;
  $('play').hidden = !m.ready; $('soon').hidden = m.ready;
  $('play').textContent = rooms ? 'Play' : 'Map your first room';
  $('about').textContent = !m.ready ? 'It will use the same house map, so you will not have to measure again.'
    : rooms ? `${rooms} room${rooms > 1 ? 's' : ''} mapped on this device` : 'Touch the corners of each room once. Every world uses that map.';
}

export function select(id) {
  const m = modeOf(id), img = picture(m);
  current = m;
  document.body.style.setProperty('--accent', m.accent); document.body.style.setProperty('--dark', m.dark);
  $('title').textContent = m.name; $('title').style.font = m.font; $('title').style.setProperty('--size', m.size);
  $('line').textContent = m.line;
  text();
  for (const b of $('modes').children) b.setAttribute('aria-pressed', String(b.dataset.mode === m.id));
  const show = () => { if (current === m) for (const k of $('pics').children) k.classList.toggle('on', k === img); };
  if (img.complete) requestAnimationFrame(show); else img.onload = show;
  try { localStorage.setItem(KEY, m.id); } catch { /* not critical */ }
}

/** The world that is picked right now. */
export const chosen = () => current;

/** The game tells the home screen how many rooms are mapped. */
export function setRooms(n) { rooms = n; text(); }

$('modes').replaceChildren(...MODES.map((m) => {
  const b = document.createElement('button'), name = document.createElement('b'), tag = document.createElement('span');
  b.type = 'button'; b.dataset.mode = m.id; b.style.setProperty('--own', m.accent); b.style.backgroundImage = `url("${url(m, true)}")`;
  name.textContent = m.name; name.style.font = m.font; name.style.setProperty('--size', m.size); tag.textContent = m.tag; tag.className = m.ready ? 'go' : '';
  b.append(name, tag); b.onclick = () => select(m.id);
  return b;
}));
let saved = null; try { saved = localStorage.getItem(KEY); } catch { /* use the first */ }
select(saved);
addEventListener('load', () => MODES.forEach(picture)); // so switching is instant

for (const b of document.querySelectorAll('[data-open]')) b.onclick = () => $(b.dataset.open).showModal();
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();

// The picture leans a little towards the pointer, which gives it depth.
if (matchMedia('(prefers-reduced-motion: no-preference)').matches) {
  addEventListener('pointermove', (e) => { $('pics').style.transform = `translate(${(0.5 - e.clientX / innerWidth) * 1.6}%, ${(0.5 - e.clientY / innerHeight) * 1.6}%) scale(1.03)`; }, { passive: true });
}
