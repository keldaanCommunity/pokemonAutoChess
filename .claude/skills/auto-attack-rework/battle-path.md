# Battle path

How a shot is launched, matched to its damage and cleaned up, and how to debug it from battle videos. Read it when touching `pokemon-sprite.ts`, `battle-manager.ts`, `game-container.ts` or `debug-scene.ts`, or when a projectile misbehaves in battle.

## Launch, flight and arrival (`pokemon-sprite.ts` `attackAnimation`)

- **Lifecycle:** flights run on counter tweens created by `addProjectileFlightTween`, which binds them to the projectile. A counter tween has no target, so neither `killTweensOf(projectile)` nor Phaser's destroyed-target check reaches it: unbound, it keeps calling back on destroyed objects after `BattleManager.clear()` and the exceptions freeze the game.
- **Caster capture:** capture `scene` and the projectile at launch and never use `this` after the shot: the caster may die mid-flight.
- **Arrival:** the projectile hides and emits `arrive`, then `resolveProjectileArrival` waits for its damage. When the damage came (usually a little before arrival) or comes within `PROJECTILE_DAMAGE_GRACE` (150 ms), it emits `impact` and `showProjectileImpact` flashes the target (`HIT_FLASH_ALPHA`). Without damage (dodge, protect, dead target) nothing is drawn.

## Targeting (`battle-manager.ts`)

On `attackCount`, the target sprite is `pokemonSprites.get(pokemon.targetEntityId)`, the target cell only a fallback. The server sets the id with `targetX/Y`, and the projectile keeps the sprite reference if the target moves. At launch it calls `target.registerIncomingProjectile(attackerId, arrivesAt)`.

## Damage matching

- The server sends one `POKEMON_DAMAGE` (`DamageMessage`) per attacker and target at the end of each simulation update: `simulation.reportDamage` adds up the physical, special and true damage, `broadcastDamage` sends it. `autoAttack` is true when an auto attack is part of it (`handleDamage`'s `isAutoAttack`, `handleSpecialDamage`'s last parameter), `crit` when a critical hit is.
- `game-container.handleDisplayDamage` calls `battle.claimProjectileDamage` before the `showDamageNumbers` check, so projectiles resolve with numbers hidden; `displayDamage` then skips the generic hit when a projectile owns the damage.
- `claimDamageForProjectile` matches by attacker id and takes the earliest unresolved projectile from 400 ms early to 150 ms late. A message with ability damage only never matches.
- Add focused tests when changing trajectory or matching logic.

## Sprite viewer mirror

`debug-scene.ts` reimplements the flight in `updateAttackEffect` and the damage tick in `displayDamageTick` (the number itself is shared: `damage-number.ts`). Mirror every battle-path change there, including hiding the projectile and emitting `arrive` then `impact`. The viewer has no server damage: every shot hits, so dodges need a real battle.

## What only a real battle shows

Moving targets, several shooters on one target, casters or targets dying mid-flight, end-of-fight cleanup, damage messages arriving before or after the arrival. Ask the user to play a fight with several ranged attackers to the end and send console errors and a video.

## Analyzing battle videos

- Tile frames with ffmpeg to find the moment, then dump the region as raw RGB (`-f rawvideo -pix_fmt rgb24`).
- Count connected clusters of the projectile's colors per frame with a small script: it separates one projectile from two, and a projectile lingering after impact from a second hit.
- Identify the shooter before blaming a renderer: a FIRE fireball and an ELECTRIC spark look alike at a glance.
