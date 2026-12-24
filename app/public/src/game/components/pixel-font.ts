import Phaser from "phaser"

export type PixelFont = {
  name: string
  /** All as tall as each other, "#" for a pixel. */
  glyphs: Record<string, string[]>
}

/**
 * The digits of the damage, heals and shields, 7 art px tall with strokes 2 px wide. In a fight they are
 * read at a glance, so each shape stays away from the ones it could be taken for: the 8 has a thick waist
 * (0), the 3 and the 5 have a flat top (8, 6), and the 6 and the 9 have a slanted stem (8, 0).
 */
export const DIGITS: PixelFont = {
  name: "digits",
  glyphs: {
    "0": [".####.", "##..##", "##..##", "##..##", "##..##", "##..##", ".####."],
    "1": [
      "..##", //
      ".###",
      "####",
      "..##",
      "..##",
      "..##",
      "..##"
    ],
    "2": [".####.", "##..##", "....##", "..###.", ".##...", "##....", "######"],
    "3": ["#####.", "....##", "....##", "..###.", "....##", "....##", "#####."],
    "4": ["...##.", "..###.", ".####.", "##.##.", "######", "...##.", "...##."],
    "5": ["######", "##....", "##....", "#####.", "....##", "....##", "#####."],
    "6": ["..###.", ".##...", "##....", "#####.", "##..##", "##..##", ".####."],
    "7": ["######", "....##", "....##", "...##.", "..##..", "..##..", "..##.."],
    "8": [".####.", "##..##", ".####.", ".####.", "##..##", "##..##", ".####."],
    "9": [".####.", "##..##", "##..##", ".#####", "....##", "...##.", ".###.."],
    "+": ["......", "..##..", "..##..", "######", "######", "..##..", "..##.."]
  }
}

/**
 * The words shown on a unit, such as "DODGE!", and the gold gains, 6 art px tall: a little smaller than
 * the damage. Only the letters of these words exist: any other is left out of the word.
 */
export const SMALL_CHARACTERS: PixelFont = {
  name: "small",
  glyphs: {
    "0": [".###.", "##.##", "##.##", "##.##", "##.##", ".###."],
    "1": [".##", "###", ".##", ".##", ".##", ".##"],
    "2": ["####.", "...##", ".###.", "##...", "##...", "#####"],
    "3": ["####.", "...##", ".###.", "...##", "...##", "####."],
    "4": ["##.##", "##.##", "##.##", "#####", "...##", "...##"],
    "5": ["#####", "##...", "####.", "...##", "...##", "####."],
    "6": [".###.", "##...", "####.", "##.##", "##.##", ".###."],
    "7": ["#####", "...##", "..##.", "..##.", ".##..", ".##.."],
    "8": [".###.", "##.##", ".###.", "##.##", "##.##", ".###."],
    "9": [".###.", "##.##", "##.##", ".####", "...##", ".###."],
    "+": ["..##..", "..##..", "######", "######", "..##..", "..##.."],
    "-": ["....", "....", "####", "####", "....", "...."],
    A: [".###.", "##.##", "##.##", "#####", "##.##", "##.##"],
    B: ["####.", "##.##", "####.", "##.##", "##.##", "####."],
    C: [".####", "##...", "##...", "##...", "##...", ".####"],
    D: ["####.", "##.##", "##.##", "##.##", "##.##", "####."],
    E: ["#####", "##...", "####.", "##...", "##...", "#####"],
    G: [".####", "##...", "##...", "##.##", "##.##", ".####"],
    K: ["##.##", "##.##", "###..", "###..", "##.##", "##.##"],
    L: ["##...", "##...", "##...", "##...", "##...", "#####"],
    N: ["##..##", "###.##", "######", "##.###", "##..##", "##..##"],
    O: [".###.", "##.##", "##.##", "##.##", "##.##", ".###."],
    P: ["####.", "##.##", "##.##", "####.", "##...", "##..."],
    R: ["####.", "##.##", "##.##", "####.", "##.##", "##.##"],
    U: ["##.##", "##.##", "##.##", "##.##", "##.##", ".###."],
    Z: ["#####", "...##", "..##.", ".##..", "##...", "#####"],
    "!": ["##", "##", "##", "##", "..", "##"]
  }
}

/**
 * Draws a font in a color once per game, and returns the key of its bitmap font. One texture per
 * color rather than a tint: a tint also colors the outline, and the canvas renderer ignores it.
 */
export function ensurePixelFont(
  scene: Phaser.Scene,
  { name, glyphs: glyphsByCharacter }: PixelFont,
  color: string,
  outlineColor: string
) {
  const key = `pixel-font-${name}-${color}`
  if (scene.cache.bitmapFont.exists(key)) return key

  const glyphs = Object.entries(glyphsByCharacter)
  // The largest glyph and its outline, 1 art px on each side.
  const cellWidth = Math.max(...glyphs.map(([, rows]) => rows[0].length)) + 2
  const cellHeight = glyphs[0][1].length + 2
  const texture = scene.textures.createCanvas(
    key,
    cellWidth * glyphs.length,
    cellHeight
  )!
  const context = texture.getContext()
  glyphs.forEach(([, rows], index) => {
    const paint = (fillStyle: string, outline: number) => {
      context.fillStyle = fillStyle
      rows.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) {
          if (row[x] !== "#") continue
          context.fillRect(
            index * cellWidth + 1 + x - outline,
            1 + y - outline,
            1 + 2 * outline,
            1 + 2 * outline
          )
        }
      })
    }
    paint(outlineColor, 1)
    paint(color, 0)
  })
  texture.refresh()

  // Phaser's types miss the entry around the font data, and the advance.
  const entry = Phaser.GameObjects.RetroFont.Parse(scene, {
    image: key,
    width: cellWidth,
    height: cellHeight,
    chars: glyphs.map(([character]) => character).join("")
  }) as unknown as { data: { chars: Record<number, { xAdvance: number }> } }
  for (const [character, rows] of glyphs) {
    // Two neighbors share the outline between them.
    entry.data.chars[character.charCodeAt(0)].xAdvance = rows[0].length + 1
  }
  scene.cache.bitmapFont.add(key, entry)
  return key
}
