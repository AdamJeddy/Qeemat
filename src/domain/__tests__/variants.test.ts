import {
  canTrackOutOfStockVariants,
  findTrackedVariant,
  getVariantOptionGroups,
  resolveSelectedVariant,
  updateSelectedVariantAttributes
} from '../variants';
import { ProductVariant } from '../types';

const variants: ProductVariant[] = [
  {
    id: 'black-42',
    label: 'Black · EU 42',
    attributes: [
      { name: 'Colour', value: 'Black' },
      { name: 'Size', value: 'EU 42' }
    ],
    priceMinor: 42000,
    currency: 'AED',
    availability: 'in_stock',
    sku: 'BLACK-42'
  },
  {
    id: 'black-43',
    label: 'Black · EU 43',
    attributes: [
      { name: 'Colour', value: 'Black' },
      { name: 'Size', value: 'EU 43' }
    ],
    priceMinor: 43000,
    currency: 'AED',
    availability: 'out_of_stock',
    sku: 'BLACK-43'
  },
  {
    id: 'white-43',
    label: 'White · EU 43',
    attributes: [
      { name: 'Colour', value: 'White' },
      { name: 'Size', value: 'EU 43' }
    ],
    priceMinor: 44000,
    currency: 'AED',
    availability: 'in_stock',
    sku: 'WHITE-43'
  }
];

describe('variant selection', () => {
  it('keeps an in-stock option selectable when it requires clearing an incompatible selection', () => {
    const groups = getVariantOptionGroups(variants);
    const size = groups.find((group) => group.name === 'Size');

    expect(size?.values).toEqual([
      { value: 'EU 42', disabled: false, outOfStock: false },
      { value: 'EU 43', disabled: false, outOfStock: false }
    ]);
  });

  it('disables an option only when every variant with that value is out of stock', () => {
    const unavailableVariants = [
      ...variants,
      {
        id: 'white-44',
        label: 'White · EU 44',
        attributes: [
          { name: 'Colour', value: 'White' },
          { name: 'Size', value: 'EU 44' }
        ],
        priceMinor: 44000,
        currency: 'AED',
        availability: 'out_of_stock' as const
      }
    ];

    const size = getVariantOptionGroups(unavailableVariants).find((group) => group.name === 'Size');

    expect(size?.values).toContainEqual({ value: 'EU 44', disabled: true, outOfStock: true });
  });

  it('allows exact out-of-stock options for Salomon restock tracking while retaining stock labels', () => {
    expect(canTrackOutOfStockVariants('salomon_gcc')).toBe(true);
    expect(canTrackOutOfStockVariants('the_deal')).toBe(false);
    expect(canTrackOutOfStockVariants()).toBe(false);
    const unavailable = [variants[1]];
    expect(getVariantOptionGroups(unavailable, true).find((group) => group.name === 'Size')?.values)
      .toEqual([{ value: 'EU 43', disabled: false, outOfStock: true }]);
    const selected = updateSelectedVariantAttributes(variants, { Colour: 'Black', Size: 'EU 42' }, 'Size', 'EU 43', true);
    expect(selected).toEqual({ Colour: 'Black', Size: 'EU 43' });
    expect(resolveSelectedVariant(variants, selected, true)).toEqual(variants[1]);
    expect(resolveSelectedVariant(variants, { Colour: 'White', Size: 'EU 42' }, true)).toBeUndefined();
    expect(resolveSelectedVariant(variants, { Size: 'EU 43' }, true)).toBeUndefined();
  });

  it('clears an incompatible selection when another attribute changes', () => {
    expect(updateSelectedVariantAttributes(variants, { Colour: 'Black', Size: 'EU 42' }, 'Colour', 'White')).toEqual({
      Colour: 'White'
    });
  });

  it('keeps a selected cross-combination whose availability will be verified before saving', () => {
    const unverifiedCombination: ProductVariant = {
      id: 'white-42',
      label: 'White · EU 42',
      attributes: [
        { name: 'Colour', value: 'White' },
        { name: 'Size', value: 'EU 42' }
      ],
      availability: 'unknown'
    };
    const combinations = [...variants, unverifiedCombination];

    expect(
      updateSelectedVariantAttributes(combinations, { Colour: 'Black', Size: 'EU 42' }, 'Colour', 'White')
    ).toEqual({ Colour: 'White', Size: 'EU 42' });
    expect(resolveSelectedVariant(combinations, { Colour: 'White', Size: 'EU 42' })).toEqual(unverifiedCombination);
  });

  it('resolves only the exact in-stock selected variant', () => {
    expect(resolveSelectedVariant(variants, { Colour: 'White', Size: 'EU 43' })).toEqual(variants[2]);
    expect(resolveSelectedVariant(variants, { Colour: 'Black', Size: 'EU 43' })).toBeUndefined();
  });

  it('finds a tracked variant by its stable source ID when display attributes change', () => {
    const renamedVariant: ProductVariant = {
      ...variants[2],
      label: 'White · 43',
      attributes: [
        { name: 'Colour', value: 'White' },
        { name: 'Size', value: '43' }
      ]
    };

    expect(
      findTrackedVariant([renamedVariant], {
        id: 'white-43',
        label: 'White · EU 43',
        attributes: [
          { name: 'Colour', value: 'White' },
          { name: 'Size', value: 'EU 43' }
        ]
      })
    ).toEqual(renamedVariant);
  });
});
