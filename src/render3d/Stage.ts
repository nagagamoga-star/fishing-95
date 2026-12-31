/** Chooses the scene: 3D for Island Bay, the classic drawing everywhere else or if 3D cannot run. */
import type { Game } from '../sim/game';
import { PondScene } from '../render/PondScene';
import { BayScene } from './BayScene';

export class Stage {
  private readonly classic: PondScene; private bay: BayScene | null = null; private flat = false; private failed = ''; private bannerT = 0; private card = false;
  private readonly el = document.createElement('div'); private readonly log: { sum: number; n: number; worst: number }[] = []; private fps = 60; private clock = 0;
  constructor(private readonly host: HTMLElement, private readonly game: () => Game, private readonly still: () => boolean) {
    this.classic = new PondScene(host, game, still); document.body.classList.add('three'); this.el.className = 'over';
    this.el.innerHTML = '<div class="wait inset">Building the bay…</div><button class="fps" aria-label="Speed log"></button><button data-view="under">👁 Look under</button><button data-view="flat">Classic view</button><div class="power" hidden><i></i></div><div class="says" hidden></div><div class="heat inset" hidden></div>'; host.append(this.el);
    this.q('[data-view=under]').onclick = () => { if (!this.bay) return; this.bay.under = !this.bay.under; this.label(); };
    this.q('[data-view=flat]').onclick = () => { this.flat = !this.flat; this.label(); };
    this.q('.fps').onclick = () => { const h = this.q('.heat'); h.hidden = !h.hidden; h.textContent = this.report(); };
    this.label(); void this.build();
  }
  private q(s: string): HTMLElement { return this.el.querySelector<HTMLElement>(s)!; }
  private async build(): Promise<void> {
    try { this.bay = await BayScene.create(this.host, this.game, this.still); } catch (e) { this.failed = String(e); this.flat = true; console.warn('3D is not available, using the classic view.', e); }
    this.q('.wait').hidden = true; this.label();
  }
  private get deep(): boolean { return !this.flat && !this.failed && this.game().loc.id === 'bay'; }
  private label(): void { const u = this.q('[data-view=under]'); u.textContent = this.bay?.under ? '⬆ Come up' : '👁 Look under'; u.hidden = !this.deep || !this.bay; const f = this.q('[data-view=flat]'); f.textContent = this.flat ? '3D view' : 'Classic view'; f.hidden = !!this.failed || this.game().loc.id !== 'bay'; }
  private report(): string { const rows = this.log.map((m, i) => `Minute ${i + 1}: ${Math.round(m.n / Math.max(.001, m.sum))} fps, slowest frame ${Math.round(m.worst * 1000)} ms`); return ['SPEED LOG (tap the number to close)', ...(rows.length ? rows.slice(-24) : ['Still in the first few seconds.']), this.bay ? `Sharpness ${Math.round(this.bay.w.scale * 100)}%` : ''].join('\n'); }

  say(text: string, secs = 1.8): void { this.classic.say(text, secs); const b = this.q('.says'); b.textContent = text; this.bannerT = secs; }
  effect(type: string): void { if (this.deep) this.bay?.effect(type); else this.classic.effect(type); }
  startLeap(): number { return this.deep && this.bay ? this.bay.startLeap() : this.classic.startLeap(); }
  showCard(c: HTMLCanvasElement, name: string): void { this.classic.showCard(c, name); this.card = true; }
  frame(real: number): void {
    const on = this.deep, g = this.game(), flat = this.host.querySelector<HTMLElement>('#scene')!, solid = this.host.querySelector<HTMLElement>('#scene3d'); flat.style.visibility = on ? 'hidden' : 'visible'; if (solid) solid.style.visibility = on ? 'visible' : 'hidden';
    if (this.bay?.w.health.lost && !this.failed) { this.failed = 'The graphics chip stopped.'; this.flat = true; }
    if (!on) { this.classic.frame(real); this.label(); this.q('.says').hidden = this.q('.power').hidden = true; } else if (this.bay) {
      this.bay.frame(real); if (this.card) this.classic.tickCard(Math.min(.05, real)); this.bannerT -= real; this.q('.says').hidden = this.bannerT <= 0; const p = this.q('.power'); p.hidden = g.phase !== 'charging'; if (!p.hidden) { const i = p.firstElementChild as HTMLElement; i.style.width = g.power * 100 + '%'; i.style.background = g.power > .92 ? '#d00' : '#2ecc40'; } this.label();
    }
    if (real > 0 && real < .5 && (this.bay || this.failed)) { this.clock += real; const m = (this.log[Math.floor(this.clock / 60)] ??= { sum: 0, n: 0, worst: 0 }); if (this.clock > 3) { m.sum += real; m.n++; m.worst = Math.max(m.worst, real); } this.fps += (1 / Math.max(.001, real) - this.fps) * .05; this.q('.fps').textContent = `${Math.round(this.fps)} fps`; }
  }
}
