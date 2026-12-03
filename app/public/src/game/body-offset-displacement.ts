import { Orientation } from "../../../types/enum/Game"
import { getPokemonBodyOffset } from "./pokemon-body-offsets"

type SpriteTransform = {
  x: number
  y: number
  originX: number
  originY: number
  scaleX: number
  scaleY: number
  flipX: boolean
  flipY: boolean
  rotation: number
}

type SourceFrame = {
  name: string | number
  realWidth: number
  realHeight: number
}

type BodyOffsetSprite = SpriteTransform & {
  frame: SourceFrame
  texture: {
    key: string
    has(name: string): boolean
    get(name: string): SourceFrame
  }
}

type BodyOffsetDelta = {
  x: number
  y: number
  width: number
  height: number
}

export function bodyReferenceDirection(
  frameName: string | number,
  fallback: Orientation,
  oriented: boolean
): Orientation {
  if (!oriented || typeof frameName !== "string") return fallback
  const [, , type, direction] = frameName.split("/")
  if (type !== "Anim") return fallback
  return (
    Object.values(Orientation).find((value) => value === direction) ?? fallback
  )
}

export function bodyOffsetDisplacement(
  offset: BodyOffsetDelta,
  transform: SpriteTransform
) {
  const dx = offset.x - offset.width * transform.originX
  const dy = offset.y - offset.height * transform.originY
  const x = dx * transform.scaleX * (transform.flipX ? -1 : 1)
  const y = dy * transform.scaleY * (transform.flipY ? -1 : 1)
  const cos = Math.cos(transform.rotation)
  const sin = Math.sin(transform.rotation)
  return {
    x: transform.x + x * cos - y * sin,
    y: transform.y + x * sin + y * cos
  }
}

export function getSpriteBodyOffsetDisplacement(
  scene: Parameters<typeof getPokemonBodyOffset>[0],
  sprite: BodyOffsetSprite,
  direction: Orientation
) {
  if (typeof sprite.frame.name !== "string") return { x: 0, y: 0 }

  const index = sprite.texture.key
  const currentName = sprite.frame.name
  const [tint] = currentName.split("/")
  let referenceName = `${tint}/Idle/Anim/${direction}/0000`
  if (!sprite.texture.has(referenceName)) {
    referenceName = `${tint}/Idle/Anim/${Orientation.DOWN}/0000`
  }
  const current = getPokemonBodyOffset(scene, index, currentName)
  const reference = getPokemonBodyOffset(scene, index, referenceName)
  if (!current || !reference || !sprite.texture.has(referenceName)) {
    return { x: 0, y: 0 }
  }

  const referenceFrame = sprite.texture.get(referenceName)
  return bodyOffsetDisplacement(
    {
      x: current[0] - reference[0],
      y: current[1] - reference[1],
      width: sprite.frame.realWidth - referenceFrame.realWidth,
      height: sprite.frame.realHeight - referenceFrame.realHeight
    },
    sprite
  )
}
