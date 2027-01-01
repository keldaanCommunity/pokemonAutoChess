import assert from "node:assert/strict"
import { test } from "node:test"
import { createTestPickPhase } from "../../core/test-helpers"
import GameRoom from "../../rooms/game-room"
import { Ability } from "../../types/enum/Ability"
import { Item, Wands } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { isIn } from "../../utils/array"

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

test("the wands of a player and the wand choices left to make follow the Fairy tier (54cefba36, 3a93de542)", () => {
  const { room, player, units, move } = createTestPickPhase([
    { name: Pkm.CLEFAIRY, x: 0, y: 1 },
    { name: Pkm.FLABEBE, x: 1, y: 1 },
    { name: Pkm.SWIRLIX, x: 2, y: 1 },
    { name: Pkm.RALTS, x: 3, y: 1 }
  ])
  const wands = () => player.items.filter((item) => isIn(Wands, item))
  const choices = () => player.choices.filter(({ type }) => type === "wand")
  const loseTier = () => move(units[0], 0, 0)
  const gainTier = () => move(units[0], 0, 1)
  const pickWand = () => {
    const [{ id, items }] = choices()
    const wand = items[0]
    GameRoom.prototype.pickChoice.call(room, player.id, id, 0)
    return wand
  }
  assert.equal(choices().length, 2, "4 Fairies: 2 wands to choose")

  loseTier()
  assert.equal(choices().length, 1, "a choice is cancelled with its tier")
  gainTier()
  assert.equal(choices().length, 2, "and offered again")

  const firstWand = pickWand()
  loseTier()
  assert.deepEqual([wands(), choices().length], [[firstWand], 0])
  gainTier()
  assert.deepEqual([wands(), choices().length], [[firstWand], 1])

  const secondWand = pickWand()
  loseTier()
  assert.deepEqual([wands(), choices().length], [[firstWand], 0])
  gainTier()
  assert.deepEqual([wands(), choices().length], [[firstWand, secondWand], 0])
})

test("Bergmites stay in the shop of the owner of an Avalugg, which they can join on the board (91ae727c0)", () => {
  for (const [name, finalizedLines] of [
    [Pkm.VENUSAUR, [Pkm.BULBASAUR]],
    [Pkm.AVALUGG, []],
    [Pkm.HISUI_AVALUGG, []]
  ] as const) {
    const { player } = createTestPickPhase([{ name, x: 3, y: 1 }])

    assert.deepEqual([...player.getFinalizedLines()], finalizedLines, name)
  }
})

test("a unit that changes form keeps its synergies active meanwhile, so no scarf of the team goes back to the inventory (dcd5c7cdc)", () => {
  // 3 Normals, thanks to the Friend Bow: the tier that gives a Silk Scarf
  const { player, units, drop, move } = createTestPickPhase([
    {
      name: Pkm.CHERRIM,
      x: 0,
      y: 1,
      items: [Item.CHOICE_SPECS, Item.FRIEND_BOW] // the bow comes last
    },
    { name: Pkm.ROGGENROLA, x: 6, y: 1 }, // Light, with Cherrim
    { name: Pkm.MUNCHLAX, x: 1, y: 1 },
    { name: Pkm.LICKITUNG, x: 2, y: 1 }
  ])
  const [cherrim, , munchlax] = units
  assert.ok(player.items.includes(Item.SILK_SCARF))
  drop(Item.SILK_SCARF, munchlax)
  player.lightX = 3
  player.lightY = 3

  move(cherrim, 3, 3) // in the spotlight

  const names = [...player.board.values()].map((p) => p.name)
  assert.ok(names.includes(Pkm.CHERRIM_SUNLIGHT), `${names}`)
  assert.ok(munchlax.items.has(Item.SILK_SCARF), "still held")
  assert.equal(player.items.includes(Item.SILK_SCARF), false)
})
