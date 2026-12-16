/**
 * Shared title tokenizer for locally discovered retailer listings.
 *
 * Retailers describe the same product differently ("Nike Air Force 1 '07 Men's
 * Shoes" and "Nike Air Force 1 07 Shoes"), so grouping and watchlist relevance
 * both need a small, predictable normalization layer. This module only
 * normalizes text; it never invents identifiers that a retailer did not
 * provide.
 */

const FILLER_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'with', 'without', 'for', 'of', 'in', 'on', 'by', 'to', 'from', 'at', 'de', 'eau',
  'new', 'latest', 'official', 'original', 'authentic', 'genuine', 'online', 'buy', 'shop', 'shopping',
  'free', 'delivery', 'shipping', 'uae', 'dubai', 'abu', 'dhabi', 'gcc', 'ksa', 'sale', 'offer', 'offers',
  'deal', 'deals', 'discount', 'clearance', 'outlet', 'exclusive', 'generation', 'gen',
  'men', 'mens', 'man', 'women', 'womens', 'woman', 'kids', 'kid', 'boys', 'boy', 'girls', 'girl',
  'unisex', 'adult', 'adults', 'male', 'female'
]);

const COLOR_WORDS = new Set([
  'black', 'white', 'blue', 'navy', 'red', 'green', 'grey', 'gray', 'beige', 'brown', 'pink', 'purple',
  'yellow', 'orange', 'gold', 'silver', 'multicolor', 'multicolour', 'ivory', 'cream', 'tan', 'khaki',
  'burgundy', 'maroon', 'teal', 'olive', 'nude', 'rose', 'clear', 'transparent',
  'lavender', 'lilac', 'violet', 'mint', 'sage', 'coral', 'peach', 'turquoise', 'cyan', 'magenta',
  'charcoal', 'stone', 'sand', 'taupe', 'chocolate', 'mustard', 'lime', 'aqua', 'sky', 'apricot',
  'fuchsia', 'indigo', 'plum', 'wine', 'rust', 'amber', 'emerald', 'sapphire', 'opal', 'pearl'
]);

/**
 * Words that distinguish otherwise-identical model numbers or product lines.
 * Both sides must agree before two listings can be treated as the same product.
 */
export const MODEL_QUALIFIER_TOKENS = new Set([
  'max', 'plus', 'ultra', 'mini', 'lite', 'pro', 'air', 'fe', 'se', 'fold', 'flip', 'xl', 'edge', 'neo',
  'low', 'mid', 'high', 'retro'
]);

const GENDER_GROUPS: Record<string, string> = {
  men: 'men', mens: 'men', man: 'men', male: 'men',
  women: 'women', womens: 'women', woman: 'women', female: 'women',
  kids: 'kids', kid: 'kids',
  boys: 'boys', boy: 'boys',
  girls: 'girls', girl: 'girls'
};

/**
 * Accessory/related-item classifier shared by search ranking, grouping identity
 * and the detail comparison. "With" describes what the main product includes
 * ("AirPods ... With MagSafe Case"), while "for" or a standalone accessory word
 * usually marks an accessory ("Case for iPhone", "TV Wall Mount", "Running Socks").
 */
export const PRODUCT_ACCESSORY_PATTERN = /\b(?:cases?|covers?|protectors?|screen protectors?|screen guards?|guards?|films?|chargers?|cables?|straps?|bands?|wristbands?|lenses?|lens caps?|sleeves?|skins?|ear\s*tips?|tips?|replacement|insoles?|soles?|charms?|cleaners?|care kits?|adapters?|stands?|holders?|mounts?|brackets?|clips?|docks?|tripods?|selfie sticks?|power banks?|batteries?|spare parts?|accessor(?:y|ies)|compatible|socks?|hats?|caps?|beanies?|gloves?|scarves?|scarfs?|belts?|keyboards?|pencils?|stylus(?:es)?|remote controls?|remotes?|lanyards?|mouse|mice)\b/i;

/**
 * "Lace Up"/"Lace-Up" is a shoe closure description, not an accessory.
 * Only genuinely standalone lace products (shoe laces, replacement laces)
 * should trigger the accessory path.
 */
