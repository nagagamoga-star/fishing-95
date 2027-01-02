import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import {
  SpringScalar,
  SpringVec3,
  cameraContextFor,
  cameraPlan,
  cameraShakeOffset,
  obstructionDistance,
  rayBoxDistance,
  rayCylinderDistance,
  resolveBoom,
  surfaceBlendStep,
} from '../src/adventure/render/camera';
import { FINISH_FRAG, underDistortionAmount } from '../src/adventure/render/postprocessing';
import {
  conditionSummary,
  contextHint,
  parseDismissedHints,
  parseUiPrefs,
  tensionLabel,
} from '../src/adventure/ui/context';

const phone = { aspect: 412 / 780, width: 412, reducedMotion: false };
const desktop = { aspect: 1280 / 720, width: 1280, reducedMotion: false };

describe('Phase 8 camera contexts and framing', () => {
  it('chooses context by gameplay state without changing sim rules', () => {
    expect(cameraContextFor({ phase: 'roam', mode: 'foot', kayakTransition: false, under: false, talking: false, travelling: false })).toBe('roam');
    expect(cameraContextFor({ phase: 'charging', mode: 'foot', kayakTransition: false, under: false, talking: false, travelling: false })).toBe('charging');
    expect(cameraContextFor({ phase: 'present', mode: 'kayak', kayakTransition: false, under: false, talking: false, travelling: false })).toBe('present');
    expect(cameraContextFor({ phase: 'roam', mode: 'kayak', kayakTransition: false, under: false, talking: false, travelling: false })).toBe('kayak');
    expect(cameraContextFor({ phase: 'roam', mode: 'foot', kayakTransition: false, under: false, talking: true, travelling: false })).toBe('talk');
    expect(cameraContextFor({ phase: 'roam', mode: 'foot', kayakTransition: false, under: false, talking: false, travelling: true })).toBe('travel');
    expect(cameraContextFor({ phase: 'fight', mode: 'foot', kayakTransition: false, under: true, talking: false, travelling: false })).toBe('under');
  });

  it('frames portrait farther/wider and keeps subject weight in fishing contexts', () => {
    const roamPhone = cameraPlan('roam', phone);
    const roamDesktop = cameraPlan('roam', desktop);
    expect(roamPhone.distance).toBeGreaterThan(roamDesktop.distance);
    expect(roamPhone.fov).toBeGreaterThan(roamDesktop.fov);
    expect(cameraPlan('present', phone).subjectWeight).toBeGreaterThan(0.3);
    expect(cameraPlan('bite', phone).subjectWeight).toBeGreaterThan(cameraPlan('present', phone).subjectWeight);
    expect(cameraPlan('talk', phone).shoulder).toBeGreaterThan(roamPhone.shoulder);
    expect(cameraPlan('landed', phone).distance).toBeLessThan(roamPhone.distance);
  });

  it('fight camera responds subtly to tension and fish distance', () => {
    const calm = cameraPlan('fight', { ...phone, tension: 0.1, fishDistance: 4 });
    const loaded = cameraPlan('fight', { ...phone, tension: 1, fishDistance: 14 });
    expect(loaded.distance).toBeGreaterThan(calm.distance);
    expect(loaded.fov).toBeGreaterThan(calm.fov);
    expect(loaded.shake).toBeGreaterThan(0);
    expect(loaded.shake).toBeLessThanOrEqual(0.035);
  });

  it('reduced motion removes shake and FOV punches', () => {
    const reduced = { ...phone, reducedMotion: true };
    expect(cameraPlan('fight', { ...reduced, tension: 1 }).shake).toBe(0);
    expect(cameraPlan('fight', { ...reduced, tension: 1 }).fov).toBe(cameraPlan('fight', { ...reduced, tension: 0 }).fov);
    expect(cameraPlan('bite', reduced).fov).toBeLessThan(cameraPlan('bite', phone).fov);
    expect(cameraShakeOffset(10, 0)).toEqual({ x: 0, y: 0, z: 0 });
  });
});

