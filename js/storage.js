// The map never leaves the headset: localStorage only, plus a file the player saves themselves.
import { emptyHouse, parseHouse } from './house.js';

export class Store {
  constructor(key) { this.key = key; this.error = null; }

  load() {
    const raw = localStorage.getItem(this.key);
    if (!raw) return emptyHouse();
    try { return parseHouse(JSON.parse(raw)); } catch (e) {
      // Keep the unreadable copy instead of overwriting it with an empty map.
      localStorage.setItem(`${this.key}.damaged`, raw);
      this.error = `The saved map could not be read (${e.message}). A copy was kept.`;
      return emptyHouse();
    }
  }

  save(house) {
    try { localStorage.setItem(this.key, JSON.stringify(house)); this.error = null; return true; } catch (e) {
      this.error = 'Could not save the map: browser storage is full or blocked.';
      return false;
    }
  }

  exportFile(house) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(house, null, 1)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `asylum-house-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  async importFile(file) {
    if (file.size > 2e6) throw new Error('That file is too big to be a house map.');
    let data;
    try { data = JSON.parse(await file.text()); } catch { throw new Error('That file is not valid JSON.'); }
    return parseHouse(data);
  }
}
