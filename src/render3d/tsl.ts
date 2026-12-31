/** Three.js shader nodes, untyped on purpose: their published types reject most ordinary arithmetic. */
import * as T from 'three/tsl';
import { bloom as bloomNode } from 'three/addons/tsl/display/BloomNode.js';
/* eslint-disable-next-line */
export type N = any;
const t = T as N;
export const bloom = bloomNode as N;
export const { Fn, Loop, abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, cross, dot, exp, float, floor, fract, hash, instanceIndex, length, max, min, mix, normalWorld, normalize, pass, positionLocal, positionWorld, pow, reflect, screenCoordinate, select, sin, smoothstep, sqrt, step, texture, uniform, uniformArray, uv, varying, vec2, vec3, vec4 } = t as Record<string, N>;
