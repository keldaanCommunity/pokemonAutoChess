import type Phaser from "phaser"
import type { BackgroundAdjust } from "../../../../config/maps/regions"

const MAP_COLOR_ADJUST_KEY = "mapColorAdjust"

// Rec. 709 luma weights, so desaturating keeps the perceived brightness of each color
const LR = 0.2126
const LG = 0.7152
const LB = 0.0722

function buildMatrix(brightness: number, saturation: number): number[] {
  const s = saturation
  const k = 1 - s
  const b = brightness
  // biome-ignore format: keep the 4x5 color matrix readable
  return [
    b * (k * LR + s), b * k * LG, b * k * LB, 0, 0,
    b * k * LR, b * (k * LG + s), b * k * LB, 0, 0,
    b * k * LR, b * k * LG, b * (k * LB + s), 0, 0,
    0, 0, 0, 1, 0
  ]
}

/**
 * Applies a brightness/saturation correction to every layer of a dungeon map.
 * Both operations are linear, so filtering each layer gives the same result as
 * filtering the composited map.
 */
export function applyMapColorAdjust(
  map: Phaser.Tilemaps.Tilemap | undefined,
  adjust: BackgroundAdjust
) {
  if (!map) return
  const brightness = adjust.brightness ?? 1
  const saturation = adjust.saturation ?? 1
  const isIdentity = brightness === 1 && saturation === 1
  const matrix = buildMatrix(brightness, saturation)

  map.layers.forEach(({ tilemapLayer }) => {
    if (!tilemapLayer) return
    const layer = tilemapLayer as Phaser.GameObjects.GameObject &
      Phaser.GameObjects.Components.Filters
    let filter = layer.getData?.(MAP_COLOR_ADJUST_KEY) as
      | Phaser.Filters.ColorMatrix
      | undefined

    if (isIdentity) {
      // keep the filter list but disable it, so the layer renders without an extra pass
      if (filter) filter.setActive(false)
      return
    }

    if (!filter) {
      layer.enableFilters()
      if (!layer.filters) return // canvas renderer: no filters available
      // render in camera space so pixel art stays crisp and the framebuffer stays screen-sized
      layer.setFiltersFocusContext(true)
      filter = layer.filters.external.addColorMatrix()
      layer.setData(MAP_COLOR_ADJUST_KEY, filter)
    }
    filter.setActive(true)
    filter.colorMatrix.set(matrix)
  })
}
