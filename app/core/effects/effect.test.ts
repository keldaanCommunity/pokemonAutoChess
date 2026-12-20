import assert from "node:assert/strict"
import { test } from "node:test"
import { DishEffects } from "./dishes"
import { Effect, OnSpawnEffect } from "./effect"
import { ItemEffects } from "./items"
import { PassiveEffects } from "./passives"
import { SynergyEffects } from "./synergies"

/**
 * An effect listed as an instance is shared by every unit that gets it: it
 * must not keep any state (a timer, a counter...), or the units would share
 * it. Such effects are listed as a function that creates one per unit.
 */
test("the effects shared between units keep no state (76435cda7)", () => {
  const ownFields = new Set(Object.keys(new OnSpawnEffect(() => {})))
  const shared = Object.entries({
    PassiveEffects,
    ItemEffects,
    SynergyEffects,
    DishEffects
  }).flatMap(([table, effects]) =>
    Object.entries(effects as Record<string, unknown[]>).flatMap(
      ([key, list]) =>
        list
          .filter((effect) => effect instanceof Effect)
          .map((effect) => ({ name: `${table}.${key}`, effect }))
    )
  )
  assert.ok(shared.length > 300)

  const withState = shared
    .filter(({ effect }) =>
      Object.keys(effect).some((field) => !ownFields.has(field))
    )
    .map(({ name, effect }) => `${name} (${effect.constructor.name})`)

  assert.deepEqual(withState, [])
})
