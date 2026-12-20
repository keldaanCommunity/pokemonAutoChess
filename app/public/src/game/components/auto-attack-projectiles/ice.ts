import type { PixelArt } from "./pixel-art-grid"

/**
 * ICE auto-attack base: a glinting snowflake, frost that forms and shatters, ice block impact.
 * The pale frost, cyan, periwinkle and indigo come from the former ICE/range: the blues of Icicle Missile
 * and ICE/melee are exactly the water ones.
 * Ice freezes: the trail crystallizes in place and holds before shattering, and the impact encases then
 * shatters in straight lines (no gravity, unlike rock), where electric jitters, water drips, fire rises,
 * grass spins a leaf, psychic pulses, flying swirls, bug buzzes, ghost phases, rock falls and fairy twinkles.
 */
const ICE_PALETTE = {
  W: "#ffffff",
  F: "#cee7f7",
  C: "#73c6ef",
  B: "#8ca5ce",
  I: "#525aad"
}

/** A snowflake flying to its target, its axis and diagonal arms glinting in turn. */
export const ICE_FLAKE: PixelArt = {
  key: "auto-attack/ice/flake",
  palette: ICE_PALETTE,
  frameDuration: 80,
  frames: [
    [
      "....I....",
      ".I.BCB.I.",
      "..C.F.C..",
      ".B.CFC.B.",
      "IBCFFFCBI",
      ".B.CFC.B.",
      "..C.F.C..",
      ".I.BCB.I.",
      "....I...."
    ],
    [
      "....I....",
      ".I.BCB.I.",
      "..F.C.F..",
      ".B.FCF.B.",
      "IBCCFCCBI",
      ".B.FCF.B.",
      "..F.C.F..",
      ".I.BCB.I.",
      "....I...."
    ]
  ]
}

/** Frost crystals that form where they are left, hold still, then shatter. */
export const ICE_TRAIL: PixelArt = {
  key: "auto-attack/ice/trail",
  palette: ICE_PALETTE,
  frameDuration: 70,
  frames: [
    [".....", "..C..", ".CFC.", "..C..", "....."],
    ["..C..", "B.F.B", "CFFFC", "B.F.B", "..C.."],
    ["..B..", "B.C.B", "BCFCB", "B.C.B", "..B.."],
    ["B...B", ".....", "..C..", ".....", "B...B"],
    ["B...B", ".....", ".....", ".....", "B...B"]
  ]
}

/** A crystal forming at the edge of the sprite and breaking into frost specks. */
export const ICE_LAUNCH: PixelArt = {
  key: "auto-attack/ice/launch",
  palette: ICE_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".........",
      ".........",
      ".........",
      "....C....",
      "...CFC...",
      "....C....",
      ".........",
      ".........",
      "........."
    ],
    [
      ".........",
      ".........",
      "....C....",
      "...BCB...",
      "..CCFCC..",
      "...BCB...",
      "....C....",
      ".........",
      "........."
    ],
    [
      ".........",
      "..C...C..",
      "...F.F...",
      ".........",
      ".CF...FC.",
      ".........",
      "...F.F...",
      "...C..C..",
      "........."
    ],
    [
      ".........",
      "..B...B..",
      ".........",
      ".........",
      "B.......B",
      ".........",
      ".........",
      "..B...B..",
      "........."
    ]
  ]
}

/** The target is encased in an ice block that cracks, then shatters in straight shards. */
export const ICE_IMPACT: PixelArt = {
  key: "auto-attack/ice/impact",
  palette: ICE_PALETTE,
  frameDuration: 55,
  frames: [
    [
      ".............",
      ".............",
      "....IIIII....",
      "...IFFFFCI...",
      "..IFWWFFCCI..",
      "..IFWFFFCCI..",
      "..IFFFFCCBI..",
      "..IFFFCCCBI..",
      "..ICFCCCBBI..",
      "...ICCCBBI...",
      "....IIIII....",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      "....IIIII....",
      "...IFFIFCI...",
      "..IFWWIFCCI..",
      "..IFWFFICCI..",
      "..IIIFFICBI..",
      "..IFFIIIIBI..",
      "..ICFICCBBI..",
      "...ICICBBI...",
      "....IIIII....",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      "....F...F....",
      ".....C.C.....",
      "..F.......F..",
      "...C.....C...",
      ".............",
      "...C.....C...",
      "..F.......F..",
      ".....C.C.....",
      "....F...F....",
      ".............",
      "............."
    ],
    [
      ".............",
      "....C...C....",
      "....B...B....",
      ".............",
      ".CB.......BC.",
      ".............",
      ".............",
      ".............",
      ".CB.......BC.",
      ".............",
      "....B...B....",
      "....C...C....",
      "............."
    ],
    [
      "....B...B....",
      ".............",
      ".............",
      ".............",
      "B...........B",
      ".............",
      ".............",
      ".............",
      "B...........B",
      ".............",
      ".............",
      ".............",
      "....B...B...."
    ]
  ]
}
