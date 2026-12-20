# Tests

The tests use the Node.js test runner through `tsx`. They run the real game code: a real simulation, real players and a real game state. Only the Colyseus room is replaced by a fake, which records broadcasts and has a clock that the test moves forward.

```sh
npm test                                          # every test
npx tsx --test app/core/effects/passives.test.ts  # one file
npx tsx --test --test-name-pattern="Finizen" app/core/effects/passives.test.ts
```

Before you commit, run `npm run typecheck`, then `npx biome check --write` on the files you changed.

## Where to put a test

- Put a test next to the module that holds the mechanic, in `<module>.test.ts`. A Finizen test goes in `app/core/effects/passives.test.ts`, and a Hail test in `app/core/abilities/hail.test.ts`.
- Name files by subject. Don't make files for a bugfix batch or a version, such as `*-fixes.test.ts` or `6.11.test.ts`.
- Name each test with a sentence that says what the game does: `"Pirouette Meloetta keeps its form on the bench"`.
- For a regression test, end the name with the short hash of the commit that fixed the bug, for example `"... (646ca8b7d)"`. Separate several hashes with commas. Use the hash of the commit on `master`, not of a branch commit that a squash merge will replace.

## Helpers

All the helpers are in `app/core/test-helpers.ts`.

| Helper | What it gives |
| --- | --- |
| `createTestBattle({ blue, red, weather, stageLevel, beforeFight })` | A fight. `blue` and `red` units are placed on the players' boards before the fight, as in a game, so synergies, items and dishes apply when you call `simulation.start()`. |
| `battle.spawn(name, x, y, team, { items, stars, ap })` | Adds a unit to a fight that is already set up. |
| `battle.blueUnits()`, `redUnits()`, `units()` | The units in the fight. |
| `battle.damage(unit, amount, attackType?)`, `battle.knockOut(unit)` | Damage through the real damage code: shields, death and knock out effects apply. |
| `battle.advance(ms)` | Moves time forward for delayed commands and room timers only. Units do not move, attack or cast. |
| `battle.runSimulation(ms)` | Runs the whole fight loop, AI included. |
| `createTestPickPhase(units)` | A player in the pick phase. `drop(item, unit)` drags an item through the real command, and `move(unit, x, y)` moves a unit and updates the synergies. Row 0 is the bench. |
| `createTestRoom()`, `createTestPlayer(state, id)`, `addToBoard(player, setup)` | Building blocks, for the cases that the two helpers above don't cover. |
| `statsOf(unit)` | A snapshot of a unit's stats, to compare before and after something that should not change them. |
| `seededRandom(seed)`, `noDamage`, `abilityBroadcasts(broadcasts)` | A fixed `Math.random`, a damage handler that records without dealing damage, and the ability animations that were broadcast. |
| `assertNoProblems(problems, { what, why, fix })` | In `app/test-report.ts`, with no game code, so every test can use it. Fails with a readable message when a check that covers a whole family finds problems. |

## How to write a test

- **Use the paths the game uses.** Start the simulation, drop items, move units and deal damage with the helpers. Calling an effect or a function directly is fine when no game action can reach it in a test. But such a test breaks when the code is reorganized, even if the game behaves the same.
- **Mock as little as you can.** Usually that means `Math.random`, with `seededRandom` or a fixed value, and the damage handlers when you need to read a value. Say in a comment what the mock stands for, for example "every hailstone falls on (0, 3)".
- **Read numbers from the config when the game does.** Use `SynergyConfigs`, `EffectConfigs` and so on. Write a number in the test only when the game code also writes it.
- **A test that checks that something does not happen must also show that it happens in the other case.** Without that, the test still passes when the mechanic disappears. Loop over both cases in the same test:

  ```ts
  for (const immune of [false, true]) {
    // ...
    assert.equal(hit.status.freeze, !immune)
  }
  ```

- **Prefer a check that covers a whole family when a bug can happen in all of it.** Examples: every ability cast with no enemy left (`all-abilities.test.ts`), every effect shared between units (`effect.test.ts`), patterns in the source code (`code-patterns.test.ts`). New abilities and items are then covered without writing anything. Assert a minimum count, so that the check fails if its loop finds nothing.
- **When a check lists problems, report them with `assertNoProblems`.** Someone who did not write the test must understand the failure from the CI log alone. Say what the problems are, why they matter (cite the bug that the check prevents), and how to fix them. Give one entry per problem, with its file and line when there is one:

  ```
  Abilities cast without a target that crash, or break a unit's stats, when no enemy is left on the board: 1
  A unit casts them as soon as its PP are full, even right after the last enemy is knocked out: Petal Dance crashed this way (ff0868c68).
  To fix: make the ability work with an empty list of enemies.

    ASTRAL_BARRAGE crit=false: Cannot read properties of undefined (reading 'positionX')
      thrown at app/core/abilities/astral-barrage.ts:41
  ```

## Check that the test catches the bug

A test that passes proves nothing on its own. Put the bug back, by undoing the fix or removing the mechanic, and run the test file. The test must fail, ideally alone. Then restore the code.
