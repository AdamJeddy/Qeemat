import type { WatchedListSource } from './types';
import brandsForLess from './brandsForLess';
import adidas from './adidas';
import amazonAe from './amazonAe';
import ayAccessories from './ayAccessories';
import carrefourUae from './carrefourUae';
import centrepointUae from './centrepointUae';
import decathlonUae from './decathlonUae';
import facesUae from './facesUae';
import hmUae from './hmUae';
import levelShoes from './levelShoes';
import namshi from './namshi';
import nikeUae from './nikeUae';
import noon from './noon';
import ounass from './ounass';
import pumaUae from './pumaUae';
import salomonGcc from './salomonGcc';
import sephoraUae from './sephoraUae';
import sharafDg from './sharafDg';
import sunSandSports from './sunSandSports';
import theDeal from './theDeal';
import zaraUae from './zaraUae';

/** Registered watched-list sources: BFL first for historical defaults, then the other 20 supported stores. */
export const WATCHED_LIST_SOURCES: WatchedListSource[] = [
  brandsForLess,
  adidas,
  amazonAe,
  ayAccessories,
  carrefourUae,
  centrepointUae,
  decathlonUae,
  facesUae,
  hmUae,
  levelShoes,
  namshi,
  nikeUae,
  noon,
  ounass,
  pumaUae,
  salomonGcc,
  sephoraUae,
  sharafDg,
  sunSandSports,
  theDeal,
  zaraUae
];

export * from './types';
