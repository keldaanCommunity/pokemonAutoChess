import assert from "node:assert/strict"
import test from "node:test"
import { Orientation } from "../../../../../types/enum/Game"
import {
  bodyOffsetDisplacement,
  bodyReferenceDirection,
  getSpriteBodyOffsetDisplacement
} from "../../../game/body-offset-displacement"
import type { PokemonBodyOffsets } from "../../../game/pokemon-body-offsets"

test("body displacement uses full frame dimensions, not atlas trim", () => {
  const result = bodyOffsetDisplacement(
    { x: 11, y: -7, width: 16, height: 0 },
    {
      x: 0,
      y: 0,
      originX: 0.5,
      originY: 0.5,
      scaleX: 2,
      scaleY: 2,
      flipX: false,
      flipY: false,
      rotation: 0
    }
  )
  assert.deepEqual(result, { x: 6, y: -14 })
})

test("body displacement follows sprite transforms and tweened position", () => {
  const result = bodyOffsetDisplacement(
    { x: 1, y: 3, width: 0, height: 0 },
    {
      x: 10,
      y: -20,
      originX: 0.5,
      originY: 0.5,
      scaleX: 2,
      scaleY: 3,
      flipX: true,
      flipY: false,
      rotation: Math.PI / 2
    }
  )
  assert.ok(Math.abs(result.x - 1) < 1e-10)
  assert.ok(Math.abs(result.y - -22) < 1e-10)
})

test("idle reference uses the displayed direction for oriented animations", () => {
  assert.equal(
    bodyReferenceDirection("Normal/Walk/Anim/0/0000", Orientation.UP, true),
    Orientation.DOWN
  )
  assert.equal(
    bodyReferenceDirection("Normal/Sleep/Anim/0/0000", Orientation.UP, false),
    Orientation.UP
  )
  assert.equal(
    bodyReferenceDirection("loading_pokeball/0000", Orientation.RIGHT, true),
    Orientation.RIGHT
  )
})

test("body displacement follows the displayed frame and falls back when data is missing", () => {
  const offsets: PokemonBodyOffsets = {
    Normal: {
      Idle: { "0": [[5, 5]], "2": [[4, 5]] },
      Attack: { "0": [[6, 8]] }
    },
    Shiny: {
      Idle: { "0": [[3, 5]] },
      Attack: { "0": [[8, 8]] }
    }
  }
  const scene = {
    cache: {
      json: {
        get: (key: string) =>
          key === "pokemon-atlas-0643" ? { o: offsets } : undefined
      }
    }
  }
  const frames = new Map([
    [
      "Normal/Idle/Anim/2/0000",
      { name: "Normal/Idle/Anim/2/0000", realWidth: 10, realHeight: 10 }
    ],
    [
      "Normal/Idle/Anim/0/0000",
      { name: "Normal/Idle/Anim/0/0000", realWidth: 10, realHeight: 10 }
    ],
    [
      "Shiny/Idle/Anim/0/0000",
      { name: "Shiny/Idle/Anim/0/0000", realWidth: 10, realHeight: 10 }
    ]
  ])
  const sprite = {
    frame: { name: "Normal/Attack/Anim/0/0000", realWidth: 10, realHeight: 10 },
    texture: {
      key: "0643",
      has: (name: string) => frames.has(name),
      get: (name: string) => {
        const frame = frames.get(name)
        assert.ok(frame)
        return frame
      }
    },
    x: 10,
    y: -20,
    originX: 0.5,
    originY: 0.5,
    scaleX: 2,
    scaleY: 2,
    flipX: false,
    flipY: false,
    rotation: 0
  }
  assert.deepEqual(
    getSpriteBodyOffsetDisplacement(scene, sprite, Orientation.RIGHT),
    { x: 14, y: -14 }
  )
  sprite.frame.name = "Shiny/Attack/Anim/0/0000"
  assert.deepEqual(
    getSpriteBodyOffsetDisplacement(scene, sprite, Orientation.RIGHT),
    { x: 20, y: -14 }
  )
  sprite.frame.name = "Normal/Attack/Anim/0/0000"
  assert.deepEqual(
    getSpriteBodyOffsetDisplacement(scene, sprite, Orientation.RIGHT),
    { x: 14, y: -14 }
  )
  sprite.frame.name = "Shiny/Attack/Anim/0/0001"
  assert.deepEqual(
    getSpriteBodyOffsetDisplacement(scene, sprite, Orientation.RIGHT),
    { x: 0, y: 0 }
  )
  sprite.texture.key = "missing"
  assert.deepEqual(
    getSpriteBodyOffsetDisplacement(scene, sprite, Orientation.DOWN),
    { x: 0, y: 0 }
  )
})
