import { Availability, ParsedProduct, ProductVariant, VariantSelection } from './types';
import { parsePriceToMinor } from './price';
import { inferPackBasis, PriceBasis } from './priceBasis';

type RecordValue = Record<string, unknown>;

/** Read streamed JSON as data, including records split across Flight chunks. */
export function readCarrefourRecords(html: string): RecordValue[] {
  const records: RecordValue[] = [];
  const data = [...html.matchAll(/self\.__next_f\.push\((\[[\s\S]*?\])\)\s*;?\s*<\/script>/g)].map((match) => {
    try { const chunk = JSON.parse(match[1]); return typeof chunk[1] === 'string' ? chunk[1] : ''; }
    catch { return ''; }
  }).join('');
  function visit(value: unknown, depth = 0) {
    if (!value || typeof value !== 'object' || depth > 40) { return; }
    if (!Array.isArray(value)) { records.push(value as RecordValue); }
    Object.values(value).forEach((child) => visit(child, depth + 1));
  }
  for (const line of data.split('\n')) {
    try { visit(JSON.parse(line.slice(line.indexOf(':') + 1))); }
    catch { /* Flight also contains non-JSON module and text records. */ }
  }
  return records;
}

function scalar(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() && !value.startsWith('$') ? value : undefined;
}

export function carrefourPrice(record: RecordValue, priceMinor: number | undefined): { priceMinor?: number; priceBasis?: PriceBasis } {
  if (record.isSoldByWeight !== true) {
    const attributes = record.additionalAttributes as RecordValue | undefined;
    const categories = record.productCategory ?? attributes?.productCategory;
    const food = record.productType === 'FOOD' || (Array.isArray(categories) && categories.some((category) => /^f\d/i.test(String(category))));
    return { priceMinor, priceBasis: food ? inferPackBasis(String(record.productTitle ?? record.productName ?? '')) : undefined };
  }
  const threshold = record.orderThreshold as RecordValue | undefined;
  const grams = Number(record.scalableWeights);
  const kilograms = Number.isFinite(grams) && grams > 0 ? grams / 1000 : record.quantityTypeKey === 'kilo' ? Number(threshold?.min) : NaN;
  // The price is for the source's default weight. Missing weight is not a
  // license to use analytics.unitPrice, which can be the marked/original price.
  return { priceBasis: 'kg', priceMinor: priceMinor !== undefined && Number.isFinite(kilograms) && kilograms > 0 ? Math.round(priceMinor / kilograms) : undefined };
}

