#!/usr/bin/env node
/**
 * Recomputes app/public/src/assets/pokemons/delays.json (attack timings) from a SpriteCollab checkout, without
 * splitting or packing any sprite. Pokémon whose sprite folder is missing keep their entry.
 *
 * Usage: npm run update-delays -- <SpriteCollab path>
 */
import fs from "fs"
import path from "path"
import {
  DEFAULT_POKEMON_ANIMATION_CONFIG,
  PokemonAnimations
} from "../app/public/src/game/components/pokemon-animations"
import { AnimationType } from "../app/types/Animation"
import { Pkm, PkmIndex } from "../app/types/enum/Pokemon"
import { expandHomeDir } from "../app/utils/path"
import { computeAttackDelay } from "./attack-hit-frame"
import { spriteVariantPath } from "./sprite-offsets"

const DELAYS_PATH = path.join(
  __dirname,
  "../app/public/src/assets/pokemons/delays.json"
)

export function updateDelays(spriteCollabPath: string) {
  const delays: Record<string, { d: number; t: number }> = JSON.parse(
    fs.readFileSync(DELAYS_PATH, "utf8")
  )
  const counts: Record<string, number> = {}
  const count = (key: string) => (counts[key] = (counts[key] ?? 0) + 1)
  let changed = 0

  const seen = new Set<string>()
  for (const pkm of Object.values(Pkm)) {
    const index = PkmIndex[pkm]
    if (seen.has(index)) continue
    seen.add(index)
    const conf = PokemonAnimations[pkm] ?? DEFAULT_POKEMON_ANIMATION_CONFIG
    const variantDir = path.join(
      expandHomeDir(spriteCollabPath),
      "sprite",
      spriteVariantPath(index, false)
    )
    if (!fs.existsSync(path.join(variantDir, "AnimData.xml"))) {
      count("missing sprite, kept")
      continue
    }
    const delay = computeAttackDelay(
      variantDir,
      conf.attack ?? AnimationType.Attack
    )
    if (!delay) {
      count("missing attack animation, kept")
      continue
    }
    count(delay.source)
    const previous = delays[index]
    if (!previous || previous.d !== delay.d || previous.t !== delay.t) changed++
    delays[index] = { d: delay.d, t: delay.t }
  }

  fs.writeFileSync(DELAYS_PATH, JSON.stringify(delays))
  return { counts, changed }
}

if (require.main === module) {
  const spriteCollabPath = process.argv[2]
  if (!spriteCollabPath) {
    console.error("Usage: npm run update-delays -- <SpriteCollab path>")
    process.exit(1)
  }
  const { counts, changed } = updateDelays(spriteCollabPath)
  for (const [key, value] of Object.entries(counts)) {
    console.log(`${key}: ${value}`)
  }
  console.log(`${changed} delays changed in ${DELAYS_PATH}`)
}
