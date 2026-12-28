import { replaceWatchedListQueryParams, stripWatchedListQueryParams } from '../watchedListPagination';
import { watchedListFirstPageUrl, watchedListPaginationActive } from '../watchedListScan';

it('appends page parameters while keeping existing filters and their encoding', () => {
  expect(replaceWatchedListQueryParams(
    'https://www.noon.com/uae-en/search/?q=shoes&f=brand',
    [['page', 2]]
  )).toBe('https://www.noon.com/uae-en/search/?q=shoes&f=brand&page=2');
  expect(replaceWatchedListQueryParams(
    'https://www.centrepointstores.com/ae/en/c/men?q=%3Aindex%3Arecent-products&price=,200&range=2,629',
    [['p', 3]]
  )).toBe('https://www.centrepointstores.com/ae/en/c/men?q=%3Aindex%3Arecent-products&price=,200&range=2,629&p=3');
});

it('replaces any existing pagination/page-size parameters instead of duplicating them', () => {
  expect(replaceWatchedListQueryParams(
    'https://www.nike.ae/en/mens/shoes?start=24&sz=12&colour=black',
    [['start', 0], ['sz', 48]]
  )).toBe('https://www.nike.ae/en/mens/shoes?colour=black&start=0&sz=48');
  expect(replaceWatchedListQueryParams(
    'https://www.brandsforless.com/en-ae/new-arrivals/?max=300&page=2&min=125',
    [['page', 3]]
  )).toBe('https://www.brandsforless.com/en-ae/new-arrivals/?max=300&min=125&page=3');
});

it('handles a URL with no query, a bare question mark and a hash fragment', () => {
  expect(replaceWatchedListQueryParams('https://www.thedealoutlet.com/ae-en/women/clothing', [['start', 0], ['sz', 24]]))
    .toBe('https://www.thedealoutlet.com/ae-en/women/clothing?start=0&sz=24');
  expect(replaceWatchedListQueryParams('https://www.adidas.ae/en/men-shoes?', [['page', 2]]))
    .toBe('https://www.adidas.ae/en/men-shoes?page=2');
  expect(replaceWatchedListQueryParams('https://example.com/list?page=1#top', [['page', 2]]))
    .toBe('https://example.com/list?page=2#top');
});

it('removes only pagination keys for page 1 while preserving filters, encoding and hashes', () => {
  expect(stripWatchedListQueryParams(
    'https://www.noon.com/uae-en/search/?q=shoes&page=3&f=brand',
    ['page']
  )).toBe('https://www.noon.com/uae-en/search/?q=shoes&f=brand');
  expect(stripWatchedListQueryParams(
    'https://www.centrepointstores.com/ae/en/c/men?q=%3Aindex%3Arecent-products&p=4&price=,200',
    ['p', 'page']
  )).toBe('https://www.centrepointstores.com/ae/en/c/men?q=%3Aindex%3Arecent-products&price=,200');
  expect(stripWatchedListQueryParams('https://www.noon.com/uae-en/search/?q=shoes#top', ['page'])).toBe('https://www.noon.com/uae-en/search/?q=shoes#top');
  expect(stripWatchedListQueryParams('https://www.noon.com/uae-en/search/?page=2', ['page'])).toBe('https://www.noon.com/uae-en/search/');
  expect(stripWatchedListQueryParams('https://www.noon.com/uae-en/search/', ['page'])).toBe('https://www.noon.com/uae-en/search/');
});

it('detects whether a URL scans deeper using the same search and supports gates as the checker', () => {
  expect(watchedListPaginationActive('https://www.noon.com/uae-en/search/?q=shoes', 'noon')).toBe(true);
  expect(watchedListPaginationActive('https://www.brandsforless.com/en-ae/search/?q=shoes', 'brands_for_less')).toBe(true);
  expect(watchedListPaginationActive('https://www.centrepointstores.com/ae/en/search?q=shoes', 'centrepoint_uae')).toBe(true);
  expect(watchedListPaginationActive('https://www.nike.ae/en/mens/shoes', 'nike_uae')).toBe(true);
  expect(watchedListPaginationActive('https://www.nike.ae/en/search?q=shoes', 'nike_uae')).toBe(false);
  expect(watchedListPaginationActive('https://www.carrefouruae.com/mafuae/en/search?keyword=shoes', 'carrefour_uae')).toBe(false);
  expect(watchedListPaginationActive('https://www.zara.com/ae/en/search?searchTerm=shoes', 'zara_uae')).toBe(false);
  expect(watchedListPaginationActive('https://www.ay-accessories.com/?s=helmet&post_type=product', 'ay_accessories')).toBe(true);
  expect(watchedListPaginationActive('https://ay-accessories.com/product-category/on-road/helmet/', 'ay_accessories')).toBe(true);
  expect(watchedListPaginationActive('https://www.amazon.ae/s?k=shoes', 'amazon_ae')).toBe(true);
  expect(watchedListPaginationActive('https://www.amazon.ae/deals', 'amazon_ae')).toBe(false);
  expect(watchedListPaginationActive('https://ae.hm.com/en/shop-women/shop-product/dresses', 'hm_uae')).toBe(false);
  expect(watchedListPaginationActive('https://www.sephora.me/ae-en/shop/makeup/C302', 'sephora_uae')).toBe(false);
});

it('canonicalizes the first page for active and inactive links, stripping pasted page params in both cases', () => {
  expect(watchedListFirstPageUrl('https://www.nike.ae/en/search?q=shoes&start=24&sz=48', 'nike_uae')).toBe('https://www.nike.ae/en/search?q=shoes');
  expect(watchedListFirstPageUrl('https://www.carrefouruae.com/mafuae/en/search?keyword=shoes&currentPage=2', 'carrefour_uae')).toBe('https://www.carrefouruae.com/mafuae/en/search?keyword=shoes');
  expect(watchedListFirstPageUrl('https://ae.hm.com/en/shop-women/shop-product/dresses?page=2', 'hm_uae')).toBe('https://ae.hm.com/en/shop-women/shop-product/dresses');
  expect(watchedListFirstPageUrl('https://www.sephora.me/ae-en/shop/makeup/C302?page=2', 'sephora_uae')).toBe('https://www.sephora.me/ae-en/shop/makeup/C302');
  expect(watchedListFirstPageUrl('https://www.amazon.ae/deals?page=2', 'amazon_ae')).toBe('https://www.amazon.ae/deals');
  expect(watchedListFirstPageUrl('https://www.noon.com/uae-en/search/?q=shoes&page=2', 'noon')).toBe('https://www.noon.com/uae-en/search/?q=shoes');
  expect(watchedListFirstPageUrl('https://www.nike.ae/en/mens/shoes?start=24&sz=12&colour=black', 'nike_uae')).toBe('https://www.nike.ae/en/mens/shoes?colour=black&start=0&sz=48');
  expect(watchedListFirstPageUrl('https://www.thedealoutlet.com/ae-en/women/clothing?start=48', 'the_deal')).toBe('https://www.thedealoutlet.com/ae-en/women/clothing?start=0&sz=24');
});
