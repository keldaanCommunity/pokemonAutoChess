# Family variants

One family's own shot, drawn over its type's base. Read its type's line in [type-catalog.md](type-catalog.md) too: a variant keeps the type's motion or beats and changes what the family needs. The rule for making one at all is "Type first, family second" there; naming and registration are in [pipeline.md](pipeline.md#registry-and-assignments).

## Rules

- **A palette variant** (`DRAGON_GREEN`) reuses the same frames with its own palette and key, never a tint.
- **Multicolor** only when the user asks for it (Xerneas).

## Variants

- **Genesect, `GENESECT_LASER`** (artificial). Its card's magenta, its own dark purple. Brackets close on a charge at its helmet cannon's mouth for the whole wind-up, then an instant `beam` strikes on arrival and cools into the dotted line.
- **Xerneas, `XERNEAS_RAINBOW`** (light). The only multicolor shot: its antler colors in rainbow order, the blue and navy outline from its shiny sprite, a saturated gold. Its antlers twinkle in their colors through the wind-up (a `charge` with 9 px glints; smaller ones vanish in the antlers' own colors), then a jewel whose ring runs around a cream glint flies `straight` from their middle, dropping a glint of the next color every frame (sparser glints read as scattered dots). The impact keeps its navy outline while it lights up, so the target's white flash does not swallow it, and splits into six colored glints like a prism.
- **Xurkitree, `XURKITREE_SPARK`** (electric). A small copy of its white eight-spiked head, core lit every other frame, flown `straight` with the electric bolt in its white, cyan and cable grey (which keeps it apart from ice's flake and steel's gear). The impact swells to its head's size, then its spikes fly off as whole zigzags.
- **Zygarde, `DRAGON_GREEN`** (dragon). The dragon frames in its own green palette; its melee 10% form uses `HitSprite.DRAGON_GREEN`.

## Rejected, do not re-propose

- Genesect: a beam held behind a flying tip (the user wanted a charge, then an instant beam).
- Xerneas: the default arc (reads as a juggling ball).
- Xurkitree: the default arc (a discharge has no weight), its sprite's black outline (swallows the white spikes).
