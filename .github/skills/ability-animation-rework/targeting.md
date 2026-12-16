# Targeting and broadcasts

How to trace what the server does and what the client receives. Keep gameplay order, values and timing unchanged unless the user approves a change.

## Tracing a cast

- Resolve the name to its `Ability` key through the locale (French **Jackpot** is `PAYDAY`, **Détrempage** is `SOAK`, **Feu Ensorcelé** is `MYSTICAL_FIRE`) and confirm it on the Pokemon's `skill`. The user's spelling may not match the key (`AURA_SPHERE` is `AURASPHERE`): grep a loose pattern before concluding nothing uses it. List the real users with `skill = Ability.<KEY>` in `app/models/colyseus-models/pokemon.ts`; if a Pokemon named as inspiration does not use it, say so and do not change skills.
- Read the strategy in `app/core/abilities/`. `AbilityStrategy.process(..., preventDefaultAnim)` emits the default event before the strategy's effects, with the target cell (or `-1, -1`) and crit-adjusted AP; `broadcastAbility` fills omitted fields from the entity, including the current target. A standard single-target cast keeps the default event. The viewer calls `displayAbility` directly, so an effect can work there and never fire in battle; follow `Transfer.ABILITY` through the message handler and battle manager if an event does not show.
- Find every event that plays the animation: grep `skill: Ability.<KEY>` in `app/core/effects/` and `pokemon-entity.ts`. A passive replay with another meaning and frequency (`WATER_SPRING` replaying `MUD_BUBBLE` for +5 PP) gets a data flag (`data: { waterSpring: true }`) and a lighter variant, asked as a separate question.
- Determine the actually affected cells: radius, distance metric, exclusions, timing. `Board.getCellsInRadius` uses a strict Euclidean test with `floor(abs(radius)) + 0.5`. Distinguish an atmospheric extent from a cue that implies a hit.
- Note what the server adds to the main-series move (`SOAK` restores 10 PP to every ally; `MYSTICAL_FIRE` lowers AP): no reference shows it.

## Per-victim payloads

- When the visual needs one cue per victim, follow `AURORA_BEAM`: `super.process(..., true)`, read the aim and crit-adjusted AP before any damage (pushes and deaths change them), collect `{ x, y }` for each unit actually affected, and broadcast once after the loop with `data: { targets }`. On the client, `getImpactCells(data)` reads the list; fall back to the aimed cell only when `data.targets` is absent, so an empty list shows no cue.
- Validate payload coordinates; empty, absent or `-1, -1` targets never produce target effects. `requiresTarget = false` does not mean the broadcast has no target coordinates.
- For a resource steal, compare each side's value before and after the existing operations (the caster after `super.process` spent its cost): `addPP` can block, reduce or cap either side. Show a transfer only when both changed.
- For variable multi-shot casts, keep the server's ordered shot list with repeats in one event; keep zero-shot behavior. An existing barrage with per-shot events keeps them; send an explicit `(-1, -1)` caster cue only when replacing the default one, and put the ability key in delayed events so copied abilities render.

## Lines and multi-pass attacks

- `board.getLineEnd(casterX, casterY, targetX, targetY)` gives a line's projected end without a no-op `effectInLine` callback; both must share one projection. Broadcast that endpoint when the visual covers the whole path; it may be off-board or negative, unlike a missing-target sentinel. Clip the visible ray, never the damage path. Viewer presets send only `targets`, so when a broadcast endpoint is absent but `targets` is present, derive it on the client with the server's geometry (`effectInOrientation` steps by the sign of dx and dy to the edge, `RAZOR_LEAF`); keep a payload-less replay such as Magic Bounce on the aimed cell. `effectInOrientation` also hits the original target when the line hits no one, even off the line: send it as the endpoint then.
- One firing event with `data.targets` drives a line whose contacts share a firing time; time each client impact to the beam's arrival at that cell. Record a cell only when an effect applied, including allies shielded by the line (`MOONGEIST_BEAM`). Preserve the original caster position, orientation and AP when broadcasting after damage.
- An approved charged line emits the charge cue at launch and schedules damage and the firing cue with `DelayedCommand`; share the charge duration with the client and `DebugScene`, and never add a second client-side delay. Keep an existing delay's aim behavior; do not lock a moving target's position just for the visual.
- A two-pass projectile broadcasts each pass's server-selected cells separately; keep the original visual trajectory if the second pass recalculates its line, and ask how to show hits off that trajectory.

## Area and multi-target payloads

- A delayed target-centered attack emits its impact event with the authoritative center when damage is applied, keeping the cast event, rather than replaying launch coordinates.
- One area explosion is one event at the center rendered once over the footprint; victim lists only drive cues that imply a hit. If the user wants the explosion on every affected cell, render the server's cell shape, empty or allied cells included.
- Expanding ellipses with contact cues: derive each arrival from the transformed offset, both radii and the inverse easing; check cardinal and diagonal targets. A 2:1 ring cannot cover a Euclidean radius vertically: keep such a wave decorative and time each victim cue by its real cell distance instead of growing or clamping the ring; prefer it to a 1:1 overlay of the affected cells (`DARK_VOID`). Check the ring against the hit area while writing the proposal, and ask there when it is meant to imply hits. A crescent sweeping around the caster drives contacts by direction instead: give it a constant angular speed, take each victim's angle in the ellipse frame (`atan2(dy / 0.5, dx)` from transformed cells), and start the sweep on the aimed side (`MULTI_ATTACK`).
- Particles that imply coverage follow in-bounds affected cell centers, one per cell, sized to overlap their neighbors so the area reads as one block (a random scatter loses the square); a wider atmospheric layer must look different from the hit area. Visual overflow past the board never extends the hit list.
- Test center and edge casts, both flips, and cells at and just past the boundary.

## Team-wide effects

- Broadcast only the allies whose value actually changed: record it before the existing call and compare after (`addPP` silently skips silenced, protected, `NO_PP_GAIN` and resurrecting units). `SOAK` loops over the caster's team, caster included after `super.process`, and sends `data: { allies }` once after damage; the client reads it with `getImpactCells(data, "allies")`, not `getSurgeAllies`, which drops the caster.
- Excluding the caster: pass `preventDefaultAnim`, send `{ allies }` without the caster, omit `targetX/Y` when unused. State the role-to-visual mapping in the proposal; by default allies' cues start near the caster cue's peak, staggered by distance.
- A cast that moves the caster first derives allies from the real destination and the existing callback, excludes the caster by identity, and keeps the original position, orientation and AP in the broadcast (plus a stable caster ID if needed). Bound any wait for the sprite's arrival to about 300 ms ([feedback.md](feedback.md#timing-and-gameplay)), cancel listeners on cleanup, and never delay the move or the heal.
- A cast split over several server events (takeoff, fall, impact) sends each under the ability key with `data.phase`; the client dispatches on it, and a call without a phase (the viewer) chains every phase on one clock. A skydiving caster's sprite is off-screen between events: anchor on transformed cells, not on `findPokemonAt`.
