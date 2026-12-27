export type BodyPoint = [number, number]
export type PokemonBodyOffsets = Record<
  string,
  Record<string, Record<string, (BodyPoint | null)[]>>
>

export function getPokemonBodyOffset(
  scene: {
    cache: {
      json: { get(key: string): { o?: PokemonBodyOffsets } | undefined }
    }
  },
  index: string,
  frameName: string
): BodyPoint | undefined {
  const atlas = scene.cache.json.get(`pokemon-atlas-${index}`)
  return getBodyOffset(atlas?.o, frameName)
}

export function getBodyOffset(
  offsets: PokemonBodyOffsets | undefined,
  frameName: string
): BodyPoint | undefined {
  const [tint, action, type, direction, frame, ...extra] = frameName.split("/")
  if (
    type !== "Anim" ||
    !tint ||
    !action ||
    !direction ||
    !frame ||
    !/^\d+$/.test(frame) ||
    extra.length > 0
  ) {
    return undefined
  }
  return offsets?.[tint]?.[action]?.[direction]?.[Number(frame)] ?? undefined
}
