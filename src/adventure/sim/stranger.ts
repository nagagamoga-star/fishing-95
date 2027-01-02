/**
 * The mysterious stranger: a weathered old fisher who only shows on the
 * east spit at dusk and through the night. He is a friendly mystery, never
 * a jump-scare: a lantern, a bucket, local lore, and one small gift.
 * Pure sim data/logic so spawn, talk range and the once-only reward are
 * unit-testable without the renderer.
 */

/** East spit, clear of spawn, the kayak and Mara's jetty. */
export const STRANGER = { x: 14.5, z: 16.8, yaw: Math.PI } as const;
/** Talk range in metres, matching Mara's generous 4.5 m. */
export const STRANGER_TALK_RANGE = 4.5;
/** He arrives as the light goes and leaves before dawn. */
export const STRANGER_FROM = 17.25;
export const STRANGER_UNTIL = 5.75;

export function strangerPresent(hour: number, locationId: string): boolean {
  if (locationId !== 'saltwake') return false;
  return hour >= STRANGER_FROM || hour < STRANGER_UNTIL;
}

export function strangerDistance(x: number, z: number): number {
  return Math.hypot(x - STRANGER.x, z - STRANGER.z);
}

export function strangerInRange(x: number, z: number, hour: number, locationId: string, mode: string): boolean {
  return mode === 'foot' && strangerPresent(hour, locationId) && strangerDistance(x, z) <= STRANGER_TALK_RANGE;
}

/** Journal note left by the first meeting; also the once-only reward record. */
export const STRANGER_NOTE =
  'The stranger on the east spit: “Jacks sulk under the roots on the run-out. Work the drain slow, and mind the crocs.” He left a brass lure in the journal pouch.';

export const STRANGER_FIRST =
  'Stranger: Evening. Name? Just a mysterious stranger. Jacks sulk under the roots on the run-out — work the drain slow. Here, a brass lure for luck. Mind the crocs, and stand back from the edge.';

/** Rotating lore/tips for later talks. Kind, local, and a little mysterious. */
export const STRANGER_LINES: readonly string[] = [
  'Stranger: Bream hold in the jetty shade. Flick short, right beside the piles, and let it sink before you wind.',
  'Stranger: When the bait boils, something with teeth is under it. Cast past the boil, not into it.',
  'Stranger: Barra like the last of the light at the weirs. Early and late, and never on the spillway.',
  'Stranger: Whiting on the beach flats when the tide pushes in. Small lure, slow wind, soft hands.',
  'Stranger: I have fished this estuary longer than the jetty has stood. The drain remembers every jack. So do I.',
  'Stranger: If the drag sings, let it sing. A tired fish comes to the net; a rushed one leaves with your lure.',
];
