# Chamber-6

Playable web build for Visual Polish v1, locked cut `2026-12-23`.

This branch ships **Gate 1** of Visual Polish v1 on top of the merged Vertical Slice v1 (`2026-12-22`): `AC-1` one Clinic 9 banner naming Dr. Iona Voss on the operating-table selector, and `AC-2` a locked 320x180 pixel grid with integer canvas scaling and nearest-neighbor sampling. Gameplay, combat, hazards, boss, loot, and respawn rules from cut `2026-12-22` are unchanged.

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

The git commit SHA is written to `/version.json`, the `revolver-sha` meta tag, and the in-game SHA label. `version.json` reports name `Chamber-6`, cut `2026-12-23`, and `gate: 1`.

Deterministic loot QA: open `/?seed=fx04-gate2`.

## Controls

- Move: `WASD` or arrow keys
- Aim: mouse
- Abilities: `1`–`6` (mouse click also fires slot 1)
- Loadout: `I` or `Tab`, or the HUD Loadout button
- Intro: wait, or click / Space to advance a beat

## Scope fence

Visual Polish Gate 1 does not recolor the palette, add sprites or tilesets, change gameplay rules, or include other classes, multiplayer, extra zones, infusion/crafting/vendors, cloud saves, or audio polish.

## Verify

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
```
