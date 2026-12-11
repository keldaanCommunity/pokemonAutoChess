import Phaser, { type GameObjects } from "phaser"
import { CELL_WIDTH } from "../../../../../config"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Orientation, OrientationFlip } from "../../../../../types/enum/Game"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addCasterHalo,
  drawSmokeCloud,
  GROUND_EFFECT_HEIGHT_RATIO,
  isBoardCell
} from "./helpers"

/**
 * The beam leaves right after Volcanion's Shoot water burst (~frame 4 of the
 * 36 fps Shoot animation), so the charge-up vortices read as a wind-up.
 */
const SHOOT_SYNC_DELAY = 260
const BEAM_TRAVEL_DURATION = 220
const BEAM_FADE_START = 700
const BEAM_FADE_DURATION = 220
/** The charge vortices keep spinning through the beam, then dissolve softly. */
const VORTEX_FADE_START = 720
const VORTEX_FADE_DURATION = 520
const IMPACT_DURATION = 520
const IMPACT_TIME = SHOOT_SYNC_DELAY + BEAM_TRAVEL_DURATION
const GROUND_RISE_DURATION = 160
const GROUND_FADE_DURATION = 450
/**
 * Ground steam wisps carrying the burn from one cell to the next: they peel
 * off the mist mantle only once it is formed (WISP_START after impact), and
 * each destination cell rises exactly when its wisp lands.
 */
const WISP_START = 130
const WISP_DURATION = 170
const WISP_CELL_GAP = 90
const WISP_EMISSION_RADIUS = 20
const EFFECT_DURATION = 2950
const BEAM_FEATHER = 26
/** Steam spurts ejected from the target at impact (Blue Flare style sparks). */
const SPURT_COUNT = 6
const SPURT_DURATION = 210
const SPURT_INTERVAL = 45
const SPURT_DIRECTIONS = [-1.15, -0.8, -0.45, -0.12, 0.28, 0.65]
const { Clamp } = Phaser.Math

export const STEAM_ERUPTION_DURATION = EFFECT_DURATION

const clamp01 = (value: number) => Clamp(value, 0, 1)

/**
 * Arm cannon positions per orientation, in sprite-local texture pixels
 * relative to the frame center (measured on the Shoot burst frames, where
 * the water leaves both arm nozzles). Applied through the caster's world
 * transform matrix so scale, flip and orientation are all respected.
 */
const ARM_CANNON_OFFSETS: Record<
  Orientation,
  [[number, number], [number, number]]
> = {
  [Orientation.DOWN]: [
    [-10, 4],
    [10, 4]
  ],
  [Orientation.DOWNRIGHT]: [
    [-1, -8],
    [15, -10]
  ],
  [Orientation.RIGHT]: [
    [4, -8],
    [18, -12]
  ],
  [Orientation.UPRIGHT]: [
    [-2, -13],
    [11, -13]
  ],
  [Orientation.UP]: [
    [-8, -15],
    [7, -15]
  ],
  [Orientation.UPLEFT]: [
    [-12, -13],
    [1, -13]
  ],
  [Orientation.LEFT]: [
    [-19, -12],
    [-4, -8]
  ],
  [Orientation.DOWNLEFT]: [
    [-15, -10],
    [1, -9]
  ]
}

const STEAM_COLORS = [0xffffff, 0xeaf7fd, 0xd7edf6]
const IMPACT_STEAM_COLORS = [0xffffff, 0xf0dcd2, 0xd9e7f2]
/** Alternating tint for the ground clouds: gray-blue / gray-red steam. */
const CLOUD_BLUE = 0x7e9dbd
const CLOUD_RED = 0xc9887a

type SteamPuff = {
  delay: number
  angle: number
  speed: number
  lift: number
  size: number
  color: number
  phase: number
}

