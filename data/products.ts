/**
 * What each company sells, by group: an established best seller, the names its labs bring out in turn, and the names kept for a
 * product program. All invented. Looks and wording only: no number in the game depends on a product.
 */
export type Glyph = 'drop' | 'bolt' | 'layers' | 'shield' | 'hook' | 'roll' | 'snow' | 'wave' | 'lens' | 'spark' | 'mask' | 'brick' | 'pad' | 'link' | 'flame';
export type ProductName = readonly [name: string, what: string, glyph: Glyph];
export interface Shelf {
  star: ProductName;
  labs: readonly ProductName[];
  push: readonly ProductName[];
}

const ANY: Record<string, Shelf> = {
  industrial: {
    star: ['ToughBond', 'structural adhesive', 'link'],
    labs: [['ClearAir', 'respirator', 'mask'], ['ColdSet', 'cold-weather coating', 'snow'], ['GripLine', 'abrasives', 'pad'], ['SealFast', 'roof membrane', 'layers'], ['IronCoat', 'tank lining', 'shield'], ['SafeStep', 'floor coating', 'brick']],
    push: [['BondCure', 'fast epoxy', 'drop'], ['QuietEar', 'hearing protection', 'wave']],
  },
  electronics: {
    star: ['ThermaLink', 'heat filler for chips', 'flame'],
    labs: [['ClearView', 'display film', 'lens'], ['VoltGuard', 'battery tape', 'bolt'], ['SignalMesh', 'signal shield', 'wave'], ['FlexTrace', 'circuit adhesive', 'link'], ['CoolPlate', 'cooling fluid', 'snow'], ['WaferHold', 'chip-making tape', 'roll']],
    push: [['LensBond', 'camera adhesive', 'drop'], ['SkyShield', 'aircraft film', 'layers']],
  },
  consumer: {
    star: ['EasyPeel', 'removable hooks', 'hook'],
    labs: [['FreshSeal', 'food wrap', 'layers'], ['QuickMend', 'repair tape', 'roll'], ['ScrubRight', 'cleaning pads', 'pad'], ['PaintPro', 'painter’s tape', 'roll'], ['ComfortStrip', 'bandages', 'link'], ['DryGrip', 'bath mats', 'drop']],
    push: [['StickBack', 'notes that stay put', 'layers'], ['GlowLine', 'glow tape', 'spark']],
  },
};

/** By ticker. A company without shelves of its own yet sells the names above. */
const OWN: Record<string, Record<string, Shelf>> = {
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

export const shelfOf = (ticker: string, unitId: string): Shelf | undefined => (OWN[ticker] ?? ANY)[unitId];

/** The nth of a list, and its next generation once the list has run through. */
export function nth(list: readonly ProductName[], n: number): ProductName {
  const [name, what, glyph] = list[n % list.length]!;
  const round = Math.floor(n / list.length) + 1;
  return round > 1 ? [`${name} ${round}`, what, glyph] : [name, what, glyph];
}
