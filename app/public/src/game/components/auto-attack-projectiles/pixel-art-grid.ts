/** Pixel art written as text grids. Kept free of Phaser so the grids can be checked by node tests. */
export type PixelArt = {
  key: string
  /** One character per pixel; "." is transparent, every other character must be in the palette. */
  palette: Record<string, string>
  /** Every frame has the same size. */
  frames: string[][]
  frameDuration: number
}

export const TRANSPARENT_PIXEL = "."

/** Lists what is wrong with an art: a typo in a grid otherwise draws a shifted or holed sprite silently. */
export function validatePixelArt(art: PixelArt): string[] {
  const errors: string[] = []
  if (!art.key) errors.push("missing key")
  if (!(art.frameDuration > 0)) errors.push("frameDuration must be positive")
  for (const [character, color] of Object.entries(art.palette)) {
    if (character.length !== 1 || character === TRANSPARENT_PIXEL) {
      errors.push(`palette key "${character}" must be one non-"." character`)
    }
    if (!/^#[0-9a-f]{6}$/i.test(color)) {
      errors.push(`palette color "${color}" must be #rrggbb`)
    }
  }
  if (art.frames.length === 0) return [...errors, "no frames"]
  const height = art.frames[0].length
  const width = art.frames[0][0]?.length ?? 0
  if (height === 0 || width === 0) errors.push("empty first frame")
  art.frames.forEach((frame, frameIndex) => {
    if (frame.length !== height) {
      errors.push(`frame ${frameIndex} has ${frame.length} rows, not ${height}`)
    }
    frame.forEach((row, y) => {
      if (row.length !== width) {
        errors.push(
          `frame ${frameIndex} row ${y} is ${row.length} wide, not ${width}`
        )
      }
      for (const character of row) {
        if (character !== TRANSPARENT_PIXEL && !(character in art.palette)) {
          errors.push(
            `frame ${frameIndex} row ${y} uses "${character}", missing from the palette`
          )
        }
      }
    })
  })
  return errors
}
