/** Footprints and water ripples. Headless so tests can drive them. */
export interface Mark { x: number; z: number; age: number; kind: 'print' | 'splash' }
export type RippleKind = 0 | 1 | 2 | 3; // splash | nibble | bite/fight | paddle
export interface Ripple { x: number; z: number; age: number; strength: number; kind: RippleKind }

export class Feedback {
  readonly marks: Mark[] = [];
  readonly ripples: Ripple[] = [];
  private step = 0;

  walk(x: number, z: number, wet: number, moving: boolean, dt: number): void {
    if (!moving) return;
    this.step += dt;
    if (this.step < 0.38) return;
    this.step = 0;
    if (wet > 0.55) this.ripples.push({ x, z, age: 0, strength: 0.45, kind: 0 });
    else if (wet > 0.05) this.marks.push({ x, z, age: 0, kind: 'print' });
    if (this.marks.length > 40) this.marks.shift();
  }

  splash(x: number, z: number, strength: number, kind: RippleKind = 0): void {
    this.ripples.push({ x, z, age: 0, strength, kind });
    if (this.ripples.length > 24) this.ripples.shift();
  }

  stepAll(dt: number): void {
    for (const m of this.marks) m.age += dt;
    for (const r of this.ripples) r.age += dt;
    while (this.marks.length && this.marks[0]!.age > 18) this.marks.shift();
    while (this.ripples.length && this.ripples[0]!.age > 3.2) this.ripples.shift();
  }
}
