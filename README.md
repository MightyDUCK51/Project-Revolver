# Chamber-6

Playable web build for Visual Polish v1, locked cut `2026-12-23`.

This branch ships **Gate 2** of Visual Polish v1 on top of Gate 1 and the merged Vertical Slice v1 (`2026-12-22`): `AC-3` locked 39-color palette, `AC-4` cleaned Chemist sprites, `AC-5` Chassis-Shifter and Foreman Vex cleaned sprites, and `AC-6` extruded placeholder tilesets for Salvage Basin, contaminated water, and Pump-House 04. Gameplay, combat, hazards, boss, loot, and respawn rules from cut `2026-12-22` are unchanged.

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

The git commit SHA is written to `/version.json`, the `revolver-sha` meta tag, and the in-game SHA label. `version.json` reports name `Chamber-6`, cut `2026-12-23`, and `gate: 2`.

Deterministic loot QA: open `/?seed=fx04-gate2`.

## Controls

- Move: `WASD` or arrow keys
- Aim: mouse
- Abilities: `1`–`6` (mouse click also fires slot 1)
- Loadout: `I` or `Tab`, or the HUD Loadout button
- Intro: wait, or click / Space to advance a beat

## Scope fence

Visual Polish Gate 2 does not add Mantis or Symbiont forms, invent missing Chemist west walk/death frames, add diagonal extras, change gameplay rules, or include other classes, multiplayer, extra zones, infusion/crafting/vendors, cloud saves, or audio polish.

## Verify

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
```
