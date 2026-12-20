import { Title } from "../../../types"
import { PokemonActionState } from "../../../types/enum/Game"
import { Passive } from "../../../types/enum/Passive"
import { Pkm } from "../../../types/enum/Pokemon"
import { schemaValues } from "../../../utils/schemas"
import { OnSpawnEffect } from "../effect"

export class FalinksFormationEffect extends OnSpawnEffect {
  stacks = 0

  constructor() {
    super(({ entity }) => {
      if (!entity.player) return
      const troopers = schemaValues(entity.player.board).filter(
        (p) =>
          p.name === Pkm.FALINKS_TROOPER &&
          p.positionY === 0 &&
          p.id !== entity.id &&
          p.action !== PokemonActionState.TRAINING
      )
      this.stacks = troopers.length
      troopers.forEach((trooper) => {
        entity.addAttack(trooper.atk, entity, 0, false)
        entity.addDefense(trooper.def, entity, 0, false)
        entity.addShield(trooper.maxHP, entity, 0, false)
      })
      if (this.stacks >= 8 && entity.player) {
        entity.player.titles.add(Title.LEGIONNAIRE)
      }
    }, Passive.FALINKS)
  }
}
