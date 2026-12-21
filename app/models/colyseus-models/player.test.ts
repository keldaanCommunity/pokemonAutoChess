import assert from "node:assert/strict"
import { test } from "node:test"
import { createTestPickPhase } from "../../core/test-helpers"
import { Ability } from "../../types/enum/Ability"
import { Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"

test("a Human training in the dojo loses its TM when the Human tier that gave it is lost (c2025c7b0)", () => {
  for (const humans of [3, 2]) {
    const { player, units, drop } = createTestPickPhase(
      [
        { name: Pkm.ABRA, x: 0, y: 1 },
        { name: Pkm.MACHOP, x: 1, y: 1 },
        { name: Pkm.MAGBY, x: 2, y: 1 }
      ].slice(0, humans)
    )
    const [abra] = units
    const [tm] = player.tms // given by the first Human tier
    drop(tm, abra)
    assert.notEqual(abra.tm, Ability.DEFAULT)

    // Abra leaves the board for the dojo: one Human less
    player.items.push(Item.BRONZE_DOJO_TICKET)
    drop(Item.BRONZE_DOJO_TICKET, abra)

    assert.equal(player.pokemonsTrainingInDojo[0]?.pokemon, abra)
    const tierLost = humans === 2
    assert.equal(abra.tm === Ability.DEFAULT, tierLost, `${humans} Humans`)
  }
})
