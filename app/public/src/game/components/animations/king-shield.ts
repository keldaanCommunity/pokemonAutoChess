import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { SpriteType } from "../../../../../types/enum/Game"
import { PkmByIndex } from "../../../../../types/enum/Pokemon"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { getPokemonSpriteTint } from "../../animation-manager"
import { DEPTH } from "../../depths"
import {
  DEFAULT_POKEMON_ANIMATION_CONFIG,
  PokemonAnimations
} from "../pokemon-animations"
import type PokemonSprite from "../pokemon-sprite"
import {
  addProceduralEffect,
  clamp01,
  findPokemonAt,
  getPokemonAnchors,
  interpolateColor
} from "./helpers"

// Timeline in ms from the cast; PROTECT, the shield and the swap with the
// farthest enemy all apply at the cast. The caster slides away right after it,
// carrying the bubble and leaving a ghost trail.
export const KING_SHIELD_DURATION = 1000
const SPARK_TRAVEL = 130
const SPARK_END = 160
const OUTLINE_GROW = [30, 200]
const BUILD_START = 60
// Delay between the center cell and the rim cells lighting up.
const BUILD_SPREAD = 170
const BUILD_JITTER = 25
const CELL_POP = 80
const CELL_FLASH = 130
const SWEEP = [300, 620]
const DISSOLVE_START = 560
// Extra delay of the bottom cells over the top ones, plus random jitter.
const DISSOLVE_SLOPE = 50
const DISSOLVE_JITTER = 60
const CELL_DISSOLVE = 90
// The outline breaks with the last cells (latest dissolve ends at 760 ms).
const OUTLINE_FADE = [620, 740]
const TRAIL_INTERVAL = 60
const TRAIL_LIFETIME = 260
const TRAIL_LAST_SPAWN = 700
const TRAIL_ALPHA = 0.75
const TRAIL_MAX = 12

// A flat honeycomb wrapped on the bubble's front hemisphere: cells near the
// rim are squeezed radially, as on a sphere seen from the front.
const WRAP_ANGLE = 0.95
const WRAP_EXTENT = WRAP_ANGLE / Math.sin(WRAP_ANGLE)
const HEX_RADIUS = 8
// The bubble spans about three quarters of the height the caster's ability
// animation reaches (Aegislash's stance change rears up to twice its idle
// height) and follows the body to keep it inside.
const MIN_RADIUS_X = 35
const MAX_RADIUS_X = 39
const MIN_RADIUS_Y = 33
const MAX_RADIUS_Y = 48
// Cells past this fraction of the radius draw their edges in front of the
// caster; inner cells stay behind it so the body is never covered.
const RIM_FRONT = [0.6, 0.95]
// The bubble shifts only as far as needed to keep the caster's current frame
// inside it (Honedge's swing lunges out of its cell), easing toward it.
const FOLLOW_MARGIN = 4
// Fraction of the horizontal radius usable around the body, which can sit
// low in the bubble where the outline narrows.
const FOLLOW_WIDTH = 0.65
// Short enough to keep up with a swing's frames, which jump ~20 px each.
const FOLLOW_SMOOTHING = 12
const SPARK_COUNT = 6
const SPARK_LENGTH = 18

const TOP_VIOLET = 0x9a62ff
const MID_BLUE = 0x6f78ff
const BOTTOM_CYAN = 0x4fc4f2
const WHITE = 0xffffff
const OUTLINE_INDIGO = 0x3a2a8c
const OUTLINE_LIGHT = 0xdcd0ff
const SPARK_GLOW = 0xc65cff
const SPARK_CORE = 0xfbefff
// Lighter than the grey ground so the silhouettes stand out.
const TRAIL_VIOLET = 0xb08aff

interface HexCell {
  x: number
  y: number
  rim: number
  fill: number
  edge: number
  corners: { x: number; y: number }[]
  points: Phaser.Math.Vector2[]
  appear: number
  dissolve: number
}

interface Spark {
  angle: number
  offsets: number[]
}

function project(u: number, v: number, radiusX: number, radiusY: number) {
  const distance = Math.hypot(u, v)
  if (distance < 1e-6) return { x: 0, y: 0 }
  const radius =
    Math.sin((Math.min(distance, WRAP_EXTENT) / WRAP_EXTENT) * WRAP_ANGLE) /
    Math.sin(WRAP_ANGLE)
  return {
    x: (u / distance) * radius * radiusX,
    y: (v / distance) * radius * radiusY
  }
}

