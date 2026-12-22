# Type catalog

Every `AutoAttackProjectile` has a base (launch, flight, trail, impact) shared by all Pokemon of the type. Types that share a hue must differ in motion and shape, so each type owns one motion no other type uses. Before reworking a type, read its line and the lines of the types it borders in hue; before giving a type a new motion, check that no line here uses it.

## Rules for every type

- **Type first, family second.** A family gets only light flavor on top of its type (palette accent, detail), and only when it needs real flavor. One file per family with bespoke drawing does not scale.
- **One hue family per type**, sampled from the game (the type's synergy icon, its old attack sprites or a signature move). No multicolor, even when the old sprite was; only a family variant the user asks for may be (Xerneas).
- **A palette variant** (`DRAGON_GREEN` for Zygarde) reuses the same frames with its own palette and key, never a tint.
- **Green effects** get previewed on a green map too: grass swallows mid greens, so keep a dark outline and light trail colors.
- **Keep an impact moving.** An impact left still while only a highlight runs over it reads as frozen.
- **Players judge by reading, not intent.** When the user says a shape reads as something else (a sheet ghost as Pac-Man), replace the shape; do not defend it.
- **An arc reads as thrown.** Keep the default arc for what is thrown or falls; give light and other energy a `straight` or its own flight (the arc read as gravity for psychic and sound, as a juggling ball for Xerneas).

## Motion and palette by type

Flight options (`straight`, `wobble`, `telekinesis`, `underground`, `helix`, `bolt`) are described in [pipeline.md](pipeline.md#renderers-and-flights).

- **Electric zaps.** A ball of electricity whose two arcs turn a quarter per frame, a short lightning `bolt` crackling behind it (random piece variants, random flicker phase, gaps and forks so it never reads as a chain). Three bolts strike the impact.
- **Artificial is precise.** `straight`; a laser bolt picked per exact grid axis instead of rotated; an even dotted `bolt` line, regular on purpose as the opposite of electric. Lock-on brackets close on the target, which derezzes into blocks. Icon greys and navy with a cyan laser; no gear (steel's). Genesect's `GENESECT_LASER` (its card's magenta, its own dark purple): brackets close on a charge at its helmet cannon's mouth for the whole wind-up, then an instant `beam` strikes on arrival and cools into the dotted line.
- **Light glows.** A pulsing orb (the former electric attack, kept because players read it as light), glints alternating sideways every 28 ms, a starburst impact. Xerneas's `XERNEAS_RAINBOW`, the only multicolor shot (its antler colors in rainbow order, the blue and navy outline from its shiny sprite, a saturated gold): its antlers twinkle in their colors through the wind-up (a `charge` with 9 px glints; smaller ones vanish in the antlers' own colors), then a jewel whose ring runs around a cream glint flies `straight` from their middle, dropping a glint of the next color every frame (sparser glints read as scattered dots); the impact keeps its navy outline while it lights up, so the target's white flash does not swallow it, and splits into six colored glints like a prism.
- **Water falls.** Drops drip down as they fade. Exact 4-color ramp shared by the WATER atlas sprites and Liquidation: `#ffffff`, `#8cdeff`, `#189ce7`, `#0063b5`.
- **Fire rises.** Flame tongues and embers always go up, whatever the flight direction.
- **Grass spins.** The leaf turns through hand-drawn orientations; its flecks zigzag down.
- **Psychic pulses and is thrown by the mind.** A ring swells around the orb, the trail opens into ripples. `telekinesis`: held a few px up off the caster, then thrown straight and speeding up (the only accelerating flight), so ripples pile up while held and spread as it speeds up. No arc: it reads as gravity.
- **Flying blows straight.** A small twister that always stands up, its strokes sliding sideways a pixel per frame in a corkscrew; `straight` at an even pace, shedding curls of wind. The impact winds out into a two-armed spiral turned a quarter per frame (four hooked arms read as a cross) while two feathers sway down by mirroring. Icon sky blues with a dark blue-grey outline (the game's wind sprites are steel's greys): pale where water is saturated, stroked where ice is solid crystal.
- **Bug buzzes.** A bee whose wings beat between two frames, a zigzag pollen trail, mandibles snapping on impact.
- **Ghost floats.** The only weightless flight: `wobble`, a sine weave flat at both ends, drifting slowly off the caster and onto the target. The head is an abstract soul: a pale will-o'-wisp whose outline ripples as it bobs, two motes circling it, no white. Pale wisps trace the wave. The impact bursts into a widening ring of shadow flame, then flings puffs of gas that rise, turn and dissolve through a checker dither.
- **Rock falls heavy.** The boulder tumbles by quarter turns, its dust settles, its fragments drop in arcs. Arcs belong to rock.
- **Fairy twinkles.** Stars flash on and off, a glint sweeps the heart. No yellow (reads as electric).
- **Ice freezes.** Frost forms in place and holds before shattering; the impact encases then shatters in straight lines, no gravity.
- **Poison bubbles.** Acid bubbles swell and pop on the sludge, in the trail and on the splat.
- **Flora blooms.** The flower turns over by squashing the grid's width; buds open and drop their petals. It shares fairy's pinks, so shape and motion carry the difference.
- **Dragon orbits.** A tilted ring turns around the orb, its back half drawn behind it; the ring widens on impact. The trail is a `helix` around the path: bright scales on the front crossing, a thin dark thread on the back one (equal colors read as a sine, which is ghost's).
- **Sound keeps the beat.** The note bobs 2 art px at an even pace, `straight` (an arc or a 1 px bounce reads as a note falling). It leaves eighth, quarter and beamed notes in turn, rising as they fade, so the trail reads as a melody, not a dotted line; notes fly up off the target. Sound icon pink only.
- **Dark devours light.** Specks of light spiral into a void orb; darkness closes on the impact glint and swallows it. Slate greys from the old DARK hit; no purple (ghost and poison).
- **Steel grinds.** A gear ticks half a tooth per frame (two hand-drawn phases, same footprint); the impact clangs into a cross-slash and straight shards. Steel Wing blue-greys, mostly light where dark is mostly black.
- **Fighting hits in combos.** A ki ball squashes and stretches; the impact lands two small hits on either side, then a big strike star. Icon reds with a peach core; no yellow or orange (fire), no blue aura (water, ice, dragon).
- **Normal stays plain.** A cream pellet, `straight`, dotted trail; a four-pointed star impact that is also the default hit of every Pokemon without a `hitSprite`. Creams and tans of the old NORMAL hits.
- **Gourmet is savoured.** A chocolate chip cookie bobbing a pixel; wavy aroma lines that sway as they drift (fire rises in tongues). The impact eats the cookie from one side in big round bites, each wider than half the cookie so no odd strips remain, removing outline with no biscuit beside it; crumbs drop straight down. `HitSprite.GOURMET` is two quick bites. Icon salmon and red on the aroma, biscuit and caramel browns with dark chips; no pure gold (electric).
- **Amorphous divides.** A green gel cell whose bulge goes round as its nucleus drifts; daughter cells bud off and dissolve without popping (poison pops). The impact engulfs the target in a translucent membrane that pinches into two cells, then four, which drift apart; `HitSprite.AMORPHOUS` divides once. Reuniclus greens with a deep green outline, not the icon lilac (psychic, ghost and poison share the purples). Metaballs: sum the field while a cell pinches, max it once divided so daughters stay apart; use fractional radii, since a whole radius rasterizes to a square once its axis tips are trimmed.
- **Fossil reveals.** An Omanyte-like ammonite that never turns, its last whorl swelling into the aperture so it is not flying's round spiral. A glint and its cream wake run through the chambers from the center out, ordered by walking distance along the spiral, with a suture lip closing the outer whorl so the glint runs one way. Trail of stacked sediment strata, the bottom one dark to read on grass and sand. The impact prints a 13 px shell, lights its chambers, cracks it (holes edged in shadow), splits it along the cracks and sinks the pieces, crumbling into strata from the bottom up (horizontal runs only, thinning holes shifted row to row, so nothing reads as dotted columns); no arcs (rock). `HitSprite.FOSSIL` is a compact 11 px imprint without the crumble, so fast melee attackers do not bury their target. Icon khakis and olive, desaturated away from electric and light yellows.
- **Ground travels underground.** `underground`, the only projectile below the Pokemon: a mound runs from the caster's shadow to the target's, opening a lingering trench `bolt` (dark rim, lit lip, pebbles) with a dropped `trail` of dust beside it. The impact is a flat dust ring spreading under the target while clods fly up (rock falls from above). Ground icon browns.
- **Wild claws** (hit only). Three parallel claw marks slash one after another, then darken and drip. Icon crimson and wine with a pink highlight (fighting is an orange-leaning red).

## Rejected, do not re-propose

- Ghost: a dark-core Shadow Ball on an arc (not ghostly), a little sheet ghost (reads as Pac-Man).
- Flying: a flight in gusts with swelling and dropping speed (unconvincing).
- Dragon: a knot orbiting along a slowly precessing ring (too subtle at 100%).
- Gourmet: a cream-topped Poke Puff (did not read as food).
- Genesect: a beam held behind a flying tip (the user wanted a charge, then an instant beam).
- Art scale: a fixed ATK threshold, or doubling the scale per tier (see [pipeline.md](pipeline.md#art-scale)).
