import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { PNG } from "pngjs"
import {
  computeAttackDelay,
  findDashEndFrame,
  forwardMovement
} from "./attack-hit-frame"

const SIZE = 40
const ROWS: [number, number][] = [
  [0, 1],
  [1, 1],
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, -1],
  [-1, 0],
  [-1, 1]
]

/** Offsets sheet whose body marker moves by `steps[frame]` pixels towards each row's direction. */
function offsetsSheet(steps: number[]): PNG {
  const png = new PNG({
    width: SIZE * steps.length,
    height: SIZE * ROWS.length
  })
  ROWS.forEach(([dx, dy], row) => {
    steps.forEach((step, frame) => {
      const x = frame * SIZE + SIZE / 2 + dx * step
      const y = row * SIZE + SIZE / 2 + dy * step
      png.data.set([0, 255, 0, 255], (y * png.width + x) * 4)
    })
  })
  return png
}

test("finds the frame where the dash ends", () => {
  const movement = forwardMovement(
    offsetsSheet([0, -2, 3, 8, 9, 9, 2]),
    SIZE,
    SIZE,
    7
  )
  assert.ok(movement)
  assert.equal(findDashEndFrame(movement), 3)
})

test("reports no dash when the body barely moves", () => {
  const movement = forwardMovement(offsetsSheet([0, 1, 2, 1, 0]), SIZE, SIZE, 5)
  assert.ok(movement)
  assert.equal(findDashEndFrame(movement), null)
})

test("needs one body marker per frame on 8 rows", () => {
  const sheet = offsetsSheet([0, 5, 9])
  assert.equal(forwardMovement(sheet, SIZE, SIZE / 2, 3), null)
  const blank = new PNG({ width: SIZE * 3, height: SIZE * 8 })
  assert.equal(forwardMovement(blank, SIZE, SIZE, 3), null)
})

test("computes attack timings from the dash, then HitFrame, then the middle", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "attack-hit-frame-"))
  try {
    const xml = (hitFrame: string) => `<AnimData><Anims>
      <Anim><Name>Attack</Name><FrameWidth>${SIZE}</FrameWidth><FrameHeight>${SIZE}</FrameHeight>
        ${hitFrame}
        <Durations><Duration>2</Duration><Duration>4</Duration><Duration>1</Duration><Duration>3</Duration><Duration>2</Duration></Durations>
      </Anim>
      <Anim><Name>Strike</Name><CopyOf>Attack</CopyOf></Anim>
    </Anims></AnimData>`

    fs.writeFileSync(
      path.join(directory, "AnimData.xml"),
      xml("<HitFrame>1</HitFrame>")
    )
    fs.writeFileSync(
      path.join(directory, "Attack-Offsets.png"),
      PNG.sync.write(offsetsSheet([0, -2, 4, 9, 2]))
    )
    assert.deepEqual(computeAttackDelay(directory, "Strike"), {
      d: 7,
      t: 12,
      source: "dash"
    })

    fs.rmSync(path.join(directory, "Attack-Offsets.png"))
    assert.deepEqual(computeAttackDelay(directory, "Attack"), {
      d: 2,
      t: 12,
      source: "hitFrame"
    })

    fs.writeFileSync(path.join(directory, "AnimData.xml"), xml(""))
    assert.deepEqual(computeAttackDelay(directory, "Attack"), {
      d: 6,
      t: 12,
      source: "middle"
    })
    assert.equal(computeAttackDelay(directory, "Shoot"), null)
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})