function gradientColor(height: number) {
  const t = clamp01((height + 1) / 2)
  return t < 0.5
    ? interpolateColor(TOP_VIOLET, MID_BLUE, t * 2)
    : interpolateColor(MID_BLUE, BOTTOM_CYAN, (t - 0.5) * 2)
}

/** Pointy-top hexagons whose centers fall inside the bubble, projected in px. */
function createCells(radiusX: number, radiusY: number): HexCell[] {
  const r = HEX_RADIUS / radiusX
  const stepX = Math.sqrt(3) * r
  const stepY = 1.5 * r
  const rows = Math.ceil(WRAP_EXTENT / stepY)
  const columns = Math.ceil(WRAP_EXTENT / stepX) + 1
  const cells: HexCell[] = []
  for (let row = -rows; row <= rows; row++) {
    for (let column = -columns; column <= columns; column++) {
      const u = (column + (Math.abs(row) % 2) * 0.5) * stepX
      const v = row * stepY
      const distance = Math.hypot(u, v)
      if (distance > WRAP_EXTENT) continue
      const rim = distance / WRAP_EXTENT
      const center = project(u, v, radiusX, radiusY)
      const height = center.y / radiusY
      const fill = gradientColor(height)
      cells.push({
        x: center.x,
        y: center.y,
        rim,
        fill,
        edge: interpolateColor(fill, WHITE, 0.6),
        corners: Array.from({ length: 6 }, (_, k) => {
          const angle = -Math.PI / 2 + (k * Math.PI) / 3
          const corner = project(
            u + Math.cos(angle) * r,
            v + Math.sin(angle) * r,
            radiusX,
            radiusY
          )
          return { x: Math.round(corner.x), y: Math.round(corner.y) }
        }),
        points: Array.from({ length: 6 }, () => new Phaser.Math.Vector2()),
        appear: BUILD_START + rim * BUILD_SPREAD + Math.random() * BUILD_JITTER,
        dissolve:
          DISSOLVE_START +
          clamp01((height + 1) / 2) * DISSOLVE_SLOPE +
          Math.random() * DISSOLVE_JITTER
      })
    }
  }
  return cells
}

function drawCell(
  g: GameObjects.Graphics,
  cell: HexCell,
  centerX: number,
  centerY: number,
  scale: number,
  boost: number,
  fillAlpha: number,
  edgeAlpha: number
) {
  cell.corners.forEach((corner, index) => {
    cell.points[index].set(
      centerX + cell.x + (corner.x - cell.x) * scale,
      centerY + cell.y + (corner.y - cell.y) * scale
    )
  })
  if (fillAlpha > 0) {
    g.fillStyle(
      boost > 0.02
        ? interpolateColor(cell.fill, WHITE, boost * 0.5)
        : cell.fill,
      fillAlpha
    )
    g.fillPoints(cell.points, true)
  }
  if (edgeAlpha > 0) {
    g.lineStyle(4, cell.fill, edgeAlpha * 0.4)
    g.strokePoints(cell.points, true, true)
    g.lineStyle(
      2,
      boost > 0.02 ? interpolateColor(cell.edge, WHITE, boost) : cell.edge,
      Math.min(1, edgeAlpha)
    )
    g.strokePoints(cell.points, true, true)
  }
}

function drawSparks(
  g: GameObjects.Graphics,
  sparks: Spark[],
  x: number,
  y: number,
  elapsed: number
) {
  const alpha = 1 - clamp01((elapsed - 100) / (SPARK_END - 100))
  if (alpha <= 0) return
  const head =
    10 + 28 * Phaser.Math.Easing.Cubic.Out(clamp01(elapsed / SPARK_TRAVEL))
  const tail = Math.max(8, head - SPARK_LENGTH)
  for (const [width, color, opacity] of [
    [4, SPARK_GLOW, 0.9],
    [2, SPARK_CORE, 1]
  ]) {
    g.lineStyle(width, color, alpha * opacity)
    for (const spark of sparks) {
      const dx = Math.cos(spark.angle)
      const dy = Math.sin(spark.angle)
      g.beginPath()
      spark.offsets.forEach((offset, index) => {
        const along =
          tail + ((head - tail) * index) / (spark.offsets.length - 1)
        const px = x + dx * along - dy * offset
        const py = y + dy * along + dx * offset
        if (index === 0) g.moveTo(px, py)
        else g.lineTo(px, py)
      })
      g.strokePath()
    }
  }
}

