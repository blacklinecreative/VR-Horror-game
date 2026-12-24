// Quest persistent spatial anchors: one per room, used to realign without touching corners.
// Spec: immersive-web.github.io/anchors. Meta allows 8 persistent anchors per site.
import { applyRigid, compose, fitRigid, invert, wrapAngle, yawOf } from './geom.js';
import { roomById } from './house.js';

export const MAX_PERSISTENT = 8;

export const rigidOf = (pose) => ({
  x: pose.transform.position.x, y: pose.transform.position.y, z: pose.transform.position.z,
  yaw: yawOf(pose.transform.orientation),
});

export class Anchors {
  constructor() { this.reset(); }

  reset() {
    this.session = null; this.supported = false; this.items = new Map(); // roomId -> {anchor, pose, handle}
    this.restoring = 0; this.nextTry = 0; this.note = 'not started';
  }

  async start(session, house) {
    this.reset();
    this.session = session;
    this.supported = typeof XRFrame !== 'undefined' && 'createAnchor' in XRFrame.prototype &&
      (!session.enabledFeatures || session.enabledFeatures.includes('anchors'));
    this.persistent = this.supported && 'restorePersistentAnchor' in session;
    this.note = this.persistent ? 'on' : this.supported ? 'this session only' : 'not available';
    if (!this.persistent) return;
    const saved = house.rooms.filter((r) => r.anchor);
    this.restoring = saved.length;
    await Promise.all(saved.map(async (r) => {
      const { handle } = r.anchor;
      try {
        const anchor = await session.restorePersistentAnchor(handle);
        if (this.session === session) this.items.set(r.id, { anchor, pose: null, handle });
      } catch (e) { console.warn('Anchor not restored:', r.name, e?.message); }
      if (this.session === session) this.restoring--;
    }));
  }

  update(frame, refSpace) {
    for (const it of this.items.values()) {
      it.pose = null;
      try {
        const p = it.anchor && frame.getPose(it.anchor.anchorSpace, refSpace);
        if (p) it.pose = rigidOf(p);
      } catch { it.anchor = null; }
    }
  }

  tracked(house) { return house.rooms.filter((r) => r.anchor && this.items.get(r.id)?.pose); }

  /** Best house->headset transform from every anchor in view, nearest anchors counting most. */
  estimate(house, head) {
    const pairs = [], seen = this.tracked(house), sure = seen.filter((r) => !r.anchor.stale); let y = 0, W = 0;
    for (const r of sure.length ? sure : seen) {
      const now = this.items.get(r.id).pose, was = r.anchor.pose;
      const d2 = (now.x - head[0]) ** 2 + (now.z - head[2]) ** 2;
      const w = 1 / (0.2 + d2) ** 2;
      for (const k of [-1, 1]) {
        const h = applyRigid(was, [0, 0, k]), q = applyRigid(now, [0, 0, k]);
        pairs.push({ h: [h[0], h[2]], r: [q[0], q[2]], w });
      }
      y += w * (now.y - was.y); W += w;
    }
    return pairs.length ? fitRigid(pairs, y / W) : null;
  }

  /** After a corner touch the touched corners win, everywhere: one anchor left with its old position would pull the whole map
   *  back as soon as the check is over. Anchors out of sight follow the map when they turn up again. */
  rebase(house, align) { for (const r of house.rooms) if (r.anchor) r.anchor.stale = true; this.refresh(house, align); }

  /** Gives anchors from before the last corner touch their place on the map as it lies now. Returns true if any changed. */
  refresh(house, align) {
    let any = false;
    for (const r of this.tracked(house)) if (r.anchor.stale) { r.anchor.pose = compose(invert(align), this.items.get(r.id).pose); delete r.anchor.stale; any = true; }
    return any;
  }

  forget(house, roomId) {
    const it = this.items.get(roomId), room = roomById(house, roomId);
    const handle = it?.handle || room?.anchor?.handle;
    this.items.delete(roomId);
    if (room) room.anchor = null;
    if (handle && this.persistent) this.session.deletePersistentAnchor?.(handle)?.catch(() => {});
    else try { it?.anchor?.delete(); } catch { /* already gone */ }
  }

  /** Must run inside an animation frame. Anchors the room the player is standing in if it has none yet. */
  maintain(frame, refSpace, house, room, head, align, time, onSaved, floorSpace = refSpace) {
    if (!this.supported || !room || this.restoring || time < this.nextTry || this.items.has(room.id)) return;
    this.nextTry = time + 2000;
    const old = room.anchor?.handle; // saved earlier, but the headset no longer knows it
    const count = house.rooms.filter((r) => r.anchor && r.id !== room.id).length;
    const at = { x: head[0], y: align.y + 1, z: head[2], yaw: 0 };
    const pose = compose(invert(align), at);
    const session = this.session, items = this.items;
    const item = { anchor: null, pose: null, handle: null };
    items.set(room.id, item);
    // Quest has been reported to refuse anchors made in unbounded space, so they are always made in floor space.
    const floor = frame.getPose(floorSpace, refSpace), q = floor ? compose(invert(rigidOf(floor)), at) : at;
    frame.createAnchor(new XRRigidTransform({ x: q.x, y: q.y, z: q.z }, { x: 0, y: Math.sin(q.yaw / 2), z: 0, w: Math.cos(q.yaw / 2) }), floor ? floorSpace : refSpace).then(async (anchor) => {
      if (this.session !== session) return;
      item.anchor = anchor;
      if (!this.persistent || !anchor.requestPersistentHandle) return;
      if (old) await session.deletePersistentAnchor(old).catch(() => {});
      if (count >= MAX_PERSISTENT) { this.note = `on (limit of ${MAX_PERSISTENT} rooms reached)`; room.anchor = null; return; }
      item.handle = await anchor.requestPersistentHandle();
      if (this.session !== session || items.get(room.id) !== item) return;
      room.anchor = { handle: item.handle, pose };
      onSaved();
    }).catch((e) => {
      this.note = `could not save one (${e?.name || 'error'})`;
      if (!item.anchor) items.delete(room.id);
    });
  }
}

/** Moves `from` a little toward `to`, pivoting at the player so nothing visibly swings. */
export function ease(from, to, head, k) {
  const h = applyRigid(invert(from), head);
  const target = applyRigid(to, h);
  const yaw = from.yaw + wrapAngle(to.yaw - from.yaw) * k;
  const turned = applyRigid({ x: 0, y: 0, z: 0, yaw }, h);
  const want = head.map((v, i) => v + (target[i] - v) * k);
  return { x: want[0] - turned[0], y: want[1] - turned[1], z: want[2] - turned[2], yaw };
}

export function disagreement(from, to, head) {
  const t = applyRigid(to, applyRigid(invert(from), head));
  return { d: Math.hypot(t[0] - head[0], t[1] - head[1], t[2] - head[2]), yaw: Math.abs(wrapAngle(to.yaw - from.yaw)) };
}
