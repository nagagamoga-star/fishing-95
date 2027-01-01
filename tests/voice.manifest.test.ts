import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { manifest } from '../scripts/voice/manifest';
it('lists what to record', () => { const m = manifest(); if (process.env.VOICE_OUT) writeFileSync(process.env.VOICE_OUT, JSON.stringify(m, null, 1)); expect(m.length).toBeGreaterThan(400); });
