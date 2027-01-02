/**
 * Townsville fishing locations. Names, access and safety notes checked
 * 2 Jan 2027 against Townsville City Council, Queensland Government (SIPS,
 * DPI closures), Port of Townsville and local guides; see the evidence
 * README for sources. Species tables are a game simplification.
 *
 * Lawful-adjacent labelling: the Rockpool is a swimming lagoon, so its
 * playable spot is the Kissing Point platform/rocks beside it. The marina
 * breakwater sits in port waters (no fishing within 60 m of a wharf or
 * vessel, none in the shipping channel), so its playable spot is the
 * public Ross Creek rock wall near Breakwater Marina. Weir fishing is
 * from the banks, never the spillway, and needs a SIPS permit at 18+.
 */
export type LocationStyle = 'estuary' | 'rocks' | 'jetty' | 'weir' | 'beach' | 'breakwater';

export interface SpawnGroup { name: string; n: number; x: number; z: number }

export interface FishingLocation {
  id: string;
  name: string;
  style: LocationStyle;
  description: string;
  speciesNote: string;
  safety: string;
  /** Stand point in the shared estuary terrain, facing the water. */
  stand: { x: number; z: number; yaw: number };
  spawn: SpawnGroup[];
  /** Lazy-loaded picker image; null means a labelled illustrated card. */
  image: string | null;
  imageCredit: string;
  /** Scene variant tint for water/props, applied by the renderer. */
  waterTint: number;
  /** Renderer identity: what vegetation and landmarks belong here. */
  visual: {
    vegetation: 'mangrove' | 'sparse' | 'grass' | 'none';
    groundTint: number;
    backdrop: 'mangrove' | 'island' | 'city' | 'weir' | 'beach' | 'marina';
    showJetty: boolean;
    showMara: boolean;
    showKayak: boolean;
    showEstuaryDetail: boolean;
    /** Standing height override for built platforms (Ross Creek wall). */
    standY?: number;
  };
}

