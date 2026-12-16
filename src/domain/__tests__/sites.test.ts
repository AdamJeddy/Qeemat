import { getSiteByKey, SUPPORTED_SITES } from '../sites';

describe('store filter labels', () => {
  it('uses compact labels that fit the small store filter buttons', () => {
    expect(getSiteByKey('ay_accessories')).toMatchObject({
      displayName: 'Al Yousuf Accessories',
      shortName: 'AYM'
    });
    expect(getSiteByKey('brands_for_less')).toMatchObject({
      displayName: 'Brands For Less UAE',
      shortName: 'BFL'
    });
    for (const site of SUPPORTED_SITES) {
      expect(site.shortName).toBeTruthy();
      expect(site.shortName.length).toBeLessThanOrEqual(12);
    }
  });
});
