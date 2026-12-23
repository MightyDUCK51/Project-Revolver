# Project Revolver

Playable web build for the locked vertical-slice cut `2026-12-22`.

This branch ships **Gate 1** only: `AC-1` boot/intro, `AC-2` Chassis-Shifter and Chemist, `AC-3` Salvage Basin WASD + mouse aim combat and mini-dungeon portal entry.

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

The git commit SHA is written to `/version.json`, the `revolver-sha` meta tag, and the in-game SHA label.

## Controls

- Move: `WASD` or arrow keys
- Aim: mouse
- Abilities: `1`–`6` (mouse click also fires slot 1)
- Intro: wait, or click / Space to advance a beat

## Scope fence

Gate 1 does not include other classes, multiplayer, extra zones, hazards (`AC-4`), the dungeon boss (`AC-5`), loot (`AC-6`), or death/respawn sign-off (`AC-7`). Those systems can extend the existing scene, combat, HUD, and zone modules.

## Verify

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
```
