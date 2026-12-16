import { ParsedProduct, ProductVariant } from './types';

type BflSizeEntry = { size: string; unavailable: boolean };

function cleanSizeText(value: string | undefined): string {
  return (value ?? '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

function isUnavailableSizeClass(className: string): boolean {
  return /disabled|unavailable|not_available|not[-_]clickable|out[-_ ]?of[-_ ]?stock/i.test(className);
}

/**
 * BFL renders sizes differently for desktop and mobile. Desktop has a compact
 * `ul.size_list` of `li.size_item` entries; mobile has `.mobile_size_list ul`
 * entries plus a hidden desktop-style `ul.size_list` whose items carry
 * `span.size_label`. Each sizing-system tab can repeat the same list, so
 * entries are deduplicated by label.
 */
function collectBflSizeEntries(html: string): { entries: BflSizeEntry[]; hasSizeMarkup: boolean } {
  const entries: BflSizeEntry[] = [];
  const seen = new Set<string>();
  const add = (rawSize: string | undefined, className: string) => {
    const size = cleanSizeText(rawSize);
    if (!size || seen.has(size)) {
      return;
    }
    seen.add(size);
    entries.push({ size, unavailable: isUnavailableSizeClass(className) });
  };

  const hasSizeList = /<ul\b[^>]*class=["'][^"']*\bsize_list\b[^"']*["']/i.test(html);
  const hasMobileSizeList = /<div\b[^>]*class=["'][^"']*\bmobile_size_list\b[^"']*["']/i.test(html);
  const hasSizeItems = /<li\b[^>]*class=["'][^"']*\bsize_item\b/i.test(html);

  // Compact list items: desktop `ul.size_list > li.size_item` and mobile
  // `.mobile_size_list ul > li.size_item` (including `small_stock` and
  // `size_not_available`).
  for (const match of html.matchAll(/<li\b[^>]*class=["']([^"']*\bsize_item\b[^"']*)["'][^>]*>([\s\S]*?)<\/li>/gi)) {
    const className = match[1];
    const body = match[2];
    const label = body.match(/class=["'][^"']*\bsize_label\b[^"']*["'][^>]*>\s*([^<]+)/i)?.[1]
      ?? body.match(/^\s*([^<]+)/)?.[1];
    add(label, className);
  }

  // Desktop modal / mobile hidden-desktop list: `<li class="..."><span
  // class="size_label">44.5</span>...`.
  for (const list of html.matchAll(/<ul\b[^>]*class=["'][^"']*\bsize_list\b[^"']*["'][^>]*>([\s\S]*?)<\/ul>/gi)) {
    for (const item of list[1].matchAll(/<li\b([^>]*)>([\s\S]*?)<\/li>/gi)) {
      if (/\bsize_item\b/.test(item[1])) {
        continue;
      }
      const label = item[2].match(/class=["'][^"']*\bsize_label\b[^"']*["'][^>]*>\s*([^<]+)/i)?.[1];
      if (label) {
        add(label, item[1].match(/class=["']([^"']*)["']/i)?.[1] ?? '');
      }
    }
  }

  return { entries, hasSizeMarkup: hasSizeList || hasMobileSizeList || hasSizeItems };
}

/** BFL exposes available sizes in its rendered product UI, without SKU IDs.
 * Pin the product ID, sizing system and literal size; never invent a size URL. */
export function withBflSizeVariants(product: ParsedProduct | undefined, html: string): ParsedProduct | undefined {
  if (!product) { return undefined; }
  const { entries, hasSizeMarkup } = collectBflSizeEntries(html);
  if (!hasSizeMarkup) { return product; }
  const productId = product.canonicalUrl.match(/\/(\d+)\/p\//)?.[1];
  if (!productId) { return undefined; }
  const system = html.match(/class=["']expiry_details_content_container["'][^>]*>\s*(EU|UK|US|INT)\s*</i)?.[1]?.toUpperCase();
  const variants: ProductVariant[] = entries.map(({ size, unavailable }) => {
    const outOfStock = unavailable || product.availability === 'out_of_stock';
    return {
      id: `${productId}:${system ?? 'size'}:${size}`,
      label: system ? `${system} ${size}` : size,
      attributes: [{ name: system ? `Size (${system})` : 'Size', value: size }],
      url: product.canonicalUrl,
      priceMinor: outOfStock ? undefined : product.priceMinor,
      currency: product.currency,
      availability: outOfStock ? 'out_of_stock' : product.availability,
      imageUrl: product.imageUrl
    };
  });
  if (!variants.length && product.availability !== 'out_of_stock') { return undefined; }
  return { ...product, sku: product.sku ?? productId, variants };
}
