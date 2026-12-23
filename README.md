# Project Revolver

Playable web build for the locked vertical-slice cut `2026-12-22`.

This branch ships **Gate 3** on top of Gates 1 and 2: `AC-1` boot/intro through Clinic 9, `AC-2` Chassis-Shifter and Chemist, `AC-3` Salvage Basin combat and Pump-House 04 portal, `AC-4` contaminated-water hazards, `AC-5` repeatable Foreman Vex fight, `AC-6` Rare / Legendary / prototype Exotic loot with a minimal loadout, and `AC-7` live HUD accuracy plus clean death/respawn in Salvage Basin.

## Play

```bash
npm install
npm run dev
```

Production build:

```bash
npm run build
npm run preview
```

The git commit SHA is written to `/version.json`, the `revolver-sha` meta tag, and the in-game SHA label. `version.json` reports `gate: 3`.

Deterministic loot QA: open `/?seed=fx04-gate2`.

## Controls

- Move: `WASD` or arrow keys
- Aim: mouse
- Abilities: `1`–`6` (mouse click also fires slot 1)
- Loadout: `I` or `Tab`, or the HUD Loadout button
- Intro: wait, or click / Space to advance a beat

## Scope fence

Gate 3 does not include other classes, multiplayer, extra zones, infusion/crafting/vendors, cloud saves, art polish, or audio polish.

## Verify

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
```
