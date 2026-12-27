import { ArceusFormPerSynergy } from "../../../../../config/game/pokemons"
import { Pkm } from "../../../../../types/enum/Pokemon"
import type { Synergy } from "../../../../../types/enum/Synergy"

export type TypePalette = {
  /** Light inner color for cores, the orb and spike centers. */
  core: number
  /** Saturated body color for glows, trails and spike edges. */
  glow: number
  /** Color of the lingering cloud at the target. */
  mist: number
  /** Opaque dust instead of a luminous mist. */
  dust?: boolean
}

/**
 * One palette per type-shifting form, keyed by the Arceus form that displays it
 * (Normal is `Pkm.ARCEUS`). Shared by abilities whose colors follow a type.
 */
export const TYPE_FORM_PALETTES: Partial<Record<Pkm, TypePalette>> = {
  [Pkm.ARCEUS]: { core: 0xfff6d8, glow: 0xf2d36b, mist: 0xf5efd8 },
  [Pkm.ARCEUS_BUG]: { core: 0xe4f890, glow: 0x9cc21a, mist: 0xc6dd7a },
  [Pkm.ARCEUS_DARK]: {
    // Near-black body; the dim violet core is added light, so it stays visible on dark maps.
    core: 0x8a6aa8,
    glow: 0x18101f,
    mist: 0x1e1626,
    dust: true
  },
  [Pkm.ARCEUS_DRAGON]: { core: 0xb4bcff, glow: 0x4a4ae0, mist: 0x8a86d8 },
  [Pkm.ARCEUS_ELECTRIC]: { core: 0xfff59a, glow: 0xf5c800, mist: 0xfff0a0 },
  [Pkm.ARCEUS_FIGHTING]: {
    core: 0xffb08a,
    glow: 0xd8401c,
    mist: 0xc87a5a,
    dust: true
  },
  [Pkm.ARCEUS_FIRE]: { core: 0xffd080, glow: 0xff6a10, mist: 0xf08a3a },
  [Pkm.ARCEUS_FLYING]: { core: 0xe4f6ff, glow: 0x6cbcf0, mist: 0xd0ecff },
  [Pkm.ARCEUS_GHOST]: { core: 0xd8b8ff, glow: 0x6a48b8, mist: 0x5a4a8a },
  [Pkm.ARCEUS_GRASS]: { core: 0xd0ff90, glow: 0x3cc21a, mist: 0x8ae070 },
  [Pkm.ARCEUS_GROUND]: {
    core: 0xffe09a,
    glow: 0xd09030,
    mist: 0xb08a58,
    dust: true
  },
  [Pkm.ARCEUS_ICE]: { core: 0xeefcff, glow: 0x6ad0f0, mist: 0xd8f4ff },
  [Pkm.ARCEUS_POISON]: { core: 0xeeb0ff, glow: 0x9a3cc8, mist: 0xa070c0 },
  [Pkm.ARCEUS_PSYCHIC]: { core: 0xffc0f0, glow: 0xe03cb8, mist: 0xd070c8 },
  [Pkm.ARCEUS_ROCK]: {
    core: 0xf6eabc,
    glow: 0xb89a50,
    mist: 0xa89870,
    dust: true
  },
  [Pkm.ARCEUS_STEEL]: {
    core: 0xffffff,
    glow: 0x98bce0,
    mist: 0xb8b8c0,
    dust: true
  },
  [Pkm.ARCEUS_WATER]: { core: 0xb4e8ff, glow: 0x2a8af0, mist: 0x8cc8f0 },
  [Pkm.ARCEUS_FAIRY]: { core: 0xffd8ee, glow: 0xff6ab8, mist: 0xffa8d4 }
}
export const DEFAULT_TYPE_PALETTE = TYPE_FORM_PALETTES[Pkm.ARCEUS]!

/**
 * Palette of any synergy, grouped as Arceus's plates group them (Fossil uses Dragon,
 * Gourmet uses Fire, Human uses Normal).
 */
export function getTypePalette(type: Synergy | undefined): TypePalette {
  const form =
    type !== undefined
      ? (ArceusFormPerSynergy as Partial<Record<Synergy, Pkm>>)[type]
      : undefined
  return (
    (form !== undefined ? TYPE_FORM_PALETTES[form] : undefined) ??
    DEFAULT_TYPE_PALETTE
  )
}
