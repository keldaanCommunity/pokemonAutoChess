import assert from "node:assert/strict"
import { test } from "node:test"
import { createTestBattle } from "../../core/test-helpers"
import { Ability } from "../../types/enum/Ability"
import { Pkm } from "../../types/enum/Pokemon"
import { schemaValues } from "../../utils/schemas"

test("Smeargle does not sketch an inimitable ability of the ally on its left (43c985448)", () => {
  for (const [allySkill, sketched] of [
    [Ability.SPLASH, Ability.SPLASH],
    [Ability.ENCORE, Ability.SKETCH]
  ] as const) {
    const battle = createTestBattle({
      blue: [
        { name: Pkm.MAGIKARP, x: 2, y: 1 },
        { name: Pkm.SMEARGLE, x: 3, y: 1 }
      ],
      beforeFight: (bluePlayer) => {
        bluePlayer.board.forEach((pokemon) => {
          if (pokemon.name === Pkm.MAGIKARP) pokemon.skill = allySkill
        })
      }
    })
    const smeargle = schemaValues(battle.simulation.blueTeam).find(
      (unit) => unit.name === Pkm.SMEARGLE
    )

    assert.equal(smeargle?.skill, sketched, allySkill)
  }
})
