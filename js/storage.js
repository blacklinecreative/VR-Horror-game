// The map never leaves the headset: it is kept in this browser only, plus a file the player saves themselves.
// Mapping a house takes half an hour, so there is more than one copy: the map itself, the fullest map there has ever been,
// and both of them again in the browser's other storage (IndexedDB), in case one of the two is lost.
import { emptyHouse, parseHouse } from './house.js';

/** How much work a map holds. */
export const worth = (h) => (h ? h.rooms.length * 100 + h.doorways.length + h.furniture.length + h.hazards.length : 0);

/** Reads a map even if parts of it are broken: whatever can be read is kept. */
export function salvage(data) {
  try { return parseHouse(data); } catch { /* piece by piece, then */ }
  if (!data || typeof data !== 'object') return emptyHouse();
  const out = { ...emptyHouse(), rooms: [] }, list = (k) => (Array.isArray(data[k]) ? data[k] : []), fits = (k, v) => { try { parseHouse({ ...out, [k]: [...out[k], v] }); return true; } catch { return false; } };
  for (const r of list('rooms')) if (fits('rooms', r)) out.rooms.push(r); else if (r && fits('rooms', { ...r, anchor: null })) out.rooms.push({ ...r, anchor: null });
  for (const k of ['doorways', 'furniture', 'hazards']) for (const v of list(k)) if (fits(k, v)) out[k].push(v);
  return parseHouse(out);
}

/** Progress in the games goes into the backup file too, so that it survives a new headset or a new web address. */
export const PROGRESS = ['palace.save', 'heist.save', 'duel.save', 'asylum.best', 'asylum.settings'];
export function progress() { const out = {}; for (const k of PROGRESS) try { const v = localStorage.getItem(k); if (v) out[k] = JSON.parse(v); } catch { /* unreadable: left out */ } return out; }
/** Only what the games themselves save, and only when it has the right shape. */
export function readProgress(data) {
  const out = {}, from = data?.progress; if (!from || typeof from !== 'object') return out;
  for (const k of PROGRESS) { const v = Object.hasOwn(from, k) ? from[k] : null; if (k === 'asylum.best' ? Number.isFinite(v) && v > 0 : v && typeof v === 'object' && !Array.isArray(v) && (k === 'asylum.settings' || Number.isFinite(v.v))) out[k] = v; }
  return out;
}
export function putProgress(p) { try { for (const [k, v] of Object.entries(p)) localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }

/** The second home of the map. Every call fails quietly: it is only a safety net. */
const vault = {
  open: () => new Promise((ok, no) => { const q = indexedDB.open('asylum-maps', 1); q.onupgradeneeded = () => q.result.createObjectStore('maps'); q.onsuccess = () => ok(q.result); q.onerror = q.onblocked = () => no(q.error); }),
  async run(mode, f) { const db = await vault.open(); try { return await new Promise((ok, no) => { const t = db.transaction('maps', mode), q = f(t.objectStore('maps')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); } },
  get: (key) => vault.run('readonly', (s) => s.get(key)),
  put: (key, v) => vault.run('readwrite', (s) => s.put(v, key)),
};

export class Store {
  constructor(key) { this.key = key; this.error = null; this.found = false; }

  read(key) { try { return salvage(JSON.parse(localStorage.getItem(key))); } catch { return emptyHouse(); } }

  load() {
    let raw = null; try { raw = localStorage.getItem(this.key); } catch { this.error = 'This browser window does not let the site save anything. Open it in a normal window, not a private one.'; return emptyHouse(); }
    this.found = !!raw; // an empty map that was saved on purpose is not a lost one
    if (raw) try { return parseHouse(JSON.parse(raw)); } catch (e) {
      // Keep the unreadable copy instead of overwriting it with an empty map.
      try { localStorage.setItem(`${this.key}.damaged`, raw); } catch { /* full */ }
      const saved = this.read(this.key); if (saved.rooms.length) return saved;
      this.error = `The saved map could not be read (${e.message}). A copy was kept.`;
    }
    if (raw && !this.error) return emptyHouse();
    const old = this.spare(); this.found ||= !!old; return old || emptyHouse();
  }

  /** The fullest older copy in this browser, or null. */
  spare() { const l = [this.read(`${this.key}.best`), this.read(`${this.key}.damaged`)].sort((a, b) => worth(b) - worth(a)); return l[0].rooms.length ? l[0] : null; }

  /** The same, also looking in the second storage. */
  async rescue() {
    const l = [this.spare()];
    for (const k of [this.key, `${this.key}.best`]) try { const v = await vault.get(k); if (v) l.push(salvage(JSON.parse(v))); } catch { /* not there */ }
    return l.filter((h) => h?.rooms.length).sort((a, b) => worth(b) - worth(a))[0] || null;
  }

  /** Asks the browser never to throw the map away to make room for other sites. */
  async protect() { try { return !!(await navigator.storage?.persisted?.()) || !!(await navigator.storage?.persist?.()); } catch { return false; } }

  save(house) {
    const text = JSON.stringify(house);
    // The map that is about to be replaced may hold more than the new one: then it becomes the spare.
    const best = [this.read(`${this.key}.best`), this.read(this.key), house].reduce((a, b) => (worth(b) >= worth(a) ? b : a)), spare = best === house ? text : JSON.stringify(best);
    vault.put(this.key, text).then(() => (best.rooms.length ? vault.put(`${this.key}.best`, spare) : null)).catch(() => {});
    try { localStorage.setItem(this.key, text); this.error = null; } catch (e) {
      this.error = 'Could not save the map: browser storage is full or blocked.';
      return false;
    }
    if (best.rooms.length) try { localStorage.setItem(`${this.key}.best`, spare); } catch { /* the map itself is safe */ }
    return true;
  }

  exportFile(house) {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ ...house, progress: progress() }, null, 1)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `house-of-worlds-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  async importFile(file) {
    if (file.size > 2e6) throw new Error('That file is too big to be a house map.');
    let data;
    try { data = JSON.parse(await file.text()); } catch { throw new Error('That file is not valid JSON.'); }
    return { house: parseHouse(data), progress: readProgress(data) };
  }
}
