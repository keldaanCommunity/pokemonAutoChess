import type { PixelArt } from "./pixel-art-grid"

/**
 * GROUND hit: no ranged attack uses ground, only this impact. The browns are those of the ground synergy
 * icon (types/GROUND.svg). Ground quakes from below, flat and wide, where rock falls heavy from above and
 * breaks into fragments.
 */
const GROUND_PALETTE = {
  W: "#ffffff",
  L: "#ecd2a0",
  S: "#c6964a",
  M: "#946226",
  B: "#663711"
}

/** The ground quakes under the target (white core first): a flat dust ring spreads out while clods of earth fly up and fall. */
export const GROUND_IMPACT: PixelArt = {
  key: "auto-attack/ground/impact",
  palette: GROUND_PALETTE,
  frameDuration: 55,
  frames: [
    [
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      "........M........",
      "......M...M......",
      ".......SSS.......",
      ".....SLWWWLS.....",
      ".....SLWWWLS.....",
      ".......SSS.......",
      ".................",
      "................."
    ],
    [
      ".................",
      ".................",
      ".................",
      "........BM.......",
      ".....BM.MB.......",
      ".....MB....BM....",
      "...........MB....",
      "....BBSSSSSBB....",
      "...BSSLLLLLSSB...",
      "...BSSLLLLLSSB...",
      "....BBSSSSSBB....",
      ".................",
      "................."
    ],
    [
      "........BM.......",
      "........MB.......",
      "....BM...........",
      "....MB......BM...",
      "............MB...",
      ".................",
      "....BBBSSSBBB....",
      "..BBSS.....SSBB..",
      ".BBS.........SBB.",
      ".BBS.........SBB.",
      "..BBSS.....SSBB..",
      "....BBBSSSBBB....",
      "................."
    ],
    [
      "........M........",
      ".................",
      "...M.............",
      ".................",
      ".............M...",
      ".......MMM.......",
      "..MMM.......MMM..",
      ".MM...........MM.",
      "MM.............MM",
      "MM.............MM",
      ".MM...........MM.",
      "..MMM.......MMM..",
      ".......MMM......."
    ],
    [
      ".................",
      ".................",
      ".................",
      "........M........",
      "..M..............",
      "..............M..",
      ".................",
      ".................",
      "M...............M",
      ".................",
      "...M.........M...",
      ".................",
      "................."
    ]
  ]
}