function makePuffs(count: number, warm: boolean): SteamPuff[] {
  return Array.from({ length: count }, (_, i) => ({
    delay: i * 45,
    angle:
      -Math.PI * (0.2 + 0.6 * ((i + 0.5) / count)) +
      (Math.random() - 0.5) * 0.3,
    speed: 14 + Math.random() * 12,
    lift: 22 + Math.random() * 20,
    size: 11 + Math.random() * 9,
    color:
      warm && i % 3 === 0
        ? IMPACT_STEAM_COLORS[1]
        : STEAM_COLORS[i % STEAM_COLORS.length],
    phase: Math.random() * Math.PI * 2
  }))
}

/**
 * Counter-rotating steam vortices around the arm nozzles: they spin up,
 * keep swirling while the laser fires (slowly feeding into it), then
 * dissolve with a smooth ease instead of cutting out.
 */
function drawVortex(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  elapsed: number,
  side: number
) {
  const appear = clamp01(elapsed / 90)
  const fadeRaw = clamp01(
    (elapsed - VORTEX_FADE_START) / VORTEX_FADE_DURATION
  )
  // Smoothstep fade so the charge points melt away gradually.
  const fade = 1 - fadeRaw * fadeRaw * (3 - 2 * fadeRaw)
  const alpha = appear * fade
  if (alpha <= 0) return

  const pulse = Math.sin(elapsed / 40 + side) * 1.5
  const rotation = elapsed * 0.011 * side
  // The vortices slowly shrink into the beam once it leaves the arms.
  const shrink =
    1 - 0.3 * clamp01((elapsed - SHOOT_SYNC_DELAY) / (BEAM_TRAVEL_DURATION + 420))
  graphics.fillStyle(0xffc98a, alpha * 0.6)
  graphics.fillCircle(x, y, (8 + pulse * 0.5) * shrink)
  graphics.fillStyle(0xffffff, alpha * 0.95)
  graphics.fillCircle(x, y, 3.4 * shrink)

  for (let i = 0; i < 5; i++) {
    const start = rotation + (i / 5) * Math.PI * 2
    const radius = (13 + pulse + i * 2.6) * shrink
    graphics.lineStyle(
      i % 2 === 0 ? 2.8 : 1.8,
      i % 2 === 0 ? 0xbfeeff : 0xffffff,
      alpha * (i % 2 === 0 ? 1 : 0.9)
    )
    graphics.beginPath()
    graphics.arc(x, y, radius, start, start + Math.PI * 1.1)
    graphics.strokePath()
  }
}

/**
 * Boiling-water laser as a crossed fire/water double ribbon: two ribbons
 * (blue water + red fire) sine around each other and converge on the target.
 */
