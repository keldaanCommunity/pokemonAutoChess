import Phaser, { type GameObjects } from "phaser"
import {
  getAbilityAnimTimeScale,
  getAttackSpeed
} from "../../../../../config/game/ability-animation-speed"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { Pkm, PkmIndex } from "../../../../../types/enum/Pokemon"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import type PokemonSprite from "../pokemon-sprite"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  findPokemonAt,
  getPokemonAnchors,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms from the cast for a stinger fired at CHARGE_END; the real
// launch follows the caster's tail strike and shifts every later phase.
// Damage is applied at the cast.
const DURATION = 650
const CHARGE_END = 150
const CHARGE_SPARKS = [110, 230]
const CONTACT = 280
const BACKSPRAY_LIFETIME = 220
const TINT_PEAK = CONTACT + 60
const TINT_END = 520
const ORB_POINT = 300
const ORB_GROW = [330, 420]
const ORB_COLLAPSE = [420, 480]
const STAR = [420, 540]
const BOLTS = [400, 490]
const BOLT_LIFETIME = 100
// Knock-out: the orb bursts into motes that fly back into the caster's stinger.
const KO_DURATION = 900
const KO_BURST = 450
const KO_POP = 100
const KO_MOTES = 7
const KO_STAGGER = 20
const KO_TRAVEL = 260
const KO_FLASH = [KO_BURST + KO_TRAVEL, 840, 900]
const KO_FLASH_ALPHA = 0.45

const WHITE = 0xffffff
const LILAC = 0xe0b0ff
const VIOLET = 0xa040e0
const MAGENTA = 0xe040c8
const DEEP = 0x3a0a50
const SILHOUETTE = 0x1a0624

const TINT_ALPHA = 0.8
const RIM_ALPHA = 0.9
const RIM_GROW = 1.12
const NEEDLE_LENGTH = 31
const NEEDLE_WIDTH = 3.5
const ORB_RADIUS = 20
const STAR_REACH = 31
const BOLT_REACH = 28
const MOTE_SIZE = 4

const TICK = 1000 / 36

/**
 * Ability sprite animation of each user (Shoot, RearUp): natural duration and
 * start of the frame where the tail strikes forward, in ms.
 */
const TAIL_STRIKE: Record<string, { duration: number; release: number }> = {
  [PkmIndex[Pkm.POIPOLE]]: { duration: 26 * TICK, release: 16 * TICK },
  [PkmIndex[Pkm.NAGANADEL]]: { duration: 30 * TICK, release: 17 * TICK }
}
const STRIKE_FRAME = 8
const LAUNCH_RANGE = [CHARGE_END, 300]

type TailTips = readonly (readonly [number, number])[]

/**
 * Tail tip of the Poipole line in each sprite direction (the `Anim/<d>/` of the
 * frame name), in source pixels: held back while charging (frame 2), then
 * thrust forward (frame 8). Facing up, the tail is hidden behind the body.
 */
const TAIL_TIPS: Record<string, { held: TailTips; strike: TailTips }> = {
  [PkmIndex[Pkm.POIPOLE]]: {
    held: [
      [26, 23],
      [12, 22],
      [12, 23],
      [12, 21],
      [15, 25],
      [27, 21],
      [27, 23],
      [27, 22]
    ],
    strike: [
      [26, 24],
      [15, 22],
      [15, 22],
      [15, 22],
      [13, 23],
      [24, 21],
      [24, 22],
      [24, 21]
    ]
  },
  [PkmIndex[Pkm.NAGANADEL]]: {
    held: [
      [23, 40],
      [8, 38],
      [9, 42],
      [11, 44],
      [23, 46],
      [36, 44],
      [38, 42],
      [39, 38]
    ],
    strike: [
      [23, 40],
      [40, 44],
      [42, 34],
      [17, 35],
      [23, 37],
      [22, 36],
      [5, 34],
      [7, 44]
    ]
  }
}

