import type { PixelArt } from "./pixel-art-grid"

/**
 * STEEL auto-attack base: a ticking gear, metal shaving trail, cross glint launch and cross-slash shard impact.
 * The blue-greys are those of the Steel Wing sprite and the former STEEL sprites, mostly light where dark is
 * mostly black, with a dark steel outline for light maps.
 * Steel grinds: the gear ticks round tooth by tooth and the impact clangs into a cross-slash, where electric
 * jitters, water drips, fire rises, grass spins a leaf, psychic pulses, flying swirls, bug buzzes, ghost phases,
 * rock falls, fairy twinkles, ice freezes, poison bubbles, flora blooms, dragon orbits, sound keeps the beat and
 * dark devours light.
 */
const STEEL_PALETTE = {
  W: "#ffffff",
  P: "#d6dede",
  L: "#bdc6ce",
  M: "#8c9cad",
  G: "#6b737b",
  D: "#3f464e"
}

/** A gear flying to its target, ticking round half a tooth per frame. */
export const STEEL_GEAR: PixelArt = {
  key: "auto-attack/steel/gear",
  palette: STEEL_PALETTE,
  frameDuration: 90,
  frames: [
    [
      ".....D.....",
      "..D.DPD.D..",
      ".DPDPLLDMD.",
      "..DPLLLMD..",
      ".DPLDDDMMD.",
      "DPLLD.DMGGD",
      ".DLLDDDGGD.",
      "..DMMMGGD..",
      ".DMDMGGDGD.",
      "..D.DGD.D..",
      ".....D....."
    ],
    [
      "....D.D....",
      "...DPDLD...",
      "...DPLLD...",
      ".DDPLLLMDD.",
      "DPPLDDDMMGD",
      ".DLLD.DMGD.",
      "DLLLDDDGGGD",
      ".DDMMMGGDD.",
      "...DMGGD...",
      "...DGDGD...",
      "....D.D...."
    ]
  ]
}

/** Metal shavings that glint and fall away behind the gear. */
export const STEEL_TRAIL: PixelArt = {
  key: "auto-attack/steel/trail",
  palette: STEEL_PALETTE,
  frameDuration: 70,
  frames: [
    ["....P.", "...PD.", "..PD..", ".LD...", "MD....", "D....."],
    ["......", "...PD.", "..LD..", ".MD...", "GD....", "......"],
    ["......", "......", "..LD..", ".MD...", "......", "......"],
    ["......", "......", "......", ".GD...", "......", "......"]
  ]
}

/** A cross-shaped metal glint flaring out from the sprite. */
export const STEEL_LAUNCH: PixelArt = {
  key: "auto-attack/steel/launch",
  palette: STEEL_PALETTE,
  frameDuration: 45,
  frames: [
    [
      "...........",
      "...........",
      "...........",
      ".....M.....",
      ".....L.....",
      "...MLPLM...",
      ".....L.....",
      ".....M.....",
      "...........",
      "...........",
      "..........."
    ],
    [
      ".....G.....",
      ".....M.....",
      ".....L.....",
      ".....L.....",
      "....MPM....",
      "GMLLPPPLLMG",
      "....MPM....",
      ".....L.....",
      ".....L.....",
      ".....M.....",
      ".....G....."
    ],
    [
      ".....G.....",
      ".....M.....",
      "...........",
      "...........",
      "...........",
      "GM.......MG",
      "...........",
      "...........",
      "...........",
      ".....M.....",
      ".....G....."
    ]
  ]
}

/** A clanging cross-slash (white core first), then straight steel shards flying out. */
export const STEEL_IMPACT: PixelArt = {
  key: "auto-attack/steel/impact",
  palette: STEEL_PALETTE,
  frameDuration: 50,
  frames: [
    [
      "...............",
      "...............",
      "............WL.",
      "...........WD..",
      "..........WD...",
      ".........WD....",
      "........WD.....",
      ".......WD......",
      "......WD.......",
      ".....WD........",
      "....WD.........",
      "...WD..........",
      "..WD...........",
      "..D............",
      "..............."
    ],
    [
      "...............",
      ".WL..........WL",
      ".DWL........WD.",
      "..DWL......WD..",
      "...DWL....WD...",
      "....DWL..WD....",
      ".....DWLWD.....",
      "......DWL......",
      "......WDWL.....",
      ".....WD.DWL....",
      "....WD...DWL...",
      "...WD.....DWL..",
      "..WD.......DWL.",
      ".WD.........DWL",
      ".D...........D."
    ],
    [
      "...............",
      "...............",
      ".......L.......",
      "...L...P...L...",
      "....P..W..P....",
      ".....W...W.....",
      "...............",
      "..LPW..P..P.L..",
      "...............",
      ".....W...W.....",
      "....P..P..P....",
      "...L.......L...",
      ".......L.......",
      "...............",
      "..............."
    ],
    [
      ".......M.......",
      ".M.....L.......",
      "..L....P....M..",
      "...P.......L...",
      "..........P....",
      "...............",
      "...............",
      "MLP........PLM.",
      "...............",
      "...............",
      "..........P....",
      "...P...P...L...",
      "..L....L....M..",
      ".M.....M.......",
      "..............."
    ],
    [
      ".......G.......",
      ".G.....M.......",
      "..M.........G..",
      "...........M...",
      "...............",
      "...............",
      "...............",
      "GM..........MG.",
      "...............",
      "...............",
      "...............",
      "...........M...",
      "..M....M....G..",
      ".G.....G.......",
      "..............."
    ]
  ]
}