const LACE_ACCESSORY_PATTERN = /\b(?:shoe\s*laces?|shoelaces?|(?:replacement|spare|flat|round|waxed)\s+laces?|laces?\s+for\s+(?:shoes?|sneakers?|boots?))\b/i;

/** Accessory categories used to keep an accessory from matching a different add-on. */
const ACCESSORY_KIND_PATTERNS: [kind: string, pattern: RegExp][] = [
  ['case', /\b(?:cases?|covers?|protectors?|screen protectors?|screen guards?|guards?|films?|skins?|sleeves?)\b/i],
  ['band', /\b(?:straps?|bands?|wristbands?)\b/i],
  ['power', /\b(?:chargers?|cables?|adapters?|power banks?|batteries?)\b/i],
  ['mount', /\b(?:stands?|holders?|mounts?|brackets?|clips?|docks?|tripods?|selfie sticks?)\b/i],
  ['lens', /\b(?:lenses?|lens caps?)\b/i],
  ['tips', /\b(?:ear\s*tips?|tips?)\b/i],
  ['stylus', /\b(?:pencils?|stylus(?:es)?)\b/i],
  ['keyboard', /\bkeyboards?\b/i],
  ['mouse', /\b(?:mouse|mice)\b/i],
  ['remote', /\b(?:remote controls?|remotes?)\b/i],
  ['socks', /\bsocks?\b/i],
  ['hat', /\b(?:hats?|caps?|beanies?)\b/i],
  ['gloves', /\bgloves?\b/i],
  ['scarf', /\b(?:scarves?|scarfs?)\b/i],
  ['belt', /\bbelts?\b/i],
  ['lanyard', /\blanyards?\b/i],
  ['insoles', /\binsoles?\b/i],
  ['soles', /\bsoles?\b/i],
  ['laces', LACE_ACCESSORY_PATTERN],
  ['charms', /\bcharms?\b/i],
  ['cleaner', /\bcleaners?\b/i],
  ['care', /\bcare kits?\b/i],
  ['parts', /\bspare parts?\b/i]
];

export function isModelQualifierToken(token: string): boolean {
  return MODEL_QUALIFIER_TOKENS.has(token);
}

/** Standalone/related accessories are not the main product they mention. */
export function isAccessoryListingTitle(title: string | undefined): boolean {
  const value = typeof title === 'string' ? title : '';
  if (!value.trim()) {
    return false;
  }
  const connector = value.match(/\b(with|for)\b/i);
  const primaryName = connector?.index !== undefined ? value.slice(0, connector.index) : value;
  const isForPhrase = connector !== null && connector[1].toLowerCase() === 'for';
  return PRODUCT_ACCESSORY_PATTERN.test(primaryName) ||
    LACE_ACCESSORY_PATTERN.test(primaryName) ||
    (isForPhrase && (PRODUCT_ACCESSORY_PATTERN.test(value) || LACE_ACCESSORY_PATTERN.test(value))) ||
    /^(?:replacement|compatible)\b/i.test(value);
}

/**
 * Accessory categories present in an accessory title. Two accessory listings
 * must agree on these kinds, so "Apple Pencil Pro" cannot match "Apple Pencil
 * Pro Case" even though both mention a pencil.
 */
export function accessoryKinds(title: string | undefined): string[] {
  if (!isAccessoryListingTitle(title)) {
    return [];
  }
  const value = typeof title === 'string' ? title : '';
  const kinds = new Set<string>();
  for (const [kind, pattern] of ACCESSORY_KIND_PATTERNS) {
    if (pattern.test(value)) {
      kinds.add(kind);
    }
  }
  if (kinds.size === 0) {
    // Generic accessory wording ("Replacement for ...", "Compatible with ...").
    kinds.add('other');
  }
  return [...kinds].sort();
}

/** True when two titles are either both main products or equivalent accessories. */
export function sameAccessoryIntent(leftTitle: string | undefined, rightTitle: string | undefined): boolean {
  const leftAccessory = isAccessoryListingTitle(leftTitle);
  const rightAccessory = isAccessoryListingTitle(rightTitle);
  if (leftAccessory !== rightAccessory) {
    return false;
  }
  if (!leftAccessory) {
    return true;
  }
  const leftKinds = accessoryKinds(leftTitle);
  const rightKinds = accessoryKinds(rightTitle);
  return leftKinds.length === rightKinds.length && leftKinds.every((kind, index) => kind === rightKinds[index]);
}

