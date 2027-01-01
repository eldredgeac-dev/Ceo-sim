/**
 * What each company sells, by group: an established best seller, the names its labs bring out in turn, and the names kept for a
 * product program. All invented. Looks and wording only: no number in the game depends on a product.
 */
import { TARGET_BY_ID } from './targets';

export type Glyph = 'drop' | 'bolt' | 'layers' | 'shield' | 'hook' | 'roll' | 'snow' | 'wave' | 'lens' | 'spark' | 'mask' | 'brick' | 'pad' | 'link' | 'flame';
export type ProductName = readonly [name: string, what: string, glyph: Glyph];
export interface Shelf {
  star: ProductName;
  labs: readonly ProductName[];
  push: readonly ProductName[];
}

/** By ticker: every company you can come to run, the rivals included. */
const OWN: Record<string, Record<string, Shelf>> = {
  MCAX: {
    industrial: {
      star: ['Northbond', 'structural adhesive', 'link'],
      labs: [['Taconite Coat', 'tank lining', 'shield'], ['Portage Seal', 'pipe sealant', 'drop'], ['Breezelake', 'respirator', 'mask'], ['Frostfoot', 'cold floor coating', 'snow']],
      push: [['Boundary Seal', 'roof membrane', 'layers'], ['Granitelle', 'fast epoxy', 'brick']],
    },
    electronics: {
      star: ['Heatlark', 'heat filler for chips', 'flame'],
      labs: [['Loonglass', 'display film', 'lens'], ['Muskeg', 'cooling fluid', 'drop'], ['Northwire', 'signal shield', 'wave'], ['Sparkbay', 'battery tape', 'bolt']],
      push: [['Auroralith', 'sensor film', 'lens'], ['Voyageline', 'circuit adhesive', 'link']],
    },
    consumer: {
      star: ['Lil’ Loon', 'removable hooks', 'hook'],
      labs: [['Hotdish Wrap', 'food wrap', 'layers'], ['Upnorth Tape', 'repair tape', 'roll'], ['Scrubber Duckling', 'cleaning pads', 'pad'], ['Mittenmend', 'fabric repair', 'layers']],
      push: [['You Betcha Hook', 'closet hooks', 'hook'], ['Lakeglow', 'glow tape', 'spark']],
    },
  },
  HLMR: {
    industrial: {
      star: ['Keystane', 'anchor adhesive', 'brick'],
      labs: [['Pierlock', 'bridge sealant', 'link'], ['Moorcoat', 'steel coating', 'shield'], ['Vaultline', 'pipe lining', 'layers'], ['Hallbreath', 'respirator', 'mask']],
      push: [['Archway', 'structural adhesive', 'link'], ['Bulwarden', 'fire seal', 'flame']],
    },
    electronics: {
      star: ['Conduhall', 'circuit adhesive', 'bolt'],
      labs: [['Slatecool', 'cooling fluid', 'snow'], ['Moorlight', 'display film', 'lens'], ['Stillmoor', 'signal shield', 'wave'], ['Cellarstone', 'battery tape', 'bolt']],
      push: [['Pylonics', 'conductive tape', 'bolt'], ['Heathersink', 'heat pads for chips', 'flame']],
    },
    consumer: {
      star: ['Hallhook', 'removable hooks', 'hook'],
      labs: [['Moormend', 'repair tape', 'roll'], ['Doorstead', 'draft seal', 'wave'], ['Polishire', 'metal polish', 'spark'], ['Larderstone', 'food wrap', 'layers']],
      push: [['Hingewell', 'cabinet pads', 'pad'], ['Mantelpiece', 'picture strips', 'layers']],
    },
  },
  SLVN: {
    industrial: {
      star: ['Solvarix', 'structural adhesive', 'link'],
      labs: [['Meridane', 'solvent-free coating', 'drop'], ['Tidelane', 'marine coating', 'wave'], ['Purevane', 'respirator', 'mask'], ['Grindal', 'abrasives', 'pad']],
      push: [['Sunforge', 'heat-cured epoxy', 'flame'], ['Halovane', 'roof membrane', 'layers']],
    },
    electronics: {
      star: ['Photovane', 'display film', 'lens'],
      labs: [['Solwick', 'cooling fluid', 'drop'], ['Lumenite S', 'sensor film', 'lens'], ['Voltvane', 'battery tape', 'bolt'], ['Etchwell', 'chip-making tape', 'roll']],
      push: [['Heliotack', 'solar cell film', 'spark'], ['Ionlace', 'conductive adhesive', 'bolt']],
    },
    consumer: {
      star: ['Sunnyhook', 'removable hooks', 'hook'],
      labs: [['Claridew', 'glass cleaner', 'drop'], ['Wrapsody Sol', 'food wrap', 'layers'], ['Beamtape', 'glow tape', 'spark'], ['Softsol', 'bandages', 'link']],
      push: [['Solmate Strips', 'mounting strips', 'layers'], ['Dewdrop Mat', 'bath mats', 'drop']],
    },
  },
  CSTL: {
    industrial: {
      star: ['Castmark', 'metal epoxy', 'brick'],
      labs: [['Guildbond', 'structural adhesive', 'link'], ['Assaygrip', 'abrasives', 'pad'], ['Merchantile', 'floor coating', 'layers'], ['Sterlung', 'respirator', 'mask']],
      push: [['Coffergate', 'safe and door seal', 'shield'], ['Bullwark', 'tank lining', 'shield']],
    },
    electronics: {
      star: ['Goldhand', 'bonding tape for chips', 'link'],
      labs: [['Mintfilm', 'display film', 'lens'], ['Coinsulate', 'signal shield', 'wave'], ['Vaultcell', 'battery tape', 'bolt'], ['Brasslake', 'cooling fluid', 'drop']],
      push: [['Doubloon', 'conductive adhesive', 'bolt'], ['Assaylens', 'camera film', 'lens']],
    },
    consumer: {
      star: ['Penny Hook', 'removable hooks', 'hook'],
      labs: [['Brassbutler', 'metal polish', 'spark'], ['Thriftwrap', 'food wrap', 'layers'], ['Sixpenny Tape', 'repair tape', 'roll'], ['Purselet', 'leather care', 'drop']],
      push: [['Dimestick', 'sticky notes', 'layers'], ['Farthing Pads', 'floor pads', 'pad']],
    },
  },
  RVGT: {
    industrial: {
      star: ['Ironcaw', 'anchor adhesive', 'link'],
      labs: [['Gatewarden', 'gate and hinge coating', 'shield'], ['Nightforge', 'high-heat epoxy', 'flame'], ['Talongrip', 'abrasives', 'pad'], ['Rookseal', 'pipe sealant', 'drop']],
      push: [['Portcullis', 'fire seal', 'flame'], ['Blackfeather', 'light structural tape', 'roll']],
    },
    electronics: {
      star: ['Corvolt', 'battery tape', 'bolt'],
      labs: [['Rookwire', 'signal shield', 'wave'], ['Inkglass', 'display film', 'lens'], ['Coldroost', 'cooling fluid', 'snow'], ['Nestlayer', 'circuit film', 'layers']],
      push: [['Beaklock', 'connector adhesive', 'link'], ['Midnight Mesh', 'flexible circuit film', 'layers']],
    },
    consumer: {
      star: ['Perchwell', 'removable hooks', 'hook'],
      labs: [['Featherdust', 'dusting pads', 'pad'], ['Cawk & Seal', 'bathroom sealant', 'drop'], ['Rooksy', 'repair tape', 'roll'], ['Nestwrap', 'food wrap', 'layers']],
      push: [['Moonperch', 'glow hooks', 'spark'], ['Magpie Strips', 'picture strips', 'layers']],
    },
  },
  AVHC: {
    industrial: {
      star: ['Cantilock', 'structural adhesive', 'link'],
      labs: [['Terrazza', 'floor coating', 'brick'], ['Averseal', 'window sealant', 'drop'], ['Modulair', 'respirator', 'mask'], ['Holtgrain', 'abrasives', 'pad']],
      push: [['Overhang', 'roof membrane', 'layers'], ['Spandrelle', 'facade adhesive', 'link']],
    },
    electronics: {
      star: ['Averlume', 'display film', 'lens'],
      labs: [['Holtcell', 'battery tape', 'bolt'], ['Calmwave', 'signal shield', 'wave'], ['Plumcool', 'cooling fluid', 'drop'], ['Threadlight', 'optical adhesive', 'spark']],
      push: [['Averion', 'sensor film', 'lens'], ['Saffira', 'heat pads for chips', 'flame']],
    },
    consumer: {
      star: ['Hangsome', 'removable hooks', 'hook'],
      labs: [['Velvetine', 'furniture pads', 'pad'], ['Credenza', 'wood polish', 'spark'], ['Ribbonette', 'decorative tape', 'roll'], ['Keepsie', 'food wrap', 'layers']],
      push: [['Hue & Holt', 'colored wall strips', 'layers'], ['Settee', 'fabric repair', 'layers']],
    },
  },
  BWTX: {
    industrial: {
      star: ['Brightforge', 'laser-cured epoxy', 'spark'],
      labs: [['Clearwell', 'water pipe lining', 'drop'], ['Beaconcoat', 'safety coating', 'shield'], ['Airbright', 'respirator', 'mask'], ['Photongrit', 'abrasives', 'pad']],
      push: [['Wellspan', 'structural adhesive', 'link'], ['Dayguard', 'reflective film', 'lens']],
    },
    electronics: {
      star: ['Irisade', 'display film', 'lens'],
      labs: [['Photonest', 'chip-making tape', 'roll'], ['Lumiwell', 'lens adhesive', 'drop'], ['Coldbright', 'cooling fluid', 'snow'], ['Glowgrid', 'circuit film', 'layers']],
      push: [['Apertix', 'camera film', 'lens'], ['Brightlace', 'conductive adhesive', 'bolt']],
    },
    consumer: {
      star: ['Brightside', 'removable hooks', 'hook'],
      labs: [['Glintsy', 'glass cleaner', 'drop'], ['Wink Tape', 'glow tape', 'spark'], ['Sunny Seal', 'food wrap', 'layers'], ['Lampkin', 'cord clips', 'link']],
      push: [['Brightsy Strips', 'picture strips', 'layers'], ['Twinklemat', 'bath mats', 'drop']],
    },
  },
  VTRL: {
    industrial: {
      star: ['Vantage Nine', 'structural adhesive', 'link'],
      labs: [['Colossa', 'tank lining', 'shield'], ['Girderline', 'steel coating', 'brick'], ['Vantair', 'respirator', 'mask'], ['Trellgrit', 'abrasives', 'pad']],
      push: [['Titanroof', 'roof membrane', 'layers'], ['Vulcrane', 'fast epoxy', 'flame']],
    },
    electronics: {
      star: ['Vantron', 'circuit adhesive', 'bolt'],
      labs: [['Trellium', 'heat filler for chips', 'flame'], ['Vantglass', 'display film', 'lens'], ['Hushfield', 'signal shield', 'wave'], ['Coldtrell', 'cooling fluid', 'snow']],
      push: [['Megacell V', 'battery tape', 'bolt'], ['Vantrace', 'conductive tape', 'roll']],
    },
    consumer: {
      star: ['Vanhook', 'removable hooks', 'hook'],
      labs: [['Trelltape', 'repair tape', 'roll'], ['Big Van Pads', 'cleaning pads', 'pad'], ['Vantwrap', 'food wrap', 'layers'], ['Gripsaw', 'work gloves', 'shield']],
      push: [['Fixwright', 'mounting strips', 'layers'], ['Trellbright', 'glow tape', 'spark']],
    },
  },
  OSTR: {
    industrial: {
      star: ['Ostrabond', 'precision adhesive', 'link'],
      labs: [['Cleanrill', 'clean-room coating', 'shield'], ['Ozonne', 'respirator', 'mask'], ['Micronette', 'fine abrasives', 'pad'], ['Ostraseal', 'pump sealant', 'drop']],
      push: [['Orbitane', 'light structural film', 'layers'], ['Vacuette', 'vacuum seal', 'wave']],
    },
    electronics: {
      star: ['Waferelle', 'chip-making tape', 'roll'],
      labs: [['Etchora', 'circuit film', 'layers'], ['Reticule', 'optics adhesive', 'lens'], ['Cryostra', 'cooling fluid', 'snow'], ['Faradelle', 'signal shield', 'wave']],
      push: [['Nanostra', 'chip bonding film', 'link'], ['Quillion', 'sensor film', 'lens']],
    },
    consumer: {
      star: ['Ostro', 'removable hooks', 'hook'],
      labs: [['Orbi', 'cable clips', 'link'], ['Pebblo', 'floor pads', 'pad'], ['Violette Wrap', 'food wrap', 'layers'], ['Screenie', 'screen cleaner', 'drop']],
      push: [['Snaplet', 'phone mounts', 'link'], ['Moonstrip', 'glow tape', 'spark']],
    },
  },
  BRWL: {
    industrial: {
      star: ['Bramtack', 'carton tape', 'roll'],
      labs: [['Thornbond', 'structural adhesive', 'link'], ['Bramblegrit', 'abrasives', 'pad'], ['Hedgeseal', 'pipe sealant', 'drop'], ['Briarcoat', 'fence coating', 'shield']],
      push: [['Haulmaster B', 'strapping tape', 'roll'], ['Thicket', 'spray adhesive', 'wave']],
    },
    electronics: {
      star: ['Bramwire', 'wire tape', 'bolt'],
      labs: [['Hedgehum', 'signal shield', 'wave'], ['Berrycool', 'cooling fluid', 'drop'], ['Thornglass', 'display film', 'lens'], ['Bramcell', 'battery tape', 'bolt']],
      push: [['Stickerbush', 'conductive tape', 'link'], ['Briarline', 'circuit adhesive', 'link']],
    },
    consumer: {
      star: ['Mister Bram', 'repair tape', 'roll'],
      labs: [['Berryhook', 'removable hooks', 'hook'], ['Bramble Scrub', 'cleaning pads', 'pad'], ['Jamlid', 'jar labels', 'spark'], ['Stickybriar', 'mounting strips', 'layers']],
      push: [['Thornbury Wrap', 'food wrap', 'layers'], ['Bargain Bram', 'parcel tape', 'roll']],
    },
  },
  LKMP: {
    industrial: {
      star: ['Tarnhold', 'anchor adhesive', 'link'],
      labs: [['Brackseal', 'pipe sealant', 'drop'], ['Millgarde', 'respirator', 'mask'], ['Quayline', 'dock coating', 'wave'], ['Stonehasp', 'concrete epoxy', 'brick']],
      push: [['Loonshield', 'storm membrane', 'shield'], ['Nordlash', 'strapping tape', 'roll']],
    },
    electronics: {
      star: ['Coolfen', 'heat pads for chips', 'snow'],
      labs: [['Glintfilm', 'display film', 'lens'], ['Ampwade', 'battery tape', 'bolt'], ['Stillwire', 'signal shield', 'wave'], ['Frostlead', 'cooling fluid', 'drop']],
      push: [['Voltmere', 'charger adhesive', 'bolt'], ['Clearmere', 'camera film', 'lens']],
    },
    consumer: {
      star: ['Stickleback', 'removable hooks', 'hook'],
      labs: [['Dabbit', 'cleaning pads', 'pad'], ['Mendolo', 'repair tape', 'roll'], ['Crispfold', 'food wrap', 'layers'], ['Peelywink', 'labels', 'spark']],
      push: [['Tidyloon', 'closet hooks', 'hook'], ['Splashmoor', 'bath mats', 'drop']],
    },
  },
  CRVN: {
    industrial: {
      star: ['Vektorbond', 'structural adhesive', 'link'],
      labs: [['Ironveil', 'tank coating', 'shield'], ['Airwarden', 'respirator', 'mask'], ['Kestrelseal', 'roof membrane', 'layers'], ['Shearmark', 'abrasives', 'pad']],
      push: [['Halcyte', 'fast epoxy', 'drop'], ['Corraxel', 'pipe lining', 'brick']],
    },
    electronics: {
      star: ['Lumacorv', 'display film', 'lens'],
      labs: [['Therminode', 'heat filler for chips', 'flame'], ['Wavehush', 'signal shield', 'wave'], ['Cellmantle', 'battery tape', 'bolt'], ['Tackwave', 'chip-making tape', 'roll']],
      push: [['Ohmstead', 'conductive adhesive', 'bolt'], ['Skyglaze', 'aircraft film', 'layers']],
    },
    consumer: {
      star: ['Grabbo', 'removable hooks', 'hook'],
      labs: [['Zipmend', 'repair tape', 'roll'], ['Nightstripe', 'glow tape', 'spark'], ['Scufflet', 'cleaning pads', 'pad'], ['Hushfoot', 'floor pads', 'wave']],
      push: [['Stuckwell', 'mounting strips', 'layers'], ['Lintano', 'lint rollers', 'roll']],
    },
  },
  FNWR: {
    industrial: {
      star: ['Old Anvil', 'workshop epoxy', 'brick'],
      labs: [['Fenlock', 'thread sealant', 'drop'], ['Harrowcoat', 'barn and tank coating', 'shield'], ['Fairbreath', 'respirator', 'mask'], ['Thornegrip', 'abrasives', 'pad']],
      push: [['Warrowbond', 'structural adhesive', 'link'], ['Gatehouse', 'fire seal', 'flame']],
    },
    electronics: {
      star: ['Silverthread', 'circuit adhesive', 'link'],
      labs: [['Lanternglass', 'display film', 'lens'], ['Coldharrow', 'cooling fluid', 'snow'], ['Quietwire', 'signal shield', 'wave'], ['Amberline', 'battery tape', 'bolt']],
      push: [['Copperfinch', 'conductive tape', 'bolt'], ['Larkspire', 'sensor film', 'lens']],
    },
    consumer: {
      star: ['Mrs. Warrow’s', 'furniture polish', 'spark'],
      labs: [['Button & Peg', 'removable hooks', 'hook'], ['Parlour Roll', 'repair tape', 'roll'], ['Hearthwrap', 'food wrap', 'layers'], ['Scrubbins', 'cleaning pads', 'pad']],
      push: [['Merrypatch', 'fabric repair', 'layers'], ['Larderly', 'jar labels', 'spark']],
    },
  },
};

export const PRODUCTS: Readonly<Record<string, Record<string, Shelf>>> = OWN;
export const shelfOf = (ticker: string, unitId: string): Shelf | undefined => (OWN[ticker] ?? OWN.MCAX!)[unitId] ?? TARGET_BY_ID[unitId]?.shelf;

/** The nth of a list, and its next generation once the list has run through. */
export function nth(list: readonly ProductName[], n: number): ProductName {
  const [name, what, glyph] = list[n % list.length]!;
  const round = Math.floor(n / list.length) + 1;
  return round > 1 ? [`${name} ${round}`, what, glyph] : [name, what, glyph];
}
