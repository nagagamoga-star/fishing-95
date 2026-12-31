/** Real species photos from Wikimedia Commons, embedded in the page. Full credits: assets/fish/CREDITS.md. */
import minnow from '../assets/fish/minnow.jpg?inline';
import perch from '../assets/fish/perch.jpg?inline';
import sootyGrunter from '../assets/fish/sooty-grunter.jpg?inline';
import bream from '../assets/fish/bream.jpg?inline';
import catfish from '../assets/fish/catfish.jpg?inline';
import barramundi from '../assets/fish/barramundi.jpg?inline';
import mangroveJack from '../assets/fish/mangrove-jack.jpg?inline';
import sandWhiting from '../assets/fish/sand-whiting.jpg?inline';
import flathead from '../assets/fish/flathead.jpg?inline';
import giantQueenfish from '../assets/fish/giant-queenfish.jpg?inline';
import coralTrout from '../assets/fish/coral-trout.jpg?inline';
import redEmperor from '../assets/fish/red-emperor.jpg?inline';
import spanishMackerel from '../assets/fish/spanish-mackerel.jpg?inline';
import goldenSnapper from '../assets/fish/golden-snapper.jpg?inline';
import giantTrevally from '../assets/fish/giant-trevally.jpg?inline';
import blackMarlin from '../assets/fish/black-marlin.jpg?inline';

export interface Photo { src: string; by: string; licence: string; licenceUrl: string; page: string }
export const PHOTOS: Record<string, Photo> = {
  "Minnow": { src: minnow, by: "United States Fish and Wildlife Services", licence: "Public domain", licenceUrl: "", page: "https://commons.wikimedia.org/wiki/File:Fathead_minnow.jpg" },
  "Perch": { src: perch, by: "Codman", licence: "CC BY-SA 3.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/3.0/", page: "https://commons.wikimedia.org/wiki/File:Golden_perch.JPG" },
  "Sooty Grunter": { src: sootyGrunter, by: "Tom Ferguson", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0", page: "https://commons.wikimedia.org/wiki/File:Hephaestus_fuliginosus_713688998.jpg" },
  "Bream": { src: bream, by: "JaredMcKenzie", licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/deed.en", page: "https://commons.wikimedia.org/wiki/File:An_adult_Yellowfin_bream_caught_recreationally.jpg" },
  "Catfish": { src: catfish, by: "fir0002 (flagstaffotos)", licence: "GFDL 1.2", licenceUrl: "https://www.gnu.org/licenses/old-licenses/fdl-1.2.html", page: "https://commons.wikimedia.org/wiki/File:Eel-tail_catfish.jpg" },
  "Barramundi": { src: barramundi, by: "Mitch Ames", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0", page: "https://commons.wikimedia.org/wiki/File:Lates_calcarifer,_2014-09-19a.jpg" },
  "Mangrove Jack": { src: mangroveJack, by: "Taro Taylor", licence: "CC BY 2.0", licenceUrl: "https://creativecommons.org/licenses/by/2.0", page: "https://commons.wikimedia.org/wiki/File:Jack_Of_The_Mangroves_-_Flickr_-_tarotastic.jpg" },
  "Sand Whiting": { src: sandWhiting, by: "Daryl McPhee", licence: "CC BY 3.0", licenceUrl: "https://creativecommons.org/licenses/by/3.0", page: "https://commons.wikimedia.org/wiki/File:Sillago_ciliata_Australia.jpg" },
  "Flathead": { src: flathead, by: "Richard Ling", licence: "CC BY-SA 2.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/2.0", page: "https://commons.wikimedia.org/wiki/File:Platycephalus_fuscus_1.jpg" },
  "Giant Queenfish": { src: giantQueenfish, by: "Abdullajid U. Basali", licence: "CC BY 3.0", licenceUrl: "https://creativecommons.org/licenses/by/3.0", page: "https://commons.wikimedia.org/wiki/File:Scomberoides_commersonnianus.jpg" },
  "Coral Trout": { src: coralTrout, by: "Paul Asman and Jill Lenoble", licence: "CC BY 2.0", licenceUrl: "https://creativecommons.org/licenses/by/2.0", page: "https://commons.wikimedia.org/wiki/File:Plectropomus_leopardus_Common_Coral_Trout.jpg" },
  "Red Emperor": { src: redEmperor, by: "Amada44", licence: "CC BY 3.0", licenceUrl: "https://creativecommons.org/licenses/by/3.0", page: "https://commons.wikimedia.org/wiki/File:Lutjanus_sebae_in_UShaka_Sea_World_0862a.jpg" },
  "Spanish Mackerel": { src: spanishMackerel, by: "Rickard Zerpe", licence: "CC BY 2.0", licenceUrl: "https://creativecommons.org/licenses/by/2.0", page: "https://commons.wikimedia.org/wiki/File:Narrow-barred_spanish_mackerel_(Scomberomorus_commerson).jpg" },
  "Golden Snapper": { src: goldenSnapper, by: "Rick Stuart-Smith / Reef Life Survey", licence: "CC BY 3.0", licenceUrl: "https://creativecommons.org/licenses/by/3.0", page: "https://commons.wikimedia.org/wiki/File:LutjanusJohniiRLS.jpg" },
  "Giant Trevally": { src: giantTrevally, by: "Dr. Dwayne Meadows, NOAA/NMFS/OPR", licence: "Public domain", licenceUrl: "", page: "https://commons.wikimedia.org/wiki/File:Caranx_ignobilis.jpg" },
  "Black Marlin": { src: blackMarlin, by: "Moheen Reeyad", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0", page: "https://commons.wikimedia.org/wiki/File:Taxidermied_Black_marlin_(Istiompax_indica),_Lee_Kong_Chian_Natural_History_Museum_(103710).jpg" },
};
/** Made-up legends borrow the photo of a real relative. */
const STAND_IN: Record<string, string> = { 'Old Ironjaw': 'Barramundi', 'The Mangrove Ghost': 'Mangrove Jack', 'Sunset King': 'Golden Snapper', 'Storm Marlin': 'Black Marlin' };
export function photoOf(name: string): (Photo & { of: string; standIn: boolean }) | null {
  const of = STAND_IN[name] ?? name, p = PHOTOS[of];
  return p ? { ...p, of, standIn: of !== name } : null;
}