/** When the stinger leaves: on the caster's tail strike, sped up like its sprite. */
function getLaunchTime(pokemon: PokemonSprite | undefined) {
  const strike = pokemon && TAIL_STRIKE[pokemon.pokemon.index]
  if (!strike) return CHARGE_END
  const attackSpeed = getAttackSpeed(
    pokemon.pokemon.speed ?? 0,
    "status" in pokemon.pokemon && pokemon.pokemon.status.paralysis
  )
  const timeScale = getAbilityAnimTimeScale(
    strike.duration,
    attackSpeed,
    Ability.FELL_STINGER
  )
  return Phaser.Math.Clamp(
    strike.release / timeScale,
    LAUNCH_RANGE[0],
    LAUNCH_RANGE[1]
  )
}

/**
 * World position of the caster's tail tip, if its sprite is a known one: held
 * back until the strike frame (or the launch), thrust forward from then on.
 */
function getTailTip(pokemon: PokemonSprite | undefined, launched: boolean) {
  const sprite = pokemon?.sprite
  if (!sprite?.active) return undefined
  const match = /\/Anim\/(\d)\/(\d+)/.exec(String(sprite.frame.name))
  if (!match) return undefined
  const tips = TAIL_TIPS[sprite.texture.key]
  const striking =
    launched ||
    (/\/(Shoot|RearUp)\//.test(String(sprite.frame.name)) &&
      Number(match[2]) >= STRIKE_FRAME)
  const tip = tips?.[striking ? "strike" : "held"][Number(match[1])]
  if (!tip) return undefined
  return sprite
    .getWorldTransformMatrix()
    .transformPoint(
      tip[0] + 0.5 - sprite.displayOriginX,
      tip[1] + 0.5 - sprite.displayOriginY
    )
}

const random = Phaser.Math.FloatBetween

/**
 * Stinger size from the caster's base ATK: x1 at 10 ATK (fresh Poipole), x1.2
 * at 20 (fresh Naganadel), x1.8 at 50, capped at x2.4 from 80 ATK so late-game
 * stacks still show.
 */
function getAtkScale(atk: unknown) {
  return typeof atk === "number" && Number.isFinite(atk)
    ? Phaser.Math.Clamp(0.8 + atk / 50, 1, 2.4)
    : 1
}

/** Half of the ATK growth, for layers that would hide a unit at full scale. */
function getHalfScale(scale: number) {
  return 1 + (scale - 1) * 0.5
}

function point(x: number, y: number) {
  return new Phaser.Math.Vector2(x, y)
}

/** Tapered stinger with its tip at (x, y), pointing along (dx, dy). */
function drawNeedle(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  dx: number,
  dy: number,
  length: number,
  width: number,
  alpha: number
) {
  const nx = -dy
  const ny = dx
  const shape = (grow: number) => [
    point(x + dx * grow * 1.5, y + dy * grow * 1.5),
    point(
      x - dx * length * 0.3 + nx * (width + grow),
      y - dy * length * 0.3 + ny * (width + grow)
    ),
    point(x - dx * (length + grow), y - dy * (length + grow)),
    point(
      x - dx * length * 0.3 - nx * (width + grow),
      y - dy * length * 0.3 - ny * (width + grow)
    )
  ]
  graphics.fillStyle(VIOLET, alpha)
  graphics.fillPoints(shape(1.5), true)
  graphics.fillStyle(WHITE, alpha)
  graphics.fillPoints(shape(0), true)
}

/** Thin four-sided ray from (x, y) along `angle`. */
function drawRay(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  length: number,
  width: number,
  color: number,
  alpha: number
) {
  const dx = Math.cos(angle)
  const dy = Math.sin(angle)
  graphics.fillStyle(color, alpha)
  graphics.fillPoints(
    [
      point(x, y),
      point(
        x + dx * length * 0.3 - dy * width,
        y + dy * length * 0.3 + dx * width
      ),
      point(x + dx * length, y + dy * length),
      point(
        x + dx * length * 0.3 + dy * width,
        y + dy * length * 0.3 - dx * width
      )
    ],
    true
  )
}

