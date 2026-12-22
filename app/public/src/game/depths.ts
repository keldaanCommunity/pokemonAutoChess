// manage depths levels for rendering

export const DEPTH = {
  // 1-10: ground level
  GROUND: 1,
  GROUND_DECORATION: 2,
  BOARD_EFFECT_GROUND_LEVEL: 3,
  ABILITY_GROUND_LEVEL: 4,
  POKEMON_SHADOW: 5,

  // 11-20: below pokemon
  DROP_CELL: 11,
  LIGHT_CELL: 12,
  HIT_FX_BELOW_POKEMON: 15,
  ABILITY_BELOW_POKEMON: 16,
  BOOST_BACK: 17,
  INDICATOR_BELOW_POKEMON: 18,
  INANIMATE_OBJECTS: 19,

  // 21-30: pokemon level
  POKEMON_TROOPER: 20,
  POKEMON: 21,
  POKEMON_TROOPER_ON_TOP: 22,
  POKEMON_ITEM: 22,
  BOARD_EFFECT_POKEMON_LEVEL: 23,
  PROJECTILE: 24,
  HIT_FX_ABOVE_POKEMON: 25,
  BOOST_FRONT: 26,
  POKEMON_HP_BAR: 29,

  // 31-40: ability sfx over pokemon
  ABILITY_MINOR: 34,
  ABILITY: 35,
  ABILITY_MAJOR: 36,
  BOARD_EFFECT_AIR_LEVEL: 38,

  // 41-50: weather / environment
  WEATHER_FX: 41,

  // 51-60: Ingame texts/indicators
  DAMAGE_PORTRAIT: 51,
  DAMAGE_TEXT: 52,
  ITEM_FOUND: 53,
  TEXT_MINOR: 54,
  TEXT: 55,
  TEXT_MAJOR: 56,
  INDICATOR: 57,

  // 61-70: HUD / Popup
  TRADE_CONTROLS: 60,
  DPS_METER: 61,
  SYNERGIES_CONTAINER: 62,
  GAME_SHOP: 65,
  SPECTATE_PLAYER_INFO: 65,
  PLAYER_ICON: 66,

  // 70: Tooltips / HUD

  PHASER_DOM_CONTAINER: 70,
  ATLAS: 71,
  MODAL: 72,
  SELL_ZONE: 73,
  SPINDA_WHEEL: 74,
  TOOLTIP_BACK: 75,
  TOOLTIP: 76,
  TOOLTIP_FRONT: 77,

  // 80-90: Draggedd elements
  DRAGGED_POKEMON: 80
}

/**
 * Depth of a pokemon standing at scene y: the lower on screen, the more in front, so a tall
 * sprite reaching into the cell above covers that pokemon and its shadow. Stays within
 * [DEPTH.POKEMON, DEPTH.POKEMON + 1), below POKEMON_TROOPER_ON_TOP and POKEMON_ITEM.
 */
export function pokemonDepthAtY(y: number): number {
  return DEPTH.POKEMON + Math.min(Math.max(y, 0), 9999) / 10000
}
