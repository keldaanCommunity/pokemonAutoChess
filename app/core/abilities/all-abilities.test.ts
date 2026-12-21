import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { PRECOMPUTED_POKEMONS_PER_ABILITY } from "../../models/precomputed/precomputed-ability"
import { assertNoProblems } from "../../test-report"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { logger } from "../../utils/logger"
import type { PokemonEntity } from "../pokemon-entity"
import {
  assertEntitySane,
  createTestBattle,
  seededRandom,
  type TestBattle
} from "../test-helpers"
import { AbilityStrategies } from "./abilities"

/**
 * Smoke test: every ability is cast once (and once with a crit) in a small
 * 2v3 fight, then delayed effects are flushed. It checks that nothing
 * throws and that no unit ends with broken stats (NaN, hp out of bounds...).
 */

// abilities owned by no pokemon (TMs, Z-moves, copied skills...)
const FALLBACK_CASTER = Pkm.MAGIKARP

function casterFor(ability: Ability): Pkm {
  return PRECOMPUTED_POKEMONS_PER_ABILITY[ability]?.[0] ?? FALLBACK_CASTER
}

function castInBattle(ability: Ability, crit: boolean) {
  const battle = createTestBattle()
  const caster = battle.spawn(casterFor(ability), 3, 1, Team.BLUE_TEAM)
  const ally = battle.spawn(Pkm.BULBASAUR, 2, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SQUIRTLE, 3, 2, Team.RED_TEAM)
  battle.spawn(Pkm.CHARMANDER, 4, 3, Team.RED_TEAM)
  battle.spawn(Pkm.PIDGEY, 1, 4, Team.RED_TEAM)

  // wounded allies, so that heals and shields have something to do
  caster.hp = Math.ceil(caster.maxHP / 2)
  ally.hp = Math.ceil(ally.maxHP / 2)

  caster.skill = ability
  caster.pp = caster.maxPP
  caster.targetX = target.positionX
  caster.targetY = target.positionY

  AbilityStrategies[ability].process(caster, battle.board, target, crit)
  battle.advance(8000)

  battle
    .units()
    .forEach((entity) =>
      assertEntitySane(entity, [ability, `crit=${crit}`, entity.name].join(" "))
    )
  assert.ok(caster.pp >= 0, "caster pp should not be negative")
}

describe("every ability can be cast", () => {
  const abilities = Object.values(Ability).filter((a) => a !== Ability.DEFAULT)

  test("every ability has a strategy", () => {
    const missing = abilities.filter((a) => !AbilityStrategies[a])
    assertNoProblems(missing, {
      what: "abilities without a strategy",
      why: "A unit that casts one of them crashes the fight.",
      fix: "add its strategy to AbilityStrategies, in app/core/abilities/abilities.ts."
    })
  })

  for (const ability of abilities) {
    test(ability, (t) => {
      t.mock.method(Math, "random", seededRandom(42))
      castInBattle(ability, false)
      castInBattle(ability, true)
    })
  }
})

/**
 * Casts in situations the fight above does not create. Each of them made an
 * ability crash, or loop forever, during whole-game simulations:
 * - Wish (05ba72488), when no unit of the caster's team was on the board;
 * - Petal Dance (ff0868c68, ed36854f5), when no enemy was left on the board;
 * - Thief (ff0868c68, 3a86dc399), when the caster was its own target: it
 *   stole its own items forever.
 */
describe("every ability can be cast in edge cases", () => {
  const abilities = Object.values(Ability).filter((a) => a !== Ability.DEFAULT)

  /** Where an error was thrown in the game code: `app/core/abilities/x.ts:12`. */
  function thrownAt(error: Error) {
    return (error.stack ?? "")
      .split("\n")
      .map((frame) => frame.match(/[\\/](app[\\/][^:()]+?\.ts):(\d+)/))
      .filter((match) => match !== null)
      .map(([, file, line]) => `${file.replaceAll("\\", "/")}:${line}`)
      .find((file) => !/\.test\.ts|test-helpers\.ts/.test(file))
  }

  /** The abilities that crash or leave a unit with broken stats. */
  function failingCasts(
    abilitiesToCast: Ability[],
    setUp: (battle: TestBattle, caster: PokemonEntity) => PokemonEntity | null,
    casterItems: Item[] = []
  ) {
    return abilitiesToCast.flatMap((ability) =>
      [false, true].flatMap((crit) => {
        try {
          const battle = createTestBattle()
          const caster = battle.spawn(
            casterFor(ability),
            3,
            1,
            Team.BLUE_TEAM,
            { items: casterItems }
          )
          caster.hp = Math.ceil(caster.maxHP / 2)
          caster.skill = ability
          caster.pp = caster.maxPP
          const target = setUp(battle, caster)
          if (target) {
            caster.targetX = target.positionX
            caster.targetY = target.positionY
          }
          AbilityStrategies[ability].process(caster, battle.board, target, crit)
          battle.advance(8000)
          battle.units().forEach((entity) => assertEntitySane(entity))
          return []
        } catch (error) {
          const message = (error as Error).message.split("\n")[0]
          const at = thrownAt(error as Error)
          return [
            `${ability} crit=${crit}: ${message}${at ? `\n  thrown at ${at}` : ""}`
          ]
        }
      })
    )
  }

  test("no unit of the caster's team is on the board", (t) => {
    t.mock.method(Math, "random", seededRandom(42))
    const failing = failingCasts(abilities, (battle, caster) => {
      const target = battle.spawn(Pkm.SQUIRTLE, 3, 2, Team.RED_TEAM)
      battle.board.setEntityOnCell(
        caster.positionX,
        caster.positionY,
        undefined
      )
      return target
    })
    assertNoProblems(failing, {
      what: "abilities that crash, or break a unit's stats, when no unit of the caster's team is on the board",
      why: "It happens in real games: Wish crashed this way (05ba72488).",
      fix: "make the ability work with an empty list of allies."
    })
  })

  test("no enemy is on the board", (t) => {
    t.mock.method(Math, "random", seededRandom(42))
    // only the abilities cast without a target, as the moving state does
    const castWithoutTarget = abilities.filter(
      (ability) => AbilityStrategies[ability].requiresTarget === false
    )
    const failing = failingCasts(castWithoutTarget, (battle) => {
      battle.spawn(Pkm.BULBASAUR, 2, 1, Team.BLUE_TEAM)
      return null
    })
    assertNoProblems(failing, {
      what: "abilities cast without a target that crash, or break a unit's stats, when no enemy is left on the board",
      why: "A unit casts them as soon as its PP are full, even right after the last enemy is knocked out: Petal Dance crashed this way (ff0868c68).",
      fix: "make the ability work with an empty list of enemies."
    })
  })

  test("the caster is its own target", (t) => {
    t.mock.method(Math, "random", seededRandom(42))
    // a unit facing itself has no orientation: the board logs an error
    t.mock.method(logger, "error", () => {})
    const failing = failingCasts(
      abilities,
      (battle, caster) => {
        battle.spawn(Pkm.BULBASAUR, 2, 1, Team.BLUE_TEAM)
        battle.spawn(Pkm.SQUIRTLE, 3, 3, Team.RED_TEAM)
        return caster
      },
      [Item.TWISTED_SPOON, Item.MYSTIC_WATER]
    )
    assertNoProblems(failing, {
      what: "abilities that crash, or break a unit's stats, when the caster is its own target",
      why: "Some abilities can end up targeting their caster: Thief stole its own items forever (3a86dc399).",
      fix: "make the ability work when its target is the caster."
    })
  })
})
