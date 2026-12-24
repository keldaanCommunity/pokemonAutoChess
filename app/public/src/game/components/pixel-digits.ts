import Phaser from "phaser"

/**
 * The digits of the damage, heals and shields, 7 art px tall with strokes 2 px wide. In a fight they are
 * read at a glance, so each shape stays away from the ones it could be taken for: the 8 has a thick waist
 * (0), the 3 and the 5 have a flat top (8, 6), and the 6 and the 9 have a slanted stem (8, 0).
 */
const GLYPHS: Record<string, string[]> = {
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
/** The largest glyph and its outline, 1 art px on each side. */
const CELL = { width: 8, height: 9 }

/**
 * Draws the digits in a color once per game, and returns the key of their bitmap font. One texture per
 * color rather than a tint: a tint also colors the outline, and the canvas renderer ignores it.
 */
export function ensurePixelDigits(
  scene: Phaser.Scene,
  color: string,
  outlineColor: string
) {
  const key = `pixel-digits-${color}`
  if (scene.cache.bitmapFont.exists(key)) return key

  const glyphs = Object.entries(GLYPHS)
  const texture = scene.textures.createCanvas(
    key,
    CELL.width * glyphs.length,
    CELL.height
  )!
  const context = texture.getContext()
  glyphs.forEach(([, rows], index) => {
    const paint = (fillStyle: string, outline: number) => {
      context.fillStyle = fillStyle
      rows.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) {
          if (row[x] !== "#") continue
          context.fillRect(
            index * CELL.width + 1 + x - outline,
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
  const font = Phaser.GameObjects.RetroFont.Parse(scene, {
    image: key,
    width: CELL.width,
    height: CELL.height,
    chars: glyphs.map(([character]) => character).join("")
  }) as unknown as { data: { chars: Record<number, { xAdvance: number }> } }
  for (const [character, rows] of glyphs) {
    // Two neighbors share the outline between them.
    font.data.chars[character.charCodeAt(0)].xAdvance = rows[0].length + 1
  }
  scene.cache.bitmapFont.add(key, font)
  return key
}
