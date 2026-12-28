// What a fursona is made of. A Look is everything the studio can change: the species' parts, colours,
// markings, face, hair, clothes, accessories, pose and backdrop. It is plain data, saved as JSON.

/** Head outlines, seen from the front. */
export type HeadKind = 'round' | 'wide' | 'long' | 'wedge' | 'helmet';
/** Muzzles and noses. */
export type Muzzle =
  | 'cat'
  | 'dog'
  | 'bear'
  | 'horse'
  | 'deer'
  | 'bunny'
  | 'rodent'
  | 'beak'
  | 'reptile'
  | 'hognose'
  | 'shark'
  | 'visor'
  | 'pointed';
/** Ear shapes. */
export type EarKind =
  | 'round'
  | 'point'
  | 'cat'
  | 'tuft'
  | 'fennec'
  | 'long'
  | 'lop'
  | 'floppy'
  | 'horse'
  | 'deer'
  | 'mouse'
  | 'bat'
  | 'fin'
  | 'feather'
  | 'panel'
  | 'swept'
  | 'hood'
  | 'none';
/** Horns and antlers. */
export type Horn = 'none' | 'unicorn' | 'dragon' | 'ram' | 'goat' | 'bull' | 'antlers' | 'nubs';
/** Tail shapes. */
export type TailKind =
  | 'none'
  | 'fox'
  | 'wolf'
  | 'curl'
  | 'cat'
  | 'lion'
  | 'bunny'
  | 'horse'
  | 'dragon'
  | 'lizard'
  | 'shark'
  | 'skunk'
  | 'ringed'
  | 'squirrel'
  | 'deer'
  | 'bird'
  | 'kangaroo'
  | 'mouse'
  | 'otter'
  | 'snake';
/** Wings, worn on the back. */
export type Wing = 'none' | 'feather' | 'bat';
/** Hands and feet. */
export type Digits = 'paws' | 'claws' | 'hooves' | 'talons';
/** Body builds. */
export type Build = 'slim' | 'average' | 'chunky';
/** Fur markings; any number can be worn at once. */
export type Mark =
  | 'belly'
  | 'tips'
  | 'darkears'
  | 'tailtip'
  | 'socks'
  | 'spots'
  | 'stripes'
  | 'rosettes'
  | 'mask'
  | 'blaze'
  | 'tear'
  | 'skunk'
  | 'points'
  | 'patches'
  | 'calico'
  | 'rings'
  | 'scales'
  | 'blotches'
  | 'saddles';
/** Eye styles. */
export type EyeKind = 'round' | 'gem' | 'slit' | 'sleepy' | 'almond' | 'dot' | 'anime';
/** Mouths at rest. */
export type Mouth = 'smile' | 'cat' | 'grin' | 'blep' | 'smug' | 'flat' | 'open' | 'hiss';
/** What the body stands on: legs, or a serpent's coiled tail (a naga or lamia). */
export type Lower = 'legs' | 'coil';
/** Hairstyles, manes and forelocks. */
export type HairKind =
  | 'none'
  | 'tuft'
  | 'messy'
  | 'spiky'
  | 'swoop'
  | 'long'
  | 'ponytail'
  | 'pigtails'
  | 'mohawk'
  | 'curly'
  | 'bun'
  | 'mane'
  | 'forelock';
/** Poses. */
export type Pose = 'stand' | 'wave' | 'hips' | 'cheer';

/** Where a piece of clothing or an accessory goes. One item per slot. */
export type Slot =
  | 'hat'
  | 'face'
  | 'jewel'
  | 'neck'
  | 'top'
  | 'outer'
  | 'bottom'
  | 'legs'
  | 'feet'
  | 'hands'
  | 'back'
  | 'held'
  | 'badge';
/** Fabric patterns an item can be printed with. */
export type Print = 'plain' | 'stripes' | 'dots' | 'plaid' | 'paws' | 'stars' | 'hearts' | 'camo';

/** One worn item: which, its two colours and its print. */
export interface Worn {
  id: string;
  c1: string;
  c2: string;
  print?: Print;
}

/** Every colour on the critter itself. */
export interface Colors {
  /** Main fur, scales or feathers. */
  fur: string;
  /** Markings: spots, stripes, mask. */
  fur2: string;
  /** Tips and socks. */
  fur3: string;
  /** Tummy and muzzle. */
  belly: string;
  /** Inner ears, paw beans, blush. */
  inner: string;
  /** Eyes; eye2 is the right eye's colour if it differs. */
  eye: string;
  eye2: string;
  nose: string;
  /** Hair or mane, and its highlight. */
  hair: string;
  hair2: string;
  /** Horns, claws, hooves and beaks. */
  horn: string;
  wing: string;
}

/** A whole fursona's looks. */
export interface Look {
  species: string;
  head: HeadKind;
  muzzle: Muzzle;
  ears: EarKind;
  horns: Horn;
  tail: TailKind;
  wings: Wing;
  hands: Digits;
  feet: Digits;
  build: Build;
  /** Legs, or a serpent's coil. Looks saved before 1.4 have none: legs. */
  lower?: Lower;
  /** Cheek fluff, whiskers, chest fluff, spines down the back of the head, gills. */
  cheeks: boolean;
  whiskers: boolean;
  chest: boolean;
  spines: boolean;
  gills: boolean;
  marks: Mark[];
  eyes: EyeKind;
  /** Dark eye whites, as on many dragons and protogens. */
  darkSclera: boolean;
  lashes: boolean;
  /** Each eye its own colour. */
  odd: boolean;
  mouth: Mouth;
  blush: boolean;
  freckles: boolean;
  hair: HairKind;
  colors: Colors;
  wear: Partial<Record<Slot, Worn>>;
  pose: Pose;
  bg: string;
  pronouns?: string;
}

/** Colour slots the studio can paint, in the order it lists them, with the words it uses for them. */
export const COLOR_NAMES: Record<keyof Colors, string> = {
  fur: 'Fur',
  fur2: 'Markings',
  fur3: 'Tips and socks',
  belly: 'Tummy and muzzle',
  inner: 'Inner ears and beans',
  eye: 'Eyes',
  eye2: 'Right eye',
  nose: 'Nose',
  hair: 'Hair',
  hair2: 'Hair shine',
  horn: 'Horns, claws, hooves',
  wing: 'Wings',
};

/** A deep copy, so edits never reach a saved or preset look. */
export const copyLook = (l: Look): Look => JSON.parse(JSON.stringify(l));
