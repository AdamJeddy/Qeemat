import { parseProductHtml } from '../parser';
import { detectSupportedSite } from '../sites';

function amazonHtml(canonical: string, title: string, price: string): string {
  return `
    <html>
      <head>
        <link rel="canonical" href="${canonical}" />
      </head>
      <body>
        <div id="titleSection">
          <h1 id="title"><span id="productTitle">${title}</span></h1>
        </div>
        <div id="corePriceDisplay_desktop_feature_div">
          <span class="a-price aok-align-center reinventPricePriceToPayMargin priceToPay apex-pricetopay-value">
            <span class="a-offscreen">${price}</span>
          </span>
        </div>
        <img
          id="landingImage"
          src="https://m.media-amazon.com/images/I/61NuT5tXQML._AC_SY300_SX300_QL70_ML2_.jpg"
        />
        <div id="availability">
          <span class="a-size-medium a-color-success primary-availability-message"> In Stock </span>
        </div>
      </body>
    </html>
  `;
}

describe('code-scanning regressions', () => {
  it('decodes HTML entities once so a double-encoded quote is not double-unescaped', () => {
    const html = amazonHtml(
      'https://www.amazon.ae/Example/dp/B005BFCNYU/',
      'A &amp;quot;Pro&amp;quot; Headset',
      'AED 79.99'
    );
    const parsed = parseProductHtml('amazon_ae', 'https://www.amazon.ae/Example/dp/B005BFCNYU/', html);
    expect(parsed?.title).toBe('A &quot;Pro&quot; Headset');
  });

  it('only infers an Amazon hostname currency from an exact registered host', () => {
    const canonical = 'https://www.amazon.ca/Example/dp/B005BFCNYU/';
    const spoofedCanonical = 'https://notamazon.ca/Example/dp/B005BFCNYU/';
    const canadian = parseProductHtml('amazon_ae', canonical, amazonHtml(canonical, 'Headset', '$79.99'));
    const spoofed = parseProductHtml('amazon_ae', spoofedCanonical, amazonHtml(spoofedCanonical, 'Headset', '$79.99'));
    expect(canadian?.currency).toBe('CAD');
    expect(spoofed?.currency).toBe('USD');
  });

  it('accepts the mobile en-ae Sun & Sand Sports host without a no-op normalization step', () => {
    expect(detectSupportedSite('https://m.en-ae.sssports.com/en-ae/example/NB123.html')?.key).toBe('sun_sand_sports');
  });
});