function drawDualBeam(
  graphics: GameObjects.Graphics,
  length: number,
  elapsed: number
) {
  graphics.clear()
  const progress = clamp01(elapsed / BEAM_TRAVEL_DURATION)
  const alpha =
    clamp01(elapsed / 70) *
    (1 - clamp01((elapsed - BEAM_FADE_START) / BEAM_FADE_DURATION))
  if (progress <= 0 || alpha <= 0 || length <= BEAM_FEATHER) return

  const end = length * progress
  const yAt = (x: number, phase: number) => {
    const grow = clamp01((x - BEAM_FEATHER) / 34)
    const taper =
      1 - 0.5 * clamp01((x - BEAM_FEATHER) / Math.max(1, end - BEAM_FEATHER))
    return (
      6.5 *
      Math.sin(x / 26 - elapsed / 30 + phase) *
      grow *
      taper
    )
  }

  // Filled ribbon on three layers (deep tint -> mid -> white core), like the
  // Blue Flare beam: the polygon gives the jet body and density instead of
  // stacked strokes.
  const strand = (phase: number, layers: { half: number; color: number; opacity: number }[]) => {
    const steps = 24
    for (const layer of layers) {
      const points: Phaser.Math.Vector2[] = []
      // Forward along the top edge...
      for (let i = 0; i <= steps; i++) {
        const x = BEAM_FEATHER + ((end - BEAM_FEATHER) * i) / steps
        const grow = clamp01((x - BEAM_FEATHER) / 34)
        const taper =
          1 - 0.5 * clamp01((x - BEAM_FEATHER) / Math.max(1, end - BEAM_FEATHER))
        // The head melts into the tip instead of ending on a blunt edge.
        const headFade = clamp01((end - x) / 14)
        const half =
          layer.half * grow * taper * (0.3 + 0.7 * headFade)
        points.push(new Phaser.Math.Vector2(x, yAt(x, phase) - half))
      }
      // ...then back along the bottom edge.
      for (let i = steps; i >= 0; i--) {
        const x = BEAM_FEATHER + ((end - BEAM_FEATHER) * i) / steps
        const grow = clamp01((x - BEAM_FEATHER) / 34)
        const taper =
          1 - 0.5 * clamp01((x - BEAM_FEATHER) / Math.max(1, end - BEAM_FEATHER))
        const headFade = clamp01((end - x) / 14)
        const half =
          layer.half * grow * taper * (0.3 + 0.7 * headFade)
        points.push(new Phaser.Math.Vector2(x, yAt(x, phase) + half))
      }
      graphics.fillStyle(layer.color, alpha * layer.opacity)
      graphics.fillPoints(points, true)
    }
  }

  const waterLayers = [
    { half: 6.5, color: 0x6fc3ff, opacity: 0.32 },
    { half: 3.2, color: 0xbfe9ff, opacity: 0.6 },
    { half: 1.3, color: 0xffffff, opacity: 0.95 }
  ]
  const fireLayers = [
    { half: 6.5, color: 0xff7a52, opacity: 0.32 },
    { half: 3.2, color: 0xffc4a0, opacity: 0.6 },
    { half: 1.3, color: 0xfff2e6, opacity: 0.95 }
  ]
  // Water ribbon and fire ribbon, half a period out of phase so they cross.
  strand(0, waterLayers)
  strand(Math.PI, fireLayers)

  for (let i = 0; i < 10; i++) {
    const fraction = (i / 10 + elapsed / 900) % 1
    const fx = BEAM_FEATHER + (end - BEAM_FEATHER) * fraction
    if (fx > end) continue
    const fy = yAt(fx, i % 2 === 0 ? 0 : Math.PI) + ((i % 3) - 1) * 1.5
    graphics.fillStyle(
      i % 2 === 0 ? 0xd9f2ff : 0xffdcc4,
      alpha * (0.3 + (i % 3) * 0.14)
    )
    graphics.fillCircle(fx, fy, 1.8 + (i % 3) * 0.7)
  }

  graphics.fillStyle(0x9fd9ff, alpha * 0.55)
  graphics.fillCircle(end, yAt(end, 0), 8)
  graphics.fillStyle(0xffb08a, alpha * 0.55)
  graphics.fillCircle(end, yAt(end, Math.PI), 8)
  graphics.fillStyle(0xffffff, alpha * 0.95)
  graphics.fillCircle(end, 0, 4)
}

/**
 * Boiling mist mantle at the contact point: a soft fog shell that swallows
 * the target and slowly rises, no sun-like flash.
 */