describe('Phase 8 springs and occlusion', () => {
  it('critically damped springs settle without overshoot at large dt', () => {
    const spring = new SpringVec3({ x: 0, y: 0, z: 0 });
    spring.snap({ x: 0, y: 0, z: 0 });
    let previous = 0;
    for (let i = 0; i < 80; i++) {
      const value = spring.update({ x: 10, y: 2, z: -4 }, 5.5, 1 / 30);
      expect(value.x).toBeGreaterThanOrEqual(previous - 1e-9);
      expect(value.x).toBeLessThanOrEqual(10.000001);
      previous = value.x;
    }
    expect(spring.value.x).toBeCloseTo(10, 3);
    const scalar = new SpringScalar(50);
    scalar.snap(50);
    for (let i = 0; i < 80; i++) scalar.update(58, 6, 0.1);
    expect(scalar.value).toBeCloseTo(58, 3);
  });

  it('boom pulls in instantly and recovers slowly', () => {
    expect(resolveBoom(7, 7, 2.4, 1 / 60)).toBe(2.4);
    const recovered = resolveBoom(2.4, 7, Infinity, 1 / 60);
    expect(recovered).toBeGreaterThan(2.4);
    expect(recovered).toBeLessThan(2.65);
  });

  it('analytic cylinder and box colliders find mangrove/jetty obstruction', () => {
    const origin = { x: 0, y: 2, z: 0 };
    const dir = { x: 0, y: 0, z: -1 };
    expect(rayCylinderDistance(origin, dir, { x: 0, z: -5, radius: 0.5, minY: 0, maxY: 4 }, 10)).toBeCloseTo(4.5);
    expect(rayCylinderDistance(origin, dir, { x: 3, z: -5, radius: 0.5, minY: 0, maxY: 4 }, 10)).toBe(Infinity);
    expect(rayBoxDistance(origin, dir, { minX: -1, maxX: 1, minY: 0, maxY: 3, minZ: -7, maxZ: -6 }, 10)).toBeCloseTo(6);
    expect(obstructionDistance(origin, dir, 10, [{ x: 0, z: -4, radius: 0.4, minY: 0, maxY: 4 }], [])).toBeCloseTo(3.6);
  });

  it('surface blend crosses smoothly and faster under reduced motion', () => {
    let normal = 0;
    let reduced = 0;
    for (let i = 0; i < 20; i++) {
      normal = surfaceBlendStep(normal, 1, 1 / 60, false);
      reduced = surfaceBlendStep(reduced, 1, 1 / 60, true);
    }
    expect(normal).toBeGreaterThan(0.5);
    expect(normal).toBeLessThan(1);
    expect(reduced).toBeGreaterThan(normal);
  });
});

describe('Phase 8 underwater finish pass', () => {
  it('distortion is tiered and reduced-motion aware', () => {
    expect(underDistortionAmount('high', false, 1, 0)).toBe(1);
    expect(underDistortionAmount('low', false, 1, 0)).toBeLessThan(0.5);
    expect(underDistortionAmount('high', true, 1, 0)).toBeLessThan(0.2);
    expect(underDistortionAmount('high', false, 0, 1)).toBeGreaterThan(0.4);
    expect(underDistortionAmount('high', false, 0, 0)).toBe(0);
  });

  it('shader samples colour/depth through the same refracted UV', () => {
    expect(FINISH_FRAG).toContain('uUnderDistort');
    expect(FINISH_FRAG).toContain('uSurfacePulse');
    expect(FINISH_FRAG).toContain('texture2D(tDepth, refractUv)');
    expect(FINISH_FRAG).toContain('texture2D(tDiffuse, refractUv)');
  });
});

describe('Phase 8 context overlays and hints', () => {
  it('summarises place, weather, tide, wind and fishing condition', () => {
    const summary = conditionSummary({
      location: 'Strand Jetty', hour: 18.4, weather: 'cloud', flow: -0.7,
      windSpeed: 0.9, biteHint: 'Fish are moving', bait: 0.8, mode: 'foot', under: false,
    });
    expect(summary.placeLine).toBe('Strand Jetty');
    expect(summary.weatherLine).toContain('Dusk 18:23');
    expect(summary.weatherLine).toContain('Tide running out strongly');
    expect(summary.fishingLine).toBe('Fish are moving');
    expect(summary.fishingLevel).toBe('moving');
    expect(summary.ariaLabel).toContain('On foot');
  });

  it('hints follow context and dismissed hints do not repeat', () => {
    const base = { phase: 'roam', mode: 'foot', under: false, nearKayak: false, nearTalk: false, journalCount: 0, discoveredPlaces: 1, biteStage: '' };
    expect(contextHint(base, [])?.id).toBe('move-look');
    expect(contextHint(base, ['move-look'])).toBeNull();
    expect(contextHint({ ...base, phase: 'bite' }, [])?.text).toContain('Strike');
    expect(contextHint({ ...base, phase: 'present', biteStage: 'nibble' }, [])?.id).toBe('nibble-wait');
    expect(contextHint({ ...base, nearKayak: true }, [])?.id).toBe('kayak-nearby');
    expect(parseDismissedHints(['move-look', 'move-look', 3, 'bad id'])).toEqual(['move-look']);
  });

  it('parses comfort prefs defensively', () => {
    expect(parseUiPrefs(null)).toEqual({ reducedMotion: null, largeText: false, highContrast: false });
    expect(parseUiPrefs({ reducedMotion: true, largeText: true, highContrast: 'yes' }))
      .toEqual({ reducedMotion: true, largeText: true, highContrast: false });
    expect(tensionLabel(0.95)).toContain('Near breaking');
  });

  it('HUD/CSS preserve safe areas, landscape, live regions and hold controls', () => {
    const hud = fs.readFileSync('src/adventure/ui/hud.ts', 'utf8');
    const css = fs.readFileSync('src/adventure/style.css', 'utf8');
    const html = fs.readFileSync('src/adventure/index.html', 'utf8');
    expect(hud).toContain('aria-live="polite"');
    expect(hud).toContain('Journal');
    expect(hud).toContain('context-hint-dismiss');
    expect(hud).toContain('setPointerCapture');
    expect(css).toContain('safe-area-inset-top');
    expect(css).toContain('orientation: landscape');
    expect(css).toContain('prefers-reduced-motion');
    expect(css).toContain('user-select: none');
    expect(html).toContain('viewport-fit=cover');
    expect(html).not.toContain('user-scalable=no');
  });
});
