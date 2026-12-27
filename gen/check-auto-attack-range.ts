import PokemonFactory from "../app/models/pokemon-factory"
import { PokemonAnimations } from "../app/public/src/game/components/pokemon-animations"
import { Pkm } from "../app/types/enum/Pokemon"

const mismatches: string[] = []

for (const pkm of Object.values(Pkm)) {
  const pokemon = PokemonFactory.createPokemonFromName(pkm)
  const projectile = PokemonAnimations[pkm]?.projectile

  if (pokemon.range === 1 && projectile) {
    mismatches.push(`${pkm}: range 1 shoots a ${projectile} projectile`)
  } else if (pokemon.range > 1 && !projectile) {
    mismatches.push(`${pkm}: range ${pokemon.range} has no projectile`)
  }
}

if (mismatches.length > 0) {
  console.error("Auto attack range mismatches found:")
  for (const mismatch of mismatches) console.error(`  ${mismatch}`)
  process.exitCode = 1
} else {
  console.log("Every ranged Pokémon has a projectile, every melee one none.")
}
