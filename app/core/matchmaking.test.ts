import assert from "node:assert/strict"
import { describe, test } from "node:test"
import HistoryItem from "../models/colyseus-models/history-item"
import type Player from "../models/colyseus-models/player"
import { BattleResult } from "../types/enum/Game"
import { Weather } from "../types/enum/Weather"
import {
  getCount,
  getDistance,
  type Matchup,
  selectDoubleUpMatchups,
  selectMatchups
} from "./matchmaking"
import {
  createTestGameState,
  createTestPlayer,
  seededRandom
} from "./test-helpers"

function setup(count: number) {
  const state = createTestGameState()
  const players = Array.from({ length: count }, (_, i) =>
    createTestPlayer(state, `p${i}`)
  )
  return { state, players }
}

/** Records that `a` fought `b` (both ways), as the game does after a round */
function fought(a: Player, b: Player) {
  for (const [p, opponent] of [
    [a, b],
    [b, a]
  ]) {
    p.opponents.set(opponent.id, (p.opponents.get(opponent.id) ?? 0) + 1)
    p.history.push(
      new HistoryItem(
        opponent.id,
        opponent.name,
        BattleResult.WIN,
        "",
        Weather.NEUTRAL
      )
    )
  }
}

const pair = (m: Matchup) => [m.bluePlayer.id, m.redPlayer.id].sort().join("-")

function assertEveryoneFightsOnce(matchups: Matchup[], players: Player[]) {
  const seen = matchups.flatMap((m) =>
    m.ghost ? [m.bluePlayer.id] : [m.bluePlayer.id, m.redPlayer.id]
  )
  assert.deepEqual(seen.sort(), players.map((p) => p.id).sort())
  for (const m of matchups) assert.notEqual(m.bluePlayer, m.redPlayer)
}

describe("selectMatchups", () => {
  test("no matchup with one player or less", () => {
    assert.deepEqual(selectMatchups(setup(1).state), [])
    assert.deepEqual(selectMatchups(setup(0).state), [])
  })

  test("an even number of players fight each other exactly once", (t) => {
    for (let seed = 0; seed < 20; seed++) {
      t.mock.method(Math, "random", seededRandom(seed))
      const { state, players } = setup(8)
      const matchups = selectMatchups(state)
      assert.equal(matchups.length, 4)
      assert.ok(matchups.every((m) => !m.ghost))
      assertEveryoneFightsOnce(matchups, players)
    }
  })

  test("with an odd number of players, one of them fights a ghost", (t) => {
    t.mock.method(Math, "random", seededRandom(1))
    const { state, players } = setup(5)
    const matchups = selectMatchups(state)
    assert.equal(matchups.length, 3)
    assert.equal(matchups.filter((m) => m.ghost).length, 1)
    assertEveryoneFightsOnce(matchups, players)
  })

  test("eliminated players are left out", (t) => {
    t.mock.method(Math, "random", seededRandom(2))
    const { state, players } = setup(4)
    players[3].alive = false
    const matchups = selectMatchups(state)
    assertEveryoneFightsOnce(matchups, players.slice(0, 3))
  })

  test("avoids opponents that were fought the most", (t) => {
    const { state, players } = setup(4)
    const [a, b, c, d] = players
    fought(a, b)
    fought(c, d)
    fought(a, c)
    fought(b, d)
    for (let seed = 0; seed < 20; seed++) {
      t.mock.method(Math, "random", seededRandom(seed))
      // A-D and B-C are the only pairs that never fought
      assert.deepEqual(selectMatchups(state).map(pair).sort(), [
        "p0-p3",
        "p1-p2"
      ])
    }
  })

  test("on equal counts, picks the opponents fought the longest ago", (t) => {
    const { state, players } = setup(4)
    const [a, b, c, d] = players
    fought(a, d) // 3 rounds ago
    fought(b, c)
    fought(a, c) // 2 rounds ago
    fought(b, d)
    fought(a, b) // last round
    fought(c, d)
    for (let seed = 0; seed < 20; seed++) {
      t.mock.method(Math, "random", seededRandom(seed))
      assert.deepEqual(selectMatchups(state).map(pair).sort(), [
        "p0-p3",
        "p1-p2"
      ])
    }
  })
})

describe("selectDoubleUpMatchups", () => {
  test("teammates never fight each other", (t) => {
    for (let seed = 0; seed < 20; seed++) {
      t.mock.method(Math, "random", seededRandom(seed))
      const { state, players } = setup(8)
      players.forEach((p, i) => {
        p.doubleUpTeamId = `team${Math.floor(i / 2)}`
      })
      const matchups = selectDoubleUpMatchups(state)
      assertEveryoneFightsOnce(matchups, players)
      for (const m of matchups) {
        assert.notEqual(m.bluePlayer.doubleUpTeamId, m.redPlayer.doubleUpTeamId)
      }
    }
  })
})

describe("getCount / getDistance", () => {
  test("count adds both players' fights, ghost fights included", () => {
    const { players } = setup(2)
    const [a, b] = players
    fought(a, b)
    a.opponents.set(`ghost-${b.id}`, 2)
    assert.equal(getCount(a, b, false), 4) // a: 1 + 2 ghost, b: 1
    assert.equal(getCount(a, b, true), 3) // only a's side
  })

  test("distance counts the rounds since the last fight", () => {
    const { players } = setup(3)
    const [a, b, c] = players
    fought(a, b)
    fought(a, c)
    fought(a, c)
    assert.equal(getDistance(a, b, true), 3)
    assert.equal(getDistance(a, c, true), 1)
    assert.equal(getDistance(a, b, false), 3 + 1)
  })
})
