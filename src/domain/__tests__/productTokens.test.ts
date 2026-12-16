import {
  accessoryKinds,
  isAccessoryListingTitle,
  isModelQualifierToken,
  isUnknownBrand,
  MODEL_QUALIFIER_TOKENS,
  normalizeBrandKey,
  normalizeProductTokens,
  productHardTokens,
  productModelTokens,
  productColorTokens,
  productGenderGroups,
  productSignatureTokens,
  productTypeKey,
  productVariantHardTokens,
  relevanceKeywords,
  sameAccessoryIntent,
  tokenizeProductTitle,
  variantTokensMatch
} from '../productTokens';

describe('product title tokens', () => {
  it('normalizes case, apostrophes and leading-zero model numbers', () => {
    expect(tokenizeProductTitle("Nike Air Force 1 '07 Men's Shoes")).toEqual([
      'nike', 'air', 'force', '1', '7', 'mens', 'shoes'
    ]);
  });

  it('normalizes units and multiplier pack descriptions', () => {
    expect(normalizeProductTokens('Almarai Milk 1 L')).toEqual(['almarai', 'milk', '1l']);
    expect(normalizeProductTokens('Shampoo 3 x 500 ml')).toEqual(['shampoo', '3x500ml']);
    expect(normalizeProductTokens('iPhone 16 Pro 128 GB')).toEqual(['iphone', '16', 'pro', '128gb']);
  });

  it('keeps decimal quantities as distinct tokens', () => {
    expect(normalizeProductTokens('Acme Hydrating Face Serum 1.5 ml')).toEqual(['acme', 'hydrating', 'face', 'serum', '1p5ml']);
    expect(productSignatureTokens('Acme Hydrating Face Serum 1.5 ml', 'Acme')).not.toEqual(
      productSignatureTokens('Acme Hydrating Face Serum 2.5 ml', 'Acme')
    );
  });

  it('keeps fragrance concentrations distinct while canonicalising spellings', () => {
    expect(productSignatureTokens('Dior Sauvage Eau de Parfum 100ml', 'Dior')).toEqual(['100ml', 'edp', 'sauvage']);
    expect(productSignatureTokens('Dior Sauvage EDP 100ml', 'Dior')).toEqual(['100ml', 'edp', 'sauvage']);
    expect(productSignatureTokens('Dior Sauvage EDT 100ml', 'Dior')).toEqual(['100ml', 'edt', 'sauvage']);
    expect(productTypeKey(productSignatureTokens('Dior Sauvage EDP 100ml', 'Dior'))).toBe('edp');
    expect(productTypeKey(productSignatureTokens('Dior Sauvage EDT 100ml', 'Dior'))).toBe('edt');
  });

  it('removes brand, gender, colour and filler words from the signature', () => {
    expect(productSignatureTokens("Nike Air Force 1 '07 Men's Shoes", 'Nike')).toEqual(['1', '7', 'air', 'force', 'shoes']);
    expect(productSignatureTokens('Nike Air Force 1 07 Shoes - White', 'Nike')).toEqual(['1', '7', 'air', 'force', 'shoes']);
  });

  it('canonicalizes product-type synonyms', () => {
    expect(productSignatureTokens('Women Running Sneakers', 'Brand')).toEqual(['running', 'shoes']);
    expect(productSignatureTokens('Eau de Parfum Spray', 'Brand')).toEqual(['edp', 'spray']);
    expect(productTypeKey(productSignatureTokens('Running Shoes', 'Nike'))).toBe('shoes');
  });

  it('keeps numeric model/pack tokens as hard tokens', () => {
    expect(productHardTokens(productSignatureTokens('iPhone 16 Pro 128 GB', 'Apple'))).toEqual(['128gb', '16']);
    expect(productModelTokens(productSignatureTokens('iPhone 16 Pro 128 GB', 'Apple'))).toEqual(['16']);
    expect(productVariantHardTokens(productSignatureTokens('iPhone 16 Pro 128 GB', 'Apple'))).toEqual(['128gb']);
    expect(productModelTokens(productSignatureTokens('Sony WH-1000XM5 Wireless Headphones', 'Sony'))).toEqual(['1000xm5']);
  });

  it('builds brand identities and treats placeholders as unknown', () => {
    expect(normalizeBrandKey('H&M')).toBe('h m');
    expect(normalizeBrandKey('Nike')).toBe('nike');
    expect(isUnknownBrand('Other brands')).toBe(true);
    expect(isUnknownBrand(undefined)).toBe(true);
    expect(isUnknownBrand('Samsung')).toBe(false);
  });

  it('normalizes ordinals and generation wording', () => {
    expect(tokenizeProductTitle('AirPods Pro 2nd Generation')).toEqual(['airpods', 'pro', '2', 'generation']);
    expect(productSignatureTokens('AirPods Pro 2nd Generation With USB-C MagSafe Case', 'Apple')).toEqual([
      '2', 'airpods', 'c', 'case', 'magsafe', 'pro', 'usb'
    ]);
    expect(tokenizeProductTitle('Samsung Galaxy S24+')).toEqual(['samsung', 'galaxy', 's24', 'plus']);
  });

  it('exposes relevance keywords without the brand', () => {
    expect(relevanceKeywords('Nike Air Zoom Pegasus 41 Running Shoes Black', 'Nike')).toEqual([
      'air', 'zoom', 'pegasus', '41', 'running', 'shoes'
    ]);
  });

  it('classifies standalone accessories and related bundle items', () => {
    const accessories = [
      'Apple Watch Series 10 46mm Sport Band',
      'Case for Apple Watch Series 10 46mm',
      'Screen Protector for Apple Watch Series 10 46mm',
      'Samsung 55 inch TV Wall Mount Stand',
      'Wall Mount for Samsung 55 inch TV',
      'Apple iPhone 16 Pro 128GB Clear Case',
      'Nike Pegasus 41 Running Socks',
      'Nike Pegasus 41 Running Hat',
      'Apple Pencil Pro',
      'Apple Pencil Pro Case',
      'Shoe Laces',
      'Replacement Shoelaces',
      'Elago Clear designed for AirPods Pro 2 case cover with Strap - Transparent'
    ];
    for (const title of accessories) {
      expect(isAccessoryListingTitle(title)).toBe(true);
    }

    const mainProducts = [
      'Apple Watch Series 10 46mm GPS',
      'Apple Watch Series 10 46mm GPS with Sport Band',
      'Apple AirPods Pro 2 with MagSafe Charging Case (USB-C)',
      'Apple AirPods Pro 2 with MagSafe Charging Case for iPhone',
      'Apple AirPods Pro 2nd Generation With USB-C MagSafe Case',
      'Samsung 55 inch Crystal UHD 4K Smart TV',
      'Nike Air Zoom Pegasus 41 Running Shoes',
      'Nike Air Zoom Pegasus 41 Lace Up Running Shoes',
      'Men Fade Nitro Ls Y2k Lace Up Outdoor Shoes, Black',
      'Men Flyer Lite 3 Lace Up Training Shoes, Black',
      'Lace Trim Blouse',
      'Sony WH-1000XM5'
    ];
    for (const title of mainProducts) {
      expect(isAccessoryListingTitle(title)).toBe(false);
    }
  });

  it('strips trademark marks attached to model words', () => {
    expect(normalizeProductTokens('Fade Nitro™ Y2K Shoes')).toEqual(['fade', 'nitro', 'y2k', 'shoes']);
  });

  it('keeps accessory kinds compatible while separating different add-ons', () => {
    expect(accessoryKinds('Apple Pencil Pro')).toEqual(['stylus']);
    expect(accessoryKinds('Apple Pencil Pro Stylus')).toEqual(['stylus']);
    expect(accessoryKinds('Apple Pencil Pro Case')).toEqual(['case', 'stylus']);
    expect(accessoryKinds('Apple Watch Sport Band 46mm')).toEqual(['band']);
    expect(accessoryKinds('Apple Watch Series 10 46mm Sport Band Case')).toEqual(['band', 'case']);
    expect(accessoryKinds('Elago Clear designed for AirPods Pro 2 case cover with Strap')).toEqual(['band', 'case']);
    expect(accessoryKinds('Samsung TV Wall Mount')).toEqual(['mount']);
    expect(accessoryKinds('Nike Pegasus 41 Running Socks')).toEqual(['socks']);
    expect(accessoryKinds('Nike Pegasus 41 Running Hat')).toEqual(['hat']);
    expect(accessoryKinds('Replacement Ear Tips for AirPods Pro 2')).toEqual(['tips']);
    expect(accessoryKinds('Shoe Laces')).toEqual(['laces']);
    expect(sameAccessoryIntent('Apple Pencil Pro', 'Apple Pencil Pro Stylus')).toBe(true);
    expect(sameAccessoryIntent('Apple Pencil Pro', 'Apple Pencil Pro Case')).toBe(false);
    expect(sameAccessoryIntent('Apple Watch Series 10 with Sport Band', 'Apple Watch Series 10')).toBe(true);
    expect(sameAccessoryIntent('Apple Watch Series 10', 'Apple Watch Series 10 Sport Band')).toBe(false);
    expect(sameAccessoryIntent('Men Fade Nitro Ls Y2k Lace Up Outdoor Shoes, Black', 'Fade Nitro Ls Y2K')).toBe(true);
    expect(sameAccessoryIntent('Nike Pegasus 41 Running Shoes', 'Nike Pegasus 41 Lace Up Running Shoes')).toBe(true);
    expect(sameAccessoryIntent('Shoe Laces', 'Men Fade Nitro Ls Y2k Lace Up Outdoor Shoes, Black')).toBe(false);
  });

  it('extracts explicit colour and gender constraints for claim caution', () => {
    expect(productColorTokens('Apple iPhone 16 Pro 128GB Black Titanium')).toEqual(['black']);
    expect(productColorTokens('Apple iPhone 16 Pro 128GB White Titanium')).toEqual(['white']);
    expect(productColorTokens('Nike Air Zoom Pegasus 41 Running Shoes')).toEqual([]);
    expect(productGenderGroups("Nike Air Zoom Pegasus 41 Men's Running Shoes")).toEqual(['men']);
    expect(productGenderGroups("Nike Air Zoom Pegasus 41 Women's Running Shoes")).toEqual(['women']);
    expect(productGenderGroups('Nike Air Zoom Pegasus 41 Kids Running Shoes')).toEqual(['kids']);
    expect(productGenderGroups('Nike Air Zoom Pegasus 41 Running Shoes')).toEqual([]);
  });

  it('includes XL and other obvious model qualifiers in the shared qualifier set', () => {
    for (const qualifier of ['max', 'plus', 'ultra', 'mini', 'lite', 'pro', 'air', 'fe', 'se', 'fold', 'flip', 'xl', 'edge', 'neo', 'low', 'mid', 'high', 'retro']) {
      expect(MODEL_QUALIFIER_TOKENS.has(qualifier)).toBe(true);
      expect(isModelQualifierToken(qualifier)).toBe(true);
    }
    expect(isModelQualifierToken('pixel')).toBe(false);
  });

  it('treats equivalent volume and weight units as the same pack size', () => {
    expect(variantTokensMatch(['1l'], ['1000ml'])).toBe(true);
    expect(variantTokensMatch(['1kg'], ['1000g'])).toBe(true);
    expect(variantTokensMatch(['1l'], ['500ml'])).toBe(false);
    expect(variantTokensMatch(['1p5ml'], ['1p5ml'])).toBe(true);
    expect(variantTokensMatch(['1p5ml'], ['1500ml'])).toBe(false);
    // A multipack and a single item of the same total volume stay distinct.
    expect(variantTokensMatch(['3x500ml'], ['1500ml'])).toBe(false);
    expect(variantTokensMatch(['3x500ml'], ['3x500ml'])).toBe(true);
    expect(variantTokensMatch(['128gb'], ['128gb'])).toBe(true);
  });
});
