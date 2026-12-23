import { BUILD_SHA } from "../generated-sha";
import { abilitiesFor, CLASS_KITS, moveSpeedFor, radiusFor } from "./classes";
import {
  activateAbility,
  createPlayer,
  createSquad,
  tickPlayerResources,
  updateEnemies,
  updateProjectiles,
  type CombatWorld,
} from "./combat";
import { hitsAnyWall, isOutOfBounds, moveWithCollision } from "./collision";
import { Hud } from "./hud";
import { Input } from "./input";
import { beatAt, INTRO_BEATS, introDuration } from "./intro";
import { MINI_DUNGEON, SALVAGE_BASIN, worldSize } from "./maps";
import { angleTo, dist } from "./math";
import { VIEW_H, VIEW_W } from "./palette";
import {
  drawBursts,
  drawEnemies,
  drawIntro,
  drawPlayer,
  drawProjectiles,
  drawReticle,
  drawSelectorBackdrop,
  drawZone,
  followCamera,
  worldToScreen,
  type Camera,
} from "./render";
import type { ClassId, DebugState, EnemyState, PlayerState, SceneId, ZoneMap } from "./types";

export class Game {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private input: Input;
  private hud: Hud;
  private scene: SceneId = "boot";
  private introElapsed = 0;
  private skipLatch = false;
  private player: PlayerState | null = null;
  private map: ZoneMap | null = null;
  private world: CombatWorld | null = null;
  private camera: Camera = { x: 0, y: 0 };
  private time = 0;
  private last = 0;
  private dungeonEntered = false;
  private sha = BUILD_SHA;
  private errors: string[] = [];
  private abilityLatch = new Set<number>();
  private zoneReturn: { x: number; y: number } | null = null;
  private basinEnemies: EnemyState[] = [];

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D unavailable");
    this.canvas = canvas;
    this.ctx = ctx;
    this.ctx.imageSmoothingEnabled = false;
    this.input = new Input(canvas);
    this.hud = new Hud();
    const metaSha = document.querySelector('meta[name="revolver-sha"]')?.getAttribute("content");
    if (metaSha && metaSha !== "dev" && metaSha !== "unknown") this.sha = metaSha;
    this.hud.setSha(this.sha);
    this.bindUi();
    this.installErrorHooks();
    this.exposeDebug();
    this.fitStage();
    window.addEventListener("resize", () => this.fitStage());
    void this.loadVersion();
  }

  start(): void {
    this.scene = "intro";
    this.introElapsed = 0;
    this.last = performance.now();
    requestAnimationFrame((now) => this.frame(now));
  }

  private bindUi(): void {
    document.getElementById("select-chassis")?.addEventListener("click", () => this.selectClass("chassis-shifter"));
    document.getElementById("select-chemist")?.addEventListener("click", () => this.selectClass("chemist"));
  }

  private installErrorHooks(): void {
    window.addEventListener("error", (event) => {
      this.errors.push(event.message || "window.error");
    });
    window.addEventListener("unhandledrejection", (event) => {
      this.errors.push(String(event.reason ?? "unhandledrejection"));
    });
  }

  private async loadVersion(): Promise<void> {
    try {
      const response = await fetch("./version.json", { cache: "no-store" });
      if (response.ok) {
        const data = (await response.json()) as { sha?: string };
        if (data.sha && data.sha !== "unknown" && data.sha !== "dev") this.sha = data.sha;
      }
    } catch {
      // Keep the compiled SHA if version.json is unavailable.
    }
    this.hud.setSha(this.sha);
  }

  private fitStage(): void {
    const stage = document.getElementById("stage");
    if (!stage) return;
    const scale = Math.max(1, Math.floor(Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H)));
    stage.style.width = `${VIEW_W * scale}px`;
    stage.style.height = `${VIEW_H * scale}px`;
  }

  private frame(now: number): void {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    this.update(dt);
    this.draw();
    requestAnimationFrame((next) => this.frame(next));
  }

  private update(dt: number): void {
    if (this.scene === "intro") this.updateIntro(dt);
    else if (this.scene === "selector") this.input.consumeClick();
    else if (this.scene === "basin" || this.scene === "dungeon") this.updatePlay(dt);
    this.hud.sync(this.scene, this.player, this.map?.name ?? null);
  }

  private updateIntro(dt: number): void {
    this.introElapsed += dt;
    const skip = this.input.skipPressed() || this.input.consumeClick();
    if (skip && !this.skipLatch) {
      const { index } = beatAt(this.introElapsed);
      const nextStart = INTRO_BEATS.slice(0, index + 1).reduce((sum, beat) => sum + beat.duration, 0);
      this.introElapsed = nextStart + 0.001;
      this.skipLatch = true;
    }
    if (!skip) this.skipLatch = false;
    if (this.introElapsed >= introDuration()) {
      this.scene = "selector";
    }
  }

  private selectClass(classId: ClassId): void {
    if (this.scene !== "selector") return;
    this.map = SALVAGE_BASIN;
    this.player = createPlayer(classId, SALVAGE_BASIN.playerSpawn.x, SALVAGE_BASIN.playerSpawn.y);
    this.basinEnemies = SALVAGE_BASIN.enemySpawns.flatMap((squad, index) => createSquad(index * 10 + 1, squad));
    this.world = {
      player: this.player,
      enemies: this.basinEnemies,
      projectiles: [],
      bursts: [],
    };
    this.dungeonEntered = false;
    this.scene = "basin";
    this.camera = followCamera(this.player, this.map);
  }

  private updatePlay(dt: number): void {
    const player = this.player;
    const map = this.map;
    const world = this.world;
    if (!player || !map || !world) return;

    if (!player.alive) {
      this.respawn();
      return;
    }

    const mouse = this.input.canvasPoint();
    const worldMouse = { x: mouse.x + this.camera.x, y: mouse.y + this.camera.y };
    player.aimAngle = angleTo(player.x, player.y, worldMouse.x, worldMouse.y);

    const axis = this.input.axis();
    const speed = moveSpeedFor(player.classId, player.form);
    const size = worldSize(map);
    const moved = moveWithCollision(
      player.x,
      player.y,
      axis.x * speed * dt,
      axis.y * speed * dt,
      player.radius,
      map.walls,
      size.w,
      size.h,
    );
    player.x = moved.x;
    player.y = moved.y;

    tickPlayerResources(player, dt);
    const beforeAbility = { x: player.x, y: player.y };
    this.handleAbilities(dt);
    player.radius = radiusFor(player.classId, player.form);
    const dashed = moveWithCollision(
      beforeAbility.x,
      beforeAbility.y,
      player.x - beforeAbility.x,
      player.y - beforeAbility.y,
      player.radius,
      map.walls,
      size.w,
      size.h,
    );
    player.x = dashed.x;
    player.y = dashed.y;

    updateProjectiles(world, dt, (x, y, r) => hitsAnyWall(x, y, r, map.walls));
    updateEnemies(world, dt, (enemy, dx, dy) => this.moveEnemy(enemy, dx, dy, map));

    world.bursts = world.bursts
      .map((burst) => ({ ...burst, life: burst.life - dt }))
      .filter((burst) => burst.life > 0);

    this.tryPortals();
    this.camera = followCamera(player, map);

    if (isOutOfBounds(player.x, player.y, player.radius, size.w, size.h)) {
      player.x = Math.max(player.radius, Math.min(size.w - player.radius, player.x));
      player.y = Math.max(player.radius, Math.min(size.h - player.radius, player.y));
    }
  }

  private handleAbilities(dt: number): void {
    const player = this.player;
    const world = this.world;
    if (!player || !world) return;

    const heldSlots = new Set<number>();
    for (let slot = 1; slot <= 6; slot += 1) {
      if (this.input.slotHeld(slot)) heldSlots.add(slot);
    }
    if (this.input.mouseDown) heldSlots.add(1);

    const abilities = abilitiesFor(player.classId, player.form);
    for (let slot = 1; slot <= 6; slot += 1) {
      const ability = abilities[slot - 1];
      if (!ability) continue;
      const held = heldSlots.has(slot);
      if (ability.hold) {
        if (held) activateAbility(world, slot, dt, true);
        continue;
      }
      if (held && !this.abilityLatch.has(slot)) {
        activateAbility(world, slot, dt, true);
        this.abilityLatch.add(slot);
      }
      if (!held) this.abilityLatch.delete(slot);
    }
  }

  private moveEnemy(enemy: EnemyState, dx: number, dy: number, map: ZoneMap): void {
    const size = worldSize(map);
    const next = moveWithCollision(enemy.x, enemy.y, dx, dy, enemy.radius, map.walls, size.w, size.h);
    enemy.x = next.x;
    enemy.y = next.y;
  }

  private tryPortals(): void {
    const player = this.player;
    const map = this.map;
    if (!player || !map) return;

    if (this.scene === "basin" && map.portal && dist(player.x, player.y, map.portal.x, map.portal.y) < 12) {
      this.zoneReturn = { x: map.portal.x - 18, y: map.portal.y };
      this.enterDungeon();
    } else if (this.scene === "dungeon" && map.exit && dist(player.x, player.y, map.exit.x, map.exit.y) < 12) {
      this.returnToBasin();
    }
  }

  private enterDungeon(): void {
    if (!this.player) return;
    this.map = MINI_DUNGEON;
    this.player.x = MINI_DUNGEON.playerSpawn.x;
    this.player.y = MINI_DUNGEON.playerSpawn.y;
    this.player.spawnX = MINI_DUNGEON.playerSpawn.x;
    this.player.spawnY = MINI_DUNGEON.playerSpawn.y;
    this.world = {
      player: this.player,
      enemies: [],
      projectiles: [],
      bursts: [],
    };
    this.scene = "dungeon";
    this.dungeonEntered = true;
    this.camera = followCamera(this.player, this.map);
  }

  private returnToBasin(): void {
    if (!this.player) return;
    this.map = SALVAGE_BASIN;
    const back = this.zoneReturn ?? SALVAGE_BASIN.playerSpawn;
    this.player.x = back.x;
    this.player.y = back.y;
    this.player.spawnX = SALVAGE_BASIN.playerSpawn.x;
    this.player.spawnY = SALVAGE_BASIN.playerSpawn.y;
    this.world = {
      player: this.player,
      enemies: this.basinEnemies,
      projectiles: [],
      bursts: [],
    };
    this.scene = "basin";
    this.camera = followCamera(this.player, this.map);
  }

  private respawn(): void {
    if (!this.player || !this.map) return;
    const kit = CLASS_KITS[this.player.classId];
    this.player.hp = kit.maxHp;
    this.player.alive = true;
    this.player.x = this.player.spawnX;
    this.player.y = this.player.spawnY;
    this.player.invuln = 1;
    this.player.cryo = 100;
    this.player.fire = 100;
  }

  private draw(): void {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);

    if (this.scene === "intro" || this.scene === "boot") {
      drawIntro(ctx, this.introElapsed);
      return;
    }
    if (this.scene === "selector") {
      drawSelectorBackdrop(ctx);
      return;
    }
    if (!this.player || !this.map || !this.world) return;

    drawZone(ctx, this.map, this.camera, this.time);
    drawBursts(ctx, this.world.bursts, this.camera);
    drawEnemies(ctx, this.world.enemies, this.camera);
    drawProjectiles(ctx, this.world.projectiles, this.camera);
    drawPlayer(ctx, this.player, this.camera);
    const mouse = this.input.canvasPoint();
    drawReticle(ctx, mouse.x, mouse.y);
  }

  private exposeDebug(): void {
    const api = {
      getState: (): DebugState => this.snapshot(),
      getCanvasBox: () => this.canvas.getBoundingClientRect(),
    };
    (window as unknown as { __REVOLVER__: typeof api }).__REVOLVER__ = api;
  }

  private snapshot(): DebugState {
    const player = this.player;
    const map = this.map;
    const camera = this.camera;
    const abilities = player
      ? abilitiesFor(player.classId, player.form).map((ability, index) => ({
          slot: ability.slot,
          id: ability.id,
          name: ability.name,
          cooldown: ability.cooldown,
          remaining: player.cooldowns[index] ?? 0,
        }))
      : [];

    const portalPoint = this.scene === "dungeon" ? map?.exit : map?.portal;
    return {
      scene: this.scene,
      introBeat: beatAt(this.introElapsed).index,
      introElapsed: this.introElapsed,
      classId: player?.classId ?? null,
      form: player?.form ?? null,
      zone: this.scene === "basin" || this.scene === "dungeon" ? this.scene : null,
      player: player
        ? {
            x: player.x,
            y: player.y,
            hp: player.hp,
            maxHp: player.maxHp,
            aimAngle: player.aimAngle,
            cryo: player.cryo,
            fire: player.fire,
            kills: player.kills,
            screenX: worldToScreen(player.x, player.y, camera).x,
            screenY: worldToScreen(player.x, player.y, camera).y,
          }
        : null,
      abilities,
      enemies: (this.world?.enemies ?? []).map((enemy) => ({
        id: enemy.id,
        x: enemy.x,
        y: enemy.y,
        hp: enemy.hp,
        alive: enemy.alive,
        aggro: enemy.aggro,
        screenX: worldToScreen(enemy.x, enemy.y, camera).x,
        screenY: worldToScreen(enemy.x, enemy.y, camera).y,
      })),
      portal: portalPoint
        ? {
            x: portalPoint.x,
            y: portalPoint.y,
            screenX: worldToScreen(portalPoint.x, portalPoint.y, camera).x,
            screenY: worldToScreen(portalPoint.x, portalPoint.y, camera).y,
          }
        : null,
      dungeonEntered: this.dungeonEntered,
      patrolKills: player?.kills ?? 0,
      sha: this.sha,
      errors: [...this.errors],
    };
  }
}
