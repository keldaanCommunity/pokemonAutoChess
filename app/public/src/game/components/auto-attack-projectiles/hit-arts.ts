import { HitSprite } from "../../../../../types/Animation"
import { BUG_IMPACT } from "./bug"
import { DARK_IMPACT } from "./dark"
import { ELECTRIC_IMPACT } from "./electric"
import { FAIRY_IMPACT } from "./fairy"
import { FIGHTING_IMPACT } from "./fighting"
import { FIRE_IMPACT } from "./fire"
import { FLYING_IMPACT } from "./flying"
import { GHOST_IMPACT } from "./ghost"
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
  [HitSprite.BUG_HIT]: BUG_IMPACT,
  [HitSprite.DARK_HIT]: DARK_IMPACT,
  [HitSprite.ELECTRIC_HIT]: ELECTRIC_IMPACT,
  [HitSprite.FAIRY_HIT]: FAIRY_IMPACT,
  [HitSprite.FIGHTING_HIT]: FIGHTING_IMPACT,
  [HitSprite.FIRE_HIT]: FIRE_IMPACT,
  [HitSprite.FLYING_HIT]: FLYING_IMPACT,
  [HitSprite.GHOST_HIT]: GHOST_IMPACT,
  [HitSprite.GRASS_HIT]: GRASS_IMPACT,
  [HitSprite.GROUND_HIT]: GROUND_IMPACT,
  [HitSprite.ICE_HIT]: ICE_IMPACT,
  [HitSprite.LIGHT_HIT]: LIGHT_IMPACT,
  [HitSprite.NORMAL_HIT]: NORMAL_IMPACT,
  [HitSprite.POISON_HIT]: POISON_IMPACT,
  [HitSprite.PSYCHIC_HIT]: PSYCHIC_IMPACT,
  [HitSprite.ROCK_HIT]: ROCK_IMPACT,
  [HitSprite.SOUND_HIT]: SOUND_IMPACT,
  [HitSprite.STEEL_HIT]: STEEL_IMPACT,
  [HitSprite.WATER_HIT]: WATER_IMPACT,
  [HitSprite.WILD_HIT]: WILD_IMPACT
}