function drawImpact(
  graphics: GameObjects.Graphics,
  puffs: SteamPuff[],
  elapsed: number
) {
  graphics.clear()
  const local = elapsed - IMPACT_TIME
  if (local < 0 || local > IMPACT_DURATION) return

  const appear = clamp01(local / 40)
  const fade = 1 - clamp01((local - 90) / (IMPACT_DURATION - 90))
  const alpha = appear * fade

  // Small white boil at the contact point.
  graphics.fillStyle(0xffffff, alpha * 0.55)
  graphics.fillCircle(0, 0, 7 + clamp01(local / 160) * 4)

  // Mist mantle: a slowly rotating ring of fog puffs spreading around the
  // target, drifting upward and slowly dispersing outwards.
  const spread = Phaser.Math.Easing.Cubic.Out(clamp01(local / 300))
  const ringRadius = 8 + spread * 32
  const drift = clamp01(local / IMPACT_DURATION) * 8
  const mantleAlpha = alpha * (0.5 + spread * 0.35)
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 + 0.3 + local * 0.0012
    const px = Math.cos(angle) * (ringRadius + drift)
    const py =
      Math.sin(angle) * (ringRadius + drift) * GROUND_EFFECT_HEIGHT_RATIO -
      6 * spread
    const radius = (10 + (i % 3) * 3) * (0.5 + spread * 0.85)
    drawSmokeCloud(
      graphics,
      px,
      py,
      radius,
      radius * 0.78,
      i % 2 === 0 ? 0xffffff : 0xdde6ee,
      mantleAlpha * 0.85,
      i * 1.7 + local * 0.002
    )
  }

  for (const puff of puffs) {
    const age = local - puff.delay
    if (age < 0 || age > IMPACT_DURATION) continue
    const p = clamp01(age / (IMPACT_DURATION - puff.delay))
    const distance = 6 + puff.speed * (age / 100)
    const px = Math.cos(puff.angle) * distance
    const py = Math.sin(puff.angle) * distance - puff.lift * p * p
    const radius = puff.size * (0.6 + p * 0.8)
    drawSmokeCloud(
      graphics,
      px,
      py,
      radius,
      radius * 0.85,
      puff.color,
      alpha * (1 - p) * 0.85,
      puff.phase + age * 0.002
    )
  }

  // Steam spurts ejected from the contact point, staggered in time and shot
  // along fixed directions (like Blue Flare's sparks): a bright head with a
  // short streak trail conveys pressurized jets, not floating puffs. Each
  // spurt is doubled with a red-ringed twin, and the dispersion is jittered
  // deterministically per spurt so the fan looks wilder but stays stable
  // from frame to frame.
  for (let i = 0; i < SPURT_COUNT; i++) {
    const sparkAge = local - 30 - i * SPURT_INTERVAL
    if (sparkAge < 0 || sparkAge > SPURT_DURATION) continue
    const sparkP = clamp01(sparkAge / SPURT_DURATION)
    const sparkAlpha =
      clamp01(sparkAge / 14) * clamp01((SPURT_DURATION - sparkAge) / 70)
    for (let twin = 0; twin < 2; twin++) {
      // Deterministic wobble so the fan scatters without flickering.
      const jitter = (((i * 13 + twin * 7) % 5) - 2) * 0.09
      const angle =
        -Math.PI / 2 +
        SPURT_DIRECTIONS[i] +
        jitter +
        (twin === 0 ? -0.08 : 0.14)
      const travel =
        Phaser.Math.Easing.Quadratic.Out(sparkP) *
        (24 + ((i * 7 + twin * 5) % 4) * 7 + ((i + twin * 3) % 3) * 4)
      const px = Math.cos(angle) * travel
      const py = Math.sin(angle) * travel - sparkP * 4
      // Short streak trail behind the head.
      const trailColor =
        twin === 1
          ? 0xf0c4b4
          : i % 3 === 0
            ? 0xf0dcd2
            : 0xeaf6fc
      graphics.lineStyle(1.8, trailColor, sparkAlpha * 0.8)
      graphics.lineBetween(
        px - Math.cos(angle) * 10,
        py - Math.sin(angle) * 10,
        px,
        py
      )
      // Bright condensed head, ringed so it stays readable against the white
      // mist mantle it is shot out of: cool ring for the steam twin, red
      // ring for its fire-tinted echo.
      const headRadius = 3 + (i % 3) * 0.6
      graphics.fillStyle(
        twin === 1 ? 0xf6d9cc : i % 3 === 0 ? 0xf6e4da : 0xffffff,
        sparkAlpha * 0.95
      )
      graphics.fillCircle(px, py, headRadius)
      graphics.lineStyle(1, twin === 1 ? 0xd9584a : 0x8fb6cc, sparkAlpha * 0.7)
      graphics.strokeCircle(px, py, headRadius)
    }
  }
}

type CloudCell = {
  x: number
  y: number
  color: number
  spawnDelay: number
  fadeStart: number
  phase: number
  /** Cell the steam wisp travels from (undefined for the impact cell). */
  fromX?: number
  fromY?: number
  /** Cell is covered by a pokemon: steam re-burns above it instead of below. */
  occupied: boolean
}

/**
 * Mini boiling mist mantle re-burning above a pokemon standing on a scalded
 * cell: same rotating fog-ring style as the main impact mantle, but sized
 * to the pokemon's body and timed with the cell's own spawn/fade.
 */
