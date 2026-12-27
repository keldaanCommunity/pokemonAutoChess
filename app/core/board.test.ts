import assert from "node:assert/strict"
import test from "node:test"
import { BOARD_HEIGHT, BOARD_WIDTH } from "../config"
import { EffectEnum } from "../types/enum/Effect"
import { Orientation, Team } from "../types/enum/Game"
import { Item } from "../types/enum/Item"
import { Pkm } from "../types/enum/Pokemon"
import { OrientationVector } from "../utils/orientation"
import { Board, effectInOrientation } from "./board"
import { createTestBattle } from "./test-helpers"

test("getLineEnd projects beyond the target without enumerating board cells", (t) => {
  const board = new Board(6, 8)
  const getCellsBetween = t.mock.method(board, "getCellsBetween")
  assert.deepEqual(board.getLineEnd(1, 3, 4, 3), {
    finalX: 13,
    finalY: 3
  })
  assert.deepEqual(board.getLineEnd(3, 4, 3, 2), {
    finalX: 3,
    finalY: -8
  })
  assert.equal(getCellsBetween.mock.callCount(), 0)
})

test("getLineEnd preserves rounded diagonal endpoints, including negative coordinates", () => {
  const board = new Board(6, 8)
  assert.deepEqual(board.getLineEnd(1, 1, 3, 4), {
    finalX: 8,
    finalY: 11
  })
  assert.deepEqual(board.getLineEnd(7, 5, 5, 3), {
    finalX: -1,
    finalY: -3
  })
})

test("getBestLine selects the line with the most matching cells", () => {
  const board = new Board(5, 5)
  const matching = new Set(["2,1", "3,2", "4,3", "0,2"])
  const line = board.getBestLine(1, 0, ({ x, y }) => matching.has(`${x},${y}`))
  assert.deepEqual(
    line.map(({ x, y }) => [x, y]),
    [
      [1, 0],
      [2, 1],
      [3, 2],
      [4, 3]
    ]
  )
})

test("getBestLine uses the preferred matching cell to break ties", () => {
  const board = new Board(5, 5)
  const matching = new Set(["2,0", "0,2"])
  const line = board.getBestLine(
    0,
    0,
    ({ x, y }) => matching.has(`${x},${y}`),
    ({ x, y }) => x === 0 && y === 2
  )
  assert.deepEqual(line.at(-1), { x: 0, y: 4, value: undefined })
  assert.ok(line.some(({ x, y }) => x === 0 && y === 2))
})

test("getBestLine returns no line when no cells match", () => {
  const board = new Board(5, 5)
  assert.deepEqual(
    board.getBestLine(2, 2, () => false),
    []
  )
})

test("a line ability reaches the edge of the board in every direction (e5979f269)", () => {
  const battle = createTestBattle()
  const caster = { positionX: 3, positionY: 2, team: Team.BLUE_TEAM }

  for (const orientation of Object.values(Orientation)) {
    const [dx, dy] = OrientationVector[orientation]
    const expected: string[] = []
    for (
      let x = caster.positionX + dx, y = caster.positionY + dy;
      x >= 0 && x < BOARD_WIDTH && y >= 0 && y < BOARD_HEIGHT;
      x += dx, y += dy
    ) {
      expected.push(`${x},${y}`)
    }

    const cells: string[] = []
    effectInOrientation(battle.board, caster, orientation, (cell) =>
      cells.push(`${cell.x},${cell.y}`)
    )

    assert.deepEqual(cells, expected, orientation)
  }
})

test("clearing the board effects of a cell also removes them from the unit on it (ce1278e5c, 7f357d1b3)", () => {
  const { board, simulation, spawn } = createTestBattle()
  const unit = spawn(Pkm.SNORLAX, 3, 1, Team.BLUE_TEAM)
  for (const effect of [EffectEnum.EMBER, EffectEnum.SMOKE] as const) {
    board.addBoardEffect(3, 1, effect, simulation)
    assert.ok(unit.effects.has(effect), effect)
  }

  board.clearBoardEffect(3, 1, simulation)

  assert.equal(board.boardEffects[board.columns + 3].size, 0)
  assert.equal(unit.effects.has(EffectEnum.EMBER), false)
  assert.equal(unit.effects.has(EffectEnum.SMOKE), false)
})

test("a board effect that appears under a unit does not affect it if it holds Heavy-Duty Boots (b1355387d)", () => {
  for (const items of [[], [Item.HEAVY_DUTY_BOOTS]]) {
    const { board, simulation, spawn } = createTestBattle()
    const unit = spawn(Pkm.SNORLAX, 3, 1, Team.BLUE_TEAM, { items })

    board.addBoardEffect(3, 1, EffectEnum.POISON_GAS, simulation)

    assert.equal(unit.effects.has(EffectEnum.POISON_GAS), items.length === 0)
  }
})
