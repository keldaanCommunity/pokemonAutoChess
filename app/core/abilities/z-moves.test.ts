import assert from "node:assert/strict"
import { test } from "node:test"
import type { Client } from "colyseus"
import { SynergyConfigs, ZMOVE_MAX_PP } from "../../config"
import type Player from "../../models/colyseus-models/player"
import {
  OnSellPokemonCommand,
  onPokemonChangePosition
} from "../../rooms/commands/game-commands"
import GameRoom from "../../rooms/game-room"
import { EvolutionType } from "../../types/EvolutionRules"
import { Ability } from "../../types/enum/Ability"
import { GamePhaseState, Team } from "../../types/enum/Game"
import { Item, type ZCrystal } from "../../types/enum/Item"
import { Passive } from "../../types/enum/Passive"
import { Pkm } from "../../types/enum/Pokemon"
import { ZMoves } from "../../types/enum/ZMoves"
import { isIn } from "../../utils/array"
import { schemaValues } from "../../utils/schemas"
import { PeriodicEffect } from "../effects/effect"
import { EvolutionManager } from "../evolution-logic/evolution-manager"
import { PokemonEntity } from "../pokemon-entity"
import {
  addToBoard,
  createTestBattle,
  createTestGameState,
  createTestPickPhase,
  createTestPlayer
} from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("a Z-Move kept through evolution keeps the Z-Move max PP (b17c52c4d)", () => {
  const state = createTestGameState()
  const player = createTestPlayer(state, "player")
  const charmanders = [0, 1, 2].map((x) =>
    addToBoard(player, { name: Pkm.CHARMANDER, x, y: 0 })
  )
  charmanders[0].items.add(Item.Z_RING)
  player.pickZMove(Item.ALUMINIUM_Z, charmanders[0].id)
  assert.equal(charmanders[0].maxPP, ZMOVE_MAX_PP)

  const charmeleon = EvolutionManager.tryEvolve(charmanders[0], player, {
    type: EvolutionType.COUNT,
    stageLevel: 5
  })

  assert.equal(charmeleon?.name, Pkm.CHARMELEON)
  assert.equal(charmeleon.skill, Ability.GIZMOS_AND_GADGETS)
  assert.equal(charmeleon.maxPP, ZMOVE_MAX_PP)
})

/** The player picks this crystal in the Z-Ring choice that offers it. */
function pickCrystal(room: GameRoom, player: Player, crystal: ZCrystal) {
  const choice = player.choices.find((c) => c.items.includes(crystal))
  assert.ok(choice, `a choice offers ${crystal}`)
  GameRoom.prototype.pickChoice.call(
    room,
    player.id,
    choice.id,
    choice.items.indexOf(crystal)
  )
}

test("a Z-Ring choice gives its Z-Move to the unit it was offered for, not to another Z-Ring holder", () => {
  const { room, player, units, drop } = createTestPickPhase([
    { name: Pkm.CHARMANDER, x: 0, y: 1 },
    { name: Pkm.SQUIRTLE, x: 1, y: 1 }
  ])
  const [charmander, squirtle] = units
  player.items.push(Item.Z_RING, Item.Z_RING)
  drop(Item.Z_RING, squirtle) // offers Waterium Z and Fieldium Z
  drop(Item.Z_RING, charmander) // offers Dragonium Z and Firium Z

  pickCrystal(room, player, Item.WATERIUM_Z)
  assert.equal(squirtle.skill, Ability.HYDRO_VORTEX)
  assert.equal(charmander.skill, Ability.BLAST_BURN, "no Z-Move yet")

  pickCrystal(room, player, Item.FIRIUM_Z)
  assert.equal(charmander.skill, Ability.INFERNO_OVERDRIVE)
})

test("selling a Z-Ring holder withdraws its Z-Move choice, so its crystals can't go to the next holder", () => {
  const { room, state, player, units, drop } = createTestPickPhase([
    { name: Pkm.CHARMANDER, x: 0, y: 1 },
    { name: Pkm.SQUIRTLE, x: 1, y: 1 }
  ])
  state.phase = GamePhaseState.PICK
  // the room steps that follow a sale
  room.getTeamSize = GameRoom.prototype.getTeamSize
  room.givePendingPokemons = () => {}
  const [charmander, squirtle] = units
  player.items.push(Item.Z_RING)
  drop(Item.Z_RING, charmander)

  const sell = new OnSellPokemonCommand()
  sell.room = room
  sell.state = state
  sell.execute({
    client: { auth: { uid: player.id }, send() {} } as unknown as Client,
    pokemonId: charmander.id
  })
  assert.deepEqual([...player.items], [Item.Z_RING])
  drop(Item.Z_RING, squirtle)

  assert.deepEqual(
    player.choices.map((choice) => [...choice.items]),
    [[Item.WATERIUM_Z, Item.FIELDIUM_Z]]
  )
})

test("a Z-Ring holder that evolves before its Z-Move is picked still gets it", () => {
  const { room, player, units, drop } = createTestPickPhase(
    [0, 1, 2].map((x) => ({ name: Pkm.CHARMANDER, x, y: 1 }))
  )
  player.items.push(Item.Z_RING)
  drop(Item.Z_RING, units[0])
  const charmeleon = EvolutionManager.tryEvolve(units[0], player, {
    type: EvolutionType.COUNT,
    stageLevel: 5
  })
  assert.equal(charmeleon?.name, Pkm.CHARMELEON)

  pickCrystal(room, player, Item.FIRIUM_Z)

  assert.equal(charmeleon.skill, Ability.INFERNO_OVERDRIVE)
})