function drawReburnMantle(
  graphics: GameObjects.Graphics,
  cell: CloudCell,
  elapsed: number
) {
  const age = elapsed - IMPACT_TIME - cell.spawnDelay
  if (age < 0) return
  const appear = clamp01(age / 60)
  const fade = 1 - clamp01((age - cell.fadeStart) / GROUND_FADE_DURATION)
  if (fade <= 0) return
  const alpha = appear * fade

  // Swell then drift upward, exactly like the impact mantle does.
  const spread = Phaser.Math.Easing.Cubic.Out(clamp01(age / 300))
  const ringRadius = 5 + spread * 12
  const drift = clamp01(age / 900) * 6
  const mantleAlpha = alpha * (0.45 + spread * 0.3)
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 + cell.phase + elapsed * 0.0012
    const px = cell.x + Math.cos(angle) * (ringRadius + drift) * 0.9
    const py =
      cell.y - 8 +
      Math.sin(angle) * (ringRadius + drift) * GROUND_EFFECT_HEIGHT_RATIO -
      4 * spread
    const radius = (6 + (i % 3) * 2) * (0.5 + spread * 0.8)
    drawSmokeCloud(
      graphics,
      px,
      py,
      radius,
      radius * 0.78,
      i % 2 === 0 ? 0xffffff : cell.color,
      mantleAlpha * 0.75,
      i * 1.7 + elapsed * 0.002
    )
  }
}

/**
 * Ground steam across the scalded 3x3 footprint: each cell spawns with a
 * staggered delay (propagation towards the neighbours), is tinted gray-blue
 * or gray-red, and fades out individually.
 */
function drawGroundSteam(
  graphics: GameObjects.Graphics,
  cells: CloudCell[],
  elapsed: number
) {
  graphics.clear()
  // Wisps of steam travel from cell to cell before each cloud forms,
  // conveying the burn to the neighbours (like Fusion Bolt's transmission).
  for (const cell of cells) {
    if (cell.fromX === undefined || cell.fromY === undefined) continue
    const travelStart = IMPACT_TIME + cell.spawnDelay - WISP_DURATION
    const progress = clamp01((elapsed - travelStart) / WISP_DURATION)
    if (progress <= 0 || progress >= 1) continue
    const eased = progress * progress * (3 - 2 * progress)
    const wispAlpha = clamp01(progress * 6) * (1 - progress * 0.75) * 0.85
    // Fat rolling smoke puffs, like a drifting steam cloud. The head puff
    // swells as it lands so it visibly merges into the new cell cloud.
    for (let i = 0; i < 4; i++) {
      const step = eased - i * 0.15
      if (step <= 0) continue
      const wx = cell.fromX + (cell.x - cell.fromX) * step
      const wy =
        cell.fromY + (cell.y - cell.fromY) * step -
        Math.sin(step * Math.PI) * 8
      const radius = 8 + eased * 5 - i * 1.6
      drawSmokeCloud(
        graphics,
        wx,
        wy,
        radius,
        radius * 0.78,
        i % 2 === 0 ? 0xffffff : cell.color,
        wispAlpha * (0.9 - i * 0.16),
        cell.phase + i * 1.3 + elapsed * 0.002
      )
    }
  }
  for (const cell of cells) {
    const age = elapsed - IMPACT_TIME - cell.spawnDelay
    if (age < 0) continue
    const rise = clamp01(age / GROUND_RISE_DURATION)
    const fade =
      1 - clamp01((age - cell.fadeStart) / GROUND_FADE_DURATION)
    if (fade <= 0) continue
    // Occupied cells re-burn above the pokemon with a mini boiling mantle,
    // same fog-ring style as the main impact mantle, sized to the body.
    if (cell.occupied) drawReburnMantle(graphics, cell, elapsed)
    const radiusX = CELL_WIDTH * 0.4 * (0.6 + 0.4 * rise)
    const radiusY = radiusX * GROUND_EFFECT_HEIGHT_RATIO
    const alpha = fade * rise
    const wobble = Math.sin(cell.phase + elapsed * 0.0012) * 0.06
    graphics.fillStyle(cell.color, alpha * 0.22)
    graphics.fillEllipse(cell.x, cell.y, radiusX * 2, radiusY * 2)
    graphics.fillStyle(0xffffff, alpha * 0.1)
    graphics.fillEllipse(
      cell.x + radiusX * wobble,
      cell.y - radiusY * 0.25,
      radiusX * 1.3,
      radiusY * 1.3
    )
    graphics.fillStyle(cell.color, alpha * 0.16)
    graphics.fillEllipse(
      cell.x - radiusX * 0.45 * wobble,
      cell.y + radiusY * 0.2,
      radiusX * 0.9,
      radiusY * 0.9
    )
  }
}

