// Battery rules on their own, so they can be tested.
export const LASTS = 150, REFILL = 75, RESTART = 0.2, LOW = 0.25; // seconds of light, seconds to refill while off, charge needed after it died

export class Battery {
  constructor() { this.charge = 1; this.flat = false; }
  /** Returns 'died' in the moment it runs out. */
  use(dt, on) {
    if (on && !this.flat) { this.charge = Math.max(0, this.charge - dt / LASTS); if (!this.charge) { this.flat = true; return 'died'; } } else { this.charge = Math.min(1, this.charge + dt / REFILL); if (this.charge >= RESTART) this.flat = false; }
    return null;
  }
}
