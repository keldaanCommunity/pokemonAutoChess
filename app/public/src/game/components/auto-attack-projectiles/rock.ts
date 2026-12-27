import type { PixelArt } from "./pixel-art-grid"

/**
 * ROCK auto-attack base: a tumbling boulder, settling dust, pebble kick launch, shattering impact.
 * The browns are those of Rock Tomb and Stealth Rocks; the blue grey of the former ROCK/range and Rock Slide
 * was left out because it is the flying grey.
 * Rock falls heavy: the boulder tumbles, its dust settles and its fragments drop in arcs, where electric
 * jitters, water drips, fire rises, grass spins a leaf, psychic pulses, flying swirls, bug buzzes and ghost phases.
 */
const ROCK_PALETTE = {
  W: "#ffffff",
  Y: "#fff79c",
  H: "#d6bd63",
  M: "#b58421",
  T: "#a55a18",
  D: "#733900"
}

/** A faceted boulder tumbling to its target: the same grid turned a quarter per frame. */
export const ROCK_BOULDER: PixelArt = {
  key: "auto-attack/rock/boulder",
  palette: ROCK_PALETTE,
  frameDuration: 70,
  frames: [
    [
      "...DDD...",
      "..DYYHD..",
      ".DYYYHHD.",
      "DYYHHHMMD",
      "DHHHHDMTD",
      "DMHHDMTTD",
      "DMMMDTTD.",
      ".DMMDTD..",
      "..DDDD..."
    ],
    [
      "..DDDD...",
      ".DMMHYD..",
      "DMMHHYYD.",
      "DMMHHHYYD",
      "DDDDHHYYD",
      "DTTMDHHHD",
      ".DTTMMHD.",
      "..DTTMD..",
      "...DDD..."
    ],
    [
      "...DDDD..",
      "..DTDMMD.",
      ".DTTDMMMD",
      "DTTMDHHMD",
      "DTMDHHHHD",
      "DMMHHHYYD",
      ".DHHYYYD.",
      "..DHYYD..",
      "...DDD..."
    ],
    [
      "...DDD...",
      "..DMTTD..",
      ".DHMMTTD.",
      "DHHHDMTTD",
      "DYYHHDDDD",
      "DYYHHHMMD",
      ".DYYHHMMD",
      "..DYHMMD.",
      "...DDDD.."
    ]
  ]
}

/** Dust kicked up that spreads flat and settles. */
export const ROCK_TRAIL: PixelArt = {
  key: "auto-attack/rock/trail",
  palette: ROCK_PALETTE,
  frameDuration: 70,
  frames: [
    ["..H..", ".HMH.", "....."],
    [".....", ".H.H.", "M...M"],
    [".....", ".....", "M...M"]
  ]
}

/** A dust kick throwing pebbles that drop as they fly out. */
export const ROCK_LAUNCH: PixelArt = {
  key: "auto-attack/rock/launch",
  palette: ROCK_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".........",
      ".........",
      "....H....",
      "..H.M.H..",
      "...MHM...",
      "..H.M.H..",
      "....H....",
      ".........",
      "........."
    ],
    [
      ".........",
      ".........",
      "....M....",
      ".M.....M.",
      ".........",
      ".........",
      ".M.....M.",
      "....M....",
      "........."
    ],
    [
      ".........",
      ".........",
      ".........",
      "....T....",
      ".........",
      "T.......T",
      ".........",
      ".........",
      "T.......T"
    ]
  ]
}

/** The boulder cracks open in white, then bursts into fragments that arc out and fall (gravity). */
export const ROCK_IMPACT: PixelArt = {
  key: "auto-attack/rock/impact",
  palette: ROCK_PALETTE,
  frameDuration: 50,
  frames: [
    [
      ".............",
      ".............",
      ".....DDD.....",
      "....DYYHD....",
      "...DYYWHHD...",
      "..DYYHWHMMD..",
      "..DHHWWWWTD..",
      "..DMHHWMTTD..",
      "..DMMWDWTD...",
      "...DWMDTD....",
      "....DDDD.....",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      ".............",
      "....MT.MT....",
      "....TD.TD....",
      "...MT.Y.MT...",
      "...TDYWYTD...",
      "...TD.Y.TD...",
      "....MT.MT....",
      "....TD.TD....",
      ".............",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      ".............",
      "....HM.HM....",
      ".HM.TD.TD.HM.",
      ".TD..H.H..TD.",
      ".............",
      ".HM..H.H..HM.",
      ".TD.......TD.",
      "....HM.HM....",
      "....TD.TD....",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      ".............",
      "....M...M....",
      "....D...D....",
      ".M.........M.",
      ".D.........D.",
      ".............",
      ".............",
      ".M.........M.",
      ".D.........D.",
      "....M...M....",
      "....D...D...."
    ],
    [
      ".............",
      ".............",
      ".............",
      ".............",
      "...T.....T...",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      "............."
    ]
  ]
}
