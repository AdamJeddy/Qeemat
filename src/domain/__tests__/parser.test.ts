import { fetchAndParseProduct, fetchTheDealVariantForSaving, parseProductHtml } from '../parser';
import { parsePriceToMinor } from '../price';
import { cleanUrl, detectSharedUrl, detectSupportedSite } from '../sites';
import { SiteKey } from '../types';
import { fetchPageHtmlViaWebView } from '../webViewFetcher';

jest.mock('../webViewFetcher', () => ({
  fetchPageHtmlViaWebView: jest.fn()
}));

const noonUrl =
  'https://www.noon.com/uae-en/galaxy-s25-ultra-ai-dual-sim-titanium-grey-12gb-ram-256gb-5g-middle-east-version/N70140492V/p/';
const aymUrl = 'https://ay-accessories.com/product/nolan-n120-1-classico-nobile-n-com-modular-helmet/';
const ounassUrl = 'https://www.ounass.ae/shop-givenchy-beauty-gentleman-givenchy-eau-de-parfum-boisee-200ml-for-men-1216083751_242.html';
const amazonUrl = 'https://www.amazon.ae/Logitech-Headphones-Cancelling-Microphone-Chromebook/dp/B005BFCNYU/';
const amazonUsUrl = 'https://www.amazon.com/Logitech-Headphones-Cancelling-Microphone-Chromebook/dp/B005BFCNYU/';
const amazonDeUrl = 'https://www.amazon.de/Logitech-Headphones-Cancelling-Microphone-Chromebook/dp/B005BFCNYU/';
const amazonReportedProductTitle = "Dr. Scholl's® Run Active Comfort Insoles,Men's, 1 Pair, Trim to Fit Inserts";
const amazonMobileProductHtml = `
  <html class="a-mobile">
    <head>
      <title>Dr. Scholl&#39;s® Run Active Comfort Insoles,Men&#39;s, 1 Pair, Trim to Fit Inserts : Amazon.ae: Fashion</title>
      <link rel="canonical" href="https://www.amazon.ae/dp/B01MG68FRD" />
      <script>
        window.__amazonI18n = {
          "currentlyUnavailableMessage": "Currently unavailable.",
          "a11ySizeUnavailabilityText": ", currently unavailable in the selected color"
        };
      </script>
    </head>
    <body>
      <h1 data-feature-name="title" data-template-name="title">
        <span id="title" class="a-size-small">Dr. Scholl&#39;s® Run Active Comfort Insoles,Men&#39;s, 1 Pair, Trim to Fit Inserts</span>
      </h1>
      <div id="corePrice_feature_div">
        <span class="a-price aok-align-center priceToPay apex-pricetopay-value">
          <span class="a-offscreen">AED 39.65</span>
        </span>
      </div>
      <div id="imageBlock_feature_div">
        <img
          alt="Dr. Scholl's Run Active Comfort Insoles"
          src="https://images-na.ssl-images-amazon.com/images/G/01/x-locale/common/grey-pixel.gif"
          class="product-image a-lazy-loaded"
          width="1200"
          data-src="https://m.media-amazon.com/images/I/51Bwiepu-tL.jpg"
        />
      </div>
      <div id="availability_feature_div"></div>
      <div id="buybox">
        <div
          id="tp-cc-cards-refresh-strings"
          data-single-card-invalid-message="###cardName not available for this option"
        ></div>
        <div id="buybox.addToCart"><input id="add-to-cart-button" type="submit" /></div>
        <div id="buyNow_feature_div"></div>
      </div>
    </body>
  </html>
`;
const adidasUrl = 'https://www.adidas.ae/en/adicolor-classics-3-stripes-hoodie/IX7573.html';
const pumaUrl = 'https://ae.puma.com/ae/en/pd/h-street-premium-sneakers-unisex/403777.html?color=02';
const decathlonUrl = 'https://decathlon.ae/products/men-s-modular-and-durable-mountain-trekking-trousers-mt100';
const salomonUrl = 'https://salomongcc.com/products/salomon-aero-blaze-2-white-running-shoes-l47426100';
const sephoraUrl = 'https://www.sephora.me/ae-en/p/dior-addict-glass-lipstick-ultra-shine-and-hydrating-lip-gloss-stick/P1000214119?productVariantId=811716';
const facesUrl = 'https://www.faces.ae/en/p/dior-addict-glass-ultra-shine-and-hydrating-stick-pm009117909944.html';
const bflUrl = 'https://www.brandsforless.com/en-ae/women-paisley-print-tiered-dress-multicolor/1966137/p/';
const namshiUrl = 'https://www.namshi.com/uae-en/buy-cubs-coffe-latte-school-bag/Z1B600DEEEF175635CCC9Z/p/';
const namshiSneakerUrl = 'https://www.namshi.com/uae-en/buy-u-s-polo-assn-u-s-polo-assn-toman-men-s-textile-lightweight-comfortable-casual-walking-sneakers-navy/Z40ADBF0F599E4C1E1EE4Z/p/';
const namshiHnmUrl = 'https://www.namshi.com/uae-en/buy-h-m-regular-fit-polo-shirt/Z84E3A268529162948948Z/p/';
const sharafDgUrl = 'https://uae.sharafdg.com/product/samsung-galaxy-s25-fe-5g-512gb-8gb-ram-navy-dual-sim-smartphone/';
const sharafDgMacUrl = 'https://uae.sharafdg.com/product/apple-macbook-air-m4-15-inch-2025-10-core-cpu-24gb-ram-512gb-ssd-10-core-gpu-macos-sequoia-english-arabic-keyboard-sky-blue-middle-east-version/';
const sharafDgMacEnglishUrl = 'https://uae.sharafdg.com/product/apple-macbook-air-m4-15-inch-2025-10-core-cpu-24gb-ram-512gb-ssd-10-core-gpu-macos-sequoia-english-keyboard-sky-blue-middle-east-version/';
const sharafDgIphoneUrl = 'https://uae.sharafdg.com/product/apple-iphone-17-pro-256gb-cosmic-orange-middle-east-version-with-facetime/';
const sharafDgIphoneSilverUrl = 'https://uae.sharafdg.com/product/apple-iphone-17-pro-256gb-silver-middle-east-version-with-facetime/';
const sharafDgIphoneOneTbUrl = 'https://uae.sharafdg.com/product/apple-iphone-17-pro-1tb-cosmic-orange-middle-east-version-with-facetime/';
const centrepointTshirtUrl = 'https://www.centrepointstores.com/ae/en/buy-splash-basics-plain-regular-fit-crew-neck-tshirt-with-short-sleeves/p/8600471';
const centrepointShoeUrl = 'https://www.centrepointstores.com/ae/en/buy-le-confort-men-slipon-ankle-sneakers/p/24SS220-DBLACK';
const centrepointSunglassesUrl = 'https://www.centrepointstores.com/ae/en/buy-lee-cooper-polarized-60-mm-navigator-sunglasses-lc1001c03/p/167009212';
const theDealUrl = 'https://www.thedealoutlet.com/ae-en/serve-slide-1.0-fabric/0188147CMA0025.html';
const theDealVariantUrl =
  'https://www.thedealoutlet.com/on/demandware.store/Sites-TheDealOutlet_AE-Site/en_AE/Product-Variation?dwvar_0188147CMA0025_color=blue&dwvar_0188147CMA0025_size=42sEU&pid=0188147CMA0025&quantity=1';

