import type { PixelArt } from "./pixel-art-grid"

/**
 * BUG auto-attack base: a buzzing bee, pollen trail, X launch, mandibles snapping on impact.
 * The honey golds and brown outline come from Attack Order (the bug abilities are golden), the pale blue
 * wings from the former BUG/hit, and the mandibles from BUG/melee. The brown outline and the blue wing edge
 * keep the bee apart from the lemon electric spark.
 * Bug buzzes: the wings flap fast and the trail zigzags, where electric jitters, water falls, fire rises,
 * grass spins a leaf, psychic pulses and flying swirls.
 */
const BUG_PALETTE = {
  W: "#ffffff",
  Y: "#ffd663",
  G: "#cead39",
  B: "#9c7b10",
  D: "#733900",
  S: "#b5ceff",
  E: "#849cff"
}

/** A bee buzzing toward its target: the wings beat between two frames, the body stays put. */
export const BUG_BEE: PixelArt = {
  key: "auto-attack/bug/bee",
  palette: BUG_PALETTE,
  frameDuration: 40,
  frames: [
    [
      ".EE...EE.",
      "ESSE.ESSE",
      "ESSDDDSSE",
      ".EDYYGDE.",
      "..DDDDD..",
      "..DYYGD..",
      "...DDD...",
      "....B...."
    ],
    [
      ".........",
      ".........",
      "...DDD...",
      "EEDYYGDEE",
      "ESDDDDDSE",
      "ESDYYGDSE",
      ".EEDDDEE.",
      "....B...."
    ]
  ]
}

/** Pollen specks left behind, fading from honey to dark gold. */
export const BUG_TRAIL: PixelArt = {
  key: "auto-attack/bug/trail",
  palette: BUG_PALETTE,
  frameDuration: 60,
  frames: [
    [".Y.", "YGY", ".Y."],
    [".G.", "GBG", ".G."],
    ["...", ".B.", "..."]
  ]
}

/** Specks thrown out in an X, like the start of an X-Scissor. */
export const BUG_LAUNCH: PixelArt = {
  key: "auto-attack/bug/launch",
  palette: BUG_PALETTE,
  frameDuration: 40,
  frames: [
    [
      ".........",
      ".........",
      ".........",
      "...G.G...",
      "....Y....",
      "...G.G...",
      ".........",
      ".........",
      "........."
    ],
    [
      ".........",
      ".........",
      "..Y...Y..",
      "...G.G...",
      ".........",
      "...G.G...",
      "..Y...Y..",
      ".........",
      "........."
    ],
    [
      ".Y.....Y.",
      "..G...G..",
      ".........",
      ".........",
      ".........",
      ".........",
      ".........",
      "..G...G..",
      ".Y.....Y."
    ],
    [
      "B.......B",
      ".........",
      ".........",
      ".........",
      ".........",
      ".........",
      ".........",
      ".........",
      "B.......B"
    ]
  ]
}

/** Two mandibles snapping shut (the former BUG/melee pincers), a white bite and scattered specks. */
export const BUG_IMPACT: PixelArt = {
  key: "auto-attack/bug/impact",
  palette: BUG_PALETTE,
  frameDuration: 45,
  frames: [
    [
      "..DY.....YD..",
      ".DYY.....YYD.",
      "DYY.......YYD",
      "DYY.......YYD",
      "DYY.......YYD",
      ".DYY.....YYD.",
      "..DY.....YD.."
    ],
    [
      "....DY.YD....",
      "...DYY.YYD...",
      "..DYY...YYD..",
      "..DYY...YYD..",
      "..DYY...YYD..",
      "...DYY.YYD...",
      "....DY.YD...."
    ],
    [
      ".....DYD.....",
      "....DYWYD....",
      "...DYWWWYD...",
      "...YWWWWWY...",
      "...DYWWWYD...",
      "....DYWYD....",
      ".....DYD....."
    ],
    [
      "B.....Y.....B",
      "..G...G...G..",
      "......Y......",
      "YGY..YWY..YGY",
      "......Y......",
      "..G...G...G..",
      "B.....Y.....B"
    ],
    [
      "B...........B",
      ".............",
      "......B......",
      "B....B.B....B",
      "......B......",
      ".............",
      "B...........B"
    ]
  ]
}
