# Proposals and revisions

How to write the proposal and how to read later feedback.

## Writing the proposal

- Start lean: add a layer only when the reference or the request shows it. Scale spectacle to the ability's rarity: a common ability keeps a compact caster cue and projectile even when the reference is grandiose; put the extra fidelity in the contact. Decorative extras (ground light discs, upward flares, caster charge orbs, debuff sparkles in a borrowed color, a gloss band sweeping the body, camera shake) have each been removed on review; drop a legacy `shakeCamera` from the mapping unless asked. Put gameplay-relevant cues first: the swept area, a contact cue on each real victim, the recovery of a heal.
- Describe each phase (anticipation, travel, contact, fade) with style, colors, timing, layers, area and targeting, plus any broadcast change. A heal or buff needs its recovery cue in the first proposal. Use references for visual direction, not for gameplay or duration.
- To keep or reuse a sprite, name it and compare it with the reference; approval of a generic description does not approve reusing an asset. Ask where it should be anchored (default: centered on the target's shadow).
- Put independent decisions in separate questions and recommend one option in each: the main sequence; a cue for a game-specific mechanic no reference shows (PP restore, AP loss); housekeeping such as an unused sprite. For such a mechanic, recommend **none** or a cue built from the move's dominant material.
- A cue that recolors the target can imply a gameplay change that does not exist (Soak does not change the type here): offer it with and without that recolor.

## Timing and gameplay

- Damage, heals and status are applied at the cast, so the health bar and numbers move before the visual contact. Under about 150 ms the gap goes unnoticed, up to about 300 ms it reads as travel, past about 500 ms players see the health drop before the hit and the target may have moved or died. Existing animations range from 150 ms to 850 ms (a propagating wave).
- Propose a contact at about 300 ms from the cast and compress the lead-in to fit; run anticipation layers concurrently with the cast. Keep the aftermath short (dust and debris gone within about 450–600 ms of the contact): a common ability lasting over about 1 s reads as slow in battle even when the viewer looks fine.
- Before placing a contact, read each user's `ability` animation in `pokemon-animations.ts` and its frame durations in `app/public/src/assets/pokemons/durations.json` (units of 1/36 s). Ability animations play at `getAbilityAnimTimeScale` (`config/game/ability-animation-speed.ts`): an optional per-ability base speed-up, then compressed to fit one attack slot, never slowed. A `Hop` or `DigOut` keeps the caster airborne past the contact: sync the impact with the landing frame or ask, and give every user of the ability the same animation type. A server delay tied to a sprite frame uses the same helper and broadcasts the result in `data` for the client to read (`HEAVY_SLAM`'s `impactDelay`).
- A cast that dashes the caster (`NUZZLE`): the client moves any unit in `1 / (2 × getMoveSpeed)` s whatever the distance (about 480 ms at 54 speed), starting one state patch (up to 50 ms) after the ability message, and the caster may walk on to a new target right after a kill. Never time the contact on the end of the move alone: speed the move up from the animation (`moveManager.setSpeed` once per move started before the contact, toward `transformEntityCoordinates(caster.positionX, caster.positionY, flip)`) and cap the contact at about 300 ms.
- Delaying gameplay (`DelayedCommand`) needs explicit approval, stating whether aim is locked at launch and whether victims are chosen at launch or at firing time. Never delay gameplay silently.

## Interpreting feedback

- Apply an explicit narrow adjustment directly. Ask when it could describe several layers ("less wavy": the halo, the ribbons or the ally cue?).
- For each revision, name what changes and what stays. Naming one layer keeps every other phase, color, timing and target. Separate uses of one motif are independent: removing shards from a projectile keeps them in its impact. Keep particle pools per phase and role so removing one cue cannot remove another.
- Color-only feedback keeps geometry, placement, timing and layer order; recolor the shape the user points to rather than adding geometry. On stacked concentric fills (comet, puff), recoloring only the outer layer leaves a rim too thin to see: shift the inner layers' hue too and keep the brightest core. For a sprite tint, check the rendered sprite beside its companions: the tint value alone does not predict the result.
- After several additive revisions, reassess the combined silhouette before adding anything. If targets look overloaded, propose one primary contact cue with supporting dissipation, and get approval before removing approved layers unless the user asked for the replacement.
- After the first preview, list the weak points you saw (obscured Pokemon, competing layers, unreadable motion, invisible particles) and fix them within the approved direction or propose ranked fixes. Never silently restyle approved choices.