/** Center and half extents of an image's current trimmed frame, in its container. */
function getFrameBounds(source: GameObjects.Sprite) {
  const { frame } = source
  const signX = source.flipX ? -1 : 1
  const signY = source.flipY ? -1 : 1
  const left = (frame.x - source.displayOriginX) * signX
  const right = (frame.x + frame.width - source.displayOriginX) * signX
  const top = (frame.y - source.displayOriginY) * signY
  const bottom = (frame.y + frame.height - source.displayOriginY) * signY
  return {
    x: source.x + ((left + right) / 2) * source.scaleX,
    y: source.y + ((top + bottom) / 2) * source.scaleY,
    halfWidth: (Math.abs(right - left) / 2) * source.scaleX,
    halfHeight: (Math.abs(bottom - top) / 2) * source.scaleY
  }
}

/** The part of `offset` beyond `slack` on either side. */
function beyondSlack(offset: number, slack: number) {
  const limit = Math.max(0, slack)
  return offset - Phaser.Math.Clamp(offset, -limit, limit)
}

/** World y of the highest point the caster's ability animation reaches. */
function getAbilityAnimationTop(caster: PokemonSprite | undefined) {
  const source = caster?.sprite
  const index = caster?.pokemon?.index
  if (!source?.active || !index) return undefined
  const animation =
    PokemonAnimations[PkmByIndex[index]]?.ability ??
    DEFAULT_POKEMON_ANIMATION_CONFIG.ability
  const prefix = `${getPokemonSpriteTint(index, caster.pokemon.shiny)}/${animation}/${SpriteType.ANIM}/`
  const texture = source.scene.textures.get(source.texture.key)
  let top = Number.POSITIVE_INFINITY
  for (const name of texture.getFrameNames()) {
    if (!name.startsWith(prefix)) continue
    const frame = texture.get(name)
    top = Math.min(top, frame.y - source.originY * frame.realHeight)
  }
  if (!Number.isFinite(top)) return undefined
  return source.getWorldTransformMatrix().transformPoint(0, top).y
}