export const LOCATIONS: FishingLocation[] = [
  {
    id: 'saltwake', name: 'Saltwake Estuary', style: 'estuary',
    description: 'The original mangrove estuary. Mara, the jetty, the kayak and the hidden drain.',
    speciesNote: 'Bream at the piles, flathead on the sand, barra in the channel, jacks at the drain.',
    safety: 'Crocodile country: stand back from the edge, never wade.',
    stand: { x: 1.2, z: 18.4, yaw: Math.PI },
    spawn: [],
    image: null, imageCredit: 'Illustrated card — in-game scene, no photo.',
    waterTint: 0xffffff,
    visual: { vegetation: 'mangrove', groundTint: 0xffffff, backdrop: 'mangrove', showJetty: true, showMara: true, showKayak: true, showEstuaryDetail: true },
  },
  {
    id: 'kissing-point', name: 'Kissing Point rocks (beside the Rockpool)', style: 'rocks',
    description: 'Rocky point and platform at the north end of The Strand, next to the Rockpool swimming lagoon. The Rockpool itself is for swimming, so you fish the rocks beside it.',
    speciesNote: 'Trevally and queenfish push bait along the rocks at first light; bream around the structure.',
    safety: 'Slippery rocks — watch the swell in onshore wind. Stingers Nov-May; do not fish inside the swimming enclosure.',
    stand: { x: -12, z: 9.5, yaw: Math.PI },
    spawn: [
      { name: 'Minnow', n: 10, x: -10, z: 0 },
      { name: 'Trevally', n: 3, x: -8, z: -4 },
      { name: 'Queenfish', n: 2, x: -14, z: -6 },
      { name: 'Bream', n: 6, x: -11, z: 3 },
    ],
    image: null,
    imageCredit: 'Illustrated card — the open Strand photo found shows the water park, not the Rockpool, so it is not used here.',
    waterTint: 0xd8f2ff,
    visual: { vegetation: 'none', groundTint: 0xd8cfc0, backdrop: 'island', showJetty: false, showMara: false, showKayak: false, showEstuaryDetail: false },
  },
  {
    id: 'strand-jetty', name: 'The Strand Jetty', style: 'jetty',
    description: 'The city jetty off The Strand with fishing platforms over Cleveland Bay, Magnetic Island in view.',
    speciesNote: 'Trevally, queenfish and grunter in season; spin metals or fish baits on the bottom.',
    safety: 'High platform — a long-handled net helps in real life. Stingers Nov-May; crocodile country, stand back from the edge.',
    stand: { x: -12, z: -1.2, yaw: Math.PI },
    spawn: [
      { name: 'Minnow', n: 10, x: -9, z: -6 },
      { name: 'Trevally', n: 3, x: -10, z: -9 },
      { name: 'Queenfish', n: 3, x: -15, z: -10 },
      { name: 'Bream', n: 5, x: -11, z: -4 },
    ],
    image: null,
    imageCredit: 'Illustrated card — the open Strand photo found shows the beach and Magnetic Island with no jetty, so it is not used for the jetty card.',
    waterTint: 0xcfeaff,
    visual: { vegetation: 'none', groundTint: 0xe2d7c4, backdrop: 'city', showJetty: true, showMara: false, showKayak: false, showEstuaryDetail: false },
  },
  {
    id: 'ross-weirs', name: 'Ross River Weirs (Aplins bank)', style: 'weir',
    description: 'Grassy banks of the stocked weir pools — Aplins, Black and Gleesons. Big barra live here.',
    speciesNote: 'Stocked barramundi along weed edges and snags, early and late; mangrove jack in the shade.',
    safety: 'SIPS permit needed at 18+. Fish the banks, never the spillway; hazardous in heavy flows. Crocodiles live here.',
    stand: { x: -10, z: 15, yaw: Math.PI },
    spawn: [
      { name: 'Minnow', n: 10, x: -6, z: 4 },
      { name: 'Barramundi', n: 4, x: -9, z: 0 },
      { name: 'Mangrove Jack', n: 2, x: -14, z: 2 },
      { name: 'Bream', n: 4, x: -8, z: 7 },
    ],
    image: null, imageCredit: 'Illustrated card — no verified open photo found for the weir bank.',
    waterTint: 0xe4f0d8,
    visual: { vegetation: 'grass', groundTint: 0xcfe0b8, backdrop: 'weir', showJetty: false, showMara: false, showKayak: false, showEstuaryDetail: false },
  },
  {
    id: 'balgal', name: 'Balgal Beach', style: 'beach',
    description: 'Long northern beach at the Rollingstone Creek mouth, about 50 km north of Townsville.',
    speciesNote: 'Whiting and flathead on the flats; barra and jack near the creek mouth.',
    safety: 'Stinger net Nov-May — fish outside the swimming net. Crocodiles in the creek; take care at the water edge.',
    stand: { x: 1.2, z: 15.4, yaw: Math.PI },
    spawn: [
      { name: 'Minnow', n: 8, x: 2, z: 6 },
      { name: 'Whiting', n: 7, x: 0, z: 8 },
      { name: 'Flathead', n: 3, x: 5, z: 10 },
      { name: 'Barramundi', n: 1, x: -6, z: 2 },
    ],
    image: 'balgal-beach.jpg',
    imageCredit: 'Balgal Beach — Infotechmonkey, CC BY-SA 3.0 (Wikimedia Commons), resized.',
    waterTint: 0xd6f4e8,
    visual: { vegetation: 'sparse', groundTint: 0xf2e3c2, backdrop: 'beach', showJetty: false, showMara: false, showKayak: false, showEstuaryDetail: false },
  },
  {
    id: 'bushland', name: 'Bushland Beach', style: 'beach',
    description: 'Wide, flat northern beach with shallow flats at low tide and a boat ramp on Stoney Creek.',
    speciesNote: 'Whiting, flathead and grunter over the flats as the tide rises.',
    safety: 'Creek mouths are crocodile habitat; stingers mostly Nov-May. Shallow, cloudy water — shuffle, do not wade deep.',
    stand: { x: 4.5, z: 14.6, yaw: Math.PI },
    spawn: [
      { name: 'Minnow', n: 8, x: 5, z: 7 },
      { name: 'Whiting', n: 8, x: 3, z: 9 },
      { name: 'Flathead', n: 3, x: 8, z: 11 },
      { name: 'Bream', n: 3, x: 0, z: 6 },
    ],
    image: null, imageCredit: 'Illustrated card — no verified open photo found for Bushland Beach.',
    waterTint: 0xe8f2dc,
    visual: { vegetation: 'sparse', groundTint: 0xe9dfc8, backdrop: 'beach', showJetty: false, showMara: false, showKayak: false, showEstuaryDetail: false },
  },
  {
    id: 'ross-creek-wall', name: 'Ross Creek rock wall (near Breakwater Marina)', style: 'breakwater',
    description: 'Public rock wall on Ross Creek near the marina and Coast Guard ramps. The port breakwater itself is restricted water.',
    speciesNote: 'Trevally, queenfish, bream and jack around the rock wall and marina entrance structure.',
    safety: 'Port rules: no fishing within 60 m of a wharf or vessel, none in the shipping channel. Crocodile and stonefish habitat — never wade.',
    stand: { x: -12, z: 1.5, yaw: Math.PI / 2 },
    spawn: [
      { name: 'Minnow', n: 10, x: -4, z: 0 },
      { name: 'Trevally', n: 3, x: -2, z: -5 },
      { name: 'Queenfish', n: 2, x: -6, z: -8 },
      { name: 'Mangrove Jack', n: 2, x: -9, z: 4 },
      { name: 'Bream', n: 5, x: -8, z: -2 },
    ],
    image: null, imageCredit: 'Illustrated card — no verified open photo found for the Ross Creek wall.',
    waterTint: 0xd0e6f2,
    visual: { vegetation: 'sparse', groundTint: 0xcfd4d2, backdrop: 'marina', showJetty: false, showMara: false, showKayak: false, showEstuaryDetail: false, standY: .55 },
  },
];

export function locationById(id: string): FishingLocation {
  return LOCATIONS.find((l) => l.id === id) ?? LOCATIONS[0]!;
}