export const steamEruptionAnimation: AbilityAnimation = (args) => {
  const {
    scene,
    positionX,
    positionY,
    targetX,
    targetY,
    flip,
    orientation,
    pokemonsOnBoard
  } = args
  if (!isBoardCell(positionX, positionY) || !isBoardCell(targetX, targetY)) {
    return
  }

  const [casterX, casterY] = transformEntityCoordinates(
    positionX,
    positionY,
    flip
  )
  const [targetWorldX, targetWorldY] = transformEntityCoordinates(
    targetX,
    targetY,
    flip
  )
  // Steam halo under the caster while the arm vortices wind up, like the
  // charge halos of Blue Flare and Fusion Bolt.
  addCasterHalo(args, casterX, casterY, SHOOT_SYNC_DELAY + 80, {
    fill: 0x9fb4c0,
    outline: 0xffffff,
    highlight: 0xd7edf6
  })
  // Anchor the vortices on Volcanion's arm cannons: orientation-aware texture
  // offsets pushed through the caster sprite's world matrix (same mechanic as
  // Fusion Bolt), so the charge points sit on the arms whatever way he faces.
  const visualOrientation = flip ? OrientationFlip[orientation] : orientation
  const armOffsets = ARM_CANNON_OFFSETS[visualOrientation]
  const casterSprite = pokemonsOnBoard.find(
    (pokemon) =>
      pokemon.positionX === positionX && pokemon.positionY === positionY
  )
  const casterImage = casterSprite?.sprite
  const hasCasterImage =
    casterImage?.active && casterImage.texture.key !== "loading_pokeball"
  const armPoints = hasCasterImage
    ? armOffsets.map(([ox, oy]) =>
        casterImage.getWorldTransformMatrix().transformPoint(ox, oy)
      )
    : armOffsets.map(([ox, oy]) => ({
        x: casterX + ox,
        y: casterY - 12 + oy
      }))
  const emitterX = (armPoints[0].x + armPoints[1].x) / 2
  const emitterY = (armPoints[0].y + armPoints[1].y) / 2
  const aimX = targetWorldX
  const aimY = targetWorldY - 20
  const dx = aimX - emitterX
  const dy = aimY - emitterY
  const length = Math.hypot(dx, dy)
  if (length < 1) return
  const angle = Math.atan2(dy, dx)

  // Build the 3x3 footprint by ring, then schedule the steam propagation:
  // the impact cell forms first, wisps carry the burn to the ring-1 cells,
  // and ring-2 cells only form once a wisp arrives from their closest
  // ring-1 neighbour. Cells covered by a pokemon get their steam re-burnt
  // above the pokemon instead of under it.
  const occupiedCells = new Set(
    pokemonsOnBoard
      .filter(
        (pokemon) =>
          pokemon.active &&
          pokemon.positionX >= 0 &&
          pokemon.positionY >= 0
      )
      .map((pokemon) => `${pokemon.positionX},${pokemon.positionY}`)
  )
  const ringCells: CloudCell[][] = [[], [], []]
  for (let y = targetY - 1; y <= targetY + 1; y++) {
    for (let x = targetX - 1; x <= targetX + 1; x++) {
      if (!isBoardCell(x, y)) continue
      const [px, py] = transformEntityCoordinates(x, y, flip)
      const ring = Math.max(Math.abs(x - targetX), Math.abs(y - targetY))
      ringCells[ring].push({
        // Occupied cells re-burn above the pokemon, so lift the cloud a bit
        // to cover its body instead of hiding under it.
        x: px,
        y: py - (occupiedCells.has(`${x},${y}`) ? 10 : 0),
        // Checkerboard tint: gray-blue / gray-red steam clouds.
        color: (x + y) % 2 === 0 ? CLOUD_BLUE : CLOUD_RED,
        spawnDelay: 0,
        // Each cell fades out at its own moment.
        fadeStart: 850 + ring * 140 + Math.random() * 160,
        phase: Math.random() * Math.PI * 2,
        occupied: occupiedCells.has(`${x},${y}`)
      })
    }
  }
  const footprint: CloudCell[] = []
  // Wisps leave the mist mantle's edge once it is visibly formed, and each
  // cell rises exactly when its wisp lands (spawnDelay = wisp arrival).
  for (const cell of ringCells[1]) {
    cell.spawnDelay = WISP_START + WISP_DURATION + Math.random() * 70
    const dirX = cell.x - aimX
    const dirY = cell.y - aimY
    const dirLen = Math.hypot(dirX, dirY) || 1
    cell.fromX = aimX + (dirX / dirLen) * WISP_EMISSION_RADIUS
    cell.fromY = aimY + (dirY / dirLen) * WISP_EMISSION_RADIUS
    footprint.push(cell)
  }
  for (const cell of ringCells[2]) {
    let source: CloudCell | undefined
    let bestDistance = Infinity
    for (const candidate of ringCells[1]) {
      const distance = Math.hypot(candidate.x - cell.x, candidate.y - cell.y)
      if (distance < bestDistance) {
        bestDistance = distance
        source = candidate
      }
    }
    // The relay wisp only departs once the source cell cloud has risen.
    cell.spawnDelay =
      (source?.spawnDelay ?? 0) +
      WISP_CELL_GAP +
      WISP_DURATION +
      Math.random() * 60
    cell.fromX = source?.x ?? aimX
    cell.fromY = source?.y ?? aimY
    footprint.push(cell)
  }
  footprint.push(...ringCells[0])
  // Occupied cells burn above the pokemon, empty ones stay on the ground.
  const groundCells = footprint.filter((cell) => !cell.occupied)
  const aboveCells = footprint.filter((cell) => cell.occupied)

  const ground = scene.add.graphics().setDepth(DEPTH.ABILITY_GROUND_LEVEL)
  const groundAbove = scene.add
    .graphics()
    .setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  const beam = scene.add
    .graphics({ x: emitterX, y: emitterY })
    .setRotation(angle)
    .setDepth(DEPTH.PROJECTILE)
  const vortex = scene.add.graphics().setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  const impact = scene.add
    .graphics({ x: aimX, y: aimY })
    .setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  const puffs = makePuffs(9, true)
  scene.abilitiesVfxGroup?.add(beam)

  const draw = (elapsed: number) => {
    if (!beam.active) return
    // Redraw from scratch each frame, otherwise faded vortex strokes would
    // accumulate in the graphics buffer and linger on screen.
    vortex.clear()
    drawVortex(vortex, armPoints[0].x, armPoints[0].y, elapsed, 1)
    drawVortex(vortex, armPoints[1].x, armPoints[1].y, elapsed, -1)
    drawDualBeam(beam, length, elapsed - SHOOT_SYNC_DELAY)
    drawImpact(impact, puffs, elapsed)
    drawGroundSteam(ground, groundCells, elapsed)
    drawGroundSteam(groundAbove, aboveCells, elapsed)
  }

  const tween = scene.tweens.addCounter({
    from: 0,
    to: EFFECT_DURATION,
    delay: Math.max(0, args.delay ?? 0),
    duration: EFFECT_DURATION,
    onUpdate: (counter) => draw(counter.getValue() ?? 0),
    onComplete: () => beam.destroy()
  })
  beam.once(Phaser.GameObjects.Events.DESTROY, () => {
    tween.stop()
    ground.destroy()
    groundAbove.destroy()
    vortex.destroy()
    impact.destroy()
  })
  draw(0)
}