export const fellStingerAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  targetX,
  targetY,
  pokemonsOnBoard,
  flip,
  delay = 0,
  data
}) => {
  const scale = getAtkScale(data?.atk)
  const halfScale = getHalfScale(scale)
  const ko = data?.ko === true
  const casterCell = transformEntityCoordinates(positionX, positionY, flip)
  const casterSprite = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const shift = getLaunchTime(casterSprite) - CHARGE_END
  const hasTarget = isBoardCell(targetX, targetY)
  const targetCell = hasTarget
    ? transformEntityCoordinates(targetX, targetY, flip)
    : undefined
  const targetSprite = hasTarget
    ? findPokemonAt(pokemonsOnBoard, targetX, targetY)
    : undefined
  const overlay = hasTarget
    ? addPokemonTintOverlay(scene, targetSprite, SILHOUETTE)
    : undefined
  // Magenta rim behind the silhouette, like the move's magenta backdrop.
  const rim = hasTarget
    ? addPokemonTintOverlay(scene, targetSprite, MAGENTA, true)
    : undefined
  const casterFlash =
    hasTarget && ko
      ? addPokemonTintOverlay(scene, casterSprite, VIOLET)
      : undefined

  const chargeSparks = Array.from({ length: 4 }, (_, index) => ({
    angle: (index / 4) * Math.PI * 2 + Math.PI / 4 + random(-0.25, 0.25),
    length: random(16, 22)
  }))
  const backspray = Array.from({ length: 8 }, () => ({
    angle: random(-0.75, 0.75),
    reach: random(22, 38),
    length: random(8, 13),
    color: [WHITE, LILAC, MAGENTA][Math.floor(random(0, 3))]
  }))
  const starRotation = random(0, Math.PI / 3)
  const motes = Array.from({ length: KO_MOTES }, (_, index) => ({
    start: KO_BURST + index * KO_STAGGER,
    bend: random(25, 45) * (index % 2 === 0 ? 1 : -1),
    size: MOTE_SIZE * random(0.85, 1.2) * halfScale
  }))
  const bolts = BOLTS.map(() => ({
    // Many small irregular joints: a thin crackle, not a zigzag ribbon.
    joints: Array.from({ length: 7 }, (_, index) => ({
      along: (index + 1) / 8 + random(-0.04, 0.04),
      offset: (index % 2 === 0 ? 1 : -1) * random(2, 5)
    })),
    tilt: random(-0.3, 0.3),
    forks: [Math.floor(random(1, 4)), Math.floor(random(4, 7))].map(
      (joint, index) => ({
        joint,
        angle: random(0.7, 1.2) * (index === 0 ? -1 : 1),
        length: random(6, 10)
      })
    )
  }))

  const [front, back] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON, DEPTH.HIT_FX_BELOW_POKEMON],
    duration: (ko ? KO_DURATION : DURATION) + shift,
    delay,
    companions: [overlay, rim, casterFlash],
    onUpdate: (elapsed) => {
      const caster = getPokemonAnchors(casterSprite, {
        x: casterCell[0],
        y: casterCell[1]
      })
      const target = targetCell
        ? getPokemonAnchors(targetSprite, {
            x: targetCell[0],
            y: targetCell[1]
          })
        : undefined
      // Fire from the tail tip (or the upper body for other sprites) into
      // the target's body.
      const aimX = target ? target.x : caster.x + (flip ? -1 : 1)
      const aimY = target ? target.center : caster.center
      // Phases after the launch run on the shifted clock `t`.
      const t = elapsed - shift
      const tail = getTailTip(casterSprite, t >= CHARGE_END)
      const bodyY = Phaser.Math.Linear(caster.top, caster.center, 0.45)
      const rawX = aimX - (tail?.x ?? caster.x)
      const rawY = aimY - (tail?.y ?? bodyY)
      const distance = Math.hypot(rawX, rawY) || 1
      const dx = rawX / distance
      const dy = rawY / distance
      const startX = tail?.x ?? caster.x + dx * 10
      const startY = tail?.y ?? bodyY + dy * 10
      drawCharge(elapsed, t, startX, startY)
      if (!target) return
      drawNeedleTravel(t, startX, startY, aimX, aimY, dx, dy, caster)
      drawContact(t, aimX, aimY, dx, dy)
      if (ko) drawKnockOut(t, aimX, aimY, caster.x, caster.center)
    }
  })

  /** Violet glint on the caster's stinger until launch, then four short sparks. */
  const drawCharge = (elapsed: number, t: number, x: number, y: number) => {
    if (t < CHARGE_END + 60) {
      const grow = clamp01(elapsed / 90)
      const fade = clamp01((t - CHARGE_END) / 60)
      const alpha = 1 - fade
      const pulse = 1 + Math.sin(elapsed * 0.06) * 0.12
      const size = grow * halfScale
      front.fillStyle(VIOLET, 0.45 * alpha)
      front.fillCircle(x, y, 10 * size * pulse)
      front.fillStyle(LILAC, 0.8 * alpha)
      front.fillCircle(x, y, 6 * size * pulse)
      front.fillStyle(WHITE, alpha)
      front.fillCircle(x, y, 3 * size)
    }
    const p = (t - CHARGE_SPARKS[0]) / (CHARGE_SPARKS[1] - CHARGE_SPARKS[0])
    if (p < 0 || p >= 1) return
    const spread = Phaser.Math.Easing.Quadratic.Out(p)
    for (const spark of chargeSparks) {
      drawRay(
        front,
        x + Math.cos(spark.angle) * (4 + 8 * spread) * halfScale,
        y + Math.sin(spark.angle) * (4 + 8 * spread) * halfScale,
        spark.angle,
        spark.length * halfScale * (1 - p * 0.5),
        2,
        p < 0.5 ? WHITE : LILAC,
        1 - p * p
      )
    }
  }

  /** The stinger shoots straight into the target's body. */
  const drawNeedleTravel = (
    elapsed: number,
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    dx: number,
    dy: number,
    caster: { x: number; y: number; top: number }
  ) => {
    if (elapsed < CHARGE_END || elapsed >= CONTACT) return
    // Constant speed: a shot fired from behind the body clears it early.
    const p = (elapsed - CHARGE_END) / (CONTACT - CHARGE_END)
    const x = Phaser.Math.Linear(fromX, toX, p)
    const y = Phaser.Math.Linear(fromY, toY, p)
    // A tail tip behind the body (Poipole, or any shot going up the screen)
    // fires behind the caster until the needle's tip leaves its body,
    // instead of crossing over it.
    const bodyHeight = caster.y - caster.top
    const insideBody =
      y > caster.top &&
      y < caster.y &&
      Math.abs(x - caster.x) < bodyHeight * 0.45
    const layer = insideBody ? back : front
    const travelled = Math.hypot(x - fromX, y - fromY)
    const length = Math.min(NEEDLE_LENGTH * scale, travelled + 8)
    const trail = Math.min(length * 1.4, travelled - length)
    if (trail > 0) {
      const tailX = x - dx * length
      const tailY = y - dy * length
      layer.lineStyle(4 * scale, VIOLET, 0.35)
      layer.lineBetween(tailX, tailY, tailX - dx * trail, tailY - dy * trail)
      layer.lineStyle(2 * scale, LILAC, 0.8)
      layer.lineBetween(
        tailX,
        tailY,
        tailX - dx * trail * 0.8,
        tailY - dy * trail * 0.8
      )
    }
    drawNeedle(layer, x, y, dx, dy, length, NEEDLE_WIDTH * scale, 1)
  }

  const drawContact = (
    elapsed: number,
    x: number,
    y: number,
    dx: number,
    dy: number
  ) => {
    // The target briefly turns into a dark silhouette.
    const tint =
      TINT_ALPHA *
      clamp01((elapsed - CONTACT) / (TINT_PEAK - CONTACT)) *
      (1 - clamp01((elapsed - TINT_PEAK) / (TINT_END - TINT_PEAK)))
    const sourceAlpha = targetSprite?.sprite.alpha ?? 1
    syncPokemonTintOverlay(overlay, targetSprite?.sprite, tint * sourceAlpha)
    syncPokemonTintOverlay(
      rim,
      targetSprite?.sprite,
      (RIM_ALPHA * tint * sourceAlpha) / TINT_ALPHA
    )
    if (rim?.visible) {
      rim.setScale(rim.scaleX * RIM_GROW, rim.scaleY * RIM_GROW)
    }

    // Sparks sprayed back toward the caster.
    const back = Math.atan2(-dy, -dx)
    const sprayP = (elapsed - CONTACT) / BACKSPRAY_LIFETIME
    if (sprayP >= 0 && sprayP < 1) {
      const spread = Phaser.Math.Easing.Cubic.Out(sprayP)
      for (const spark of backspray) {
        const angle = back + spark.angle
        const reach = spark.reach * spread
        drawRay(
          front,
          x + Math.cos(angle) * (4 + reach),
          y + Math.sin(angle) * (4 + reach),
          angle,
          spark.length * (1 - sprayP * 0.4),
          1.5,
          spark.color,
          1 - sprayP * sprayP
        )
      }
    }

    // A white point swells into a violet orb, then collapses into a star.
    if (elapsed >= ORB_POINT && elapsed < ORB_COLLAPSE[1]) {
      const grow = Phaser.Math.Easing.Back.Out(
        clamp01((elapsed - ORB_GROW[0]) / (ORB_GROW[1] - ORB_GROW[0]))
      )
      const collapse = Phaser.Math.Easing.Quadratic.In(
        clamp01(
          (elapsed - ORB_COLLAPSE[0]) / (ORB_COLLAPSE[1] - ORB_COLLAPSE[0])
        )
      )
      // The orb grows at half rate and thins out so a big one never hides the target.
      const radius = ORB_RADIUS * halfScale * grow * (1 - collapse)
      const thin = 1 / halfScale
      if (radius > 1) {
        front.fillStyle(VIOLET, 0.45 * thin)
        front.fillCircle(x, y, radius)
        front.lineStyle(2, LILAC, 0.9)
        front.strokeCircle(x, y, radius)
        front.fillStyle(LILAC, 0.6 * thin)
        front.fillCircle(x, y, radius * 0.6)
      }
      front.fillStyle(WHITE, 1)
      front.fillCircle(x, y, Math.max(3, radius * 0.35) * (1 - collapse * 0.5))
    }
    const starP = (elapsed - STAR[0]) / (STAR[1] - STAR[0])
    if (!ko && starP >= 0 && starP < 1) {
      const reach =
        STAR_REACH * scale * Phaser.Math.Easing.Cubic.Out(clamp01(starP * 2.5))
      const alpha = 1 - starP * starP
      for (let index = 0; index < 6; index++) {
        const angle = starRotation + (index / 6) * Math.PI * 2
        const length = reach * (index % 2 === 0 ? 1 : 0.65)
        drawRay(front, x, y, angle, length + 2, 3.5, VIOLET, alpha)
        drawRay(front, x, y, angle, length, 2, WHITE, alpha)
      }
    }

    // Magenta lightning crackling through the target along the shot.
    bolts.forEach((bolt, index) => {
      const p = (elapsed - BOLTS[index]) / BOLT_LIFETIME
      if (p < 0 || p >= 1) return
      const alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3
      const angle = Math.atan2(dy, dx) + bolt.tilt
      const ax = Math.cos(angle)
      const ay = Math.sin(angle)
      const reach = BOLT_REACH * scale
      const jag = Math.sqrt(halfScale)
      const points = [point(x - ax * reach, y - ay * reach)]
      bolt.joints.forEach(({ along: t, offset }) => {
        const along = -reach + t * reach * 2
        points.push(
          point(
            x + ax * along - ay * offset * jag,
            y + ay * along + ax * offset * jag
          )
        )
      })
      points.push(point(x + ax * reach, y + ay * reach))
      const forks = bolt.forks.map((fork) => {
        const base = points[fork.joint]
        const forkAngle = angle + fork.angle
        const length = fork.length * jag
        return [
          base,
          point(
            base.x + Math.cos(forkAngle) * length * 0.5 + ax * 1.5,
            base.y + Math.sin(forkAngle) * length * 0.5 + ay * 1.5
          ),
          point(
            base.x + Math.cos(forkAngle - fork.angle * 0.4) * length,
            base.y + Math.sin(forkAngle - fork.angle * 0.4) * length
          )
        ]
      })
      front.lineStyle(3.5, DEEP, 0.5 * alpha)
      front.strokePoints(points)
      front.lineStyle(2, MAGENTA, alpha)
      front.strokePoints(points)
      forks.forEach((fork) => front.strokePoints(fork))
      front.lineStyle(1, WHITE, alpha)
      front.strokePoints(points)
    })
  }

  /** The orb pops and its motes fly back into the caster's body, which flashes. */
  const drawKnockOut = (
    elapsed: number,
    x: number,
    y: number,
    toX: number,
    toY: number
  ) => {
    const pop = (elapsed - KO_BURST) / KO_POP
    if (pop >= 0 && pop < 1) {
      front.lineStyle(3, LILAC, 1 - pop)
      front.strokeCircle(x, y, (8 + 14 * pop) * halfScale)
    }

    const rawX = toX - x
    const rawY = toY - y
    const length = Math.hypot(rawX, rawY) || 1
    const nx = -rawY / length
    const ny = rawX / length
    for (const mote of motes) {
      const p = (elapsed - mote.start) / KO_TRAVEL
      if (p < 0 || p >= 1) continue
      // Curve out of the target first, then accelerate into the stinger.
      const controlX = x + rawX * 0.2 + nx * mote.bend - (rawX / length) * 20
      const controlY = y + rawY * 0.2 + ny * mote.bend - (rawY / length) * 20
      for (const [echo, alpha] of [
        [0.12, 0.3],
        [0.06, 0.55],
        [0, 1]
      ]) {
        const t = Phaser.Math.Easing.Quadratic.In(Math.max(0, p - echo))
        const px = (1 - t) ** 2 * x + 2 * (1 - t) * t * controlX + t * t * toX
        const py = (1 - t) ** 2 * y + 2 * (1 - t) * t * controlY + t * t * toY
        const size = mote.size * (1 - echo * 3)
        front.fillStyle(VIOLET, 0.45 * alpha)
        front.fillCircle(px, py, size * 1.8)
        front.fillStyle(LILAC, alpha)
        front.fillCircle(px, py, size)
        front.fillStyle(WHITE, alpha)
        front.fillCircle(px, py, size * 0.45)
      }
    }

    const flash =
      KO_FLASH_ALPHA *
      clamp01((elapsed - KO_FLASH[0]) / 40) *
      (1 - clamp01((elapsed - KO_FLASH[1]) / (KO_FLASH[2] - KO_FLASH[1])))
    syncPokemonTintOverlay(
      casterFlash,
      casterSprite?.sprite,
      flash * (casterSprite?.sprite.alpha ?? 1)
    )
  }
}
