import type { PixelArt } from "./pixel-art-grid"

/**
 * FLYING auto-attack base: a wing-beat launch, a little twister blowing straight, curls of wind, a whirl.
 * The palette is the flying synergy icon's sky blues with a dark blue-grey outline: the game's wind sprites
 * (Air Slash, Hurricane) are the greys of steel, and white wind vanishes on light maps. Pale and greyed,
 * where water is a saturated blue; the twister's stacked strokes keep it apart from ice.
 * Flying blows: the twister always stands up, its strokes sliding sideways in a corkscrew, and it flies
 * straight at an even pace, shedding curls of wind, where electric jitters, water falls, fire rises,
 * grass spins a leaf and psychic is thrown.
 */
const FLYING_PALETTE = {
  W: "#ffffff",
  P: "#e2f7ff",
  L: "#b2e9ff",
  M: "#82c8e5",
  D: "#3f7896"
}

/** A twister whose strokes slide sideways a pixel per frame and whose tip sways; never rotated. */
export const FLYING_TWISTER: PixelArt = {
  key: "auto-attack/flying/twister",
  palette: FLYING_PALETTE,
  frameDuration: 50,
  frames: [
    [
      "LPPLPPD",
      "DLLMLM.",
      ".LPPLD.",
      ".DLLM..",
      ".LPPD..",
      ".DLM...",
      "..LD...",
      "..DM...",
      "...D..."
    ],
    [
      "DLMLLMM",
      ".LPLPPD",
      "..DLMLM",
      "..LPLD.",
      "..DLMM.",
      "..LPD..",
      "....DM.",
      "....LD.",
      "....D.."
    ],
    [
      "LLPPLPD",
      "DMLLMM.",
      ".LLPPD.",
      ".DMLM..",
      ".LLPD..",
      ".DMM...",
      "..LD...",
      "..DM...",
      "...D..."
    ],
    [
      "DLLMLLM",
      ".LPPLPD",
      "..DLLMM",
      "..LPPD.",
      "..DLLM.",
      "..LPD..",
      "..DM...",
      "..LD...",
      "..D...."
    ]
  ]
}

/** Curls of wind shed behind the twister: a wisp that winds into a curl, opens and frays. */
export const FLYING_TRAIL: PixelArt = {
  key: "auto-attack/flying/trail",
  palette: FLYING_PALETTE,
  frameDuration: 55,
  frames: [
    [".....", ".....", "..L..", ".....", "....."],
    [".....", "..LL.", ".L...", ".L.M.", "..M.."],
    ["..MM.", ".M...", "M....", "M..D.", ".MD.."],
    ["..M..", ".....", "M....", "...D.", "....."]
  ]
}

/** A wing beat where the twister leaves the caster: two strokes sweep down and apart; no white. */
export const FLYING_LAUNCH: PixelArt = {
  key: "auto-attack/flying/launch",
  palette: FLYING_PALETTE,
  frameDuration: 40,
  frames: [
    [
      ".......",
      ".......",
      "..L.L..",
      ".M...M.",
      ".......",
      ".......",
      "......."
    ],
    [
      ".......",
      ".......",
      "L.....L",
      ".MM.MM.",
      ".......",
      ".......",
      "......."
    ],
    [
      ".......",
      ".......",
      ".......",
      "M.....M",
      ".D...D.",
      ".......",
      "......."
    ]
  ]
}

/**
 * Whirl: a white burst winds out into a two-armed spiral turned a quarter per frame (the one exact grid
 * rotation; two arms, since four hooked arms read as a cross), which frays while two feathers fall,
 * swaying by mirroring each frame. Also the melee hit (`HitSprite.FLYING`).
 */
export const FLYING_IMPACT: PixelArt = {
  key: "auto-attack/flying/impact",
  palette: FLYING_PALETTE,
  frameDuration: 40,
  frames: [
    [
      ".............",
      ".............",
      ".............",
      ".............",
      "......L......",
      ".....LWL.....",
      "....LWWWL....",
      ".....LWL.....",
      "......L......",
      ".............",
      ".............",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      ".............",
      ".............",
      ".....LLLLM...",
      ".....LW..M...",
      ".....WWW.....",
      "...M..WL.....",
      "...MLLLL.....",
      ".............",
      ".............",
      ".............",
      "............."
    ],
    [
      "..PL.........",
      ".PLM..D..LP..",
      "PLM.LLD..MLP.",
      "D..LL.....MLP",
      "...L..LLL...D",
      "...L....LL...",
      "...L..P..L...",
      "...LL....L...",
      "....LLL..L...",
      "........LL...",
      "......DLL....",
      "......D......",
      "............."
    ],
    [
      ".............",
      ".............",
      ".....M.M.M...",
      ".LP.M.....M..",
      ".MLP......PL.",
      "..MLP....PLM.",
      "...MD...PLM..",
      ".D......D....",
      ".........M...",
      "..M.....M....",
      "...M.M.M.....",
      ".............",
      "............."
    ],
    [
      "....M........",
      "...M.........",
      "..M...M.M....",
      ".M.......M...",
      "..........M..",
      ".M.........M.",
      ".............",
      ".MPL.......M.",
      ".PLM.....LP..",
      "PLMM.....MLP.",
      "D...M.M...MLP",
      ".........M..D",
      "........M...."
    ]
  ]
}
