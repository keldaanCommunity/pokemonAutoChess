import type { PixelArt } from "./pixel-art-grid"

/**
 * GRASS auto-attack base: launch leaflets, spinning leaf in flight, swaying flecks, impact cut.
 * The palette is the one of the game's grass attacks (the former GRASS/hit, Razor Leaf, Vine Whip, Leech Seed)
 * with a darker outline, so these effects match the grass melee animation that stays in the atlas.
 * Grass spins and sways: the leaf turns through hand-drawn orientations (never a rotated sprite) and its
 * flecks zigzag down, where electric jitters, water falls and fire rises.
 */
const GRASS_PALETTE = {
  W: "#ffffff",
  L: "#8cff63",
  M: "#7bde52",
  G: "#5ab521",
  // Darker than the #218400 of the grass attacks (it is the old GRASS/range outline): bright grass maps
  // swallow #218400, and the outline is what keeps a green leaf readable on green.
  D: "#195807"
}

/** A leaf spinning: diagonal, edge-on, other diagonal, upright. The dark outline keeps it on grass maps. */
export const GRASS_LEAF: PixelArt = {
  key: "auto-attack/grass/leaf",
  palette: GRASS_PALETTE,
  frameDuration: 60,
  frames: [
    [
      "....DDD",
      "..DDLLD",
      ".DLLMGD",
      "DLLMGD.",
      "DLMGD..",
      "DGDD...",
      "DD....."
    ],
    [
      ".......",
      ".......",
      ".DDDDD.",
      "DLLMMGD",
      ".DGGGD.",
      ".......",
      "......."
    ],
    [
      "DDD....",
      "DLLDD..",
      "DGMLLD.",
      ".DGMLLD",
      "..DGMLD",
      "...DDGD",
      ".....DD"
    ],
    [
      "...D...",
      "..DLD..",
      "..DLD..",
      "..DMD..",
      "..DGD..",
      "..DGD..",
      "...D..."
    ]
  ]
}

/** Flecks shed behind the leaf: they zigzag down as they fade. */
export const GRASS_TRAIL: PixelArt = {
  key: "auto-attack/grass/trail",
  palette: GRASS_PALETTE,
  frameDuration: 50,
  frames: [
    [".LM..", ".....", ".....", ".....", "....."],
    [".....", "..ML.", ".....", ".....", "....."],
    [".....", ".....", ".LG..", ".....", "....."],
    [".....", ".....", ".....", "..GD.", "....."],
    [".....", ".....", ".....", ".....", ".D..."]
  ]
}

/** Four leaflets fly apart where the leaf leaves the caster; no white, which would read as a hit. */
export const GRASS_LAUNCH: PixelArt = {
  key: "auto-attack/grass/launch",
  palette: GRASS_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".......",
      ".......",
      "..L.L..",
      "...G...",
      "..L.L..",
      ".......",
      "......."
    ],
    [
      "L.....L",
      ".LG.GL.",
      ".......",
      "...M...",
      ".......",
      ".LG.GL.",
      "L.....L"
    ],
    [
      "D.....D",
      ".......",
      ".......",
      ".......",
      ".......",
      ".......",
      "D.....D"
    ]
  ]
}

/** Cut: a white-cored star, then blades fly out in eight directions and fade. */
export const GRASS_IMPACT: PixelArt = {
  key: "auto-attack/grass/impact",
  palette: GRASS_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".............",
      ".............",
      ".............",
      "......L......",
      ".....LGL.....",
      "...LLGWGLL...",
      "....GWWWG....",
      "...LLGWGLL...",
      ".....LGL.....",
      "......L......",
      ".............",
      ".............",
      "............."
    ],
    [
      ".............",
      "......D......",
      "......L......",
      "..D..LGL..D..",
      "...LLGMGLL...",
      "....GMWMG....",
      ".DLGMWWWMGLD.",
      "....GMWMG....",
      "...LLGMGLL...",
      "..D..LGL..D..",
      "......L......",
      "......D......",
      "............."
    ],
    [
      "......L......",
      "..D...L...D..",
      "...L.....L...",
      ".............",
      ".............",
      ".............",
      "LL.........LL",
      ".............",
      ".............",
      ".............",
      "...L.....L...",
      "..D...L...D..",
      "......L......"
    ],
    [
      "..D...D...D..",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      "D...........D",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      "..D...D...D.."
    ]
  ]
}