/**
 * Acid Downpour, Food Fight and Furious Stampede scale with AP and crit by
 * throwing more projectiles; each projectile deals flat damage, otherwise AP
 * and crit would count twice (3f602d802, eecbc5cd3).
 */
for (const ability of [
  Ability.ACID_DOWNPOUR,
  Ability.FOOD_FIGHT,
  Ability.FURIOUS_STAMPEDE
]) {
  test(`${ability}: AP and crit add projectiles, each one deals flat damage (3f602d802, eecbc5cd3)`, (t) => {
    // every projectile lands on the first cell, (0, 0), and Food Fight
    // always throws at the first unit of the board: the target there
    t.mock.method(Math, "random", () => 0)

    const original = PokemonEntity.prototype.handleSpecialDamage
    const hits: { crit: boolean; apBoost: boolean }[] = []

    function cast(ap: number, crit: boolean) {
      const battle = createTestBattle()
      const caster = battle.spawn(Pkm.MAGIKARP, 4, 2, Team.BLUE_TEAM)
      const target = battle.spawn(Pkm.SNORLAX, 0, 0, Team.RED_TEAM)
      target.maxHP = target.hp = 100_000 // survives every hit
      caster.ap = ap
      hits.length = 0
      t.mock.method(
        PokemonEntity.prototype,
        "handleSpecialDamage",
        function (this: PokemonEntity, ...args: Parameters<typeof original>) {
          if (args[3] === caster) {
            hits.push({ crit: args[4], apBoost: args[5] ?? true })
          }
          return original.apply(this, args)
        }
      )
      AbilityStrategies[ability].process(caster, battle.board, target, crit)
      battle.advance(6000)
      return {
        count: hits.length,
        critPower: caster.critPower,
        hits: [...hits]
      }
    }

    const base = cast(0, false)
    assert.ok(base.count > 0, "the target is hit")
    assert.equal(
      cast(100, false).count,
      2 * base.count,
      "+100% AP doubles the projectiles"
    )
    const crit = cast(0, true)
    assert.equal(crit.count, Math.round(base.count * crit.critPower))
    for (const hit of crit.hits) {
      assert.deepEqual(hit, { crit: false, apBoost: false })
    }
  })
}

test("Knowledge Is Power comes back on the bench after the fight cast a random Z-Move (017067ce4)", () => {
  const battle = createTestBattle({
    blue: [{ name: Pkm.CHARMANDER, x: 3, y: 1, items: [Item.Z_RING] }],
    beforeFight: (bluePlayer) => {
      const [holder] = schemaValues(bluePlayer.board)
      bluePlayer.pickZMove(Item.ANTHROPIUM_Z, holder.id)
    }
  })
  const { bluePlayer, state, room } = battle
  const charmander = schemaValues(bluePlayer.board)[0]
  battle.simulation.start()
  const entity = battle.blueUnits()[0]
  assert.equal(entity.skill, Ability.KNOWLEDGE_IS_POWER)
  AbilityStrategies[Ability.KNOWLEDGE_IS_POWER].process(
    entity,
    battle.board,
    entity,
    false
  )
  assert.ok(isIn(ZMoves, charmander.skill))
  assert.notEqual(charmander.skill, Ability.KNOWLEDGE_IS_POWER)

  charmander.positionX = 0
  charmander.positionY = 0
  onPokemonChangePosition({
    pokemon: charmander,
    newX: 0,
    newY: 0,
    oldX: 3,
    oldY: 1,
    player: bluePlayer,
    state,
    room
  })

  assert.equal(charmander.skill, Ability.KNOWLEDGE_IS_POWER)
})

test("Zygarde keeps its Z-Move when it reaches its 100% form (61787ed98)", () => {
  const battle = createTestBattle({
    blue: [{ name: Pkm.ZYGARDE_50, x: 3, y: 1, items: [Item.Z_RING] }],
    beforeFight: (bluePlayer) => {
      const [holder] = schemaValues(bluePlayer.board)
      bluePlayer.pickZMove(Item.ALUMINIUM_Z, holder.id)
      // every Ground hole fully dug: 24 Zygarde cells per second
      bluePlayer.groundHoles.forEach((_, i) => {
        bluePlayer.groundHoles[i] = SynergyConfigs.GROUND.maxDepth
      })
    }
  })
  battle.simulation.start()
  const zygarde = battle.blueUnits()[0]
  assert.equal(zygarde.skill, Ability.GIZMOS_AND_GADGETS)
  const cells = [...zygarde.effectsSet].find(
    (effect) =>
      effect instanceof PeriodicEffect && effect.origin === Passive.ZYGARDE
  ) as PeriodicEffect
  assert.ok(cells, "Zygarde collects cells")

  for (let second = 0; second < 4; second++) {
    cells.update(1000, zygarde, battle.board)
  }
  battle.advance(2000)

  assert.equal(zygarde.name, Pkm.ZYGARDE_100)
  assert.equal(zygarde.skill, Ability.GIZMOS_AND_GADGETS)
})
