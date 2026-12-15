import { HitSprite } from "../../../../../types/Animation"
import { AMORPHOUS_HIT_DIVISION } from "./amorphous"
import { ARTIFICIAL_IMPACT } from "./artificial"
import { BUG_IMPACT } from "./bug"
import { DARK_IMPACT } from "./dark"
import { DRAGON_GREEN_IMPACT, DRAGON_IMPACT } from "./dragon"
import { ELECTRIC_IMPACT } from "./electric"
import { FAIRY_IMPACT } from "./fairy"
import { FIGHTING_IMPACT } from "./fighting"
import { FIRE_IMPACT } from "./fire"
import { FLORA_IMPACT } from "./flora"
import { FLYING_IMPACT } from "./flying"
import { FOSSIL_HIT_IMPRINT } from "./fossil"
import { GHOST_IMPACT } from "./ghost"
import { GOURMET_HIT_BITES } from "./gourmet"
import { GRASS_IMPACT } from "./grass"
import { GROUND_IMPACT } from "./ground"
import { ICE_IMPACT } from "./ice"
import { LIGHT_IMPACT } from "./light"
import { NORMAL_IMPACT } from "./normal"
import type { PixelArt } from "./pixel-art-grid"
import { POISON_IMPACT } from "./poison"
import { PSYCHIC_IMPACT } from "./psychic"
import { ROCK_IMPACT } from "./rock"
import { SOUND_IMPACT } from "./sound"
import { STEEL_IMPACT } from "./steel"
import { WATER_IMPACT } from "./water"
import { WILD_IMPACT } from "./wild"

/** Hit sprites drawn as pixel art instead of atlas frames: the same impact as the type's projectile. */
export const pixelHitArts: Partial<Record<HitSprite, PixelArt>> = {
  [HitSprite.AMORPHOUS]: AMORPHOUS_HIT_DIVISION,
  [HitSprite.ARTIFICIAL]: ARTIFICIAL_IMPACT,
  [HitSprite.BUG]: BUG_IMPACT,
  [HitSprite.DARK]: DARK_IMPACT,
  [HitSprite.DRAGON]: DRAGON_IMPACT,
  [HitSprite.DRAGON_GREEN]: DRAGON_GREEN_IMPACT,
  [HitSprite.ELECTRIC]: ELECTRIC_IMPACT,
  [HitSprite.FAIRY]: FAIRY_IMPACT,
  [HitSprite.FIGHTING]: FIGHTING_IMPACT,
  [HitSprite.FIRE]: FIRE_IMPACT,
  [HitSprite.FLORA]: FLORA_IMPACT,
  [HitSprite.FLYING]: FLYING_IMPACT,
  [HitSprite.FOSSIL]: FOSSIL_HIT_IMPRINT,
  [HitSprite.GHOST]: GHOST_IMPACT,
  [HitSprite.GOURMET]: GOURMET_HIT_BITES,
  [HitSprite.GRASS]: GRASS_IMPACT,
  [HitSprite.GROUND]: GROUND_IMPACT,
  [HitSprite.ICE]: ICE_IMPACT,
  [HitSprite.LIGHT]: LIGHT_IMPACT,
  [HitSprite.NORMAL]: NORMAL_IMPACT,
  [HitSprite.POISON]: POISON_IMPACT,
  [HitSprite.PSYCHIC]: PSYCHIC_IMPACT,
  [HitSprite.ROCK]: ROCK_IMPACT,
  [HitSprite.SOUND]: SOUND_IMPACT,
  [HitSprite.STEEL]: STEEL_IMPACT,
  [HitSprite.WATER]: WATER_IMPACT,
  [HitSprite.WILD]: WILD_IMPACT
}