/** Preserve source offer identity; the SEO canonical URL drops this information. */
export function carrefourOfferUrl(base: string, record: RecordValue): string | undefined {
  const offer = scalar(record.offerId);
  const seller = scalar(record.shopId);
  const intent = scalar(record.intent);
  const path = base.split(/[?#]/)[0];
  if (!offer || !seller || !intent || !/^https:\/\/(?:www\.)?carrefouruae\.com\/mafuae\/en\/(?:[^?#]*\/)?p\/\d+$/.test(path)) { return undefined; }
  return `${path}?offer=${encodeURIComponent(offer)}&sellerId=${encodeURIComponent(seller)}&sid=${encodeURIComponent(intent)}`;
}

export function carrefourAvailability(status: unknown, quantity?: unknown): Availability {
  const key = typeof status === 'string' ? status.toLowerCase().replace(/[^a-z]/g, '') : '';
  if (quantity === 0 || ['outofstock', 'out', 'unavailable'].includes(key)) { return 'out_of_stock'; }
  if (['instock', 'lowstock', 'available', 'low', 'normal'].includes(key)) { return 'in_stock'; }
  return 'unknown';
}

type CarrefourOutOfStockJsonLd = {
  name?: string;
  image?: string;
  availability?: string;
  sku?: string;
  url?: string;
};

/** Read the explicit out-of-stock Product JSON-LD, never a generic/in-stock fallback. */
function readCarrefourOutOfStockJsonLd(html: string, productId: string): CarrefourOutOfStockJsonLd | undefined {
  const matches: CarrefourOutOfStockJsonLd[] = [];
  function visit(value: unknown, depth = 0): void {
    if (!value || typeof value !== 'object' || depth > 30) { return; }
    if (Array.isArray(value)) { value.forEach((item) => visit(item, depth + 1)); return; }
    const record = value as RecordValue;
    const rawType = record['@type'];
    const types = Array.isArray(rawType) ? rawType : [rawType];
    if (types.includes('Product')) {
      const offers = (Array.isArray(record.offers) ? record.offers : [record.offers]).map((offer) =>
        offer && typeof offer === 'object' ? offer as RecordValue : {});
      const availability = offers.map((offer) => scalar(offer.availability)).filter(Boolean).join(' ');
      const urls = offers.map((offer) => scalar(offer.url)).filter((url): url is string => Boolean(url));
      const sku = String(record.sku ?? record.productID ?? record.mpn ?? '');
      const related = sku === productId || urls.some((url) => url.split(/[?#]/)[0].endsWith(`/p/${productId}`)) ||
        (typeof record.url === 'string' && record.url.split(/[?#]/)[0].endsWith(`/p/${productId}`));
      if (related) {
        const image = typeof record.image === 'string'
          ? record.image
          : Array.isArray(record.image) ? scalar(asRecord(record.image[0]).url ?? record.image[0]) : undefined;
        matches.push({ name: scalar(record.name), image, availability, sku: sku || undefined, url: scalar(record.url) });
      }
    }
    Object.values(record).forEach((child) => visit(child, depth + 1));
  }
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { visit(JSON.parse(match[1])); } catch { /* Optional block; another may still describe the product. */ }
  }
  return matches.find((item) => /\boutofstock\b/i.test(item.availability ?? ''));
}

function asRecord(value: unknown): RecordValue {
  return value && typeof value === 'object' ? value as RecordValue : {};
}

function decodedParam(inputUrl: string, name: string): string | undefined {
  const match = new RegExp(`[?&]${name}=([^&#]*)`).exec(inputUrl);
  if (!match) { return undefined; }
  try { return decodeURIComponent(match[1]); } catch { return match[1]; }
}

/**
 * Carrefour can remove the tracked seller offer and serve the product as
 * explicitly out of stock: the Flight chunks then carry the product record
 * without stockStatus/offerId/shopId and the JSON-LD Offer says OutOfStock.
 * Report that state honestly (no price, same seller/offer identity) instead of
 * failing the check or silently switching to another seller's price.
 */
function parseCarrefourOutOfStockProduct(
  inputUrl: string,
  html: string,
  productId: string,
  records: RecordValue[],
  selectedVariant?: VariantSelection
): ParsedProduct | undefined {
  const ld = readCarrefourOutOfStockJsonLd(html, productId);
  if (!ld) { return undefined; }
  const productRecord = records.find((item) => item.productId === productId && typeof item.productTitle === 'string');
  const title = scalar(productRecord?.productTitle) ?? ld.name;
  if (!title) { return undefined; }
  const imageUrl = scalar(productRecord?.image) ?? ld.image;
  const offer = decodedParam(inputUrl, 'offer') ?? '';
  const sellerId = decodedParam(inputUrl, 'sellerId') ?? '';
  const intent = decodedParam(inputUrl, 'sid') ?? '';
  const variantId = selectedVariant?.id ?? `${productId}:${sellerId}:${offer}:${intent}`;
  const variant: ProductVariant = {
    id: variantId,
    label: selectedVariant?.label ?? 'Sold by marketplace seller',
    attributes: selectedVariant?.attributes ?? [{ name: 'Seller', value: 'Marketplace seller' }],
    url: selectedVariant?.url ?? inputUrl,
    currency: 'AED',
    availability: 'out_of_stock',
    sku: productId,
    imageUrl
  };
  return {
    siteKey: 'carrefour_uae',
    canonicalUrl: inputUrl,
    title,
    imageUrl,
    currency: 'AED',
    availability: 'out_of_stock',
    sku: productId,
    variants: [variant]
  };
}

export function parseCarrefourProduct(inputUrl: string, html: string, selectedVariant?: VariantSelection): ParsedProduct | undefined {
  const productId = inputUrl.match(/\/p\/(\d+)(?:[?#]|$)/)?.[1];
  if (!productId) { return undefined; }
  const records = readCarrefourRecords(html);
  const record = records.find((item) => item.productId === productId &&
    typeof item.productTitle === 'string' && typeof item.stockStatus === 'string');
  if (!record) {
    return parseCarrefourOutOfStockProduct(inputUrl, html, productId, records, selectedVariant);
  }
  const canonicalUrl = carrefourOfferUrl(inputUrl, record);
  const title = scalar(record.productTitle);
  const seller = scalar(record.shopName);
  if (!canonicalUrl || !title || !seller || record.currencyISO !== 'AED') { return undefined; }
  for (const [parameter, field] of [['offer', 'offerId'], ['sellerId', 'shopId'], ['sid', 'intent']]) {
    const requested = inputUrl.match(new RegExp(`[?&]${parameter}=([^&#]*)`))?.[1];
    // A disappeared offer must never silently become a different seller's price.
    if (requested !== undefined && requested !== encodeURIComponent(String(record[field]))) { return undefined; }
  }
  const availability = carrefourAvailability(record.stockStatus, record.availableQuantity);
  const { priceMinor, priceBasis } = carrefourPrice(record, availability === 'out_of_stock' ? undefined : parsePriceToMinor(scalar(record.price)));
  const imageUrl = scalar(record.image);
  const additional = record.additionalAttributes && typeof record.additionalAttributes === 'object' ? record.additionalAttributes as RecordValue : undefined;
  const categoryValues = record.productCategory ?? additional?.productCategory;
  const categoryIds = Array.isArray(categoryValues) ? categoryValues.map(scalar).filter((value): value is string => Boolean(value)) : [];
  const productType = scalar(record.productType);
  const sourceMetadata = categoryIds.length || productType ? { ...(categoryIds.length ? { categoryIds } : {}), ...(productType ? { productType } : {}) } : undefined;
  const variant: ProductVariant = {
    id: `${productId}:${record.shopId}:${record.offerId}:${record.intent}`,
    label: `Sold by ${seller}`, attributes: [{ name: 'Seller', value: seller }], url: canonicalUrl,
    priceMinor, priceBasis, currency: 'AED', availability, sku: productId, imageUrl
  };
  return { siteKey: 'carrefour_uae', canonicalUrl, title, imageUrl, priceMinor, priceBasis, currency: 'AED', availability, ...(sourceMetadata ? { sourceMetadata } : {}),
    rawPriceText: priceMinor === undefined ? undefined : `${priceMinor / 100}${priceBasis === 'kg' ? ' /kg' : ''}`, sku: productId, variants: [variant] };
}