/** Explicit colour words in a product title, used only for claim caution. */
export function productColorTokens(title: string | undefined): string[] {
  return [...new Set(tokenizeProductTitle(title).filter((token) => COLOR_WORDS.has(token)))].sort();
}

/** Explicit gender/fit groups (men, women, kids, boys, girls) in a product title. */
export function productGenderGroups(title: string | undefined): string[] {
  return [...new Set(tokenizeProductTitle(title).map((token) => GENDER_GROUPS[token]).filter((group): group is string => Boolean(group)))].sort();
}

const UNIT_ALIASES: Record<string, string> = {
  ml: 'ml', mls: 'ml', milliliter: 'ml', milliliters: 'ml', millilitre: 'ml', millilitres: 'ml',
  l: 'l', litre: 'l', litres: 'l', liter: 'l', liters: 'l', ltr: 'l',
  cl: 'cl',
  g: 'g', gram: 'g', grams: 'g', gm: 'g', gms: 'g',
  kg: 'kg', kgs: 'kg', kilogram: 'kg', kilograms: 'kg',
  mg: 'mg',
  gb: 'gb', tb: 'tb', mb: 'mb',
  oz: 'oz',
  cm: 'cm', mm: 'mm', inch: 'inch', inches: 'inch', in: 'inch', ft: 'ft',
  w: 'w', kw: 'kw', mah: 'mah', wh: 'wh', hz: 'hz', ghz: 'ghz',
  pcs: 'pcs', pc: 'pcs', piece: 'pcs', pieces: 'pcs', ct: 'pcs', count: 'pcs',
  pack: 'pack', packs: 'pack', pk: 'pack'
};