export const kingShieldAnimation: AbilityAnimation = ({
  scene,
  pokemonsOnBoard,
  positionX,
  positionY,
  flip,
  delay
}) => {
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const [cellX, cellY] = transformEntityCoordinates(positionX, positionY, flip)
  const anchors = getPokemonAnchors(caster, { x: cellX, y: cellY })
  // Layers live in the caster's container so the bubble rides the swap; the
  // world-space fallback draws around the cell.
  const originX = caster ? caster.x : 0
  const originY = caster ? caster.y : 0
  const groundX = anchors.x - originX
  const groundY = anchors.y - originY
  const top = Math.min(
    anchors.top,
    getAbilityAnimationTop(caster) ?? anchors.top
  )
  const radiusY = Phaser.Math.Clamp(
    ((anchors.y - top + 14) / 2) * 0.75,
    MIN_RADIUS_Y,
    MAX_RADIUS_Y
  )
  const radiusX = Phaser.Math.Clamp(radiusY * 0.85, MIN_RADIUS_X, MAX_RADIUS_X)
  const centerX = Math.round(groundX)
  const centerY = Math.round(groundY + 8 - radiusY)
  const bodyY = anchors.center - originY

  const cells = createCells(radiusX, radiusY)
  const sparks: Spark[] = Array.from({ length: SPARK_COUNT }, (_, index) => ({
    angle:
      ((index + 0.25) * Math.PI * 2) / SPARK_COUNT +
      Phaser.Math.FloatBetween(-0.25, 0.25),
    offsets: [
      0,
      Phaser.Math.FloatBetween(3, 5),
      -Phaser.Math.FloatBetween(3, 5),
      0
    ]
  }))

  const ghosts: { sprite: GameObjects.Sprite; born: number }[] = []
  const companions: GameObjects.GameObject[] = []
  let lastGhost = Number.NEGATIVE_INFINITY
  let followX = 0
  let followY = 0
  let lastElapsed = 0

  const spawnGhost = (elapsed: number) => {
    const source = caster?.sprite
    if (
      !caster?.active ||
      !source?.active ||
      source.texture.key === "loading_pokeball"
    )
      return
    const ghost = scene.add
      .sprite(
        caster.x + source.x,
        caster.y + source.y,
        source.texture.key,
        source.frame.name
      )
      .setOrigin(source.originX, source.originY)
      .setScale(source.scaleX, source.scaleY)
      .setFlip(source.flipX, source.flipY)
      .setTintMode(Phaser.TintModes.FILL)
      .setTint(TRAIL_VIOLET)
      .setAlpha(TRAIL_ALPHA)
      .setDepth(DEPTH.ABILITY_BELOW_POKEMON)
    companions.push(ghost)
    ghosts.push({ sprite: ghost, born: elapsed })
    lastGhost = elapsed
  }

  const [back, front] = addProceduralEffect(scene, {
    depths: [DEPTH.ABILITY_BELOW_POKEMON, DEPTH.HIT_FX_ABOVE_POKEMON],
    duration: KING_SHIELD_DURATION,
    delay,
    companions,
    onUpdate: (elapsed) => {
      const source = caster?.sprite
      if (caster && source?.active && source.frame) {
        const body = getFrameBounds(source)
        const blend =
          1 - Math.exp(-Math.max(0, elapsed - lastElapsed) / FOLLOW_SMOOTHING)
        followX +=
          (beyondSlack(
            body.x - centerX,
            radiusX * FOLLOW_WIDTH - body.halfWidth
          ) -
            followX) *
          blend
        followY +=
          (beyondSlack(
            body.y - centerY,
            radiusY - FOLLOW_MARGIN - body.halfHeight
          ) -
            followY) *
          blend
        back.setPosition(followX, followY)
        front.setPosition(followX, followY)
      }
      lastElapsed = elapsed

      if (
        caster?.moveManager.isRunning &&
        elapsed <= TRAIL_LAST_SPAWN &&
        elapsed - lastGhost >= TRAIL_INTERVAL &&
        ghosts.length < TRAIL_MAX
      ) {
        spawnGhost(elapsed)
      }
      for (const ghost of ghosts) {
        const life = clamp01((elapsed - ghost.born) / TRAIL_LIFETIME)
        ghost.sprite
          .setVisible(life < 1)
          .setAlpha(TRAIL_ALPHA * (1 - life) ** 1.5)
      }

      const sweepProgress = (elapsed - SWEEP[0]) / (SWEEP[1] - SWEEP[0])
      const sweepBand = -1.3 + 2.6 * sweepProgress
      const sweepOn = sweepProgress > 0 && sweepProgress < 1

      for (const cell of cells) {
        const age = elapsed - cell.appear
        if (age < 0) continue
        const fade = clamp01((elapsed - cell.dissolve) / CELL_DISSOLVE)
        if (fade >= 1) continue
        const pop = Phaser.Math.Easing.Cubic.Out(clamp01(age / CELL_POP))
        const scale = (0.5 + 0.5 * pop) * (1 - 0.3 * fade)
        const presence = clamp01(age / 50) * (1 - fade)
        const height = cell.y / radiusY
        const sweep = sweepOn
          ? Math.exp(-(((height - sweepBand) / 0.25) ** 2))
          : 0
        const boost = clamp01(
          1 -
            clamp01(age / CELL_FLASH) +
            0.6 * sweep +
            0.6 * Math.sin(fade * Math.PI)
        )
        const rimFront = Phaser.Math.SmoothStep(
          cell.rim,
          RIM_FRONT[0],
          RIM_FRONT[1]
        )
        drawCell(
          back,
          cell,
          centerX,
          centerY,
          scale,
          boost,
          presence * (0.16 + 0.12 * cell.rim + 0.12 * boost),
          presence * (0.55 + 0.3 * cell.rim + 0.3 * boost) * (1 - rimFront)
        )
        if (rimFront > 0) {
          drawCell(
            front,
            cell,
            centerX,
            centerY,
            scale,
            boost,
            presence * rimFront * 0.1,
            presence * rimFront * (0.85 + 0.3 * boost)
          )
        }
      }

      const grow = Phaser.Math.Easing.Cubic.Out(
        clamp01(
          (elapsed - OUTLINE_GROW[0]) / (OUTLINE_GROW[1] - OUTLINE_GROW[0])
        )
      )
      const outline =
        clamp01((elapsed - OUTLINE_GROW[0]) / 60) *
        (1 -
          clamp01(
            (elapsed - OUTLINE_FADE[0]) / (OUTLINE_FADE[1] - OUTLINE_FADE[0])
          ))
      if (outline > 0) {
        const width = 2 * radiusX * (0.55 + 0.45 * grow)
        const height = 2 * radiusY * (0.55 + 0.45 * grow)
        front.lineStyle(4, OUTLINE_INDIGO, outline * 0.55)
        front.strokeEllipse(centerX, centerY, width, height, 48)
        front.lineStyle(2, OUTLINE_LIGHT, outline * 0.9)
        front.strokeEllipse(centerX, centerY, width, height, 48)
      }

      drawSparks(front, sparks, centerX, bodyY, elapsed)
    }
  })

  if (caster) {
    caster.addAt(back, caster.getIndex(caster.sprite))
    caster.addAt(front, caster.getIndex(caster.sprite) + 1)
  }
}
