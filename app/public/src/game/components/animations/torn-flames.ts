import Phaser, { type GameObjects } from "phaser"

/**
 * Torn outlines of a flame, as (along, across) from its base to its tip. Flames
 * morph from one to the next, so all have the same number of points.
 */
const FLAME_OUTLINES: [number, number][][] = [
  [
    [0, 0.3],
    [0.2, 0.5],
    [0.42, 0.36],
    [0.58, 0.5],
    [0.72, 0.2],
    [1, 0.12],
    [0.8, -0.12],
    [0.66, -0.44],
    [0.48, -0.26],
    [0.3, -0.5],
    [0.08, -0.34]
  ],
  [
    [0, 0.34],
    [0.26, 0.46],
    [0.5, 0.48],
    [0.62, 0.2],
    [0.84, 0.26],
    [1, -0.08],
    [0.7, -0.16],
    [0.52, -0.5],
    [0.36, -0.3],
    [0.2, -0.48],
    [0, -0.28]
  ],
  [
    [0, 0.32],
    [0.18, 0.42],
    [0.34, 0.54],
    [0.54, 0.34],
    [0.7, 0.42],
    [0.96, 0.24],
    [0.74, 0.02],
    [0.9, -0.3],
    [0.56, -0.36],
    [0.34, -0.42],
    [0.1, -0.36]
  ],
  [
    [0, 0.3],
    [0.22, 0.36],
    [0.4, 0.5],
    [0.6, 0.3],
    [0.78, 0.06],
    [1, -0.2],
    [0.82, -0.34],
    [0.6, -0.3],
    [0.44, -0.54],
    [0.24, -0.34],
    [0.06, -0.4]
  ]
]

/** Rounds to the 2 px grid of the sprites. */
export const snap = (value: number) => Math.round(value / 2) * 2

/** Fills a polygon in 2 px rows, to match the pixel size of the sprites. */
export function fillPixelPolygon(
  graphics: GameObjects.Graphics,
  points: { x: number; y: number }[],
  color: number
) {
  const rows = points.map((point) => point.y)
  const bottom = Math.max(...rows)
  graphics.fillStyle(color, 1)
  for (let row = snap(Math.min(...rows)); row < bottom; row += 2) {
    const middle = row + 1
    const crossings: number[] = []
    points.forEach((from, index) => {
      const to = points[(index + 1) % points.length]
      if (from.y <= middle === to.y <= middle) return
      const t = (middle - from.y) / (to.y - from.y)
      crossings.push(from.x + (to.x - from.x) * t)
    })
    crossings.sort((a, b) => a - b)
    for (let index = 0; index + 1 < crossings.length; index += 2) {
      const left = snap(crossings[index])
      const width = snap(crossings[index + 1]) - left
      if (width > 0) graphics.fillRect(left, row, width, 2)
    }
  }
}

/** Outline at `shape`, whose fraction morphs toward the next outline. */
export function getFlameOutline(shape: number) {
  const index = Math.floor(shape)
  const from = FLAME_OUTLINES[index % FLAME_OUTLINES.length]
  const to = FLAME_OUTLINES[(index + 1) % FLAME_OUTLINES.length]
  return from.map(([along, across], point) => [
    Phaser.Math.Linear(along, to[point][0], shape - index),
    Phaser.Math.Linear(across, to[point][1], shape - index)
  ])
}