/** Product-type synonyms collapse to one canonical type token. */
const TYPE_SYNONYMS: Record<string, string> = {
  shoe: 'shoes', shoes: 'shoes', sneaker: 'shoes', sneakers: 'shoes', trainer: 'shoes', trainers: 'shoes',
  footwear: 'shoes', boot: 'shoes', boots: 'shoes', sandal: 'shoes', sandals: 'shoes', loafer: 'shoes',
  loafers: 'shoes', slipper: 'shoes', slippers: 'shoes', heel: 'shoes', heels: 'shoes', pump: 'shoes',
  pumps: 'shoes',
  tshirt: 'tshirt', tee: 'tshirt', tees: 'tshirt', shirt: 'shirt', shirts: 'shirt', top: 'top', tops: 'top',
  blouse: 'blouse', blouses: 'blouse', polo: 'polo', polos: 'polo', jersey: 'jersey', jerseys: 'jersey',
  hoodie: 'hoodie', hoodies: 'hoodie', sweatshirt: 'sweatshirt', sweatshirts: 'sweatshirt',
  sweater: 'sweater', sweaters: 'sweater', cardigan: 'cardigan', cardigans: 'cardigan',
  trouser: 'trousers', trousers: 'trousers', pant: 'pants', pants: 'pants', jeans: 'jeans', short: 'shorts',
  shorts: 'shorts', skirt: 'skirt', skirts: 'skirt', legging: 'leggings', leggings: 'leggings',
  tights: 'tights', joggers: 'joggers', trackpants: 'trackpants',
  dress: 'dress', dresses: 'dress', gown: 'gown', gowns: 'gown', abaya: 'abaya', abayas: 'abaya',
  kaftan: 'kaftan', kimono: 'kimono',
  jacket: 'jacket', jackets: 'jacket', coat: 'coat', coats: 'coat', blazer: 'blazer', blazers: 'blazer',
  vest: 'vest', vests: 'vest', gilet: 'gilet',
  bag: 'bag', bags: 'bag', handbag: 'handbag', handbags: 'handbag', tote: 'tote', totes: 'tote',
  backpack: 'backpack', backpacks: 'backpack', pouch: 'pouch', crossbody: 'crossbody', luggage: 'luggage',
  suitcase: 'suitcase', wallet: 'wallet', wallets: 'wallet',
  watch: 'watch', watches: 'watch', smartwatch: 'smartwatch', smartwatches: 'smartwatch',
  perfume: 'fragrance', perfumes: 'fragrance', fragrance: 'fragrance', fragrances: 'fragrance',
  parfum: 'parfum', parfums: 'parfum', edp: 'edp', edt: 'edt', edc: 'edc', cologne: 'fragrance',
  lipstick: 'lipstick', mascara: 'mascara', foundation: 'foundation', concealer: 'concealer',
  blush: 'blush', eyeliner: 'eyeliner', eyeshadow: 'eyeshadow', lipgloss: 'lipgloss', highlighter: 'highlighter',
  bronzer: 'bronzer', primer: 'primer',
  serum: 'serum', serums: 'serum', moisturizer: 'moisturizer', moisturiser: 'moisturizer',
  cleanser: 'cleanser', sunscreen: 'sunscreen', toner: 'toner', essence: 'essence',
  shampoo: 'shampoo', conditioner: 'conditioner',
  phone: 'phone', phones: 'phone', smartphone: 'phone', smartphones: 'phone', mobile: 'phone', mobiles: 'phone',
  iphone: 'phone', iphones: 'phone',
  laptop: 'laptop', laptops: 'laptop', notebook: 'laptop', notebooks: 'laptop',
  tablet: 'tablet', tablets: 'tablet', ipad: 'tablet', ipads: 'tablet',
  tv: 'tv', tvs: 'tv', television: 'tv', televisions: 'tv',
  headphone: 'headphones', headphones: 'headphones', earbud: 'earbuds', earbuds: 'earbuds',
  earphone: 'earbuds', earphones: 'earbuds', headset: 'headset', headsets: 'headset',
  speaker: 'speaker', speakers: 'speaker', soundbar: 'soundbar', soundbars: 'soundbar',
  camera: 'camera', cameras: 'camera', console: 'console', consoles: 'console',
  chair: 'chair', chairs: 'chair', table: 'table', tables: 'table', sofa: 'sofa', sofas: 'sofa',
  bed: 'bed', beds: 'bed', mattress: 'mattress', mattresses: 'mattress', desk: 'desk', desks: 'desk',
  shelf: 'shelf', shelves: 'shelf',
  refrigerator: 'fridge', refrigerators: 'fridge', fridge: 'fridge', fridges: 'fridge',
  freezer: 'freezer', freezers: 'freezer', washer: 'washer', washers: 'washer', dryer: 'dryer', dryers: 'dryer',
  microwave: 'microwave', microwaves: 'microwave', oven: 'oven', ovens: 'oven', dishwasher: 'dishwasher',
  dishwashers: 'dishwasher', vacuum: 'vacuum', vacuums: 'vacuum', blender: 'blender', blenders: 'blender',
  kettle: 'kettle', kettles: 'kettle', toaster: 'toaster', toasters: 'toaster',
  toy: 'toy', toys: 'toy', book: 'book', books: 'book',
  milk: 'milk', water: 'water', rice: 'rice', oil: 'oil', coffee: 'coffee', tea: 'tea', sugar: 'sugar',
  flour: 'flour', bread: 'bread', eggs: 'eggs', egg: 'eggs', chicken: 'chicken', cheese: 'cheese',
  yogurt: 'yogurt', yoghurt: 'yogurt', juice: 'juice', soda: 'soda', cola: 'cola'
};

const CANONICAL_TYPE_TOKENS = new Set(Object.values(TYPE_SYNONYMS));

