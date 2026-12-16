import { ZARA_IMAGE_HEADERS, productImageSource } from '../imageRequests';

describe('productImageSource', () => {
  it('sends browser headers for Zara CDN images that reject OkHttp', () => {
    const uri = 'https://static.zara.net/assets/public/fa2e/87a1/6e514f7a8cd7/a24e7238c5be/07812332600-p/07812332600-p.jpg?ts=1788188625967&w=352';
    const source = productImageSource(uri, 'zara_uae');
    expect(source.uri).toBe(uri);
    expect(source.headers).toBe(ZARA_IMAGE_HEADERS);
    expect(source.headers?.['User-Agent']).toContain('Mozilla/5.0');
    expect(source.headers?.['User-Agent']).not.toContain('okhttp');
    expect(source.headers?.Referer).toBe('https://www.zara.com/');
    // The CDN host alone is enough (e.g. a stored product without a site key).
    expect(productImageSource(uri)).toEqual({ uri, headers: ZARA_IMAGE_HEADERS });
  });

  it('leaves other retailer images unchanged', () => {
    expect(productImageSource('https://f.bflcdn.com/shoe.jpg', 'brands_for_less')).toEqual({ uri: 'https://f.bflcdn.com/shoe.jpg' });
    expect(productImageSource('https://cdn.noon.com/a.jpg', 'noon')).toEqual({ uri: 'https://cdn.noon.com/a.jpg' });
    expect(productImageSource('https://images.example/a.jpg')).toEqual({ uri: 'https://images.example/a.jpg' });
  });
});
