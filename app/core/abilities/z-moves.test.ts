import assert from "node:assert/strict"
import { test } from "node:test"
import { SynergyConfigs, ZMOVE_MAX_PP } from "../../config"
import PokemonFactory from "../../models/pokemon-factory"
import { onPokemonChangePosition } from "../../rooms/commands/game-commands"
import { EvolutionType } from "../../types/EvolutionRules"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Item } from "../../types/enum/Item"
import { Passive } from "../../types/enum/Passive"
import { Pkm } from "../../types/enum/Pokemon"
import { ZMoves } from "../../types/enum/ZMoves"
import { isIn } from "../../utils/array"
import { schemaValues } from "../../utils/schemas"
import { PeriodicEffect } from "../effects/effect"
import { EvolutionManager } from "../evolution-logic/evolution-manager"
import { PokemonEntity } from "../pokemon-entity"
import {
  createTestBattle,
  createTestGameState,
  createTestPlayer
} from "../test-helpers"
import { AbilityStrategies } from "./abilities"

/** Z-Move bugs fixed since 7.0. */

test("a Z-Move kept through evolution keeps the Z-Move max PP (b17c52c4d)", () => {
  const state = createTestGameState()
  const player = createTestPlayer(state, "player")
  const charmanders = [0, 1, 2].map((x) => {
    const pokemon = PokemonFactory.createPokemonFromName(Pkm.CHARMANDER, player)
    pokemon.positionX = x
    pokemon.positionY = 0
    player.board.set(pokemon.id, pokemon)
    return pokemon
  })
  charmanders[0].items.add(Item.Z_RING)
  player.pickZMove(Item.ALUMINIUM_Z)
  assert.equal(charmanders[0].maxPP, ZMOVE_MAX_PP)

  const charmeleon = EvolutionManager.tryEvolve(charmanders[0], player, {
    type: EvolutionType.COUNT,
    stageLevel: 5
  })

  assert.equal(charmeleon?.name, Pkm.CHARMELEON)
  assert.equal(charmeleon.skill, Ability.GIZMOS_AND_GADGETS)
  assert.equal(charmeleon.maxPP, ZMOVE_MAX_PP)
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
    beforeFight: (bluePlayer) => bluePlayer.pickZMove(Item.ANTHROPIUM_Z)
  })
  const { bluePlayer, state, room } = battle
  const charmander = schemaValues(bluePlayer.board)[0]
  battle.simulation.start()
  const entity = [...battle.simulation.blueTeam.values()][0]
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
      bluePlayer.pickZMove(Item.ALUMINIUM_Z)
      // every Ground hole fully dug: 24 Zygarde cells per second
      bluePlayer.groundHoles.forEach((_, i) => {
        bluePlayer.groundHoles[i] = SynergyConfigs.GROUND.maxDepth
      })
    }
  })
  battle.simulation.start()
  const zygarde = [...battle.simulation.blueTeam.values()][0]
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
