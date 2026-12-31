/** Minimal explicit state machine: only listed transitions are legal. */
export class Fsm<S extends string> {
  constructor(public state: S, private readonly table: Readonly<Record<S, readonly S[]>>) {}
  can(next: S): boolean { return this.table[this.state].includes(next); }
  go(next: S): void {
    if (!this.can(next)) throw new Error(`Illegal transition ${this.state} -> ${next}`);
    this.state = next;
  }
}