describe('parseProductHtml', () => {
  it('parses The Deal color and size choices with exact stock states', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="${theDealUrl}" />
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Product",
              "name": "Serve Slide 1.0 Fabric",
              "sku": "018826684228",
              "image": ["https://www.thedealoutlet.com/images/black-slide.jpg"],
              "offers": {
                "@type": "Offer",
                "priceCurrency": "AED",
                "price": "92.00",
                "availability": "https://schema.org/InStock"
              }
            }
          </script>
        </head>
        <body>
          <div class="attribute-item" data-attr="color">
            <button class="js-swatch-item" data-url="https://www.thedealoutlet.com/on/demandware.store/Sites-TheDealOutlet_AE-Site/en_AE/Product-Variation?dwvar_0188147CMA0025_color=blue&amp;dwvar_0188147CMA0025_size=42sEU&amp;pid=0188147CMA0025&amp;quantity=1">
              <img data-attr-value="blue" class="color-value swatch-value" src="https://www.thedealoutlet.com/images/blue-slide.jpg" />
            </button>
            <button class="js-swatch-item" data-url="https://www.thedealoutlet.com/on/demandware.store/Sites-TheDealOutlet_AE-Site/en_AE/Product-Variation?dwvar_0188147CMA0025_color=&amp;dwvar_0188147CMA0025_size=42sEU&amp;pid=0188147CMA0025&amp;quantity=1">
              <img data-attr-value="black" class="color-value swatch-value selected" src="https://www.thedealoutlet.com/images/black-slide.jpg" />
            </button>
          </div>
          <div class="attribute-item" data-attr="size">
            <span class="js-attribute-btn attribute-list-item selected" data-attr-value="42sEU" data-url="https://www.thedealoutlet.com/on/demandware.store/Sites-TheDealOutlet_AE-Site/en_AE/Product-Variation?dwvar_0188147CMA0025_color=black&amp;dwvar_0188147CMA0025_size=&amp;pid=0188147CMA0025&amp;quantity=1">42 EU</span>
            <span class="js-attribute-btn attribute-list-item disabled" data-attr-value="44p5" data-url="https://www.thedealoutlet.com/on/demandware.store/Sites-TheDealOutlet_AE-Site/en_AE/Product-Variation?dwvar_0188147CMA0025_color=black&amp;dwvar_0188147CMA0025_size=44p5&amp;pid=0188147CMA0025&amp;quantity=1">44.5 EU</span>
          </div>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('the_deal', theDealUrl, html);

    expect(parsed).toEqual(expect.objectContaining({
      siteKey: 'the_deal',
      canonicalUrl: theDealUrl,
      title: 'Serve Slide 1.0 Fabric',
      priceMinor: 9200,
      currency: 'AED',
      availability: 'in_stock'
    }));
    expect(parsed?.variants).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: '0188147CMA0025|color=black|size=42sEU',
        label: 'Color: Black · Size: 42 EU',
        attributes: [
          { name: 'Color', value: 'Black' },
          { name: 'Size', value: '42 EU' }
        ],
        priceMinor: 9200,
        availability: 'in_stock',
        url: 'https://www.thedealoutlet.com/on/demandware.store/Sites-TheDealOutlet_AE-Site/en_AE/Product-Variation?dwvar_0188147CMA0025_color=black&dwvar_0188147CMA0025_size=42sEU&pid=0188147CMA0025&quantity=1'
      }),
      expect.objectContaining({
        id: '0188147CMA0025|color=black|size=44p5',
        label: 'Color: Black · Size: 44.5 EU',
        availability: 'out_of_stock'
      }),
      expect.objectContaining({
        id: '0188147CMA0025|color=blue|size=42sEU',
        label: 'Color: Blue · Size: 42 EU',
        imageUrl: 'https://www.thedealoutlet.com/images/blue-slide.jpg',
        availability: 'in_stock'
      }),
      expect.objectContaining({
        id: '0188147CMA0025|color=blue|size=44p5',
        label: 'Color: Blue · Size: 44.5 EU',
        availability: 'unknown',
        url: 'https://www.thedealoutlet.com/on/demandware.store/Sites-TheDealOutlet_AE-Site/en_AE/Product-Variation?dwvar_0188147CMA0025_color=blue&dwvar_0188147CMA0025_size=44p5&pid=0188147CMA0025&quantity=1'
      })
    ]));
    expect(parsed?.variants).toHaveLength(4);
  });

  it('parses an exact in-stock The Deal variation response', () => {
    const variationJson = JSON.stringify({
      queryString: {
        variables: {
          color: { value: 'blue' },
          size: { value: '42sEU' }
        }
      },
      product: {
        available: true,
        id: '018826684218',
        masterId: '0188147CMA0025',
        productName: 'Serve Slide 1.0 Fabric',
        price: { sales: { value: 92, currency: 'AED', formatted: '92 AED' } },
        images: {
          large: [{ absUrl: 'https://www.thedealoutlet.com/images/blue-slide.jpg' }]
        },
        variationAttributes: [
          {
            attributeId: 'color',
            displayName: 'Color',
            values: [
              { value: 'blue', displayValue: 'Blue', selected: true, selectable: true, url: theDealVariantUrl }
            ]
          },
          {
            attributeId: 'size',
            displayName: 'Size',
            values: [
              { value: '42sEU', displayValue: '42 EU', selected: true, selectable: true, url: theDealVariantUrl },
              { value: '44p5', displayValue: '44.5 EU', selected: false, selectable: false }
            ]
          }
        ],
        selectedProductUrl: '/ae-en/serve-slide-1.0-fabric/0188147CMA0025.html?dwvar_0188147CMA0025_color=blue&dwvar_0188147CMA0025_size=42sEU&quantity=1'
      }
    });
    const html = `<html><body><pre>${variationJson.replace(/&/g, '&amp;')}</pre></body></html>`;
    const selectedVariant = {
      id: '0188147CMA0025|color=blue|size=42sEU',
      label: 'Color: Blue · Size: 42 EU',
      attributes: [
        { name: 'Color', value: 'Blue' },
        { name: 'Size', value: '42 EU' }
      ],
      url: theDealVariantUrl
    };

    const parsed = parseProductHtml('the_deal', theDealVariantUrl, html, selectedVariant);

    expect(parsed).toEqual(expect.objectContaining({
      title: 'Serve Slide 1.0 Fabric',
      priceMinor: 9200,
      currency: 'AED',
      availability: 'in_stock',
      sku: '018826684218',
      imageUrl: 'https://www.thedealoutlet.com/images/blue-slide.jpg',
      selectedVariant
    }));
  });

  it('preserves the exact The Deal selection when that variation is sold out', () => {
    const outOfStockUrl =
      'https://www.thedealoutlet.com/on/demandware.store/Sites-TheDealOutlet_AE-Site/en_AE/Product-Variation?dwvar_0188147CMA0025_color=black&dwvar_0188147CMA0025_size=44p5&pid=0188147CMA0025&quantity=1';
    const selectedVariant = {
      id: '0188147CMA0025|color=black|size=44p5',
      label: 'Color: Black · Size: 44.5 EU',
      attributes: [
        { name: 'Color', value: 'Black' },
        { name: 'Size', value: '44.5 EU' }
      ],
      url: outOfStockUrl
    };
    const html = JSON.stringify({
      queryString: {
        variables: {
          color: { value: 'black' },
          size: { value: '44p5' }
        }
      },
      product: {
        available: false,
        id: '018826684230',
        masterId: '0188147CMA0025',
        productName: 'Serve Slide 1.0 Fabric',
        price: { sales: { value: 115, currency: 'AED', formatted: '115 AED' } },
        variationAttributes: [
          {
            attributeId: 'color',
            displayName: 'Color',
            values: [{ value: 'black', displayValue: 'Black', selected: true, selectable: false }]
          },
          {
            attributeId: 'size',
            displayName: 'Size',
            values: [{ value: '44p5', displayValue: '44.5 EU', selected: true, selectable: false }]
          }
        ]
      }
    });

    expect(parseProductHtml('the_deal', outOfStockUrl, html, selectedVariant)).toEqual(
      expect.objectContaining({
        availability: 'out_of_stock',
        priceMinor: undefined,
        selectedVariant
      })
    );
  });

  it('tracks a one-size The Deal product at page level', () => {
    const oneSizeUrl =
      'https://www.thedealoutlet.com/ae-en/ember-small-embellished-pebbled-leather-messenger-bag/023327198678.html';
    const html = `
      <link rel="canonical" href="${oneSizeUrl}" />
      <script type="application/ld+json">
        {
          "@type": "Product",
          "name": "Ember Small Embellished Pebbled Leather Messenger Bag",
          "sku": "023327198678",
          "offers": {
            "@type": "Offer",
            "priceCurrency": "AED",
            "price": "995.00",
            "availability": "http://schema.org/InStock"
          }
        }
      </script>
      <div class="attribute-item" data-attr="size">
        <span class="js-attribute-btn attribute-list-item selected" data-attr-value="1SZ" data-url="null">ONE SIZE</span>
      </div>
    `;

    const parsed = parseProductHtml('the_deal', oneSizeUrl, html);

    expect(parsed).toEqual(expect.objectContaining({
      title: 'Ember Small Embellished Pebbled Leather Messenger Bag',
      priceMinor: 99500,
      availability: 'in_stock'
    }));
    expect(parsed?.variants).toBeUndefined();
  });

  it('parses Noon product JSON-LD with multiple offers', () => {
    const html = `
      <html>
        <head>
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Product",
              "name": "Galaxy S25 Ultra AI Dual SIM Titanium Grey 12GB RAM 256GB 5G - Middle East Version",
              "sku": "N70140492V",
              "image": [
                "https://f.nooncdn.com/p/pzsku/example.jpg?width=1200"
              ],
              "offers": [
                {
                  "@type": "Offer",
                  "price": "2999.00",
                  "priceCurrency": "AED",
                  "availability": "https://schema.org/InStock",
                  "url": "https://www.noon.com/uae-en/galaxy-s25-ultra-ai-dual-sim-titanium-grey-12gb-ram-256gb-5g-middle-east-version/N70140492V/p/"
                },
                {
                  "@type": "Offer",
                  "price": "3049.00",
                  "priceCurrency": "AED",
                  "availability": "https://schema.org/InStock"
                }
              ]
            }
          </script>
        </head>
      </html>
    `;

    const parsed = parseProductHtml('noon', noonUrl, html);

    expect(parsed).toEqual(
      expect.objectContaining({
        siteKey: 'noon',
        title: 'Galaxy S25 Ultra AI Dual SIM Titanium Grey 12GB RAM 256GB 5G - Middle East Version',
        sku: 'N70140492V',
        priceMinor: 299900,
        currency: 'AED',
        availability: 'in_stock'
      })
    );
  });

  it('parses Amazon product buy-box markup', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="https://www.amazon.ae/Logitech-Headphones-Cancelling-Microphone-Chromebook/dp/B005BFCNYU/" />
        </head>
        <body>
          <div id="titleSection">
            <h1 id="title">
              <span id="productTitle" class="a-size-large product-title-word-break">
                Logitech H390 Wired Headset for PC/Laptop, Stereo Headphones with Noise Cancelling Microphone, USB-A, In-Line Controls, Works with Chromebook - Black
              </span>
            </h1>
          </div>
          <div id="corePriceDisplay_desktop_feature_div">
            <div class="a-section a-spacing-none aok-align-center aok-relative apex-core-price-identifier">
              <span class="a-price aok-align-center reinventPricePriceToPayMargin priceToPay apex-pricetopay-value" data-a-size="xl" data-a-color="base">
                <span class="a-offscreen"></span>
                <span aria-hidden="true">
                  <span class="a-price-symbol">AED</span>
                  <span class="a-price-whole">79<span class="a-price-decimal">.</span></span>
                  <span class="a-price-fraction">00</span>
                </span>
              </span>
            </div>
          </div>
          <div class="image item itemNo0 selected maintain-height cursorPointer variant-MAIN">
            <div role="button" tabindex="0" id="imgTagWrapperId" class="imgTagWrapper">
              <img
                id="landingImage"
                alt="Logitech H390 Wired Headset for PC/Laptop, Stereo Headphones with Noise Cancelling Microphone, USB-A, In-Line Controls, Works with Chromebook - Black"
                src="https://m.media-amazon.com/images/I/61NuT5tXQML._AC_SY300_SX300_QL70_ML2_.jpg"
                data-old-hires="https://m.media-amazon.com/images/I/61NuT5tXQML._AC_SL1500_.jpg"
              />
            </div>
          </div>
          <div id="availability" class="a-section a-spacing-base a-spacing-top-micro">
            <span class="a-size-medium a-color-success primary-availability-message"> In Stock </span>
          </div>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('amazon_ae', amazonUrl, html);

    expect(parsed).toEqual(
      expect.objectContaining({
        siteKey: 'amazon_ae',
        canonicalUrl: amazonUrl,
        title:
          'Logitech H390 Wired Headset for PC/Laptop, Stereo Headphones with Noise Cancelling Microphone, USB-A, In-Line Controls, Works with Chromebook - Black',
        sku: 'B005BFCNYU',
        imageUrl: 'https://m.media-amazon.com/images/I/61NuT5tXQML._AC_SL1500_.jpg',
        priceMinor: 7900,
        currency: 'AED',
        availability: 'in_stock'
      })
    );
  });

  it('uses the non-Prime Buy Box price when a Prime-exclusive discount is also present', () => {
    const html = `
      <html>
        <head><link rel="canonical" href="https://www.amazon.ae/dp/B0PRIME123" /></head>
        <body>
          <span id="productTitle">Prime discount example</span>
          <div id="corePriceDisplay_desktop_feature_div">
            <span id="tp_price_block_total_price_ww" class="a-price">
              <span class="a-offscreen">AED 199.00</span>
            </span>
            <div class="primeExclusivePrice">
              <span class="a-price priceToPay">
                <span class="a-offscreen">AED 149.00</span>
              </span>
              <span>Prime Exclusive Deal</span>
            </div>
          </div>
          <div id="availability"><span class="primary-availability-message">In Stock</span></div>
        </body>
      </html>
    `;

    expect(parseProductHtml('amazon_ae', 'https://www.amazon.ae/dp/B0PRIME123', html)).toEqual(
      expect.objectContaining({ priceMinor: 19900, rawPriceText: 'AED 199.00' })
    );
  });

  it('uses a base priceToPay price when a Prime-exclusive price is in the same Buy Box', () => {
    const html = `
      <html>
        <head><link rel="canonical" href="https://www.amazon.ae/dp/B0PRIME456" /></head>
        <body>
          <span id="productTitle">Prime offer alongside base price</span>
          <div id="corePriceDisplay_desktop_feature_div">
            <span class="a-price priceToPay"><span class="a-offscreen">AED 199.00</span></span>
            <div class="primeExclusivePrice">
              <span class="a-price priceToPay"><span class="a-offscreen">AED 149.00</span></span>
              <span>Prime Exclusive Deal</span>
            </div>
          </div>
          <div id="availability"><span class="primary-availability-message">In Stock</span></div>
        </body>
      </html>
    `;

    expect(parseProductHtml('amazon_ae', 'https://www.amazon.ae/dp/B0PRIME456', html)).toEqual(
      expect.objectContaining({ priceMinor: 19900, rawPriceText: 'AED 199.00' })
    );
  });

  it('uses the current Buy Box sale price instead of the crossed-out list price', () => {
    const html = `
      <html>
        <head><link rel="canonical" href="https://www.amazon.ae/dp/B0SALE1234" /></head>
        <body>
          <span id="productTitle">Sale price example</span>
          <div id="corePriceDisplay_desktop_feature_div">
            <span class="a-price a-text-price"><span class="a-offscreen">AED 299.00</span></span>
            <span class="a-price priceToPay"><span class="a-offscreen">AED 249.00</span></span>
          </div>
          <div id="availability"><span class="primary-availability-message">In Stock</span></div>
        </body>
      </html>
    `;

    expect(parseProductHtml('amazon_ae', 'https://www.amazon.ae/dp/B0SALE1234', html)).toEqual(
      expect.objectContaining({ priceMinor: 24900, rawPriceText: 'AED 249.00' })
    );
  });

  it('does not use an alternate-seller price when the Buy Box has no price', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="https://www.amazon.ae/dp/B0SELLER12" />
          <meta property="product:price:amount" content="125.00" />
        </head>
        <body>
          <span id="productTitle">Alternate seller example</span>
          <div id="availability"><span class="primary-availability-message">In Stock</span></div>
          <section id="all-offers-display-scroller">
            <span class="a-price priceToPay"><span class="a-offscreen">AED 125.00</span></span>
            <span>Available from another seller</span>
          </section>
        </body>
      </html>
    `;

    expect(parseProductHtml('amazon_ae', 'https://www.amazon.ae/dp/B0SELLER12', html)).toEqual(
      expect.objectContaining({ priceMinor: undefined, rawPriceText: undefined })
    );
  });

  it('does not treat a recommended product price as the price of an out-of-stock Amazon item', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="https://www.amazon.ae/dp/B0CYSLPBLM" />
          <meta property="og:title" content="Unavailable Amazon product" />
        </head>
        <body>
          <span id="productTitle">Unavailable Amazon product</span>
          <div id="availability">
            <span class="a-size-medium a-color-price">Currently unavailable.</span>
          </div>
          <section id="recommended-products">
            <span class="a-price priceToPay"><span class="a-offscreen">AED 108.99</span></span>
          </section>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('amazon_ae', 'https://www.amazon.ae/dp/B0CYSLPBLM', html);

    expect(parsed).toEqual(
      expect.objectContaining({
        availability: 'out_of_stock',
        priceMinor: undefined,
        rawPriceText: undefined
      })
    );
  });

  it('ignores Amazon script strings when the visible availability is in stock', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="https://www.amazon.ae/dp/B01MG68FRD" />
          <script>
            window.__amazonI18n = {
              "currentlyUnavailableMessage": "Currently unavailable.",
              "a11ySizeUnavailabilityText": ", currently unavailable in the selected color"
            };
          </script>
        </head>
        <body>
          <span id="productTitle">Dr. Scholl&#39;s® Run Active Comfort Insoles</span>
          <div id="corePriceDisplay_desktop_feature_div">
            <span class="a-price aok-align-center priceToPay apex-pricetopay-value">
              <span class="a-offscreen">AED 39.65</span>
            </span>
          </div>
          <img
            id="landingImage"
            data-old-hires="https://m.media-amazon.com/images/I/51Bwiepu-tL._AC_SX679_.jpg"
            src="https://m.media-amazon.com/images/I/51Bwiepu-tL._AC_SY300_.jpg"
          />
          <div id="availability">
            <span class="a-size-base a-color-price primary-availability-message a-text-bold"> Usually ships within 2 to 3 days </span>
          </div>
        </body>
      </html>
    `;

    expect(parseProductHtml('amazon_ae', 'https://www.amazon.ae/dp/B01MG68FRD', html)).toEqual(
      expect.objectContaining({
        title: "Dr. Scholl's® Run Active Comfort Insoles",
        imageUrl: 'https://m.media-amazon.com/images/I/51Bwiepu-tL._AC_SX679_.jpg',
        priceMinor: 3965,
        rawPriceText: 'AED 39.65',
        currency: 'AED',
        availability: 'in_stock'
      })
    );
  });

  it('parses Amazon mobile layout title, product image and buy-box price', () => {
    expect(parseProductHtml('amazon_ae', 'https://www.amazon.ae/dp/B01MG68FRD', amazonMobileProductHtml)).toEqual(
      expect.objectContaining({
        title: amazonReportedProductTitle,
        imageUrl: 'https://m.media-amazon.com/images/I/51Bwiepu-tL.jpg',
        priceMinor: 3965,
        rawPriceText: 'AED 39.65',
        currency: 'AED',
        availability: 'in_stock'
      })
    );
  });

  it('parses the alternate Amazon mobile main-image markup', () => {
    const html = `
      <html class="a-mobile">
        <head><link rel="canonical" href="https://www.amazon.ae/dp/B01MG68FRD" /></head>
        <body>
          <h1 data-feature-name="title"><span id="title">Dr. Scholl&#39;s® Run Active Comfort Insoles</span></h1>
          <div id="corePrice_feature_div">
            <span class="a-price priceToPay"><span class="a-offscreen">AED 39.65</span></span>
          </div>
          <div id="imageBlock_feature_div">
            <div id="landing-image-wrapper">
              <img
                src="https://m.media-amazon.com/images/I/51Bwiepu-tL._AC_UF350,350_QL50_.jpg"
                class="imageLeft0 altImage media-block-image-tag"
                id="main-image"
                data-a-image-name="mainImage"
                data-a-hires="https://m.media-amazon.com/images/I/51Bwiepu-tL._AC_UF1000,1000_QL80_.jpg"
              />
            </div>
          </div>
          <div id="availability_feature_div"></div>
          <div id="buybox"><input id="add-to-cart-button" type="submit" /></div>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('amazon_ae', 'https://www.amazon.ae/dp/B01MG68FRD', html);

    expect(parsed).toEqual(
      expect.objectContaining({
        title: "Dr. Scholl's® Run Active Comfort Insoles",
        imageUrl: 'https://m.media-amazon.com/images/I/51Bwiepu-tL._AC_UF1000,1000_QL80_.jpg',
        priceMinor: 3965,
        availability: 'in_stock'
      })
    );
  });

  it('does not infer Amazon stock from metadata attributes outside the buy box', () => {
    const html = `
      <html>
        <head><link rel="canonical" href="https://www.amazon.ae/dp/B01MG68FRD" /></head>
        <body>
          <span id="productTitle">Metadata-only stock example</span>
          <div id="corePrice_feature_div">
            <span class="a-price priceToPay"><span class="a-offscreen">AED 39.65</span></span>
          </div>
          <div id="availability_feature_div"></div>
          <div data-csa-c-slot-id="add-to-cart-button" data-csa-c-content-id="buyNow_feature_div"></div>
        </body>
      </html>
    `;

    expect(parseProductHtml('amazon_ae', 'https://www.amazon.ae/dp/B01MG68FRD', html)).toEqual(
      expect.objectContaining({
        priceMinor: 3965,
        availability: 'unknown'
      })
    );
  });

  it('does not infer Amazon stock from an empty buyNow container', () => {
    const html = `
      <html>
        <head><link rel="canonical" href="https://www.amazon.ae/dp/B01MG68FRD" /></head>
        <body>
          <span id="productTitle">Empty buy-box template example</span>
          <div id="corePrice_feature_div">
            <span class="a-price priceToPay"><span class="a-offscreen">AED 39.65</span></span>
          </div>
          <div id="availability_feature_div"></div>
          <div id="buybox"><div id="buyNow_feature_div"></div></div>
        </body>
      </html>
    `;

    expect(parseProductHtml('amazon_ae', 'https://www.amazon.ae/dp/B01MG68FRD', html)).toEqual(
      expect.objectContaining({
        priceMinor: 3965,
        availability: 'unknown'
      })
    );
  });

  it.each(['Not available to ship', 'Not in stock'])(
    'does not treat negated Amazon availability "%s" as in stock',
    (availabilityText) => {
      const html = `
        <html>
          <head><link rel="canonical" href="https://www.amazon.ae/dp/B01MG68FRD" /></head>
          <body>
            <span id="productTitle">Negated availability example</span>
            <div id="corePrice_feature_div">
              <span class="a-price priceToPay"><span class="a-offscreen">AED 39.65</span></span>
            </div>
            <div id="availability"><span class="primary-availability-message">${availabilityText}</span></div>
          </body>
        </html>
      `;

      expect(parseProductHtml('amazon_ae', 'https://www.amazon.ae/dp/B01MG68FRD', html)).toEqual(
        expect.objectContaining({
          availability: 'out_of_stock',
          priceMinor: undefined,
          rawPriceText: undefined
        })
      );
    }
  );

  it('keeps an Amazon outOfStock container out of stock even when buy-box controls are present', () => {
    const html = `
      <html>
        <head><link rel="canonical" href="https://www.amazon.ae/dp/B01MG68FRD" /></head>
        <body>
          <span id="productTitle">Out-of-stock container example</span>
          <div id="corePrice_feature_div">
            <span class="a-price priceToPay"><span class="a-offscreen">AED 39.65</span></span>
          </div>
          <div id="outOfStock"><span class="a-color-base">Currently unavailable.</span></div>
          <div id="buybox"><div id="buyNow_feature_div"></div></div>
        </body>
      </html>
    `;

    expect(parseProductHtml('amazon_ae', 'https://www.amazon.ae/dp/B01MG68FRD', html)).toEqual(
      expect.objectContaining({
        availability: 'out_of_stock',
        priceMinor: undefined,
        rawPriceText: undefined
      })
    );
  });

  it('falls back to Amazon dynamic-image markup when old-hires is missing', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="https://www.amazon.ae/Logitech-Headphones-Cancelling-Microphone-Chromebook/dp/B005BFCNYU/" />
        </head>
        <body>
          <div id="titleSection">
            <h1 id="title">
              <span id="productTitle">Logitech H390 Wired Headset</span>
            </h1>
          </div>
          <div id="corePriceDisplay_desktop_feature_div">
            <span class="a-price aok-align-center reinventPricePriceToPayMargin priceToPay apex-pricetopay-value">
              <span aria-hidden="true">
                <span class="a-price-symbol">AED</span>
                <span class="a-price-whole">79<span class="a-price-decimal">.</span></span>
                <span class="a-price-fraction">00</span>
              </span>
            </span>
          </div>
          <img
            id="landingImage"
            src="https://m.media-amazon.com/images/I/61NuT5tXQML._AC_SY300_SX300_QL70_ML2_.jpg"
            data-a-dynamic-image="{&quot;https://m.media-amazon.com/images/I/61NuT5tXQML._AC_SY355_.jpg&quot;:[355,355],&quot;https://m.media-amazon.com/images/I/61NuT5tXQML._AC_SX679_.jpg&quot;:[679,679]}"
          />
          <div id="availability">
            <span class="a-size-medium a-color-success primary-availability-message"> In Stock </span>
          </div>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('amazon_ae', amazonUrl, html);

    expect(parsed).toEqual(
      expect.objectContaining({
        siteKey: 'amazon_ae',
        imageUrl: 'https://m.media-amazon.com/images/I/61NuT5tXQML._AC_SX679_.jpg',
        priceMinor: 7900,
        currency: 'AED',
        availability: 'in_stock'
      })
    );
  });

  it('parses Amazon.com prices in USD', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="https://www.amazon.com/Logitech-Headphones-Cancelling-Microphone-Chromebook/dp/B005BFCNYU/" />
        </head>
        <body>
          <div id="titleSection">
            <h1 id="title">
              <span id="productTitle">Logitech H390 Wired Headset</span>
            </h1>
          </div>
          <div id="corePriceDisplay_desktop_feature_div">
            <span class="a-price aok-align-center reinventPricePriceToPayMargin priceToPay apex-pricetopay-value">
              <span class="a-offscreen">$79.99</span>
            </span>
          </div>
          <img
            id="landingImage"
            src="https://m.media-amazon.com/images/I/61NuT5tXQML._AC_SY300_SX300_QL70_ML2_.jpg"
            data-old-hires="https://m.media-amazon.com/images/I/61NuT5tXQML._AC_SL1500_.jpg"
          />
          <div id="availability">
            <span class="a-size-medium a-color-success primary-availability-message"> In Stock </span>
          </div>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('amazon_ae', amazonUsUrl, html);

    expect(parsed).toEqual(
      expect.objectContaining({
        siteKey: 'amazon_ae',
        canonicalUrl: amazonUsUrl,
        imageUrl: 'https://m.media-amazon.com/images/I/61NuT5tXQML._AC_SL1500_.jpg',
        priceMinor: 7999,
        currency: 'USD',
        availability: 'in_stock'
      })
    );
  });

  it('parses Amazon.de prices in EUR with decimal commas', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="https://www.amazon.de/Logitech-Headphones-Cancelling-Microphone-Chromebook/dp/B005BFCNYU/" />
        </head>
        <body>
          <div id="titleSection">
            <h1 id="title">
              <span id="productTitle">Logitech H390 Wired Headset</span>
            </h1>
          </div>
          <div id="corePriceDisplay_desktop_feature_div">
            <span class="a-price aok-align-center reinventPricePriceToPayMargin priceToPay apex-pricetopay-value">
              <span class="a-offscreen">EUR 79,99</span>
            </span>
          </div>
          <img
            id="landingImage"
            src="https://m.media-amazon.com/images/I/61NuT5tXQML._AC_SY300_SX300_QL70_ML2_.jpg"
            data-old-hires="https://m.media-amazon.com/images/I/61NuT5tXQML._AC_SL1500_.jpg"
          />
          <div id="availability">
            <span class="a-size-medium a-color-success primary-availability-message"> In Stock </span>
          </div>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('amazon_ae', amazonDeUrl, html);

    expect(parsed).toEqual(
      expect.objectContaining({
        siteKey: 'amazon_ae',
        canonicalUrl: amazonDeUrl,
        priceMinor: 7999,
        currency: 'EUR',
        availability: 'in_stock'
      })
    );
  });

  it('parses Ounass inline PDP payloads', () => {
    const html = `
      <html>
        <head>
          <title>Buy Givenchy Beauty Gentleman Givenchy Eau De Parfum Boisee, 200ml For Men Online | Ounass UAE</title>
          <meta property="og:title" content="Buy Givenchy Beauty Gentleman Givenchy Eau De Parfum Boisee, 200ml For Men Online | Ounass UAE" />
        </head>
        <body>
          <script>
            window.__OUNASS_DATA__ = {
              "routeType":"new-pdp",
              "pdp":{
                "styleColorId":"1216083751_242",
                "slug":"shop-givenchy-beauty-gentleman-givenchy-eau-de-parfum-boisee-200ml-for-men-1216083751_242",
                "visibleSku":"216083752",
                "name":"Gentleman Givenchy Eau De Parfum Boisee, 200ml",
                "designerCategoryEnglishName":"Givenchy Beauty",
                "price":846,
                "priceInAED":846,
                "outOfStock":false,
                "images":[
                  {
                    "thumbnail":"//ounass-ae.atgcdn.ae/small_light(dw=81,ch=158,cc=fafafa,of=webp)/pub/media/catalog/product/2/1/216083751_nocolor_in.jpg?ts=1688569795.9337",
                    "oneX":"//ounass-ae.atgcdn.ae/small_light(p=zoom,of=webp,q=65)/pub/media/catalog/product/2/1/216083751_nocolor_in.jpg?ts=1688569795.9337",
                    "twoX":"//ounass-ae.atgcdn.ae/small_light(of=webp,q=90)/pub/media/catalog/product/2/1/216083751_nocolor_in.jpg?ts=1688569795.9337"
                  }
                ],
                "sizes":[
                  {
                    "sku":"216083752",
                    "sizeCode":"NO SIZE",
                    "price":846,
                    "priceInAED":846,
                    "stock":6,
                    "disabled":false
                  }
                ]
              }
            };
          </script>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('ounass', ounassUrl, html);

    expect(parsed).toEqual(
      expect.objectContaining({
        siteKey: 'ounass',
        canonicalUrl: ounassUrl,
        title: 'Givenchy Beauty Gentleman Givenchy Eau De Parfum Boisee, 200ml',
        sku: '216083752',
        imageUrl:
          'https://ounass-ae.atgcdn.ae/small_light(of=webp,q=90)/pub/media/catalog/product/2/1/216083751_nocolor_in.jpg?ts=1688569795.9337',
        priceMinor: 84600,
        currency: 'AED',
        availability: 'in_stock'
      })
    );
  });

  it('ignores blank Amazon offscreen spans and falls back to the actual total price', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="https://www.amazon.com/Canon-Digital-18-55mm-3-5-5-6-Renewed/dp/B0BHJHHJ1T" />
        </head>
        <body>
          <div id="titleSection">
            <h1 id="title">
              <span id="productTitle">Canon EOS Rebel T1i 15.1 MP CMOS Digital SLR Camera with 18-55mm Lens (Renewed)</span>
            </h1>
          </div>
          <div class="a-spacing-top-mini apex-core-price-identifier">
            <span class="a-price a-text-normal aok-align-center reinventPriceAccordionT2 apex-pricetopay-value" data-a-size="l" data-a-color="base">
              <span class="a-offscreen"> </span>
              <span aria-hidden="true">
                <span class="a-price-symbol">AED</span>
                <span class="a-price-whole">1,058<span class="a-price-decimal">.</span></span>
                <span class="a-price-fraction">85</span>
              </span>
            </span>
          </div>
          <div id="tp_price_update_feature_ww">
            <span id="tp_price_block_total_price_ww" class="a-price" data-a-size="m" data-a-color="base">
              <span class="a-offscreen">AED1,058.85</span>
              <span aria-hidden="true">
                <span class="a-price-whole">1,058<span class="a-price-decimal">.</span></span>
                <span class="a-price-fraction">85</span>
              </span>
            </span>
          </div>
          <img
            id="landingImage"
            src="https://m.media-amazon.com/images/I/916qWQ0iIBL._AC_SY300_.jpg"
            data-a-dynamic-image="{&quot;https://m.media-amazon.com/images/I/916qWQ0iIBL._AC_SY355_.jpg&quot;:[355,355],&quot;https://m.media-amazon.com/images/I/916qWQ0iIBL._AC_SX679_.jpg&quot;:[679,679]}"
          />
          <div id="availability">
            <span class="a-size-medium a-color-success primary-availability-message"> In Stock </span>
          </div>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('amazon_ae', 'https://www.amazon.com/dp/B0BHJHHJ1T', html);

    expect(parsed).toEqual(
      expect.objectContaining({
        siteKey: 'amazon_ae',
        canonicalUrl: 'https://www.amazon.com/Canon-Digital-18-55mm-3-5-5-6-Renewed/dp/B0BHJHHJ1T',
        priceMinor: 105885,
        currency: 'AED',
        availability: 'in_stock'
      })
    );
  });

  it('keeps a product URL when Amazon canonical points at a /clp/ offer page', () => {
    const input = 'https://www.amazon.com/Canon-Digital-18-55mm-3-5-5-6-Renewed/dp/B0BHJHHJ1T';
    const html = `
      <html>
        <head>
          <link rel="canonical" href="https://www.amazon.com/clp/B0BHJHHJ1T" />
        </head>
        <body>
          <div id="titleSection">
            <span id="productTitle">Canon EOS Rebel T1i 15.1 MP CMOS Digital SLR Camera (Renewed)</span>
          </div>
          <div id="tp_price_update_feature_ww">
            <span id="tp_price_block_total_price_ww" class="a-price">
              <span class="a-offscreen">AED 229.00</span>
            </span>
          </div>
          <div id="availability">
            <span class="a-size-medium a-color-success primary-availability-message"> In Stock </span>
          </div>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('amazon_ae', input, html);

    expect(parsed).toEqual(expect.objectContaining({
      canonicalUrl: input,
      priceMinor: 22900,
      currency: 'AED',
      availability: 'in_stock',
      sku: 'B0BHJHHJ1T'
    }));
  });

  it('rewrites Amazon /clp/ URLs to a parseable product URL', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="https://www.amazon.com/clp/B0BHJHHJ1T" />
        </head>
        <body>
          <span id="productTitle">Canon EOS Rebel T1i 15.1 MP CMOS Digital SLR Camera (Renewed)</span>
          <div id="tp_price_update_feature_ww">
            <span id="tp_price_block_total_price_ww" class="a-price">
              <span class="a-offscreen">AED 229.00</span>
            </span>
          </div>
          <div id="availability">
            <span class="a-size-medium a-color-success primary-availability-message"> In Stock </span>
          </div>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('amazon_ae', 'https://www.amazon.com/clp/B0BHJHHJ1T', html);

    expect(parsed?.canonicalUrl).toBe('https://www.amazon.com/dp/B0BHJHHJ1T?th=1&psc=1');
    expect(parsed?.sku).toBe('B0BHJHHJ1T');
  });

  it('adds the variant query to a bare Amazon product URL', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="https://www.amazon.com/clp/B0BHJHHJ1T" />
        </head>
        <body>
          <span id="productTitle">Canon EOS Rebel T1i 15.1 MP CMOS Digital SLR Camera (Renewed)</span>
          <div id="tp_price_update_feature_ww">
            <span id="tp_price_block_total_price_ww" class="a-price">
              <span class="a-offscreen">AED 229.00</span>
            </span>
          </div>
          <div id="availability">
            <span class="a-size-medium a-color-success primary-availability-message"> In Stock </span>
          </div>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('amazon_ae', 'https://www.amazon.com/dp/B0BHJHHJ1T', html);

    expect(parsed?.canonicalUrl).toBe('https://www.amazon.com/dp/B0BHJHHJ1T?th=1&psc=1');
  });

  it('keeps a normal Amazon canonical product URL unchanged', () => {
    const canonical = 'https://www.amazon.ae/soundcore-Open-Ear-Headphones-Adjustable-Bluetooth/dp/B0DCZ2QFV8';
    const html = `
      <html>
        <head>
          <link rel="canonical" href="${canonical}" />
        </head>
        <body>
          <span id="productTitle">soundcore by Anker AeroFit 2 Open-Ear Headphones</span>
          <div id="tp_price_update_feature_ww">
            <span id="tp_price_block_total_price_ww" class="a-price">
              <span class="a-offscreen">AED 229.00</span>
            </span>
          </div>
          <div id="availability">
            <span class="a-size-medium a-color-success primary-availability-message"> In Stock </span>
          </div>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('amazon_ae', canonical, html);

    expect(parsed?.canonicalUrl).toBe(canonical);
    expect(parsed?.priceMinor).toBe(22900);
  });
  it('parses AYM WooCommerce variable product markup', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="https://ay-accessories.com/product/nolan-n120-1-classico-nobile-n-com-modular-helmet/" />
          <meta property="og:image" content="https://ay-accessories.com/wp-content/uploads/2025/12/N120-1313.jpg" />
        </head>
        <body>
          <div class="single-product-page entry-content product type-product instock product-type-variable">
            <h1 class="product_title entry-title wd-entities-title">Nolan N120-1 Classico Nobile N-Com Modular Helmet</h1>
            <div class="wd-single-price">
              <p class="price">
                <span class="woocommerce-Price-amount amount" aria-hidden="true">
                  <bdi>1,519&nbsp;<span class="woocommerce-Price-currencySymbol">&#x62f;.&#x625;</span></bdi>
                </span>
                <span aria-hidden="true">&ndash;</span>
                <span class="woocommerce-Price-amount amount" aria-hidden="true">
                  <bdi>1,559&nbsp;<span class="woocommerce-Price-currencySymbol">&#x62f;.&#x625;</span></bdi>
                </span>
                <span class="screen-reader-text">Price range: 1,519&#x62f;.&#x625; through 1,559&#x62f;.&#x625;</span>
              </p>
            </div>
            <form
              class="variations_form cart"
              data-product_variations="[{&quot;availability_html&quot;:&quot;&lt;p class=\\&quot;stock in-stock wd-style-default\\&quot;&gt;In stock&lt;/p&gt;&quot;,&quot;display_price&quot;:1519,&quot;image&quot;:{&quot;full_src&quot;:&quot;https://ay-accessories.com/wp-content/uploads/2025/12/N120-1313.jpg&quot;},&quot;is_in_stock&quot;:true,&quot;sku&quot;:&quot;N120-1[313]L&quot;}]"
            ></form>
          </div>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('ay_accessories', aymUrl, html);

    expect(parsed).toEqual(
      expect.objectContaining({
        siteKey: 'ay_accessories',
        canonicalUrl: aymUrl,
        title: 'Nolan N120-1 Classico Nobile N-Com Modular Helmet',
        sku: 'N120-1[313]L',
        imageUrl: 'https://ay-accessories.com/wp-content/uploads/2025/12/N120-1313.jpg',
        priceMinor: 151900,
        currency: 'AED',
        availability: 'in_stock'
      })
    );
  });

  it('parses the main AYM product price instead of earlier related-product prices', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="https://ay-accessories.com/product/axxis-ff122-hawk-sv-evo-sick-joke/" />
          <meta property="og:image" content="https://ay-accessories.com/wp-content/uploads/2024/09/Untitled-design-8.png" />
        </head>
        <body>
          <span class="price">
            <del aria-hidden="true"><span class="woocommerce-Price-amount amount"><bdi>359&nbsp;<span class="woocommerce-Price-currencySymbol">&#x62f;.&#x625;</span></bdi></span></del>
            <span class="screen-reader-text">Original price was: 359&nbsp;&#x62f;.&#x625;.</span>
            <ins aria-hidden="true"><span class="woocommerce-Price-amount amount"><bdi>269&nbsp;<span class="woocommerce-Price-currencySymbol">&#x62f;.&#x625;</span></bdi></span></ins>
            <span class="screen-reader-text">Current price is: 269&nbsp;&#x62f;.&#x625;.</span>
          </span>
          <h1 class="product_title entry-title wd-entities-title">AXXIS - FF122 HAWK SV EVO SICK JOKE</h1>
          <div class="vc_row wpb_row vc_inner vc_row-fluid">
            <div class="wpb_column vc_column_container vc_col-sm-12 wd-enabled-flex">
              <div class="vc_column-inner">
                <div class="wpb_wrapper">
                  <div class="wd-single-price wd-wpb text-left">
                    <p class="price">
                      <del aria-hidden="true"><span class="woocommerce-Price-amount amount"><bdi>549&nbsp;<span class="woocommerce-Price-currencySymbol">&#x62f;.&#x625;</span></bdi></span></del>
                      <span class="screen-reader-text">Original price was: 549&nbsp;&#x62f;.&#x625;.</span>
                      <ins aria-hidden="true"><span class="woocommerce-Price-amount amount"><bdi>412&nbsp;<span class="woocommerce-Price-currencySymbol">&#x62f;.&#x625;</span></bdi></span></ins>
                      <span class="screen-reader-text">Current price is: 412&nbsp;&#x62f;.&#x625;.</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('ay_accessories', 'https://ay-accessories.com/product/axxis-ff122-hawk-sv-evo-sick-joke/', html);

    expect(parsed).toEqual(
      expect.objectContaining({
        siteKey: 'ay_accessories',
        title: 'AXXIS - FF122 HAWK SV EVO SICK JOKE',
        imageUrl: 'https://ay-accessories.com/wp-content/uploads/2024/09/Untitled-design-8.png',
        priceMinor: 41200,
        currency: 'AED'
      })
    );
  });

  it('uses the selected AYM variation instead of another available size', () => {
    const html = `
      <html><body>
        <h1 class="product_title">Helmet</h1>
        <form data-product_variations="[{&quot;variation_id&quot;:11,&quot;attributes&quot;:{&quot;attribute_pa_size&quot;:&quot;M&quot;},&quot;display_price&quot;:500,&quot;is_in_stock&quot;:true,&quot;sku&quot;:&quot;HELMET-M&quot;},{&quot;variation_id&quot;:12,&quot;attributes&quot;:{&quot;attribute_pa_size&quot;:&quot;L&quot;},&quot;display_price&quot;:550,&quot;is_in_stock&quot;:true,&quot;sku&quot;:&quot;HELMET-L&quot;}]"></form>
      </body></html>
    `;

    const parsed = parseProductHtml('ay_accessories', aymUrl, html, {
      id: '12',
      label: 'Size: L',
      attributes: [{ name: 'Size', value: 'L' }]
    });

    expect(parsed).toEqual(
      expect.objectContaining({
        priceMinor: 55000,
        sku: 'HELMET-L',
        availability: 'in_stock',
        selectedVariant: { id: '12', label: 'Size: L', attributes: [{ name: 'Size', value: 'L' }] }
      })
    );
  });

  it('resolves a no-price out-of-stock AYM variation', () => {
    const html = `
      <html><body>
        <h1 class="product_title">Helmet</h1>
        <form data-product_variations="[{&quot;variation_id&quot;:13,&quot;attributes&quot;:{&quot;attribute_pa_size&quot;:&quot;L&quot;},&quot;is_in_stock&quot;:false,&quot;sku&quot;:&quot;HELMET-L&quot;}]"></form>
      </body></html>
    `;

    const parsed = parseProductHtml('ay_accessories', aymUrl, html, {
      id: '13',
      label: 'Size: L',
      attributes: [{ name: 'Size', value: 'L' }]
    });

    expect(parsed).toEqual(
      expect.objectContaining({
        priceMinor: undefined,
        availability: 'out_of_stock',
        selectedVariant: { id: '13', label: 'Size: L', attributes: [{ name: 'Size', value: 'L' }] }
      })
    );
  });

  it('resolves an unavailable Ounass size as out of stock', () => {
    const html = `
      <html><body><script>window.__OUNASS_DATA__={"pdp":{"name":"Dress","priceInAED":300,"outOfStock":false,"sizes":[{"sku":"DRESS-S","sizeCode":"S","priceInAED":300,"stock":2,"disabled":false},{"sku":"DRESS-M","sizeCode":"M","priceInAED":320,"stock":0,"disabled":true}]}};</script></body></html>
    `;

    const parsed = parseProductHtml('ounass', ounassUrl, html, {
      id: 'DRESS-M',
      label: 'Size: M',
      attributes: [{ name: 'Size', value: 'M' }]
    });

    expect(parsed).toEqual(
      expect.objectContaining({
        priceMinor: undefined,
        availability: 'out_of_stock',
        selectedVariant: { id: 'DRESS-M', label: 'Size: M', attributes: [{ name: 'Size', value: 'M' }] }
      })
    );
  });

  it('resolves a no-price out-of-stock Ounass size', () => {
    const html = `
      <html><body><script>window.__OUNASS_DATA__={"pdp":{"name":"Dress","priceInAED":300,"outOfStock":false,"sizes":[{"sku":"DRESS-M","sizeCode":"M","stock":0,"disabled":true}]}};</script></body></html>
    `;

    const parsed = parseProductHtml('ounass', ounassUrl, html, {
      id: 'DRESS-M',
      label: 'Size: M',
      attributes: [{ name: 'Size', value: 'M' }]
    });

    expect(parsed).toEqual(
      expect.objectContaining({
        priceMinor: undefined,
        availability: 'out_of_stock',
        selectedVariant: { id: 'DRESS-M', label: 'Size: M', attributes: [{ name: 'Size', value: 'M' }] }
      })
    );
  });

  it('resolves the selected Level Shoes size instead of the page price', () => {
    const html = `
      <script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"productDetails":{"name":"Sneaker","rawSalePrice":470,"sku":"PARENT","sizeOptions":[{"sku":"SHOE-42","label":"EU 42","rawSalePrice":470,"isInStock":true},{"sku":"SHOE-43","label":"EU 43","rawSalePrice":490,"isInStock":true}]}}}}</script>
    `;

    const parsed = parseProductHtml('level_shoes', 'https://www.levelshoes.com/example.html', html, {
      id: 'SHOE-43',
      label: 'Size: EU 43',
      attributes: [{ name: 'Size', value: 'EU 43' }]
    });

    expect(parsed).toEqual(
      expect.objectContaining({
        priceMinor: 49000,
        sku: 'SHOE-43',
        selectedVariant: { id: 'SHOE-43', label: 'Size: EU 43', attributes: [{ name: 'Size', value: 'EU 43' }] }
      })
    );
  });

  it('offers the available sizes from the reported Level Shoes product payload', () => {
    const html = `
      <script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"productDetails":{"id":1166245,"name":"GEL-KINETIC FLUENT sneakers","rawSalePrice":810,"sku":"0D7VYB"},"__APOLLO_STATE__":{"ProductDetails:1166245":{"detail":{"sizeOptions":[{"sku":"095927913494","label":"37","rawSalePrice":810,"isInStock":false},{"sku":"095927913502","label":"42","rawSalePrice":810,"isInStock":true},{"sku":"095927914522","label":"48","rawSalePrice":810,"isInStock":true}]}}}}}}</script>
    `;

    const parsed = parseProductHtml(
      'level_shoes',
      'https://www.levelshoes.com/asics-gel-kinetic-fluent-sneakers-beige-fabric-low-tops-0d7vyb.html',
      html
    );

    expect(parsed?.variants).toEqual([
      expect.objectContaining({ id: '095927913494', label: 'Size: 37', priceMinor: 81000, availability: 'out_of_stock' }),
      expect.objectContaining({ id: '095927913502', label: 'Size: 42', priceMinor: 81000, availability: 'in_stock' }),
      expect.objectContaining({ id: '095927914522', label: 'Size: 48', priceMinor: 81000, availability: 'in_stock' })
    ]);
  });

  it('offers Nike sizes only when the original page provides a variant ID, price, and stock state', () => {
    const html = `
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Nike Club Pants","sku":"NKIB8369-010","offers":{"@type":"Offer","price":"149","priceCurrency":"AED","availability":"https://schema.org/InStock"}}</script>
      <button class="color-attribute" aria-label="Select Color Black" data-attr-value="101" data-attr-display-value="Black" data-pid="NKIB8369-010"></button>
      <button class="size-attribute" aria-label="Select Size XS" data-attr-value="NIKE_APPAREL_MENS_XS" data-attr-display-value="XS" data-pid="197863943381" disabled></button>
      <button class="size-attribute" aria-label="Select Size M" data-attr-value="NIKE_APPAREL_MENS_M" data-attr-display-value="M" data-pid="197863920580"></button>
      <button class="size-attribute" aria-label="Select Size L" data-attr-value="NIKE_APPAREL_MENS_L" data-attr-display-value="L" data-pid="197863918495"></button>
    `;

    const parsed = parseProductHtml('nike_uae', 'https://www.nike.ae/en/example/NKIB8369-010.html', html);

    expect(parsed?.variants).toEqual([
      expect.objectContaining({ id: '197863943381', label: 'Size: XS', priceMinor: 14900, availability: 'out_of_stock' }),
      expect.objectContaining({ id: '197863920580', label: 'Size: M', priceMinor: 14900, availability: 'in_stock' }),
      expect.objectContaining({ id: '197863918495', label: 'Size: L', priceMinor: 14900, availability: 'in_stock' })
    ]);
  });

  it('uses the saved Nike source variant ID instead of another available size', () => {
    const html = `
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Nike Club Pants","offers":{"@type":"Offer","price":"149","priceCurrency":"AED","availability":"https://schema.org/InStock"}}</script>
      <button class="size-attribute" aria-label="Select Size M" data-attr-value="NIKE_APPAREL_MENS_M" data-attr-display-value="M" data-pid="197863920580"></button>
      <button class="size-attribute" aria-label="Select Size L" data-attr-value="NIKE_APPAREL_MENS_L" data-attr-display-value="L" data-pid="197863918495"></button>
    `;

    const parsed = parseProductHtml('nike_uae', 'https://www.nike.ae/en/example/NKIB8369-010.html', html, {
      id: '197863918495',
      label: 'Size: L',
      attributes: [{ name: 'Size', value: 'L' }]
    });

    expect(parsed).toEqual(
      expect.objectContaining({
        sku: '197863918495',
        priceMinor: 14900,
        selectedVariant: { id: '197863918495', label: 'Size: L', attributes: [{ name: 'Size', value: 'L' }] }
      })
    );
  });

  it('offers Sun & Sand Sports sizes from its static source option values', () => {
    const html = `
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Swimming Shorts","sku":"SD8-00236417360","offers":{"@type":"Offer","price":"129","priceCurrency":"AED","availability":"https://schema.org/InStock"}}</script>
      <button class="size-attribute" aria-label="Select Size S" data-attr-value="SPDO_APPAREL_MENS_S" data-attr-display-value="S"></button>
      <button class="size-attribute" aria-label="Select Size M" data-attr-value="SPDO_APPAREL_MENS_M" data-attr-display-value="M"></button>
      <button class="size-attribute m-disabled" aria-label="Select Size L" data-attr-value="SPDO_APPAREL_MENS_L" data-attr-display-value="L" disabled></button>
    `;

    const parsed = parseProductHtml('sun_sand_sports', 'https://en-ae.sssports.com/example/SD8-00236417360.html', html);

    expect(parsed?.variants).toEqual([
      expect.objectContaining({ id: 'SPDO_APPAREL_MENS_S', label: 'Size: S', priceMinor: 12900, availability: 'in_stock' }),
      expect.objectContaining({ id: 'SPDO_APPAREL_MENS_M', label: 'Size: M', priceMinor: 12900, availability: 'in_stock' }),
      expect.objectContaining({ id: 'SPDO_APPAREL_MENS_L', label: 'Size: L', priceMinor: 12900, availability: 'out_of_stock' })
    ]);
  });

  it('offers Adidas sizes from static option IDs and marks disabled sizes out of stock', () => {
    const html = `
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Adizero EVO SL Shoes","sku":"KI6901","offers":{"@type":"Offer","price":"699","priceCurrency":"AED","availability":"https://schema.org/InStock"}}</script>
      <div class="size-radio disabled"><input type="hidden" class="radio-input_attID" value="KI6901_580"><label><input type="radio" disabled><span class="size-value">39 1/3</span></label></div>
      <div class="size-radio"><input type="hidden" class="radio-input_attID" value="KI6901_590"><label><input type="radio"><span class="size-value">40</span></label></div>
      <div class="size-radio"><input type="hidden" class="radio-input_attID" value="KI6901_600"><label><input type="radio"><span class="size-value">40 2/3</span></label></div>
    `;

    const parsed = parseProductHtml('adidas', 'https://www.adidas.ae/en/adizero-evo-sl-shoes/KI6901.html', html);

    expect(parsed?.variants).toEqual([
      expect.objectContaining({ id: 'KI6901_580', label: 'Size: 39 1/3', priceMinor: 69900, availability: 'out_of_stock' }),
      expect.objectContaining({ id: 'KI6901_590', label: 'Size: 40', priceMinor: 69900, availability: 'in_stock' }),
      expect.objectContaining({ id: 'KI6901_600', label: 'Size: 40 2/3', priceMinor: 69900, availability: 'in_stock' })
    ]);
  });

  it('offers PUMA sizes from initial-page option IDs and stock labels', () => {
    const html = `
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"H-Street Premium Sneakers Unisex","sku":"403777_02","image":["https://images.puma.com/403777-02.png"],"offers":{"@type":"Offer","price":"299","priceCurrency":"AED","availability":"https://schema.org/InStock","url":"https://ae.puma.com/ae/en/pd/h-street-premium-sneakers-unisex/403777.html"}}</script>
      <a data-testid="sf-sizetile" aria-label="Size EU 42" value="0240" href="/ae/en/pd/h-street-premium-sneakers-unisex/403777.html?color=02&amp;size=0240"><p>EU 42</p></a>
      <a data-testid="sf-sizetile" aria-label="Size EU 42.5 out of stock" value="0250" href="/ae/en/pd/h-street-premium-sneakers-unisex/403777.html?color=02&amp;size=0250"><p>EU 42.5</p></a>
      <a data-testid="sf-sizetile" aria-label="Size EU 43" value="0260" href="/ae/en/pd/h-street-premium-sneakers-unisex/403777.html?color=02&amp;size=0260"><p>EU 43</p></a>
    `;

    const parsed = parseProductHtml('puma_uae', pumaUrl, html);

    expect(parsed).toEqual(expect.objectContaining({
      siteKey: 'puma_uae',
      canonicalUrl: pumaUrl,
      title: 'H-Street Premium Sneakers Unisex',
      sku: '403777_02',
      priceMinor: 29900,
      currency: 'AED',
      availability: 'in_stock'
    }));
    expect(parsed?.variants).toEqual([
      expect.objectContaining({ id: '0240', label: 'Size: EU 42', priceMinor: 29900, availability: 'in_stock' }),
      expect.objectContaining({ id: '0250', label: 'Size: EU 42.5', priceMinor: 29900, availability: 'out_of_stock' }),
      expect.objectContaining({ id: '0260', label: 'Size: EU 43', priceMinor: 29900, availability: 'in_stock' })
    ]);
  });

  it('resolves the exact saved PUMA size from its source option ID', () => {
    const html = `
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"H-Street Premium Sneakers Unisex","sku":"403777_02","offers":{"@type":"Offer","price":"299","priceCurrency":"AED","availability":"https://schema.org/InStock"}}</script>
      <a data-testid="sf-sizetile" aria-label="Size EU 42" value="0240"><p>EU 42</p></a>
      <a data-testid="sf-sizetile" aria-label="Size EU 43" value="0260"><p>EU 43</p></a>
    `;

    const parsed = parseProductHtml('puma_uae', pumaUrl, html, {
      id: '0260',
      label: 'Size: EU 43',
      attributes: [{ name: 'Size', value: 'EU 43' }]
    });

    expect(parsed).toEqual(expect.objectContaining({
      sku: '0260',
      selectedVariant: {
        id: '0260',
        label: 'Size: EU 43',
        attributes: [{ name: 'Size', value: 'EU 43' }]
      }
    }));
  });

  it('uses Decathlon ProductJson variants for the chosen exact store option', () => {
    const html = `
      <script id="ProductJson" type="application/json">{
        "id": 8741542887614,
        "title": "Men’s Modular and Durable Mountain Trekking Trousers MT100",
        "featured_image": "//decathlon.ae/cdn/shop/files/trousers.jpg",
        "options": ["Model Code", "Size", "Color"],
        "variants": [
          {"id": 46478949187774, "option1": "8666242", "option2": "UK31\\u0022 / FR 40 (L33)", "option3": "carbon grey", "sku": "4393052", "available": true, "price": 16500, "featured_image": {"src": "//decathlon.ae/cdn/shop/files/trousers.jpg"}},
          {"id": 46478949253310, "option1": "8666242", "option2": "UK34\\u0022 / FR 44 (L34)", "option3": "carbon grey", "sku": "4402417", "available": false, "price": 16500}
        ]
      }</script>
    `;

    const parsed = parseProductHtml('decathlon_uae', decathlonUrl, html);

    expect(parsed).toEqual(expect.objectContaining({
      siteKey: 'decathlon_uae',
      canonicalUrl: decathlonUrl,
      title: 'Men’s Modular and Durable Mountain Trekking Trousers MT100',
      priceMinor: 16500,
      currency: 'AED',
      availability: 'in_stock',
      sku: '4393052'
    }));
    expect(parsed?.variants).toEqual([
      expect.objectContaining({
        id: '46478949187774',
        label: expect.stringContaining('Size: UK31" / FR 40 (L33)'),
        priceMinor: 16500,
        availability: 'in_stock'
      }),
      expect.objectContaining({ id: '46478949253310', availability: 'out_of_stock' })
    ]);

    const selected = parseProductHtml('decathlon_uae', decathlonUrl, html, {
      id: '46478949253310',
      label: 'Model Code: 8666242 Â· Size: UK34" / FR 44 (L34) Â· Color: carbon grey',
      attributes: [
        { name: 'Model Code', value: '8666242' },
        { name: 'Size', value: 'UK34" / FR 44 (L34)' },
        { name: 'Color', value: 'carbon grey' }
      ]
    });

    expect(selected).toEqual(expect.objectContaining({
      priceMinor: undefined,
      availability: 'out_of_stock',
      sku: '4402417',
      selectedVariant: expect.objectContaining({ id: '46478949253310' })
    }));

    const incompleteRecordHtml = html.replace('"available": false, "price": 16500', '"price": 16500');
    expect(parseProductHtml('decathlon_uae', decathlonUrl, incompleteRecordHtml)?.variants).toBeUndefined();
  });

  it('does not treat a Shopify product page with theme 404-like strings as missing', () => {
    const html = `
      <img src="//decathlon.ae/cdn/shop/files/jersey.jpg?width=404" alt="Germany 26 Home Replica Jersey" />
      <script>console.error('Product section not found for variant price updates');</script>
      <script id="ProductJson" type="application/json">{"id":123456,"title":"Germany 26 Home Replica Jersey, White","options":["Size"],"price":25000,"available":true,"variants":[{"id":111,"price":25000,"available":true,"options":["XL"]}]}</script>
    `;

    expect(parseProductHtml('decathlon_uae', decathlonUrl, html)).toEqual(expect.objectContaining({
      siteKey: 'decathlon_uae',
      title: 'Germany 26 Home Replica Jersey, White',
      priceMinor: 25000,
      availability: 'in_stock'
    }));
  });

  it('still treats a genuine 404 page as a missing product', () => {
    const html = '<html><body><h1>404</h1><img src="/missing.png" alt="404 page" /></body></html>';
    expect(parseProductHtml('noon', noonUrl, html)).toBeUndefined();
  });

  it('uses Salomon Shopify variant records for the chosen exact size', () => {
    const html = `
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"AERO BLAZE 2","image":"https://salomongcc.com/shoe.jpg","offers":{"@type":"Offer","price":"455.00","priceCurrency":"AED","availability":"https://schema.org/InStock"}}</script>
      <fieldset><input name="Color" value="White" /></fieldset>
      <fieldset><input name="Size (UK)" value="8" /></fieldset>
      <fieldset><input name="Color-mobile" value="White" /></fieldset>
      <fieldset><input name="Size (UK)-mobile" value="8" /></fieldset>
      <script type="application/json">[
        {"id":46178301018368,"option1":"White","option2":"8","sku":"L474261008","available":false,"price":45500,"featured_image":{"src":"//salomongcc.com/size-8.jpg"}},
        {"id":46178301051136,"option1":"White","option2":"8.5","sku":"L474261008.5","available":true,"price":45500,"featured_image":{"src":"//salomongcc.com/size-8-5.jpg"}}
      ]</script>
    `;

    const parsed = parseProductHtml('salomon_gcc', salomonUrl, html);

    expect(parsed).toEqual(expect.objectContaining({
      siteKey: 'salomon_gcc',
      canonicalUrl: salomonUrl,
      title: 'AERO BLAZE 2',
      priceMinor: 45500,
      currency: 'AED',
      availability: 'in_stock',
      sku: 'L474261008.5'
    }));
    expect(parsed?.variants).toEqual([
      expect.objectContaining({
        id: '46178301018368',
        label: 'Color: White · Size (UK): 8',
        priceMinor: 45500,
        availability: 'out_of_stock',
        imageUrl: 'https://salomongcc.com/size-8.jpg'
      }),
      expect.objectContaining({
        id: '46178301051136',
        availability: 'in_stock'
      })
    ]);

    const selected = parseProductHtml('salomon_gcc', salomonUrl, html, {
      id: '46178301018368',
      label: 'Color: White · Size (UK): 8',
      attributes: [
        { name: 'Color', value: 'White' },
        { name: 'Size (UK)', value: '8' }
      ]
    });

    expect(selected).toEqual(expect.objectContaining({
      priceMinor: undefined,
      availability: 'out_of_stock',
      sku: 'L474261008',
      selectedVariant: expect.objectContaining({ id: '46178301018368' })
    }));
  });

  it('keeps Noon page-level when the initial response has labels but no stable source option ID', () => {
    const html = `
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Anzarun Lite","sku":"N44137847V","offers":{"@type":"Offer","price":"97","priceCurrency":"AED","availability":"https://schema.org/InStock"}}</script>
      <a class="optionButton disabled oos">38 EU</a><a class="optionButton active">36 EU</a>
    `;

    expect(parseProductHtml('noon', noonUrl, html)?.variants).toBeUndefined();
  });

  it('keeps sources without complete static option records on page-level tracking', () => {
    const html = `
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Example product","sku":"SKU-1","offers":{"@type":"Offer","price":"100","priceCurrency":"AED","availability":"https://schema.org/InStock"}}</script>
    `;
    const pageLevelSources: SiteKey[] = ['noon', 'nike_uae', 'sun_sand_sports', 'amazon_ae', 'adidas', 'puma_uae', 'decathlon_uae', 'salomon_gcc', 'sephora_uae', 'faces_uae', 'brands_for_less', 'namshi', 'sharaf_dg'];

    for (const siteKey of pageLevelSources) {
      expect(parseProductHtml(siteKey, 'https://example.com/product', html)?.variants).toBeUndefined();
    }
  });

  it('parses Sephora UAE product JSON-LD and retains shade products at page level', () => {
    const html = `
      <link rel="canonical" href="https://www.sephora.me/ae-en/p/dior-addict-glass-lipstick-ultra-shine-and-hydrating-lip-gloss-stick/P1000214119" />
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Dior Addict Glass Lipstick","sku":"811716","image":"https://img-product.sephora.me/811716.jpeg","offers":{"@type":"Offer","price":"215","priceCurrency":"AED","availability":"InStock"}}</script>
      <script>window.product={"c_variantsInfo":[{"product_id":"811716","c_variation_attribute_name":"194 Sparkly Dice","c_price":215}]};</script>
    `;

    expect(parseProductHtml('sephora_uae', sephoraUrl, html)).toEqual(expect.objectContaining({
      siteKey: 'sephora_uae',
      title: 'Dior Addict Glass Lipstick',
      sku: '811716',
      priceMinor: 21500,
      currency: 'AED',
      availability: 'in_stock'
    }));
  });

  it('parses Faces UAE product JSON-LD and retains shade products at page level', () => {
    const html = `
      <link rel="canonical" href="${facesUrl}" />
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Dior Addict Glass Ultra-Shine and Hydrating Stick","sku":"009117909944","image":"https://www.faces.ae/images/009117909944.jpg","color":{"name":"194 Sparkly Dice"},"offers":{"@type":"Offer","price":"215.00","priceCurrency":"AED","availability":"http://schema.org/InStock"}}</script>
      <button data-attr="color" data-attr-value="194_sparkly_dice" data-pid="009117909944">194 Sparkly Dice</button>
    `;

    expect(parseProductHtml('faces_uae', facesUrl, html)).toEqual(expect.objectContaining({
      siteKey: 'faces_uae',
      title: 'Dior Addict Glass Ultra-Shine and Hydrating Stick',
      sku: '009117909944',
      priceMinor: 21500,
      currency: 'AED',
      availability: 'in_stock'
    }));
  });

  it('parses Adidas.ae JSON-LD product data', () => {
    const html = `
      <html>
        <head>
          <meta property="og:title" content="adidas Adicolor Classics 3-Stripes Hoodie - Black | adidas UAE" />
          <meta property="og:image" content="https://assets.adidas.com/images/h_840,f_auto,q_auto,fl_lossy,c_fill,g_auto/abc123def456_9366/Adicolor_Classics_3-Stripes_Hoodie_Black_IX7573_01_laydown.jpg" />
          <link rel="canonical" href="https://www.adidas.ae/en/adicolor-classics-3-stripes-hoodie/IX7573.html" />
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Product",
              "name": "Adicolor Classics 3-Stripes Hoodie",
              "sku": "IX7573",
              "image": "https://assets.adidas.com/images/h_840,f_auto,q_auto,fl_lossy,c_fill,g_auto/abc123def456_9366/Adicolor_Classics_3-Stripes_Hoodie_Black_IX7573_01_laydown.jpg",
              "offers": {
                "@type": "Offer",
                "price": "299.00",
                "priceCurrency": "AED",
                "availability": "https://schema.org/InStock",
                "url": "https://www.adidas.ae/en/adicolor-classics-3-stripes-hoodie/IX7573.html"
              }
            }
          </script>
        </head>
      </html>
    `;

    const parsed = parseProductHtml('adidas', adidasUrl, html);

    expect(parsed).toEqual(
      expect.objectContaining({
        siteKey: 'adidas',
        canonicalUrl: adidasUrl,
        title: 'Adicolor Classics 3-Stripes Hoodie',
        sku: 'IX7573',
        imageUrl: 'https://assets.adidas.com/images/h_840,f_auto,q_auto,fl_lossy,c_fill,g_auto/abc123def456_9366/Adicolor_Classics_3-Stripes_Hoodie_Black_IX7573_01_laydown.jpg',
        priceMinor: 29900,
        currency: 'AED',
        availability: 'in_stock'
      })
    );
  });

  it('falls back to adidas-specific parser when structured data availability is unknown', () => {
    const html = `
      <html>
        <head>
          <meta property="og:title" content="Adicolor Classics 3-Stripes Hoodie - Black" />
          <meta property="og:image" content="https://assets.adidas.com/images/abc123.jpg" />
          <link rel="canonical" href="https://www.adidas.ae/en/adicolor-classics-3-stripes-hoodie/IX7573.html" />
        </head>
        <body>
          <h1 class="product-name">Adicolor Classics 3-Stripes Hoodie</h1>
          <div class="sales-price">AED 299.00</div>
          <div data-pid="IX7573" data-available="true">
            <button class="add-to-bag">Add to Bag</button>
          </div>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('adidas', adidasUrl, html);

    expect(parsed).toEqual(
      expect.objectContaining({
        siteKey: 'adidas',
        title: 'Adicolor Classics 3-Stripes Hoodie',
        sku: 'IX7573',
        priceMinor: 29900,
        currency: 'AED',
        availability: 'in_stock'
      })
    );
  });

  it('keeps a structured Adidas price while using the page out-of-stock signal', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="https://www.adidas.ae/en/adizero-evo-sl-shoes/KI6901.html" />
          <script type="application/ld+json">
            {"@context":"https://schema.org","@type":"Product","name":"Adizero EVO SL Shoes","sku":"KI6901","offers":{"@type":"Offer","price":"699.00","priceCurrency":"AED"}}
          </script>
        </head>
        <body><div class="out-of-stock">Sold out</div></body>
      </html>
    `;

    const parsed = parseProductHtml('adidas', adidasUrl, html);

    expect(parsed).toEqual(
      expect.objectContaining({
        title: 'Adizero EVO SL Shoes',
        priceMinor: 69900,
        currency: 'AED',
        availability: 'out_of_stock'
      })
    );
  });

  it('parses an adidas OOS product from JSON-LD', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="https://www.adidas.ae/en/ultraboost-1-0-shoes/IH1234.html" />
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Product",
              "name": "Ultraboost 1.0 Shoes",
              "sku": "IH1234",
              "offers": {
                "@type": "Offer",
                "price": "699.00",
                "priceCurrency": "AED",
                "availability": "https://schema.org/OutOfStock"
              }
            }
          </script>
        </head>
      </html>
    `;

    const parsed = parseProductHtml('adidas', 'https://www.adidas.ae/en/ultraboost-1-0-shoes/IH1234.html', html);

    expect(parsed).toEqual(
      expect.objectContaining({
        siteKey: 'adidas',
        title: 'Ultraboost 1.0 Shoes',
        availability: 'out_of_stock'
      })
    );
  });

  it('parses BFL product from __NEXT_DATA__ SSR payload', () => {
    const html = `
      <html>
        <head>
          <meta property="og:title" content="Women Paisley Print Tiered Dress, Multicolor | Brands For Less" />
          <meta property="og:image" content="https://f.bflcdn.com/t_pl/f_auto,q_auto/products/26/3/3607171932634_1.JPG" />
          <link rel="canonical" href="https://www.brandsforless.com/en-ae/women-paisley-print-tiered-dress-multicolor/1966137/p/" />
        </head>
        <body>
          <script id="__NEXT_DATA__" type="application/json">
            {
              "props": {
                "pageProps": {
                  "product": {
                    "id": "1966137",
                    "name": "Women Paisley Print Tiered Dress, Multicolor",
                    "price": "397",
                    "priceInAED": "397",
                    "inStock": true,
                    "images": [{"url": "https://f.bflcdn.com/t_pl/f_auto,q_auto/products/26/3/3607171932634_1.JPG"}]
                  }
                }
              }
            }
          </script>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('brands_for_less', bflUrl, html);

    expect(parsed).toEqual(
      expect.objectContaining({
        siteKey: 'brands_for_less',
        title: 'Women Paisley Print Tiered Dress, Multicolor',
        sku: '1966137',
        imageUrl: 'https://f.bflcdn.com/t_pl/f_auto,q_auto/products/26/3/3607171932634_1.JPG',
        priceMinor: 39700,
        currency: 'AED',
        availability: 'in_stock'
      })
    );
  });

  it('falls back to meta tags when BFL __NEXT_DATA__ is missing', () => {
    const html = `
      <html>
        <head>
          <meta property="og:title" content="Women Velvet Mini Dress, Black | Brands For Less" />
          <meta property="og:image" content="https://f.bflcdn.com/products/26/3/3607171841233_1.JPG" />
          <meta property="product:price:amount" content="224" />
          <meta property="product:price:currency" content="AED" />
          <link rel="canonical" href="https://www.brandsforless.com/en-ae/women-velvet-mini-dress-black/1967170/p/" />
        </head>
        <body>
          <h1 class="product_title">Women Velvet Mini Dress, Black</h1>
          <button>Add to Bag</button>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('brands_for_less', 'https://www.brandsforless.com/en-ae/women-velvet-mini-dress-black/1967170/p/', html);

    expect(parsed).toEqual(
      expect.objectContaining({
        siteKey: 'brands_for_less',
        title: 'Women Velvet Mini Dress, Black',
        priceMinor: 22400,
        currency: 'AED',
        availability: 'in_stock'
      })
    );
  });

  it('keeps Namshi page-level when no complete source size options are present', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="${namshiUrl}" />
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Product",
              "name": "CUBS Coffe & Latte School Bag",
              "sku": "Z1B600DEEEF175635CCC9Z",
              "image": "https://example.com/cubs-school-bag.jpg",
              "offers": {
                "@type": "Offer",
                "price": "59",
                "priceCurrency": "AED",
                "availability": "https://schema.org/InStock",
                "url": "${namshiUrl}"
              }
            }
          </script>
        </head>
      </html>
    `;

    const parsed = parseProductHtml('namshi', namshiUrl, html);

    expect(parsed).toEqual(expect.objectContaining({
      siteKey: 'namshi',
      canonicalUrl: namshiUrl,
      title: 'CUBS Coffe & Latte School Bag',
      sku: 'Z1B600DEEEF175635CCC9Z',
      imageUrl: 'https://example.com/cubs-school-bag.jpg',
      priceMinor: 5900,
      currency: 'AED',
      availability: 'in_stock'
    }));
    expect(parsed?.variants).toBeUndefined();
  });

  it('parses Namshi source size controls for footwear and apparel', () => {
    const sneakerHtml = `
      <html>
        <head>
          <link rel="canonical" href="${namshiSneakerUrl}" />
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Product",
              "name": "Toman Men's Casual Walking Sneakers - Navy",
              "sku": "Z40ADBF0F599E4C1E1EE4Z",
              "offers": {
                "@type": "Offer",
                "price": "219",
                "priceCurrency": "AED",
                "availability": "https://schema.org/InStock"
              }
            }
          </script>
        </head>
        <body>
          <section aria-label="Select Size">
            <button class="size-option" data-testid="size-option" data-size="40" data-variant-id="Z40ADBF0F599E4C1E1EE4Z-40">40</button>
            <button class="size-option" data-testid="size-option" data-size="41" data-variant-id="Z40ADBF0F599E4C1E1EE4Z-41" disabled>41</button>
            <button class="size-option" data-testid="size-option" data-size="42" data-variant-id="Z40ADBF0F599E4C1E1EE4Z-42">42</button>
          </section>
          <p>Low Stock</p>
        </body>
      </html>
    `;

    const parsedSneaker = parseProductHtml('namshi', namshiSneakerUrl, sneakerHtml);

    expect(parsedSneaker?.variants).toEqual([
      expect.objectContaining({
        id: 'Z40ADBF0F599E4C1E1EE4Z-40',
        label: 'Size: 40',
        priceMinor: 21900,
        availability: 'in_stock',
        url: namshiSneakerUrl
      }),
      expect.objectContaining({
        id: 'Z40ADBF0F599E4C1E1EE4Z-41',
        label: 'Size: 41',
        availability: 'out_of_stock'
      }),
      expect.objectContaining({
        id: 'Z40ADBF0F599E4C1E1EE4Z-42',
        label: 'Size: 42',
        availability: 'in_stock'
      })
    ]);

    const apparelHtml = `
      <html>
        <head>
          <link rel="canonical" href="${namshiHnmUrl}" />
          <meta property="og:title" content="H&amp;M Regular Fit Polo shirt" />
          <meta property="product:price:amount" content="90" />
          <meta property="product:price:currency" content="AED" />
        </head>
        <body>
          <h1>Regular Fit Polo shirt</h1>
          <div data-testid="select-size">
            <button data-testid="size-option" data-size="XS" data-variant-id="Z84E3A268529162948948Z-XS">XS</button>
            <button data-testid="size-option" data-size="M" data-variant-id="Z84E3A268529162948948Z-M">M</button>
            <button data-testid="size-option" data-size="XL" data-variant-id="Z84E3A268529162948948Z-XL" aria-disabled="true">XL</button>
          </div>
          <button>Add To Bag</button>
        </body>
      </html>
    `;

    expect(parseProductHtml('namshi', namshiHnmUrl, apparelHtml)?.variants).toEqual([
      expect.objectContaining({ id: 'Z84E3A268529162948948Z-XS', label: 'Size: XS', availability: 'in_stock' }),
      expect.objectContaining({ id: 'Z84E3A268529162948948Z-M', label: 'Size: M', availability: 'in_stock' }),
      expect.objectContaining({ id: 'Z84E3A268529162948948Z-XL', label: 'Size: XL', availability: 'out_of_stock' })
    ]);
  });

  it('parses Centrepoint source size controls for apparel and footwear', () => {
    const tshirtHtml = `
      <html>
        <head>
          <link rel="canonical" href="${centrepointTshirtUrl}" />
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Product",
              "name": "Splash Basics Plain Regular Fit Crew Neck T-shirt with Short Sleeves",
              "sku": "8600471",
              "image": "https://media.centrepointstores.com/i/centrepoint/8600471.jpg",
              "color": "White",
              "offers": {
                "@type": "Offer",
                "price": "22",
                "priceCurrency": "AED",
                "availability": "https://schema.org/InStock",
                "url": "${centrepointTshirtUrl}"
              }
            }
          </script>
        </head>
        <body>
          <button class="color-position-0 activeBorder" id="01T" value="8600471" name="White">
            <img alt="variant_img" src="https://media.centrepointstores.com/i/centrepoint/8600471.jpg" />
          </button>
          <button class="color-position-0 Mui-disabled Mui-disabled-lmg" id="166455488" value="XS" name="166455488"><div>XS</div></button>
          <button class="color-position-1" id="166455489" value="S" name="166455489"><div>S</div></button>
          <button class="color-position-2 disabledStock" id="166455490" value="M" name="166455490"><div>M</div></button>
        </body>
      </html>
    `;

    const shoeHtml = `
      <html>
        <head>
          <link rel="canonical" href="${centrepointShoeUrl}" />
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Product",
              "name": "Le Confort Men Slip-On Ankle Sneakers",
              "sku": "24SS220-DBLACK",
              "offers": {
                "@type": "Offer",
                "price": "129",
                "priceCurrency": "AED",
                "availability": "https://schema.org/InStock",
                "url": "${centrepointShoeUrl}"
              }
            }
          </script>
        </head>
        <body>
          <button class="color-position-0 activeBorder" id="01S" value="24SS220-DBLACK" name="Black"><img alt="variant_img" /></button>
          <button class="color-position-0" id="168988440" value="40" name="168988440"><div>40</div></button>
          <button class="color-position-1 Mui-disabled Mui-disabled-lmg" id="168988441" value="41" name="168988441"><div>41</div></button>
          <button class="color-position-2" id="168988442" value="42" name="168988442"><div>42</div></button>
        </body>
      </html>
    `;

    expect(parseProductHtml('centrepoint_uae', centrepointTshirtUrl, tshirtHtml)?.variants).toEqual([
      expect.objectContaining({ id: '166455488', label: 'Size: XS', availability: 'out_of_stock', url: centrepointTshirtUrl }),
      expect.objectContaining({ id: '166455489', label: 'Size: S', availability: 'in_stock', url: centrepointTshirtUrl }),
      expect.objectContaining({ id: '166455490', label: 'Size: M', availability: 'out_of_stock', url: centrepointTshirtUrl })
    ]);
    expect(parseProductHtml('centrepoint_uae', centrepointShoeUrl, shoeHtml)?.variants).toEqual([
      expect.objectContaining({ id: '168988440', label: 'Size: 40', availability: 'in_stock' }),
      expect.objectContaining({ id: '168988441', label: 'Size: 41', availability: 'out_of_stock' }),
      expect.objectContaining({ id: '168988442', label: 'Size: 42', availability: 'in_stock' })
    ]);
  });

  it('tracks a Centrepoint color-only product without inventing size options', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="${centrepointSunglassesUrl}" />
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Product",
              "name": "Lee Cooper Polarized 60 MM Navigator Sunglasses LC1001C03",
              "sku": "167009212",
              "color": "Black",
              "offers": {
                "@type": "Offer",
                "price": "265",
                "priceCurrency": "AED",
                "availability": "https://schema.org/InStock",
                "url": "${centrepointSunglassesUrl}"
              }
            }
          </script>
        </head>
        <body>
          <button class="color-position-0 activeBorder" id="01G" value="167009212" name="Black"><img alt="variant_img" /></button>
          <button id="2" value="2">2</button>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('centrepoint_uae', centrepointSunglassesUrl, html);

    expect(parsed?.variants).toEqual([
      expect.objectContaining({
        id: '167009212',
        label: 'Color: Black',
        attributes: [{ name: 'Color', value: 'Black' }],
        priceMinor: 26500,
        availability: 'in_stock',
        url: centrepointSunglassesUrl
      })
    ]);
  });

  it('parses Sharaf DG product metadata and source-linked configurations', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="${sharafDgUrl}" />
          <meta property="og:title" content="Samsung Galaxy S25 FE 5G 512GB 8GB RAM Navy Dual Sim Smartphone" />
          <meta property="og:image" content="https://pimcdn.sharafdg.com/samsung-galaxy-s25-fe.jpg" />
          <meta property="product:price:amount" content="2099.23" />
          <meta property="product:price:currency" content="AED" />
        </head>
        <body>
          <h1>Samsung Galaxy S25 FE 5G 512GB 8GB RAM Navy Dual Sim Smartphone</h1>
          <p>Item S500953663</p>
          <p>Color: <span>Navy</span></p>
          <div data-product-options>
            <div data-option-name="Color">
              <a class="product-option" data-option-name="Color" data-price="2099.23" data-availability="in_stock" href="https://uae.sharafdg.com/product/samsung-galaxy-s25-fe-5g-512gb-8gb-ram-white-dual-sim-smartphone/">White</a>
            </div>
          </div>
          <button>Add to Cart</button>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('sharaf_dg', sharafDgUrl, html);

    expect(parsed).toEqual(expect.objectContaining({
      siteKey: 'sharaf_dg',
      canonicalUrl: sharafDgUrl,
      title: 'Samsung Galaxy S25 FE 5G 512GB 8GB RAM Navy Dual Sim Smartphone',
      imageUrl: 'https://pimcdn.sharafdg.com/samsung-galaxy-s25-fe.jpg',
      priceMinor: 209923,
      currency: 'AED',
      sku: 'S500953663'
    }));

    expect(parsed?.variants).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: expect.stringContaining('samsung-galaxy-s25-fe-5g-512gb-8gb-ram-navy'),
        attributes: expect.arrayContaining([{ name: 'Color', value: 'Navy' }]),
        priceMinor: 209923,
        availability: 'in_stock',
        url: sharafDgUrl
      }),
      expect.objectContaining({
        attributes: expect.arrayContaining([{ name: 'Color', value: 'White' }]),
        url: 'https://uae.sharafdg.com/product/samsung-galaxy-s25-fe-5g-512gb-8gb-ram-white-dual-sim-smartphone/'
      })
    ]));
  });

  it('does not expose an unmarked Sharaf DG configuration as in stock', () => {
    const unmarkedUrl = 'https://uae.sharafdg.com/product/samsung-galaxy-s25-fe-5g-512gb-8gb-ram-white-dual-sim-smartphone/';
    const html = `
      <html>
        <head>
          <link rel="canonical" href="${sharafDgUrl}" />
          <meta property="og:title" content="Samsung Galaxy S25 FE 5G 512GB 8GB RAM Navy Dual Sim Smartphone" />
          <meta property="product:price:amount" content="2099.23" />
          <meta property="product:price:currency" content="AED" />
        </head>
        <body>
          <h1>Samsung Galaxy S25 FE 5G 512GB 8GB RAM Navy Dual Sim Smartphone</h1>
          <p>Color: <span>Navy</span></p>
          <div data-product-options>
            <div data-option-name="Color">
              <a class="product-option" data-option-name="Color" data-price="2099.23" href="${unmarkedUrl}">White</a>
            </div>
          </div>
          <button>Add to Cart</button>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('sharaf_dg', sharafDgUrl, html);

    expect(parsed?.variants).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ url: unmarkedUrl })
    ]));
  });

  it('resolves relative Sharaf DG configuration links against the product URL', () => {
    const relativeUrl = '/product/samsung-galaxy-s25-fe-5g-512gb-8gb-ram-white-dual-sim-smartphone/';
    const absoluteVariantUrl = `https://uae.sharafdg.com${relativeUrl}`;
    const html = `
      <html>
        <head>
          <link rel="canonical" href="${sharafDgUrl}" />
          <meta property="og:title" content="Samsung Galaxy S25 FE 5G 512GB 8GB RAM Navy Dual Sim Smartphone" />
          <meta property="product:price:amount" content="2099.23" />
          <meta property="product:price:currency" content="AED" />
        </head>
        <body>
          <h1>Samsung Galaxy S25 FE 5G 512GB 8GB RAM Navy Dual Sim Smartphone</h1>
          <p>Color: <span>Navy</span></p>
          <div data-product-options>
            <div data-option-name="Color">
              <a class="product-option" data-option-name="Color" data-price="2099.23" data-availability="in_stock" href="${relativeUrl}">White</a>
            </div>
          </div>
          <button>Add to Cart</button>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('sharaf_dg', sharafDgUrl, html);

    expect(parsed?.variants).toEqual(expect.arrayContaining([
      expect.objectContaining({ url: absoluteVariantUrl, priceMinor: 209923, availability: 'in_stock' })
    ]));
  });

  it('does not expose a Sharaf DG configuration without a known price', () => {
    const unpricedUrl = 'https://uae.sharafdg.com/product/samsung-galaxy-s25-fe-5g-512gb-8gb-ram-white-dual-sim-smartphone/';
    const html = `
      <html>
        <head>
          <link rel="canonical" href="${sharafDgUrl}" />
          <meta property="og:title" content="Samsung Galaxy S25 FE 5G 512GB 8GB RAM Navy Dual Sim Smartphone" />
          <meta property="product:price:amount" content="2099.23" />
          <meta property="product:price:currency" content="AED" />
        </head>
        <body>
          <h1>Samsung Galaxy S25 FE 5G 512GB 8GB RAM Navy Dual Sim Smartphone</h1>
          <p>Color: <span>Navy</span></p>
          <div data-product-options>
            <div data-option-name="Color">
              <a class="product-option" data-option-name="Color" data-availability="in_stock" href="${unpricedUrl}">White</a>
            </div>
          </div>
          <button>Add to Cart</button>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('sharaf_dg', sharafDgUrl, html);

    expect(parsed?.variants).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ url: unpricedUrl })
    ]));
  });

  it('parses Sharaf DG MacBook option groups and resolves a linked option price', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="${sharafDgMacUrl}" />
          <meta property="og:title" content="Apple MacBook Air M4 15-inch (2025)" />
          <meta property="product:price:amount" content="5399.01" />
          <meta property="product:price:currency" content="AED" />
        </head>
        <body>
          <h1>Apple MacBook Air M4 15-inch (2025)</h1>
          <p>Item S500923719</p>
          <p>Color: <span>Sky Blue</span></p>
          <p>Processor: <span>Apple M4</span></p>
          <p>Keyboard: <span>English/Arabic</span></p>
          <p>Storage Size: <span>512 GB SSD</span></p>
          <p>RAM: <span>24 GB</span></p>
          <div data-product-options>
            <div data-option-name="Keyboard">
              <a class="product-option" data-option-name="Keyboard" data-price="5499.01" data-availability="in_stock" href="${sharafDgMacEnglishUrl}">English</a>
            </div>
            <div data-option-name="Storage Size">
              <a class="product-option" data-option-name="Storage Size" data-price="4999.01" data-availability="in_stock" href="https://uae.sharafdg.com/product/apple-macbook-air-m4-15-inch-2025-10-core-cpu-16gb-ram-256gb-ssd-10-core-gpu-macos-sequoia-english-keyboard-midnight-middle-east-version/">256 GB SSD</a>
            </div>
            <div data-option-name="RAM">
              <a class="product-option" data-option-name="RAM" data-price="4799.01" data-availability="in_stock" href="https://uae.sharafdg.com/product/apple-macbook-air-m4-15-inch-2025-10-core-cpu-16gb-ram-512gb-ssd-10-core-gpu-macos-sequoia-english-keyboard-midnight-middle-east-version/">16 GB</a>
            </div>
          </div>
          <button>Add to Cart</button>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('sharaf_dg', sharafDgMacUrl, html);
    const englishVariant = parsed?.variants?.find((variant) => variant.url === sharafDgMacEnglishUrl);

    expect(parsed).toEqual(expect.objectContaining({
      priceMinor: 539901,
      currency: 'AED',
      sku: 'S500923719',
      availability: 'in_stock'
    }));
    expect(englishVariant).toEqual(expect.objectContaining({
      attributes: expect.arrayContaining([{ name: 'Keyboard', value: 'English' }]),
      priceMinor: 549901,
      availability: 'in_stock'
    }));
    expect(parsed?.variants).toEqual(expect.arrayContaining([
      expect.objectContaining({ attributes: expect.arrayContaining([{ name: 'Storage Size', value: '256 GB SSD' }]) }),
      expect.objectContaining({ attributes: expect.arrayContaining([{ name: 'RAM', value: '16 GB' }]) })
    ]));

    const selected = parseProductHtml('sharaf_dg', sharafDgMacUrl, html, {
      id: englishVariant?.id ?? '',
      label: englishVariant?.label ?? '',
      attributes: englishVariant?.attributes ?? [],
      url: sharafDgMacEnglishUrl
    });

    expect(selected).toEqual(expect.objectContaining({
      priceMinor: 549901,
      selectedVariant: expect.objectContaining({ url: sharafDgMacEnglishUrl })
    }));
  });

  it('parses Sharaf DG phone color and internal-memory variant links', () => {
    const html = `
      <html>
        <head>
          <link rel="canonical" href="${sharafDgIphoneUrl}" />
          <meta property="og:title" content="Apple iPhone 17 Pro (256GB) - Cosmic Orange Middle East Version with FaceTime" />
          <meta property="og:image" content="https://pimcdn.sharafdg.com/iphone-17-pro-cosmic-orange.jpg" />
          <meta property="product:price:amount" content="4335.00" />
          <meta property="product:price:currency" content="AED" />
        </head>
        <body>
          <h1>Apple iPhone 17 Pro (256GB) - Cosmic Orange Middle East Version with FaceTime</h1>
          <p>Item S500943797</p>
          <p>Color: <span>Cosmic Orange</span></p>
          <div class="color-variants">
            <a class="variant" data-value="Silver" data-price="4335.00" data-availability="in_stock" title="Apple iPhone 17 Pro (256GB) - Silver" href="${sharafDgIphoneSilverUrl}">Silver</a>
          </div>
          <p>Region: <span>Middle East Version</span></p>
          <p>Internal Memory: <span>256 GB</span></p>
          <div class="memory-variants">
            <a class="variant" data-value="1 TB" data-price="4999.00" data-availability="in_stock" title="Apple iPhone 17 Pro (1TB) - Cosmic Orange" href="${sharafDgIphoneOneTbUrl}">1 TB</a>
          </div>
          <p>RAM: <span>12 GB</span></p>
          <button>Add to Cart</button>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('sharaf_dg', sharafDgIphoneUrl, html);

    expect(parsed?.variants).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: expect.stringContaining('apple-iphone-17-pro-256gb-cosmic-orange'),
        attributes: expect.arrayContaining([
          { name: 'Color', value: 'Cosmic Orange' },
          { name: 'Storage Size', value: '256 GB' },
          { name: 'Region', value: 'Middle East Version' },
          { name: 'RAM', value: '12 GB' }
        ])
      }),
      expect.objectContaining({
        url: sharafDgIphoneSilverUrl,
        attributes: expect.arrayContaining([{ name: 'Color', value: 'Silver' }])
      }),
      expect.objectContaining({
        url: sharafDgIphoneOneTbUrl,
        attributes: expect.arrayContaining([
          { name: 'Color', value: 'Cosmic Orange' },
          { name: 'Storage Size', value: '1 TB' }
        ])
      })
    ]));
  });

  it('detects BFL out-of-stock products', () => {
    const html = `
      <html>
        <head>
          <meta property="og:title" content="Women Knitted Bodycon Dress, Olive" />
          <link rel="canonical" href="https://www.brandsforless.com/en-ae/women-knitted-bodycon-dress-olive/1967052/p/" />
          <meta property="product:price:amount" content="292" />
        </head>
        <body>
          <h1>Women Knitted Bodycon Dress, Olive</h1>
          <p class="stock out-of-stock">Sold out</p>
        </body>
      </html>
    `;

    const parsed = parseProductHtml('brands_for_less', 'https://www.brandsforless.com/en-ae/women-knitted-bodycon-dress-olive/1967052/p/', html);

    expect(parsed).toEqual(
      expect.objectContaining({
        siteKey: 'brands_for_less',
        title: 'Women Knitted Bodycon Dress, Olive',
        availability: 'out_of_stock'
      })
    );
  });
});

describe('detectSupportedSite', () => {
  it('detects AYM Accessories product URLs', () => {
    expect(detectSupportedSite(aymUrl)?.key).toBe('ay_accessories');
  });

  it('detects Ounass product URLs', () => {
    expect(detectSupportedSite(ounassUrl)?.key).toBe('ounass');
  });

  it('detects Amazon.ae product URLs', () => {
    expect(detectSupportedSite(amazonUrl)?.key).toBe('amazon_ae');
    expect(detectSupportedSite('https://www.amazon.ae/gp/product/B005BFCNYU')?.key).toBe('amazon_ae');
  });

  it('detects Amazon.com and Amazon.de product URLs', () => {
    expect(detectSupportedSite(amazonUsUrl)?.key).toBe('amazon_ae');
    expect(detectSupportedSite(amazonDeUrl)?.key).toBe('amazon_ae');
    expect(detectSupportedSite('https://www.amazon.co.uk/gp/product/B005BFCNYU')?.key).toBe('amazon_ae');
  });

  it('detects Adidas.ae product URLs', () => {
    expect(detectSupportedSite(adidasUrl)?.key).toBe('adidas');
    expect(detectSupportedSite('https://adidas.ae/en/ultraboost-1-0-shoes/IH1234.html')?.key).toBe('adidas');
    expect(detectSupportedSite('https://www.adidas.ae/en/product.html')?.key).toBe('adidas');
  });

  it('detects PUMA UAE product URLs', () => {
    expect(detectSupportedSite(pumaUrl)?.key).toBe('puma_uae');
    expect(detectSupportedSite('https://ae.puma.com/en/pd/example/123456.html')?.key).toBe('puma_uae');
  });

  it('detects Decathlon UAE product URLs', () => {
    expect(detectSupportedSite(decathlonUrl)?.key).toBe('decathlon_uae');
    expect(detectSupportedSite('https://www.decathlon.ae/products/example')?.key).toBe('decathlon_uae');
  });

  it('detects Salomon GCC product URLs', () => {
    expect(detectSupportedSite(salomonUrl)?.key).toBe('salomon_gcc');
    expect(detectSupportedSite('https://www.salomongcc.com/products/example')?.key).toBe('salomon_gcc');
  });

  it('detects Sephora UAE and Faces UAE product URLs', () => {
    expect(detectSupportedSite(sephoraUrl)?.key).toBe('sephora_uae');
    expect(detectSupportedSite('https://sephora.me/ae-en/p/example/P10001')?.key).toBe('sephora_uae');
    expect(detectSupportedSite(facesUrl)?.key).toBe('faces_uae');
    expect(detectSupportedSite('https://faces.ae/en/p/example-pm000000000001.html')?.key).toBe('faces_uae');
  });

  it('detects Brands For Less product URLs', () => {
    expect(detectSupportedSite(bflUrl)?.key).toBe('brands_for_less');
    expect(detectSupportedSite('https://brandsforless.com/en-ae/women-shoes/12345/p/')?.key).toBe('brands_for_less');
    expect(detectSupportedSite('https://www.brandsforless.com/en-ae/product/')?.key).toBe('brands_for_less');
  });

  it('detects Namshi product URLs', () => {
    expect(detectSupportedSite(namshiUrl)?.key).toBe('namshi');
    expect(detectSupportedSite('https://namshi.com/uae-en/buy-example/ABC123/p/')?.key).toBe('namshi');
  });

  it('detects Sharaf DG product URLs', () => {
    expect(detectSupportedSite(sharafDgUrl)?.key).toBe('sharaf_dg');
    expect(detectSupportedSite('https://sharafdg.com/product/example/')?.key).toBe('sharaf_dg');
    expect(detectSupportedSite('https://www.sharafdg.com/product/example/')?.key).toBe('sharaf_dg');
  });

  it('detects Centrepoint product URLs', () => {
    expect(detectSupportedSite(centrepointTshirtUrl)?.key).toBe('centrepoint_uae');
    expect(detectSupportedSite('https://centrepointstores.com/ae/en/buy-example/p/12345')?.key).toBe('centrepoint_uae');
  });

  it('detects The Deal product and variation URLs', () => {
    expect(detectSupportedSite(theDealUrl)?.key).toBe('the_deal');
    expect(detectSupportedSite(theDealVariantUrl)?.key).toBe('the_deal');
  });
});

describe('detectSharedUrl', () => {
  it('extracts a URL from browser share text that includes a product title', () => {
    expect(
      detectSharedUrl('Galaxy S25 Ultra on Noon https://www.noon.com/uae-en/galaxy-s25-ultra/N70140492V/p/')
    ).toBe('https://www.noon.com/uae-en/galaxy-s25-ultra/N70140492V/p/');
  });

  it('returns no URL when the shared text has no web link', () => {
    expect(detectSharedUrl('Galaxy S25 Ultra')).toBeUndefined();
  });
});

describe('cleanUrl', () => {
  it('drops empty query markers without changing the product route', () => {
    expect(cleanUrl(`${namshiSneakerUrl}?`)).toBe(namshiSneakerUrl);
    expect(cleanUrl(`${namshiSneakerUrl}?utm_source=share_product&`)).toBe(namshiSneakerUrl);
  });

  it('reduces Amazon product links to a stable direct ASIN URL', () => {
    expect(
      cleanUrl('https://www.amazon.ae/Some-Long-Product-Name/dp/B005BFCNYU?ref_=share&tag=example')
    ).toBe('https://www.amazon.ae/dp/B005BFCNYU');
    expect(
      cleanUrl('https://www.amazon.co.uk/gp/product/B005BFCNYU/ref=something?th=1')
    ).toBe('https://www.amazon.co.uk/dp/B005BFCNYU');
  });

  it('removes Namshi share tracking without changing the product/color route', () => {
    expect(
      cleanUrl(`${namshiSneakerUrl}?utm_source=share_product&utm_term=Z40ADBF0F599E4C1E1EE4Z-5&gclid=example`)
    ).toBe(namshiSneakerUrl);
  });
});

describe('parsePriceToMinor', () => {
  it('handles US and EU formatted price strings', () => {
    expect(parsePriceToMinor('$79.99')).toBe(7999);
    expect(parsePriceToMinor('EUR 79,99')).toBe(7999);
    expect(parsePriceToMinor('1,019.00')).toBe(101900);
    expect(parsePriceToMinor('1.019,00')).toBe(101900);
  });
});

describe('fetchAndParseProduct', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    jest.mocked(fetchPageHtmlViaWebView).mockReset();
    jest.mocked(fetchPageHtmlViaWebView).mockResolvedValue(null);
    jest.restoreAllMocks();
  });

  it('times out a stalled native request so a background batch can continue', async () => {
    jest.useFakeTimers();
    globalThis.fetch = jest.fn(() => new Promise<Response>(() => undefined)) as unknown as typeof fetch;

    try {
      const result = fetchAndParseProduct(noonUrl);
      await jest.advanceTimersByTimeAsync(25_000);

      await expect(result).resolves.toEqual({
        ok: false,
        code: 'network_error',
        message: 'The product page took too long to respond.'
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('uses the Android WebView fallback when Salomon rejects the native request', async () => {
    globalThis.fetch = jest.fn().mockRejectedValue(new Error('network failed')) as unknown as typeof fetch;
    jest.mocked(fetchPageHtmlViaWebView).mockResolvedValue(`
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"AERO BLAZE 2","offers":{"@type":"Offer","price":"455","priceCurrency":"AED","availability":"https://schema.org/InStock"}}</script>
      <fieldset><input name="Color" value="White" /></fieldset>
      <fieldset><input name="Size (UK)" value="8.5" /></fieldset>
      <script type="application/json">[{"id":46178301051136,"option1":"White","option2":"8.5","sku":"L474261008.5","available":true,"price":45500}]</script>
    `);

    await expect(fetchAndParseProduct(salomonUrl)).resolves.toEqual({
      ok: true,
      product: expect.objectContaining({
        siteKey: 'salomon_gcc',
        title: 'AERO BLAZE 2',
        priceMinor: 45500,
        availability: 'in_stock'
      })
    });
    expect(fetchPageHtmlViaWebView).toHaveBeenCalledWith(salomonUrl);
  });

  it('uses the Android WebView fallback when The Deal rejects the native request', async () => {
    globalThis.fetch = jest.fn().mockRejectedValue(new Error('network failed')) as unknown as typeof fetch;
    jest.mocked(fetchPageHtmlViaWebView).mockResolvedValue(`
      <link rel="canonical" href="${theDealUrl}" />
      <script type="application/ld+json">{"@type":"Product","name":"Serve Slide 1.0 Fabric","sku":"018826684228","offers":{"@type":"Offer","price":"92","priceCurrency":"AED","availability":"https://schema.org/InStock"}}</script>
    `);

    await expect(fetchAndParseProduct(theDealUrl)).resolves.toEqual({
      ok: true,
      product: expect.objectContaining({
        siteKey: 'the_deal',
        title: 'Serve Slide 1.0 Fabric',
        priceMinor: 9200,
        availability: 'in_stock'
      })
    });
    expect(fetchPageHtmlViaWebView).toHaveBeenCalledWith(theDealUrl);
  });

  it('uses the Android WebView fallback when Amazon returns a page without product details', async () => {
    globalThis.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      url: amazonUrl,
      text: async () => '<html><body><div id="nav-belt">Amazon</div></body></html>'
    })) as unknown as typeof fetch;
    jest.mocked(fetchPageHtmlViaWebView).mockResolvedValue(`
      <link rel="canonical" href="${amazonUrl}" />
      <span id="productTitle">Logitech H390 Wired Headset</span>
      <div id="corePriceDisplay_desktop_feature_div">
        <span class="a-price priceToPay"><span class="a-offscreen">AED 79.00</span></span>
      </div>
      <div id="availability"><span class="primary-availability-message">In Stock</span></div>
    `);

    await expect(fetchAndParseProduct(amazonUrl)).resolves.toEqual({
      ok: true,
      product: expect.objectContaining({
        siteKey: 'amazon_ae',
        title: 'Logitech H390 Wired Headset',
        priceMinor: 7900,
        currency: 'AED',
        availability: 'in_stock'
      })
    });
    expect(fetchPageHtmlViaWebView).toHaveBeenCalledWith(amazonUrl);
  });

  it('retries Amazon once, then uses the Android WebView fallback after a network error', async () => {
    const fetchMock = jest.fn()
      .mockRejectedValueOnce(new Error('socket reset'))
      .mockRejectedValueOnce(new Error('socket reset'));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    jest.mocked(fetchPageHtmlViaWebView).mockResolvedValue(`
      <span id="productTitle">Logitech H390 Wired Headset</span>
      <div id="corePriceDisplay_desktop_feature_div">
        <span class="a-price priceToPay"><span class="a-offscreen">AED 79.00</span></span>
      </div>
      <div id="availability"><span class="primary-availability-message">In Stock</span></div>
    `);

    await expect(fetchAndParseProduct(amazonUrl)).resolves.toEqual({
      ok: true,
      product: expect.objectContaining({ priceMinor: 7900 })
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchPageHtmlViaWebView).toHaveBeenCalledWith(amazonUrl);
  });

  it('uses the Android WebView fallback when Decathlon returns a page without ProductJson', async () => {
    globalThis.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      url: decathlonUrl,
      text: async () => '<html><body><div id="app"></div></body></html>'
    })) as unknown as typeof fetch;
    jest.mocked(fetchPageHtmlViaWebView).mockResolvedValue(`
      <script id="ProductJson" type="application/json">{"id":123456,"title":"Kiprun Run 500","options":["Size"],"price":10000,"available":true,"variants":[{"id":111,"price":10000,"available":true,"options":["42"]}]}</script>
    `);

    await expect(fetchAndParseProduct(decathlonUrl)).resolves.toEqual({
      ok: true,
      product: expect.objectContaining({
        siteKey: 'decathlon_uae',
        title: 'Kiprun Run 500',
        priceMinor: 10000,
        currency: 'AED',
        availability: 'in_stock'
      })
    });
    expect(fetchPageHtmlViaWebView).toHaveBeenCalledWith(decathlonUrl);
  });

  it('resolves a selected The Deal variant price before saving a tracker', async () => {
    const selectedVariant = {
      id: '0188147CMA0025|color=blue|size=42sEU',
      label: 'Color: Blue · Size: 42 EU',
      attributes: [
        { name: 'Color', value: 'Blue' },
        { name: 'Size', value: '42 EU' }
      ],
      url: theDealVariantUrl
    };
    const fetchMock = jest.fn(async () => ({
      ok: true,
      status: 200,
      url: theDealVariantUrl,
      text: async () => JSON.stringify({
        queryString: {
          variables: {
            color: { value: 'blue' },
            size: { value: '42sEU' }
          }
        },
        product: {
          available: true,
          id: '018826684218',
          masterId: '0188147CMA0025',
          productName: 'SERVE SLIDE 10 124 2 CMA',
          price: { sales: { value: 115, currency: 'AED' } },
          variationAttributes: [
            {
              attributeId: 'color',
              displayName: 'Color',
              values: [{ value: 'blue', displayValue: 'Blue', selected: true, selectable: true }]
            },
            {
              attributeId: 'size',
              displayName: 'Size',
              values: [{ value: '42sEU', displayValue: '42 EU', selected: true, selectable: true }]
            }
          ]
        }
      })
    }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await fetchTheDealVariantForSaving({
      siteKey: 'the_deal',
      canonicalUrl: theDealUrl,
      title: 'Serve Slide 1.0 Fabric',
      priceMinor: 9200,
      currency: 'AED',
      availability: 'in_stock'
    }, selectedVariant);

    expect(fetchMock).toHaveBeenCalledWith(theDealVariantUrl, expect.any(Object));
    expect(result).toEqual({
      ok: true,
      product: expect.objectContaining({
        title: 'Serve Slide 1.0 Fabric',
        priceMinor: 11500,
        currency: 'AED',
        selectedVariant
      })
    });
  });

  it('rejects a The Deal variation response for a different selected configuration', async () => {
    const requestedVariant = {
      id: '0188147CMA0025|color=black|size=42sEU',
      label: 'Color: Black · Size: 42 EU',
      attributes: [
        { name: 'Color', value: 'Black' },
        { name: 'Size', value: '42 EU' }
      ],
      url: theDealVariantUrl
    };
    globalThis.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      url: theDealVariantUrl,
      text: async () => JSON.stringify({
        product: {
          available: true,
          id: '018826684218',
          masterId: '0188147CMA0025',
          productName: 'SERVE SLIDE 10 124 2 CMA',
          price: { sales: { value: 115, currency: 'AED' } },
          variationAttributes: [
            {
              attributeId: 'color',
              displayName: 'Color',
              values: [
                { value: 'black', displayValue: 'Black', selected: false, selectable: true },
                { value: 'blue', displayValue: 'Blue', selected: true, selectable: true }
              ]
            },
            {
              attributeId: 'size',
              displayName: 'Size',
              values: [
                { value: '42sEU', displayValue: '42 EU', selected: false, selectable: true },
                { value: '44p5', displayValue: '44.5 EU', selected: true, selectable: true }
              ]
            }
          ]
        }
      })
    })) as unknown as typeof fetch;

    await expect(fetchTheDealVariantForSaving({
      siteKey: 'the_deal',
      canonicalUrl: theDealUrl,
      title: 'Serve Slide 1.0 Fabric',
      priceMinor: 9200,
      currency: 'AED',
      availability: 'in_stock'
    }, requestedVariant)).resolves.toEqual({
      ok: false,
      code: 'variant_not_found',
      message: 'The selected product option is no longer available on this page.'
    });
  });

  it('uses the native Android request profile for Decathlon UAE', async () => {
    const fetchMock = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => `
        <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Germany 26 Home Replica Jersey","offers":{"@type":"Offer","price":"299","priceCurrency":"AED","availability":"https://schema.org/InStock"}}</script>
      `
    }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await fetchAndParseProduct('https://decathlon.ae/collections/adidas/products/germany-26-home-replica-jersey-white?variant=46671030255806');

    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: {}
      })
    );
  });

  it('retries the exact Sephora URL once after a transient block', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 403 })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => `
          <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Dior Addict Glass Lipstick","sku":"811716","image":"https://img-product.sephora.me/811716.jpeg","offers":{"@type":"Offer","price":"215","priceCurrency":"AED","availability":"InStock"}}</script>
        `
      });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await fetchAndParseProduct(sephoraUrl);

    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      sephoraUrl,
      expect.objectContaining({ headers: expect.any(Object) })
    );
    expect(result).toEqual({
      ok: true,
      product: expect.objectContaining({
        siteKey: 'sephora_uae',
        canonicalUrl: sephoraUrl,
        title: 'Dior Addict Glass Lipstick',
        imageUrl: 'https://img-product.sephora.me/811716.jpeg',
        priceMinor: 21500,
        currency: 'AED',
        availability: 'in_stock',
        sku: '811716'
      })
    });
  });

  it('returns selectable sizes for the reported Level Shoes URL', async () => {
    globalThis.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => `
        <script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"productDetails":{"id":1166245,"name":"GEL-KINETIC FLUENT sneakers","rawSalePrice":810,"sku":"0D7VYB"},"__APOLLO_STATE__":{"ProductDetails:1166245":{"detail":{"sizeOptions":[{"sku":"095927913494","label":"37","rawSalePrice":810,"isInStock":false},{"sku":"095927913502","label":"42","rawSalePrice":810,"isInStock":true},{"sku":"095927914522","label":"48","rawSalePrice":810,"isInStock":true}]}}}}}}</script>
      `
    })) as unknown as typeof fetch;

    const result = await fetchAndParseProduct(
      'https://www.levelshoes.com/asics-gel-kinetic-fluent-sneakers-beige-fabric-low-tops-0d7vyb.html'
    );

    expect(result).toEqual(
      expect.objectContaining({
        ok: true,
        product: expect.objectContaining({
          variants: expect.arrayContaining([
            expect.objectContaining({ id: '095927913502', label: 'Size: 42', availability: 'in_stock' }),
            expect.objectContaining({ id: '095927914522', label: 'Size: 48', availability: 'in_stock' })
          ])
        })
      })
    );
  });

  it('fetches the saved source variant URL instead of the parent URL', async () => {
    const fetchMock = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => `
        <html>
          <head>
            <link rel="canonical" href="${sharafDgMacEnglishUrl}" />
            <meta property="og:title" content="Apple MacBook Air M4 15-inch (2025)" />
            <meta property="product:price:amount" content="5499.01" />
            <meta property="product:price:currency" content="AED" />
          </head>
          <body>
            <h1>Apple MacBook Air M4 15-inch (2025)</h1>
            <p>Item S500923700</p>
            <p>Color: <span>Sky Blue</span></p>
            <p>Keyboard: <span>English</span></p>
            <p>Storage Size: <span>512 GB SSD</span></p>
            <p>RAM: <span>24 GB</span></p>
            <button>Add to Cart</button>
          </body>
        </html>
      `
    }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await fetchAndParseProduct(sharafDgMacUrl, {
      id: 'apple-macbook-air-m4-15-inch-2025-10-core-cpu-24gb-ram-512gb-ssd-10-core-gpu-macos-sequoia-english-keyboard-sky-blue-middle-east-version',
      label: 'Keyboard: English',
      attributes: [{ name: 'Keyboard', value: 'English' }],
      url: sharafDgMacEnglishUrl
    });

    expect(fetchMock).toHaveBeenCalledWith(sharafDgMacEnglishUrl, expect.any(Object));
    expect(result).toEqual(expect.objectContaining({
      ok: true,
      product: expect.objectContaining({
        priceMinor: 549901,
        sku: 'S500923700',
        selectedVariant: expect.objectContaining({ url: sharafDgMacEnglishUrl })
      })
    }));
  });

  it('reports a saved Sharaf DG variant as missing when the response redirects to another product route', async () => {
    const fetchMock = jest.fn(async () => ({
      ok: true,
      status: 200,
      url: sharafDgMacUrl,
      text: async () => `
        <html>
          <head>
            <link rel="canonical" href="${sharafDgMacUrl}" />
            <meta property="og:title" content="Apple MacBook Air M4 15-inch (2025)" />
            <meta property="product:price:amount" content="5499.01" />
            <meta property="product:price:currency" content="AED" />
          </head>
          <body>
            <h1>Apple MacBook Air M4 15-inch (2025)</h1>
            <p>Item S500923700</p>
            <p>Color: <span>Sky Blue</span></p>
            <p>Keyboard: <span>Arabic</span></p>
            <p>Storage Size: <span>512 GB SSD</span></p>
            <p>RAM: <span>24 GB</span></p>
            <button>Add to Cart</button>
          </body>
        </html>
      `
    }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await fetchAndParseProduct(sharafDgMacEnglishUrl, {
      id: 'apple-macbook-air-m4-15-inch-2025-10-core-cpu-24gb-ram-512gb-ssd-10-core-gpu-macos-sequoia-english-keyboard-sky-blue-middle-east-version',
      label: 'Keyboard: English',
      attributes: [{ name: 'Keyboard', value: 'English' }],
      url: sharafDgMacEnglishUrl
    });

    expect(fetchMock).toHaveBeenCalledWith(sharafDgMacEnglishUrl, expect.any(Object));
    expect(result).toEqual({
      ok: false,
      code: 'variant_not_found',
      message: 'The selected product option is no longer available on this page.'
    });
  });

  it('reports browser challenge pages as blocked even when the response is 200', async () => {
    globalThis.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => `
        <!doctype html>
        <html>
          <body>
            <div id="sec-if-cpt-container"></div>
            <p>Powered and protected by Akamai</p>
          </body>
        </html>
      `
    })) as unknown as typeof fetch;

    const result = await fetchAndParseProduct(noonUrl);

    expect(result).toEqual({
      ok: false,
      code: 'blocked',
      message: 'The website blocked this check.'
    });
  });

  it('reports Amazon robot-check pages as blocked', async () => {
    globalThis.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => `
        <!doctype html>
        <html>
          <body>
            <h1>Sorry, we just need to make sure you're not a robot</h1>
            <p>Enter the characters you see below</p>
          </body>
        </html>
      `
    })) as unknown as typeof fetch;

    const result = await fetchAndParseProduct(amazonUrl);

    expect(result).toEqual({
      ok: false,
      code: 'blocked',
      message: 'The website blocked this check.'
    });
  });

  it('normalizes an Amazon /clp/ URL before fetching it', async () => {
    const clpUrl = 'https://www.amazon.com/clp/B0BHJHHJ1T';
    const normalized = 'https://www.amazon.com/dp/B0BHJHHJ1T?th=1&psc=1';
    const fetched: string[] = [];
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL) => {
      fetched.push(String(input));
      return {
        ok: true,
        status: 200,
        url: normalized,
        text: async () => `
          <html>
            <head><link rel="canonical" href="${clpUrl}" /></head>
            <body>
              <span id="productTitle">Canon EOS Rebel T1i 15.1 MP CMOS Digital SLR Camera (Renewed)</span>
              <div id="tp_price_update_feature_ww">
                <span id="tp_price_block_total_price_ww" class="a-price">
                  <span class="a-offscreen">USD 219.89</span>
                </span>
              </div>
              <div id="availability">
                <span class="a-size-medium a-color-success primary-availability-message"> In Stock </span>
              </div>
            </body>
          </html>
        `
      } as unknown as Response;
    }) as unknown as typeof fetch;
    jest.mocked(fetchPageHtmlViaWebView).mockResolvedValue(null);

    const result = await fetchAndParseProduct(clpUrl);

    expect(fetched).toEqual([normalized]);
    expect(result).toEqual({
      ok: true,
      product: expect.objectContaining({
        canonicalUrl: normalized,
        priceMinor: 21989,
        currency: 'USD',
        sku: 'B0BHJHHJ1T'
      })
    });
  });

  it('reports Amazon checkpoint pages as blocked', async () => {
    globalThis.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      url: amazonUrl,
      text: async () => `
        <!doctype html>
        <html>
          <head><title>Oops!</title></head>
          <body><p>Something went wrong on our end. Please go back and try again.</p></body>
        </html>
      `
    })) as unknown as typeof fetch;
    jest.mocked(fetchPageHtmlViaWebView).mockResolvedValue(null);

    const result = await fetchAndParseProduct(amazonUrl);

    expect(result).toEqual({
      ok: false,
      code: 'blocked',
      message: 'The website blocked this check.'
    });
  });

  it('uses the Android WebView mobile layout after Amazon rejects HTTP with 403', async () => {
    const fetchMock = jest.fn(async () => ({
      ok: false,
      status: 403,
      text: async () => ''
    }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    jest.mocked(fetchPageHtmlViaWebView).mockResolvedValue(amazonMobileProductHtml);

    const result = await fetchAndParseProduct('https://www.amazon.ae/dp/B01MG68FRD');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchPageHtmlViaWebView).toHaveBeenCalledWith('https://www.amazon.ae/dp/B01MG68FRD?th=1&psc=1');
    expect(result).toEqual({
      ok: true,
      product: expect.objectContaining({
        title: amazonReportedProductTitle,
        imageUrl: 'https://m.media-amazon.com/images/I/51Bwiepu-tL.jpg',
        priceMinor: 3965,
        currency: 'AED',
        availability: 'in_stock'
      })
    });
  });

  it('does not accept a title-only Amazon page using script-only out-of-stock text', async () => {
    globalThis.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      url: 'https://www.amazon.ae/dp/B01MG68FRD?th=1&psc=1',
      text: async () => `
        <html>
          <head>
            <title>Dr. Scholl&#39;s® Run Active Comfort Insoles : Amazon.ae: Fashion</title>
            <script>window.__amazonI18n = {"currentlyUnavailableMessage": "Currently unavailable."};</script>
          </head>
          <body>
            <span id="productTitle">Dr. Scholl&#39;s® Run Active Comfort Insoles</span>
            <div id="availability_feature_div"></div>
          </body>
        </html>
      `
    })) as unknown as typeof fetch;
    jest.mocked(fetchPageHtmlViaWebView).mockResolvedValue(null);

    await expect(fetchAndParseProduct('https://www.amazon.ae/dp/B01MG68FRD')).resolves.toEqual({
      ok: false,
      code: 'price_not_found',
      message: 'Qeemat found the product but could not find a current price.'
    });
  });

  it('reports Amazon checkpoint pages returned by WebView as blocked', async () => {
    globalThis.fetch = jest.fn(async () => ({
      ok: false,
      status: 403,
      text: async () => ''
    })) as unknown as typeof fetch;
    jest.mocked(fetchPageHtmlViaWebView).mockResolvedValue(`
      <html>
        <head><title>Oops!</title></head>
        <body><p>Something went wrong on our end. Please go back and try again.</p></body>
      </html>
    `);

    await expect(fetchAndParseProduct(amazonUrl)).resolves.toEqual({
      ok: false,
      code: 'blocked',
      message: 'The website blocked this check.'
    });
    expect(fetchPageHtmlViaWebView).toHaveBeenCalledWith(amazonUrl);
  });

  it('reports when a saved variant no longer appears in the fetched page', async () => {
    globalThis.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => `
        <html><body>
          <h1 class="product_title">Helmet</h1>
          <form data-product_variations="[{&quot;variation_id&quot;:11,&quot;attributes&quot;:{&quot;attribute_pa_size&quot;:&quot;M&quot;},&quot;display_price&quot;:500,&quot;is_in_stock&quot;:true,&quot;sku&quot;:&quot;HELMET-M&quot;}]"></form>
        </body></html>
      `
    })) as unknown as typeof fetch;

    const result = await fetchAndParseProduct(aymUrl, {
      id: '12',
      label: 'Size: L',
      attributes: [{ name: 'Size', value: 'L' }]
    });

    expect(result).toEqual({
      ok: false,
      code: 'variant_not_found',
      message: 'The selected product option is no longer available on this page.'
    });
  });
});
