# Viewer scenarios

Setups for particular effects. Basic controls are in [viewer.md](viewer.md). Viewer payloads and substitute units are synthetic: report them separately from a real battle.

## Payload setups

- Diagonal beam: caster `(1, 1)`, **Custom** target `(4, 4)`, then `{"targets":[{"x":2,"y":2},{"x":3,"y":3},{"x":4,"y":4},{"x":5,"y":5}]}`. The controls give direction; `data.targets` only places impacts. Check the beam past the target, its exit without an impact covering the tip, both flips and `{"targets":[]}`.
- `MIST_BALL` return: caster `(1, 1)`, **Custom** target `(5, 5)`, orientation `UPRIGHT`, `{"targets":[{"x":2,"y":2},{"x":4,"y":4}],"returnTargets":[{"x":2,"y":2},{"x":3,"y":3},{"x":5,"y":5}]}`; then an empty return list and an off-trajectory cell.
- Caster-to-ally travel: caster `(3, 3)`, target **None**, `{"allies":[{"x":2,"y":3},{"x":5,"y":2},{"x":6,"y":4},{"x":0,"y":0},{"x":7,"y":5}]}` for adjacent, mid and corner arrivals; then `{"allies":[]}`. **Adjacent allies** gives a dense cast but no long trajectories.
- Conditional resource visuals: preview the successful and blocked cases with the real payload fields and leave the successful one applied.
- When giving JSON to the user, include the caster and target setup it needs.

## Pokemon and moves

- TM-only `HYPER_BEAM`: enable `#preview-hyper-beam` on a chosen Pokemon, and disable it to preview that Pokemon's own ability. For another move without a default user, add a minimal preview-only override; never change skills.
- Form- or type-dependent palettes: loop over option values (all `ARCEUS_*`) in one call with fixed map, flip, coordinates and seek time, then tile labeled crops with ffmpeg `xstack` to spot palettes too close to tell apart. Randomized trajectories differ between captures.
- Ground ratios or other alternatives, only when the user asks: keep Pokemon, targets, map, flip, zoom and frame fixed, label each capture, compare equal absolute time and equal phase progress, and restore the baseline before asking the user to choose.

## Orientation and clicks

- The caster does not turn toward a Custom target: set `#sprite-viewer-orientation` (values 0–7: DOWN, DOWNRIGHT, RIGHT, UPRIGHT, UP, UPLEFT, LEFT, DOWNLEFT) and aim that way.
- Left-clicking the caster or a dummy turns it one step clockwise on screen (DOWNLEFT, LEFT, UPLEFT, UP, ...); a caster click updates **Orientation** and replays, a dummy keeps its facing per cell until reload.
- Click a unit at world `wx = 672 + 96 * x`, `wy = flip ? 184 + 96 * y : 664 - 96 * y`; the camera shows world `[576, 1440] x [-80, 832]`, so `screenX = box.x + (wx - 576) / 864 * box.width`, `screenY = box.y + (wy - 20 + 80) / 912 * box.height` with `box` from the canvas. Wait for readiness after a caster click.
- The orientation control holds the facing on the board, y up; flipping mirrors only what is displayed. Keep the same value when testing the flip: changing it to match the screen turns the caster away. For held weapons and Pokemon-local origins (mouth, hand), pick a facing consistent with the on-screen direction, aim at a nearby cell that way and inspect the first travel frames for every facing plus a flipped one.

## Movement

- Simulate a moving caster with `#preview-dash-enabled`, `#preview-dash-x/-y`; reapply **Adjacent allies** after changing the destination (it then centers there and excludes the start cell). Replay restores the caster to its origin. The viewer uses the real movement manager and speed formula, but places the destination by hand, starts the move in the cast frame and never walks on after the cast: judge dash timing in battle.
- For precise checks in a development build, `DebugScene.pokemonSprite` may be reachable through the `DebugSceneContainer` React fiber's ref: walk `.return` from the `__reactFiber*` key of `#preview-stage`, checking `ref.current` and each hook's `memoizedState.current` for `pokemonSprite`. Call `scene.sys.pause()` before `seekPreviewTime` or `stepPreviewFrame`, which silently do nothing on a running scene. Bound the traversal with a count and a visited set, return only small primitives, never raw fibers or scenes. Setting `pokemonSprite.pokemon.stars` there before a seek previews another star level on a larger body. Setting a sprite position by hand checks following, not the movement manager.
- For movement-dependent timing, the cast tween can start well after the viewer's clock: identify its counter in `scene.tweens.getTweens()` and read `getValue()` instead of trusting elapsed time.

## Repeated impacts

- Derive inspection times from one shot's launch delay plus its travel time, then inspect its contact and dissipation; another shot still in flight does not prove the chosen impact was seen. Check against a visible target and an empty landing cell on a textured map.

## Recasts and follow-up events

- When a cast can start before the previous effect ends (a guard of several seconds), also check a recast in the middle of it, aimed diagonally: a strike sprite then holds the caster farthest from its cell. The viewer clears everything before a replay and plays a single event: record a [real battle](viewer.md#real-battle) instead, which also shows the other events sent with the cast (`TAUNT_HIT`).

## Changing the viewer itself

- Keep server logic (targeting, destination rules) out of the viewer, even shared: set cells by hand and fix timing in the animation instead.
- Preserve control IDs, applied-payload and share-link behavior. Use the existing `Checkbox` component (the global CSS hides the native input and expects its styled span); check keyboard use, disabled states and narrow layouts. If `setChecked()` times out on a custom label, press Space or click the wrapping label once.