const NUMBER_UNIT_PATTERN = /(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(ml|cl|l|litres?|liters?|ltr|kg|kgs|g|gm|gms|mg|oz|gb|tb|mb)\b/gi;
const DECIMAL_QUANTITY_PATTERN = /(\d+)\.(\d+)\s*(ml|cl|l|litres?|liters?|ltr|kg|kgs|g|gm|gms|mg|oz|gb|tb|mb)\b/gi;
const CONCENTRATION_PATTERNS: [RegExp, string][] = [
  [/\beau\s+de\s+toilette\b/gi, 'edt'],
  [/\beau\s+de\s+parfum\b/gi, 'edp'],
  [/\beau\s+de\s+cologne\b/gi, 'edc']
];

export function tokenizeProductTitle(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[\u2018\u2019'`]/g, '')
    // "Galaxy S24+" and "Galaxy S24 Plus" are the same qualifier.
    .replace(/\+/g, ' plus ')
    .toLowerCase()
    .split(/[^a-z0-9]+/g)
    .filter(Boolean)
    .map((token) => {
      // Ordinals describe the same generation across retailer wording:
      // "2nd generation" / "2nd Gen" / "2" should compare on the same number.
      const ordinal = token.match(/^(\d+)(?:st|nd|rd|th)$/);
      const normalized = ordinal ? ordinal[1] : token;
      return /^0+\d+$/.test(normalized) ? String(Number(normalized)) : normalized;
    });
}

/**
 * Tokens with units and multipliers normalized: `1 L` -> `1l`,
 * `3 x 500 ml` -> `3x500ml`, `Pack of 3` stays `pack`, `3`.
 * Concentration spellings are canonicalised (`Eau de Parfum` -> `edp`) so
 * EDT/EDP remain different products even when the retailer omits "eau de".
 * Decimal quantities keep a `p` for the decimal point (`1.5 ml` -> `1p5ml`)
 * so 1.5 ml and 2.5 ml cannot collapse into the same signature.
 */
export function normalizeProductTokens(value: string | undefined): string[] {
  let prepared = (value ?? '')
    // Retailer titles often carry trademark marks attached to a model word
    // ("Fade Nitro™"), which would otherwise tokenize as "nitrotm".
    .replace(/[™®©]/g, '')
    .replace(NUMBER_UNIT_PATTERN, (_match, first: string, second: string, unit: string) =>
      `${first}x${second}${UNIT_ALIASES[unit.toLowerCase()] ?? unit.toLowerCase()}`
    );
  for (const [pattern, replacement] of CONCENTRATION_PATTERNS) {
    prepared = prepared.replace(pattern, replacement);
  }
  prepared = prepared
    .replace(DECIMAL_QUANTITY_PATTERN, (_match, whole: string, fraction: string, unit: string) =>
      `${whole}p${fraction}${UNIT_ALIASES[unit.toLowerCase()] ?? unit.toLowerCase()}`
    )
    // A standalone decimal is specification copy (Bluetooth 5.3, 2.4 GHz), not
    // a model number; capacities like "1.5 L" were protected above.
    .replace(/(?<![a-z0-9])\d+\.\d+(?![a-z0-9])/gi, ' ');
  const raw = tokenizeProductTitle(prepared);
  const tokens: string[] = [];
  for (let index = 0; index < raw.length; index++) {
    const token = raw[index];
    const next = raw[index + 1];
    if (next === 'x' && raw[index + 2] && /^0*\d+(?:\.\d+)?$/.test(token)) {
      tokens.push(`${token}x${raw[index + 2]}`);
      index += 2;
      continue;
    }
    if (/^0*\d+(?:\.\d+)?$/.test(token) && next && UNIT_ALIASES[next]) {
      tokens.push(`${token}${UNIT_ALIASES[next]}`);
      index++;
      continue;
    }
    const attached = token.match(/^0*(\d+(?:\.\d+)?)([a-z]+)$/);
    if (attached && UNIT_ALIASES[attached[2]]) {
      tokens.push(`${attached[1]}${UNIT_ALIASES[attached[2]]}`);
      continue;
    }
    tokens.push(token);
  }
  return tokens;
}

export function isUnknownBrand(brand: string | undefined): boolean {
  const normalized = (brand ?? '').trim().toLowerCase();
  return !normalized || normalized === 'other brands' || normalized === 'other brand' || normalized === 'unknown' || normalized === 'n/a';
}

/** Brand identity used to require a brand match before clubbing offers. */
export function normalizeBrandKey(brand: string | undefined): string | undefined {
  if (isUnknownBrand(brand)) {
    return undefined;
  }
  const tokens = normalizeProductTokens(brand).filter((token) => !FILLER_WORDS.has(token));
  return tokens.length ? tokens.join(' ') : undefined;
}

export function brandTokens(brand: string | undefined): Set<string> {
  const key = normalizeBrandKey(brand);
  return new Set(key ? key.split(' ') : []);
}

/**
 * Distinctive tokens for cross-retailer matching. Brand, filler, colour and
 * gender words are dropped; product-type synonyms and units are canonicalized.
 * The result is de-duplicated and sorted so it can be compared directly.
 */
export function productSignatureTokens(title: string, brand?: string): string[] {
  const brandSet = brandTokens(brand);
  const result = new Set<string>();
  for (const token of normalizeProductTokens(title)) {
    if (FILLER_WORDS.has(token) || COLOR_WORDS.has(token) || brandSet.has(token)) {
      continue;
    }
    result.add(TYPE_SYNONYMS[token] ?? token);
  }
  return [...result].sort();
}

/** Canonical product-type token such as `shoes`, or `other` when absent. */
export function productTypeKey(signature: readonly string[]): string {
  return signature.find((token) => CANONICAL_TYPE_TOKENS.has(token)) ?? 'other';
}

/** Numeric model/pack tokens. Equal sets are required before grouping. */
export function productHardTokens(signature: readonly string[]): string[] {
  return [...new Set(signature.filter((token) => /\d/.test(token)))].sort();
}

const VARIANT_UNIT_TOKEN = /(?:\d(?:ml|cl|l|kg|g|mg|gb|tb|mb|oz|cm|mm|inch|ft|w|kw|mah|wh|hz|ghz|pcs|pack)$)|(?:\d+x\d+(?:ml|l|kg|g|gb|tb|mb))$/;

/** Capacity/pack tokens such as 128gb or 3x500ml must match exactly. */
export function productVariantHardTokens(signature: readonly string[]): string[] {
  return productHardTokens(signature).filter((token) => VARIANT_UNIT_TOKEN.test(token));
}

/**
 * Model numbers and model-like codes (16, 1000xm5, h2). Retailers often add
 * extra specification numbers to one title ("H2 chip"), so a shared model
 * token is stronger evidence than an identical whole list.
 */
export function productModelTokens(signature: readonly string[]): string[] {
  const variant = new Set(productVariantHardTokens(signature));
  return productHardTokens(signature).filter((token) => !variant.has(token));
}

/**
 * Compare capacity/pack tokens after normalising equivalent units
 * ("1l" === "1000ml", "1kg" === "1000g"). Pack multipliers stay distinct.
 */
export function variantTokensMatch(left: readonly string[], right: readonly string[]): boolean {
  const leftSet = new Set(left.map(canonicalVariantToken));
  const rightSet = new Set(right.map(canonicalVariantToken));
  return leftSet.size === rightSet.size && [...leftSet].every((token) => rightSet.has(token));
}

function canonicalVariantToken(token: string): string {
  const match = token.match(/^(?:(\d+)x)?(\d+(?:p\d+)?)(ml|l|g|kg)$/);
  if (!match) {
    return token;
  }
  const multiplier = match[1] ?? '1';
  const amount = Number(match[2].replace('p', '.'));
  if (!Number.isFinite(amount)) {
    return token;
  }
  if (match[3] === 'l') {
    return `${multiplier}x${formatQuantity(amount * 1000)}ml`;
  }
  if (match[3] === 'kg') {
    return `${multiplier}x${formatQuantity(amount * 1000)}g`;
  }
  return `${multiplier}x${formatQuantity(amount)}${match[3]}`;
}

function formatQuantity(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3)));
}

/** Tokens useful for matching a listing against the shopper's tracked products. */
export function relevanceKeywords(title: string, brand?: string): string[] {
  const brandSet = brandTokens(brand);
  const result: string[] = [];
  for (const token of normalizeProductTokens(title)) {
    if (FILLER_WORDS.has(token) || COLOR_WORDS.has(token) || brandSet.has(token) || result.includes(token)) {
      continue;
    }
    result.push(TYPE_SYNONYMS[token] ?? token);
  }
  return result;
}
