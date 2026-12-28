import { bflListingCount } from '../../watchedListSources/brandsForLess';

const listing = '<section id="product-listing">';
const counter = (value: string) => `<span class="category_count pt-2">${value} Items</span>`;

describe('BFL listing totals', () => {
  it('reads matching mobile and desktop totals only after the listing starts', () => {
    const mobile = '<div class="product_counts">3 Item</div>';
    expect(bflListingCount(counter('9') + listing + mobile + counter('3'))).toBe(3);
    expect(bflListingCount(listing + mobile + counter('4'))).toBeUndefined();
  });

  it.each(['script', 'style', 'template'])('ignores %s content without joining adjacent text', tag => {
    const hidden = `<${tag}>${listing}${counter('0')}</${tag}>`;
    expect(bflListingCount(hidden + counter('9'))).toBeUndefined();
    expect(bflListingCount(listing + hidden + counter('3'))).toBe(3);
    expect(bflListingCount(listing + counter(`1${hidden}2`))).toBeUndefined();
    expect(bflListingCount(listing + `<sp${hidden}an class="product_counts">0 Items</span>`)).toBeUndefined();
  });

  it('ignores comments, nested templates and incomplete scripts', () => {
    const hidden = `<!--${counter('3')}--><template><template></template>${counter('4')}</template>`;
    expect(bflListingCount(listing + hidden + counter('0'))).toBe(0);
    expect(bflListingCount(listing + '<script>' + counter('0'))).toBeUndefined();
  });
});
