import type { PixelArt } from "./pixel-art-grid"

/**
 * NORMAL auto-attack base: a plain pellet, dotted trail, puff launch and four-pointed star impact. The impact
 * is also the default hit of every Pokemon without a hitSprite. Creams and tans of the former NORMAL/hit sprites.
 * Normal stays plain: it flies straight with no flourish, where electric jitters, water drips, fire rises, grass
 * spins a leaf, psychic pulses, flying swirls, bug buzzes, ghost phases, rock falls, fairy twinkles, ice freezes,
 * poison bubbles, flora blooms, dragon orbits, sound keeps the beat, dark devours light, steel grinds and
 * fighting hits in combos.
 */
const NORMAL_PALETTE = {
  W: "#ffffff",
  C: "#fff3c4",
  Y: "#ffe79c",
  T: "#dead63",
  B: "#8c6b31"
}

/** A plain cream pellet flying straight to its target, its core flickering softly. */
export const NORMAL_PELLET: PixelArt = {
  key: "auto-attack/normal/pellet",
  palette: NORMAL_PALETTE,
  frameDuration: 120,
  frames: [
    [
      ".........",
      "...BBB...",
      "..BYYYB..",
      ".BYYCYYB.",
      ".BYCCCYB.",
      ".BYYCYYB.",
      "..BYYYB..",
      "...BBB...",
      "........."
    ],
    [
      ".........",
      "...BBB...",
      "..BYYYB..",
      ".BYYYYYB.",
      ".BYYCYYB.",
      ".BYYYYYB.",
      "..BYYYB..",
      "...BBB...",
      "........."
    ]
  ]
}

/** A dotted line of cream dots that fade behind the pellet. */
export const NORMAL_TRAIL: PixelArt = {
  key: "auto-attack/normal/trail",
  palette: NORMAL_PALETTE,
  frameDuration: 70,
  frames: [
    ["BYB", "YCY", "BYB"],
    [".T.", "TYT", ".T."],
    ["...", ".T.", "..."],
    ["...", ".B.", "..."]
  ]
}

/** A small cream puff ring opening from the sprite. */
export const NORMAL_LAUNCH: PixelArt = {
  key: "auto-attack/normal/launch",
  palette: NORMAL_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".........",
      ".........",
      "....Y....",
      "...Y.Y...",
      "..Y...Y..",
      "...Y.Y...",
      "....Y....",
      ".........",
      "........."
    ],
    [
      ".........",
      "....T....",
      "...T.T...",
      "..T...T..",
      ".T.....T.",
      "..T...T..",
      "...T.T...",
      "....T....",
      "........."
    ],
    [
      "....T....",
      "..T...T..",
      ".T.....T.",
      ".........",
      "T.......T",
      ".........",
      ".T.....T.",
      "..T...T..",
      "....T...."
    ]
  ]
}

/** A four-pointed star (white core first) that opens into its outline, then four specks drift off. */
export const NORMAL_IMPACT: PixelArt = {
  key: "auto-attack/normal/impact",
  palette: NORMAL_PALETTE,
  frameDuration: 55,
  frames: [
    [
      ".............",
      ".............",
      ".............",
      "......B......",
      "......C......",
      ".....BWB.....",
      "...BCWWWCB...",
      ".....BWB.....",
      "......C......",
      "......B......",
      ".............",
      ".............",
      "............."
    ],
    [
      "......B......",
      "......B......",
      "......Y......",
      ".....BCB.....",
      "....BYCYB....",
      "...BYCWCYB...",
      "BBYCCWWWCCYBB",
      "...BYCWCYB...",
      "....BYCYB....",
      ".....BCB.....",
      "......Y......",
      "......B......",
      "......B......"
    ],
    [
      "......T......",
      "......T......",
      "......Y......",
      ".....TYT.....",
      "....TY.YT....",
      "...TYY.YYT...",
      "TTYY.....YYTT",
      "...TYY.YYT...",
      "....TY.YT....",
      ".....TYT.....",
      "......Y......",
      "......T......",
      "......T......"
    ],
    [
      ".............",
      ".............",
      "..TT......TT.",
      "..TT......TT.",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      "..TT......TT.",
      "..TT......TT.",
      "............."
    ]
  ]
}
