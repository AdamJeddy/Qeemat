import { DiscoveryCollection, DISCOVERY_SOURCE_PRODUCT_LIMIT, discoverySourceUrl, parseDecathlonListing } from './discovery';
import { DiscoveryProduct } from './types';
import { carrefourAvailability, carrefourOfferUrl, carrefourPrice, readCarrefourRecords } from './carrefour';

type RecordValue = Record<string, unknown>;

/** Parse only retailer-owned listing data; never evaluate scripts from a store. */
export function parseDiscoveryListing(body: string, source: DiscoveryCollection, observedAt: string): DiscoveryProduct[] {
  if (source.siteKey === 'carrefour_uae') {
    const products: DiscoveryProduct[] = [];
    for (const record of readCarrefourRecords(body)) {
      const item = asRecord(record.additionalAttributes);
      if (typeof item.productName !== 'string' || typeof item.productId !== 'string' || typeof item.productUrl !== 'string' || item.currency !== 'AED') { continue; }
      const base = item.productUrl.startsWith('/mafuae/en/') ? `https://www.carrefouruae.com${item.productUrl}` : item.productUrl;
      const url = carrefourOfferUrl(base, item);
      const price = Number(item.sellingPrice);
      if (!url || url.match(/\/p\/(\d+)/)?.[1] !== item.productId || !Number.isFinite(price) || price <= 0) { continue; }
      const stock = asRecord(item.stock);
      const normalizedPrice = carrefourPrice(item, Math.round(price * 100));
      if (normalizedPrice.priceMinor === undefined) { continue; }
      const rawBrand = asRecord(record.analytics).brandName;
      const brand = typeof rawBrand === 'string' && !rawBrand.startsWith('$') ? rawBrand.replace(/^(?:nonfood|food)_/i, '').replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) : 'Other brands';
      products.push({ id: `carrefour_uae:${item.productId}:${item.shopId}:${item.offerId}:${item.intent}`, siteKey: 'carrefour_uae', category: source.category,
        title: item.productName.trim(), brand, url, ...normalizedPrice, currency: 'AED',
        imageUrl: typeof item.imageUrl === 'string' ? item.imageUrl : undefined,
        availability: carrefourAvailability(stock.stockLevelStatus, stock.value), observedAt });
    }
    return unique(products);
  }
  const found: DiscoveryProduct[] = [];
  const origin = discoverySourceUrl(source).match(/^https:\/\/[^/]+/)![0];
  function add(value: { id?: unknown; title?: unknown; url?: unknown; image?: unknown; price?: unknown; brand?: unknown; available?: unknown; currency?: unknown; range?: boolean }) {
    const observedUrl = absoluteUrl(value.url, origin);
    const url = source.siteKey === 'noon' || source.siteKey === 'brands_for_less' ? observedUrl?.split('?')[0] : observedUrl;
    const price = typeof value.price === 'number' ? value.price : Number(String(value.price ?? '').replace(/,/g, ''));
    if (!url || !url.startsWith(`${origin}/`) || typeof value.title !== 'string' || !value.title.trim() || !Number.isFinite(price) || price <= 0) {
      return;
    }
    found.push({
      id: `${source.siteKey}:${value.id || url.split('?')[0]}`,
      siteKey: source.siteKey, category: source.category,
      title: decodeHtml(value.title).trim(), url,
      brand: typeof value.brand === 'string' && value.brand.trim() ? decodeHtml(value.brand).trim() : defaultBrand(source),
      imageUrl: absoluteUrl(value.image, origin), priceMinor: Math.round(price * 100),
      currency: typeof value.currency === 'string' ? value.currency : 'AED',
      availability: value.available === false ? 'out_of_stock' : value.available === true ? 'in_stock' : 'unknown',
      hasPriceRange: value.range, observedAt
    });
  }

  if (source.provider !== 'html') {
    const payload = JSON.parse(body);
    if (source.provider === 'woocommerce' && Array.isArray(payload)) {
      for (const item of payload) {
        if (!item || typeof item !== 'object') { continue; }
        add({ id: item.id, title: item.name, url: item.permalink, image: item.images?.[0]?.src,
          price: Number(item.prices?.price) / 10 ** Number(item.prices?.currency_minor_unit ?? 2),
          currency: item.prices?.currency_code, available: item.is_in_stock,
          brand: item.brands?.[0]?.name });
      }
    } else if (payload && Array.isArray(payload.products)) {
      return payload.products.slice(0, DISCOVERY_SOURCE_PRODUCT_LIMIT).map((item: unknown) => parseDecathlonListing(item, source.category, observedAt, source.siteKey))
        .filter((item: DiscoveryProduct | undefined): item is DiscoveryProduct => Boolean(item));
    }
    return unique(found);
  }

  if (source.siteKey === 'hm_uae') {
    const listing = readDivContentsByClass(body, 'algolia-product-listing');
    if (listing === undefined) { return []; }
    const cards = [...listing.matchAll(/<div\b[^>]*class=["'][^"']*\bproduct-item\b[^"']*\bcard\b[^"']*["'][^>]*>/gi)];
    for (let i = 0; i < cards.length; i++) {
      const tag = cards[i][0];
      const tile = readNestedDivContents(listing, cards[i].index! + tag.length);
      const link = tile.match(/<a\b[^>]*class=["'][^"']*\bproduct-item-title\b[^"']*["'][^>]*>/i)?.[0];
      const image = tile.match(/<img\b[^>]*>/i)?.[0];
      const price = tile.match(/<p\b[^>]*class=["'][^"']*\bitem-price-discounted\b[^"']*["'][^>]*>([\s\S]*?)<\/p>/i)?.[1] ??
        tile.match(/<p\b[^>]*class=["'][^"']*\bitem-price\b[^"']*["'][^>]*>([\s\S]*?)<\/p>/i)?.[1];
      const brand = tile.match(/<p\b[^>]*class=["'][^"']*\bproduct-item-collection\b[^"']*["'][^>]*>([\s\S]*?)<\/p>/i)?.[1];
      if (link && price) add({ id: attribute(tag, 'data-id'), title: attribute(link, 'title'), url: attribute(link, 'href'),
        image: image && (attribute(image, 'src') ?? attribute(image, 'data-src')), brand: brand && textContent(brand), price: textContent(price).replace(/[^\d.,]/g, '') });
    }
    return unique(found);
  }

  if (source.siteKey === 'zara_uae') {
    // Zara renders the image and product header in separate parts of the grid.
    const imagesById = new Map<string, string>();
    const payload = body.match(/window\.zara\.viewPayload\s*=\s*(\{[\s\S]*?\})\s*;\s*<\/script>/i)?.[1];
    if (payload) {
      try {
        visit(JSON.parse(payload), (item) => {
          const colors = asRecord(item.detail).colors;
          if (!Array.isArray(colors)) { return; }
          for (const value of colors) {
            const color = asRecord(value);
            if (!Array.isArray(color.xmedia)) { continue; }
            const image = color.xmedia.map(asRecord).find((media) => media.type === 'image' && typeof asRecord(media.extraInfo).deliveryUrl === 'string');
            const url = asRecord(image?.extraInfo).deliveryUrl;
            if (color.productId && typeof url === 'string' && /^https:\/\/static\.zara\.net\//i.test(url)) { imagesById.set(String(color.productId), `${url}${url.includes('?') ? '&' : '?'}w=352`); }
          }
        });
      } catch { /* Fall back to images present in the rendered grid. */ }
    }
    const imagesByUrl = new Map<string, string>();
    for (const match of body.matchAll(/<li\b[^>]*data-productid=["']([^"']+)["'][^>]*>\s*(<article\b[\s\S]*?<\/article>)/gi)) {
      const link = match[2].match(/<a\b[^>]*class=["'][^"']*\bproduct-grid-product__link\b[^"']*["'][^>]*>/i)?.[0];
      const img = match[2].match(/<img\b[^>]*>/i)?.[0];
      const url = link && absoluteUrl(attribute(link, 'href'), origin);
      const rendered = img && (attribute(img, 'src') ?? attribute(img, 'data-src'));
      const image = imagesById.get(match[1]) ?? (rendered && !/transparent-background/i.test(rendered) ? rendered : undefined);
      if (url && image && !imagesByUrl.has(url)) { imagesByUrl.set(url, image); }
    }
    const articles = [...body.matchAll(/<article\b[^>]*class=["'][^"']*\bproduct-grid-product__container\b[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi)].map((match) => match[1]);
    const tiles = articles.some((article) => article.includes('product-grid-product-info__product-header')) ? articles : body.split(/<div class=["']product-grid-product-info__product-header["']>/i).slice(1);
    for (const tile of tiles) {
      const link = tile.match(/<a\b[^>]*class=["'][^"']*product-grid-product-info__name[^"']*["'][^>]*>/i)?.[0];
      const title = tile.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i)?.[1];
      const amount = tile.match(/class=["'][^"']*\bprice-current\b[^"']*["'][\s\S]*?<data\b[^>]*data-currency=["']AED["'][^>]*value=["']([^"']+)["']/i)?.[1];
      const image = tile.match(/<img\b[^>]*>/i)?.[0];
      const url = link && attribute(link, 'href');
      if (link && title && amount) add({ title: textContent(title), url, price: amount,
        image: (url && imagesByUrl.get(absoluteUrl(url, origin) ?? '')) ?? (image && (attribute(image, 'src') ?? attribute(image, 'data-src'))), brand: 'Zara', currency: 'AED' });
    }
    return unique(found);
  }

  if (source.siteKey === 'sharaf_dg') {
    // The rendered page can include a script/template hit shell before the
    // real results grid, both with id="hits"; only the live grid should count.
    const rendered = body
      .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
      .replace(/<template\b[\s\S]*?<\/template\s*>/gi, '');
    const grid = readDivContents(rendered, 'hits');
    if (grid === undefined && /\/c\//.test(discoverySourceUrl(source))) { return []; }
    if (grid !== undefined) {
      for (const match of grid.matchAll(/<a\b((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)<\/a>/gi)) {
        const tag = `<a ${match[1]}>`;
        if (!/\bproduct-link\b/.test(attribute(tag, 'class') ?? '') || !attribute(tag, 'data-objectid')) { continue; }
        const tile = match[2];
        const title = tile.match(/<h4\b[^>]*class="[^"]*\bname\b[^"]*"[^>]*>([\s\S]*?)<\/h4>/)?.[1];
        const price = tile.match(/<div\b[^>]*class="price"[^>]*>([\s\S]*?)<\/div>/)?.[1];
        const image = tile.match(/<img\b[^>]*>/)?.[0] ?? '';
        add({ id: attribute(tag, 'data-sku-promo') ?? attribute(tag, 'data-objectid'), title: title ? textContent(title) : attribute(tag, 'title'), url: attribute(tag, 'href'),
          brand: attribute(tag, 'data-brand'), price: price ? textContent(price).replace(/[^\d.]/g, '') : undefined,
          image: attribute(image, 'src') ?? attribute(image, 'data-src') });
      }
      // An empty grid is still loading or unavailable. Recommendations outside
      // it must not be substituted for the selected department's inventory.
      return unique(found);
    }
  }

  if (source.siteKey === 'brands_for_less') {
    for (const match of body.matchAll(/<a\b((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)<\/a>/gi)) {
      const tag = `<a ${match[1]}>`;
      if (!/\bhover_view_content\b/.test(attribute(tag, 'class') ?? '')) { continue; }
      const tile = match[2];
      const url = attribute(tag, 'href');
      const title = tile.match(/<h1\b[^>]*class="[^"]*\bproduct_title\b[^"]*"[^>]*>([\s\S]*?)<\/h1>/)?.[1];
      const brand = tile.match(/<h5\b[^>]*class="[^"]*\bpdp_brand\b[^"]*"[^>]*>([\s\S]*?)<\/h5>/)?.[1];
      const price = tile.match(/<span\b[^>]*class="price"[^>]*>([\s\S]*?)<\/span>/)?.[1];
      const image = tile.match(/<img\b[^>]*>/)?.[0] ?? '';
      add({ id: url?.match(/\/(\d+)\/p\//)?.[1], title: title ? textContent(title) : attribute(image, 'alt'), brand: brand ? textContent(brand) : undefined, url,
        price: price ? textContent(price).replace(/[^\d.]/g, '') : undefined, image: attribute(image, 'src') });
    }
    if (found.length) { return unique(found); }
  }

  // JSON-LD is used by Ounass, Sharaf DG, and some Namshi listing tiles.
  for (const script of body.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      visit(JSON.parse(script[1]), (item) => {
        if (item['@type'] !== 'Product') { return; }
        const offers = asRecord(Array.isArray(item.offers) ? item.offers[0] : item.offers);
        const brand = asRecord(item.brand);
        const relativeUrl = typeof item.url === 'string' ? item.url : '';
        const anchorIndex = source.siteKey === 'ounass' ? body.indexOf(`href="${relativeUrl}"`) : -1;
        const tileBrand = anchorIndex >= 0 ? body.slice(anchorIndex, anchorIndex + 12000).split('</a>')[0].match(/class="StyleColorListItem-designer"[^>]*>([^<]+)/)?.[1]?.trim() : undefined;
        add({ title: item.name, url: item.url ?? offers.url, image: imageValue(item.image),
          brand: brand.name ?? item.brand ?? tileBrand, price: offers.price ?? offers.lowPrice,
          currency: offers.priceCurrency, range: offers.lowPrice !== undefined && offers.lowPrice !== offers.highPrice,
          available: typeof offers.availability === 'string' ? !offers.availability.endsWith('OutOfStock') : undefined });
      });
    } catch { /* A malformed optional block must not hide other tiles. */ }
  }

  if (source.siteKey === 'level_shoes' || source.siteKey === 'brands_for_less' || source.siteKey === 'centrepoint_uae') {
    for (const script of body.matchAll(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        visit(JSON.parse(script[1]), (item) => {
          if (typeof item.rawSalePrice === 'number' && item.action) {
            add({ id: item.id, title: item.name, url: asRecord(item.action).url, image: asRecord(item.image).url,
              price: item.rawSalePrice, brand: item.brandName, available: item.isInStock });
          }
          if (source.siteKey === 'brands_for_less' && (item.productUrl || item.url) && (item.name || item.title) && (item.price || item.priceInAED)) {
            add({ id: item.id ?? item.sku, title: item.name ?? item.title, url: item.productUrl ?? item.url,
              image: imageValue(item.image ?? (Array.isArray(item.images) ? item.images[0] : undefined)),
              price: item.priceInAED ?? item.price, brand: item.brandName ?? asRecord(item.brand).name ?? item.brand,
              available: item.inStock ?? item.available });
          }
        });
      } catch { /* Fallback below can still use rendered tiles. */ }
    }
  }

  if (['nike_uae', 'sun_sand_sports', 'adidas', 'faces_uae', 'the_deal'].includes(source.siteKey)) {
    const blocks = body.split(/(?=<div\b[^>]*class=["'][^"']*\bproduct\b[^"']*["'][^>]*data-pid=)/i);
    for (const block of blocks) {
      if (!/data-pid=/.test(block.slice(0, 300))) { continue; }
      const tile = block.slice(0, 35000);
      const tracking = tile.match(/data-(?:gtm-enhanced-?ecommerce-impression|tracking-product-tile)=("|')([\s\S]*?)\1/i);
      let data: RecordValue = {};
      try { const parsed = JSON.parse(decodeHtml(tracking?.[2] ?? '{}')); data = Array.isArray(parsed) ? parsed[0] : parsed; } catch { /* Ignore incomplete tracking data. */ }
      if (!data.item_name && !data.product_name) { continue; }
      const image = tile.match(/<img\b[^>]*>/i)?.[0] ?? tile.match(/<source\b[^>]*>/i)?.[0] ?? '';
      const link = tile.match(/<a\b[^>]*href=["']([^"']*\.html(?:\?[^"']*)?)["']/i)?.[1];
      const current = tile.match(/<(?:span|meta)[^>]*\bcontent=["']([\d.]+)["'][^>]*>/i)?.[1];
      add({ id: tile.match(/data-pid=["']([^"']+)/)?.[1], title: data.item_name ?? data.product_name,
        url: link, image: attribute(image, 'data-src') ?? attribute(image, 'src') ?? attribute(image, 'data-srcset')?.split(/[ ,]/)[0] ?? attribute(image, 'srcset')?.split(/[ ,]/)[0],
        price: current ?? data.product_price ?? data.price,
        brand: source.siteKey === 'adidas' ? 'Adidas' : data.item_brand, available: data.item_in_stock });
    }
  }

  if (source.siteKey === 'puma_uae') {
    for (const tile of body.split(/(?=<a\b[^>]*data-testid="sf-product-tile-)/)) {
      if (!tile.startsWith('<a')) { continue; }
      const fragment = tile.split('</a>')[0];
      const image = fragment.match(/<img\b[^>]*>/)?.[0] ?? '';
      const plain = textContent(fragment);
      add({ id: fragment.match(/sf-product-tile-([^"']+)/)?.[1], title: attribute(image, 'alt'), url: attribute(fragment.split('>')[0], 'href'),
        image: attribute(image, 'src'), price: fragment.match(/aria-label="current price (?:Dh|AED)\s*([\d,.]+)/)?.[1] ?? plain.match(/(?:AED|د\.إ)\s*([\d,.]+)/)?.[1] ?? plain.match(/([\d,.]+)\s*AED/)?.[1], brand: 'Puma' });
    }
  }

  if (source.siteKey === 'amazon_ae') {
    for (const tile of body.split(/(?=<div\b[^>]*data-asin=["'][A-Z0-9]{10}["'])/)) {
      const asin = tile.slice(0, 400).match(/data-asin=["']([A-Z0-9]{10})["']/)?.[1];
      if (!asin) { continue; }
      const image = tile.match(/<img\b[^>]*class=["'][^"']*s-image[^"']*["'][^>]*>/)?.[0] ?? tile.match(/<img\b[^>]*>/)?.[0] ?? '';
      // Amazon search cards put the brand in the first <h2> and the product
      // title in the second (which usually also carries aria-label). Reading
      // only the first heading turned every Amazon result into a brand-only
      // "PUMA" / "Apple" row that could never match a tracked product.
      const headings = [...tile.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)]
        .map((match) => ({ text: textContent(match[1]), label: attribute(match[0], 'aria-label') }))
        .filter((heading) => Boolean(heading.text || heading.label));
      const title = headings.length >= 2
        ? headings[headings.length - 1].text || headings[headings.length - 1].label
        : headings[0]?.label || headings[0]?.text || attribute(image, 'alt');
      const brand = headings.length >= 2 ? headings[0].text || headings[0].label : undefined;
      const priceBlock = tile.match(/<span class="a-price"[\s\S]*?<span class="a-offscreen">([^<]+)/)?.[1];
      add({ id: asin, title, brand, url: `${origin}/dp/${asin}`,
        image: attribute(image, 'src'), price: priceBlock?.replace(/[^\d.]/g, '') });
    }
    for (const match of body.matchAll(/<li\b[^>]*class="[^"]*a-carousel-card[^"]*"[^>]*>([\s\S]*?)<\/li>/g)) {
      const tile = match[1];
      if (!tile.includes('data-csa-c-item-type="asin"')) { continue; }
      const asin = tile.match(/href="[^"]*\/dp\/([A-Z0-9]{10})(?:[/?"])/)?.[1];
      const image = tile.match(/<img\b[^>]*>/)?.[0] ?? '';
      const price = tile.match(/<span class="a-price dcl-product-price-new"[\s\S]*?<span class="a-offscreen">([^<]+)/)?.[1] ?? tile.match(/<span class="a-price"[\s\S]*?<span class="a-offscreen">([^<]+)/)?.[1];
      const label = tile.match(/<span\b[^>]*class="[^"]*dcl-product-label[^"]*"[^>]*>([\s\S]*?)<\/span>\s*<\/span>/)?.[1];
      if (asin) { add({ id: asin, title: attribute(image, 'alt') || (label ? textContent(label) : undefined), url: `${origin}/dp/${asin}`, image: attribute(image, 'src'), price: price?.replace(/[^\d.]/g, '') }); }
    }
  }

  if (source.siteKey === 'namshi' || source.siteKey === 'sephora_uae') {
    const decoded = decodeFlight(body);
    const pattern = source.siteKey === 'namshi' ? /\{"parentSku":/g : /\{"id":"P\d+","name":/g;
    for (const match of decoded.matchAll(pattern)) {
      const item = readJsonObject(decoded, match.index!);
      if (!item) { continue; }
      if (source.siteKey === 'namshi') {
        add({ id: item.parentSku, title: item.title, url: `/uae-en${item.uri}`, brand: item.brand,
          price: item.salePrice ?? item.normalPrice, image: Array.isArray(item.imageKeys) ? `https://f.nooncdn.com/p/${item.imageKeys[0]}` : undefined });
      } else {
        const variants = Array.isArray(item.c_variantsInfo) ? item.c_variantsInfo.map(asRecord) : [];
        const variant = variants.find((entry) => typeof entry.price === 'number');
        const prices = variants.map((entry) => Number(entry.c_price ?? entry.price)).filter((price) => price > 0);
        const images = Array.isArray(variant?.images) ? variant.images.map(asRecord) : [];
        add({ id: item.id, title: item.name, url: `/ae-en/p${item.c_productSlug}`, brand: asRecord(item.c_brand).name,
          price: prices.length ? Math.min(...prices) : undefined, range: new Set(prices).size > 1, image: images[0]?.disBaseLink });
      }
    }
  }

  if (source.siteKey === 'noon') {
    // Native WebView returns the rendered storefront after its inline state has
    // been consumed. Its QA attributes provide stable product boundaries.
    for (const tile of body.split(/(?=<div\b[^>]*data-qa="plp-product-box")/)) {
      if (!tile.startsWith('<div') || !tile.slice(0, 200).includes('data-qa="plp-product-box"')) { continue; }
      const link = tile.match(/<a\b[^>]*href="([^"]+)"/)?.[1];
      if (!link?.includes('/p/')) { continue; }
      const name = tile.match(/data-qa="productImagePLP_([^"]+)"/)?.[1];
      const title = tile.match(/<h2\b[^>]*title="([^"]+)"/)?.[1];
      const brand = name && title?.endsWith(name) ? title.slice(0, -name.length).trim() : undefined;
      const price = tile.match(/data-qa="plp-product-box-price"[\s\S]*?<strong[^>]*>([\d,.]+)<\/strong>/)?.[1];
      add({ id: link.match(/\/([A-Z0-9]+)\/p\//)?.[1], title: name ?? title, url: link,
        image: attribute(tile.match(/<img\b[^>]*>/)?.[0] ?? '', 'src'), price, brand });
    }
    // The storefront serializes its listing records as JS literals. Read scalar
    // fields from bounded records, without executing the remote script.
    for (const match of body.matchAll(/\{offer_code:"/g)) {
      const next = body.indexOf('{offer_code:"', match.index! + 1);
      const tile = body.slice(match.index, next < 0 ? match.index! + 15000 : next);
      const field = (key: string) => tile.match(new RegExp(`\\b${key}:"((?:\\\\.|[^"\\\\])*)"`))?.[1];
      const price = tile.match(/\bsale_price:([\d.]+)/)?.[1] ?? tile.match(/\bprice:([\d.]+)/)?.[1];
      const slug = field('pdp_url');
      add({ id: field('sku'), title: field('name'), brand: field('brand'), price,
        url: slug ? `/uae-en${slug}` : undefined, image: field('image_url'), available: /is_buyable:!0/.test(tile) });
    }
  }

  return unique(found);
}

function asRecord(value: unknown): RecordValue { return value && typeof value === 'object' ? value as RecordValue : {}; }
function readDivContentsByClass(html: string, className: string): string | undefined {
  const opening = new RegExp(`<div\\b[^>]*class=["'][^"']*\\b${className}\\b[^"']*["'][^>]*>`, 'i').exec(html);
  return opening ? readNestedDivContents(html, opening.index + opening[0].length) : undefined;
}
function readDivContents(html: string, id: string): string | undefined {
  const opening = new RegExp(`<div\\b[^>]*\\bid=["']${id}["'][^>]*>`, 'i').exec(html);
  if (!opening) { return undefined; }
  return readNestedDivContents(html, opening.index + opening[0].length);
}
function readNestedDivContents(html: string, start: number): string {
  const tags = /<\/?div\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi;
  tags.lastIndex = start;
  let depth = 1;
  let tag: RegExpExecArray | null;
  while ((tag = tags.exec(html))) {
    depth += tag[0].startsWith('</') ? -1 : 1;
    if (!depth) { return html.slice(start, tag.index); }
  }
  return '';
}
function visit(value: unknown, callback: (item: RecordValue) => void) {
  if (!value || typeof value !== 'object') { return; }
  if (Array.isArray(value)) { value.forEach((item) => visit(item, callback)); return; }
  callback(value as RecordValue);
  Object.values(value).forEach((item) => visit(item, callback));
}
function imageValue(value: unknown): unknown {
  if (Array.isArray(value)) { return imageValue(value[0]); }
  return typeof value === 'object' ? asRecord(value).url : value;
}
function defaultBrand(source: DiscoveryCollection): string {
  return ({ nike_uae: 'Nike', adidas: 'Adidas', puma_uae: 'Puma', salomon_gcc: 'Salomon' } as Record<string, string>)[source.siteKey] ?? 'Other brands';
}
function absoluteUrl(value: unknown, origin: string): string | undefined {
  if (typeof value !== 'string' || !value.trim()) { return undefined; }
  const url = decodeHtml(value.trim());
  if (url.startsWith('//')) { return `https:${url}`; }
  if (url.startsWith('/')) { return `${origin}${url}`; }
  return /^https:\/\//i.test(url) ? url : undefined;
}
function attribute(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`(?:^|\\s)${name}=("|')([\\s\\S]*?)\\1`, 'i'))?.[2];
}
export function decodeHtml(text: string): string {
  return text.replace(/&(?:quot|#34);/g, '"').replace(/&(?:apos|#39|#x27);/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&#(x[\da-f]+|\d+);/gi, (_, code: string) => {
      const value = code[0].toLowerCase() === 'x' ? parseInt(code.slice(1), 16) : Number(code);
      return value > 0 && value <= 0x10FFFF ? String.fromCodePoint(value) : '';
    })
    .replace(/&amp;/g, '&');
}
function textContent(html: string): string { return decodeHtml(html.replace(/<style\b[\s\S]*?<\/style\s*>/gi, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); }
function unique(products: DiscoveryProduct[]): DiscoveryProduct[] { return [...new Map(products.map((product) => [product.url, product])).values()].slice(0, DISCOVERY_SOURCE_PRODUCT_LIMIT); }
function decodeFlight(html: string): string {
  return [...html.matchAll(/self\.__next_f\.push\((\[[\s\S]*?\])\)\s*;?\s*<\/script>/g)].map((match) => {
    try { return JSON.parse(match[1])[1] ?? ''; } catch { return ''; }
  }).join('');
}
function readJsonObject(text: string, start: number): RecordValue | undefined {
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (let index = start; index < Math.min(text.length, start + 200000); index++) {
    const character = text[index];
    if (quoted) {
      if (escaped) { escaped = false; } else if (character === '\\') { escaped = true; } else if (character === '"') { quoted = false; }
    } else if (character === '"') { quoted = true; } else if (character === '{') { depth++; } else if (character === '}' && --depth === 0) {
      try { return JSON.parse(text.slice(start, index + 1)); } catch { return undefined; }
    }
  }
  return undefined;
}
