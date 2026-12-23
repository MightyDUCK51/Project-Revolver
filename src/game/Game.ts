import { BUILD_SHA } from "../generated-sha";
import { getVisualAssets, loadVisualAssets, type Facing } from "./assets";
import { integerCanvasScale } from "./display";
import { createBoss, updateBoss } from "./boss";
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
import {
  applyHazard,
  clearHazard,
  clearHazards,
  createHazardRuntime,
  DECON_PAD,
  HAZARD_ZONES,
  tickHazards,
  type HazardRuntime,
} from "./hazards";
import { Hud } from "./hud";
import { Input } from "./input";
import { beatAt, INTRO_BEATS, introDuration } from "./intro";
import { addToInventory, createLoadout, equipItem, tickToast, unequipSlot } from "./loadout";
import { QA_LOOT_SEED, rollBossDrops, sampleTenDrops } from "./loot";
import { MINI_DUNGEON, SALVAGE_BASIN, worldSize } from "./maps";
import { BASIN_COMMS, BOSS_BARKS, PATROL_OVERHEARD, VOSS_AFTER_PATROL } from "./narrative";
import { angleTo, dist } from "./math";
import { LOCKED_PALETTE_HEX, VIEW_H, VIEW_W } from "./palette";
import {
  drawBoss,
  drawBursts,
  drawEnemies,
  drawIntro,
  drawLoot,
  drawPlayer,
  drawProjectiles,
  drawReticle,
  drawSelectorBackdrop,
  drawZone,
  finishCanvas,
  selectorBannerLines,
  followCamera,
  worldToScreen,
  type Camera,
} from "./render";
import { facingFromAngle, facingFromVector, spriteCatalog, type AnimClock, type SpritePose } from "./sprites";
import { sampleVisibleTiles, type DrawnTile } from "./tiles";
import { readQuerySeed } from "./rng";
import { applyDerivedStats, computeDerivedStats } from "./stats";
import type {
  BossState,
  ClassId,
  DebugState,
  DerivedStats,
  EnemyState,
  HazardId,
  LootDrop,
  LootSlot,
  PlayerState,
  SceneId,
  ZoneMap,
} from "./types";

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
  private hazards: HazardRuntime = createHazardRuntime();
  private loadout = createLoadout();
  private boss: BossState | null = null;
  private lootDrops: LootDrop[] = [];
  private seed: string;
  private bossKills = 0;
  private derived: DerivedStats | null = null;
  private lootSerial = 0;
  private comms: string | null = null;
  private commsTimer = 0;
  private bossBarkStart = false;
  private bossBarkHalf = false;
  private bossBarkDeath = false;
  private patrolHeard = false;
  private vossAfterPatrol = false;
  private deaths = 0;
  private lastDeathCause: "hazard" | "boss" | "combat" | null = null;
  private playerClock: AnimClock = {
    facing: "s",
    moving: false,
    attackTimer: 0,
    hitTimer: 0,
    deathTimer: 0,
    cast: null,
    time: 0,
  };
  private bossClock: AnimClock = {
    facing: "s",
    moving: false,
    attackTimer: 0,
    hitTimer: 0,
    deathTimer: 0,
    cast: null,
    time: 0,
  };
  private bossFacing: Facing = "s";
  private lastHp = 0;
  private lastBossHp = 0;
  private chemistDeathPending = false;
  private playerPose: SpritePose | null = null;
  private bossPose: SpritePose | null = null;
  private visibleTiles: DrawnTile[] = [];
  private assetsReady = false;

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D unavailable");
    this.canvas = canvas;
    this.ctx = ctx;
    this.ctx.imageSmoothingEnabled = false;
    this.canvas.style.imageRendering = "pixelated";
    this.input = new Input(canvas);
    this.hud = new Hud();
    this.seed = readQuerySeed(window.location.search) ?? `live-${Date.now()}`;
    const metaSha = document.querySelector('meta[name="revolver-sha"]')?.getAttribute("content");
    if (metaSha && metaSha !== "dev" && metaSha !== "unknown") this.sha = metaSha;
    this.hud.setSha(this.sha);
    this.bindUi();
    this.installErrorHooks();
    this.exposeDebug();
    this.fitStage();
    window.addEventListener("resize", () => this.fitStage());
    window.visualViewport?.addEventListener("resize", () => this.fitStage());
    void this.loadVersion();
  }

  async start(): Promise<void> {
    this.scene = "boot";
    this.introElapsed = 0;
    this.last = performance.now();
    requestAnimationFrame((now) => this.frame(now));
    try {
      await loadVisualAssets();
      this.assetsReady = true;
    } catch (error) {
      this.errors.push(error instanceof Error ? error.message : String(error));
    }
    this.scene = "intro";
    this.last = performance.now();
  }

  private bindUi(): void {
    document.getElementById("select-chassis")?.addEventListener("click", () => this.selectClass("chassis-shifter"));
    document.getElementById("select-chemist")?.addEventListener("click", () => this.selectClass("chemist"));
    this.hud.onToggleLoadout = () => {
      this.loadout.open = !this.loadout.open;
    };
    this.hud.onResetBoss = () => this.resetBossFight();
    this.hud.onEquip = (id) => this.equipLoot(id);
    this.hud.onUnequip = (slot) => this.unequipLoot(slot);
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
    const availW = window.visualViewport?.width ?? window.innerWidth;
    const availH = window.visualViewport?.height ?? window.innerHeight;
    const scale = integerCanvasScale(availW, availH, VIEW_W, VIEW_H);
    const cssW = VIEW_W * scale;
    const cssH = VIEW_H * scale;
    stage.style.width = `${cssW}px`;
    stage.style.height = `${cssH}px`;
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    if (this.canvas.width !== VIEW_W) this.canvas.width = VIEW_W;
    if (this.canvas.height !== VIEW_H) this.canvas.height = VIEW_H;
    this.ctx.imageSmoothingEnabled = false;
    stage.dataset.pixelScale = String(scale);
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
    this.hud.sync(this.scene, this.player, this.map?.name ?? null, {
      hazards: this.hazards.statuses,
      boss: this.boss,
      loadout: this.loadout,
      derived: this.derived,
      canResetBoss: this.scene === "dungeon" && Boolean(this.boss && !this.boss.alive),
      comms: this.comms,
    });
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
      boss: null,
    };
    this.dungeonEntered = false;
    this.hazards = createHazardRuntime();
    this.loadout = createLoadout();
    this.boss = null;
    this.lootDrops = [];
    this.bossKills = 0;
    this.scene = "basin";
    this.patrolHeard = false;
    this.vossAfterPatrol = false;
    this.deaths = 0;
    this.lastDeathCause = null;
    this.lastHp = this.player.hp;
    this.chemistDeathPending = false;
    this.playerClock = {
      facing: "s",
      moving: false,
      attackTimer: 0,
      hitTimer: 0,
      deathTimer: 0,
      cast: null,
      time: 0,
    };
    this.showComms(`${BASIN_COMMS.speaker}: ${BASIN_COMMS.line}`, 6);
    this.refreshStats();
    this.camera = followCamera(this.player, this.map);
  }

  private updatePlay(dt: number): void {
    const player = this.player;
    const map = this.map;
    const world = this.world;
    if (!player || !map || !world) return;

    if (this.input.consumeLoadoutToggle()) this.loadout.open = !this.loadout.open;
    tickToast(this.loadout, dt);
    this.tickComms(dt);

    if (!player.alive) {
      this.handleDeath(dt);
      return;
    }

    this.refreshStats();

    const mouse = this.input.canvasPoint();
    const worldMouse = { x: mouse.x + this.camera.x, y: mouse.y + this.camera.y };
    player.aimAngle = angleTo(player.x, player.y, worldMouse.x, worldMouse.y);

    const axis = this.input.axis();
    this.tickPlayerAnim(dt, axis);
    const speed = moveSpeedFor(player.classId, player.form) * player.moveMul;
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
    this.applySixthChamberClear();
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
    this.updateBasinStory();
    if (this.boss && world.boss) {
      updateBoss(this.boss, player, dt, world.bursts, (dx, dy) => this.moveBoss(dx, dy, map));
      this.tickBossAnim(dt, player);
      this.updateBossBarks();
      if (!this.boss.alive && this.lootDrops.length === 0) this.spawnBossLoot();
    }

    world.bursts = world.bursts
      .map((burst) => ({ ...burst, life: burst.life - dt }))
      .filter((burst) => burst.life > 0);

    tickHazards(this.hazards, player, dt, this.scene === "basin" || this.scene === "dungeon" ? this.scene : null);
    if (!player.alive) {
      this.handleDeath(0);
      return;
    }
    this.collectLoot();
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

  private moveBoss(dx: number, dy: number, map: ZoneMap): void {
    if (!this.boss) return;
    const size = worldSize(map);
    const next = moveWithCollision(this.boss.x, this.boss.y, dx, dy, this.boss.radius, map.walls, size.w, size.h);
    this.boss.x = next.x;
    this.boss.y = next.y;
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
    this.resetBossFight();
    this.scene = "dungeon";
    this.dungeonEntered = true;
    this.camera = followCamera(this.player, this.map);
  }

  private resetBossFight(): void {
    if (!this.player || !this.map || this.map.id !== "dungeon") return;
    const spawn = this.map.bossSpawn ?? { x: this.map.playerSpawn.x, y: this.map.playerSpawn.y - 64 };
    const repeat = this.bossKills > 0 || this.bossBarkDeath;
    this.boss = createBoss(spawn.x, spawn.y);
    this.lastBossHp = this.boss.hp;
    this.bossClock.time = 0;
    this.bossClock.hitTimer = 0;
    this.lootDrops = [];
    this.bossBarkStart = false;
    this.bossBarkHalf = false;
    this.bossBarkDeath = false;
    this.world = {
      player: this.player,
      enemies: [],
      projectiles: [],
      bursts: [],
      boss: this.boss,
    };
    this.player.x = this.map.playerSpawn.x;
    this.player.y = this.map.playerSpawn.y;
    this.showComms(repeat ? BOSS_BARKS.reset : BOSS_BARKS.start, 5);
    this.bossBarkStart = true;
  }

  private showComms(text: string, seconds: number): void {
    this.comms = text;
    this.commsTimer = seconds;
  }

  private tickComms(dt: number): void {
    if (this.commsTimer <= 0) return;
    this.commsTimer = Math.max(0, this.commsTimer - dt);
    if (this.commsTimer === 0) this.comms = null;
  }

  private updateBasinStory(): void {
    if (this.scene !== "basin" || !this.player) return;
    const living = this.basinEnemies.filter((enemy) => enemy.alive);
    if (!this.patrolHeard && living.length > 0) {
      const near = living.some(
        (enemy) => enemy.aggro || dist(this.player!.x, this.player!.y, enemy.x, enemy.y) < 96,
      );
      if (near && !this.comms) {
        this.showComms(PATROL_OVERHEARD, 8);
        this.patrolHeard = true;
      }
    }
    if (!this.vossAfterPatrol && this.basinEnemies.length > 0 && living.length === 0) {
      this.showComms(VOSS_AFTER_PATROL, 9);
      this.vossAfterPatrol = true;
    }
  }

  private updateBossBarks(): void {
    if (!this.boss) return;
    if (!this.bossBarkStart) {
      this.showComms(BOSS_BARKS.start, 5);
      this.bossBarkStart = true;
    }
    if (this.boss.alive && this.boss.hp <= this.boss.maxHp * 0.5 && !this.bossBarkHalf) {
      this.showComms(BOSS_BARKS.half, 5);
      this.bossBarkHalf = true;
    }
    if (!this.boss.alive && !this.bossBarkDeath) {
      this.showComms(BOSS_BARKS.defeat, 5);
      this.bossBarkDeath = true;
    }
  }

  private applySixthChamberClear(): void {
    const player = this.player;
    if (!player?.pendingHazardClear) return;
    player.pendingHazardClear = false;
    const status = this.hazards.statuses[0];
    if (!status) return;
    if (status.stacks > 1) status.stacks -= 1;
    else clearHazard(this.hazards, status.id);
    this.refreshStats();
  }

  private spawnBossLoot(): void {
    if (!this.player || !this.boss) return;
    this.bossKills += 1;
    const items = rollBossDrops(this.seed, this.player.classId, this.bossKills, 3);
    this.lootDrops = items.map((item, index) => {
      this.lootSerial += 1;
      return {
        id: `ground-${this.lootSerial}`,
        x: this.boss!.x + (index - 1) * 16,
        y: this.boss!.y + 18,
        item: { ...item, id: `${item.id}-k${this.bossKills}` },
        collected: false,
      };
    });
  }

  private collectLoot(): void {
    const player = this.player;
    if (!player) return;
    for (const drop of this.lootDrops) {
      if (drop.collected) continue;
      if (dist(player.x, player.y, drop.x, drop.y) <= 14) {
        drop.collected = true;
        addToInventory(this.loadout, drop.item);
      }
    }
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
      boss: null,
    };
    this.boss = null;
    this.lootDrops = [];
    this.scene = "basin";
    this.camera = followCamera(this.player, this.map);
  }

  private deathCause(): "hazard" | "boss" | "combat" {
    if (this.scene === "dungeon" && this.boss) return "boss";
    if (this.hazards.statuses.some((status) => status.id === "spore-mist")) return "hazard";
    return "combat";
  }

  private handleDeath(dt: number): void {
    const player = this.player;
    if (!player) return;
    if (player.classId !== "chemist") {
      this.respawn();
      return;
    }
    if (!this.chemistDeathPending) {
      this.chemistDeathPending = true;
      this.lastDeathCause = this.deathCause();
      this.playerClock.deathTimer = 0;
      this.playerClock.cast = null;
      this.playerClock.moving = false;
      this.playerClock.attackTimer = 0;
    }
    this.playerClock.deathTimer += dt;
    this.playerClock.cast = null;
    this.playerClock.moving = false;
    if (this.playerClock.deathTimer >= 1.8) this.respawn();
  }

  private respawn(): void {
    if (!this.player) return;
    if (!this.chemistDeathPending) this.lastDeathCause = this.deathCause();
    this.chemistDeathPending = false;
    this.deaths += 1;

    this.map = SALVAGE_BASIN;
    this.scene = "basin";
    this.boss = null;
    this.lootDrops = [];
    this.world = {
      player: this.player,
      enemies: this.basinEnemies,
      projectiles: [],
      bursts: [],
      boss: null,
    };

    const spawn = SALVAGE_BASIN.playerSpawn;
    this.player.x = spawn.x;
    this.player.y = spawn.y;
    this.player.spawnX = spawn.x;
    this.player.spawnY = spawn.y;
    this.player.alive = true;
    this.player.invuln = 1.2;
    this.player.cryo = 100;
    this.player.fire = 100;
    this.player.cooldowns = [0, 0, 0, 0, 0, 0];
    this.player.guard = 0;
    this.player.form = "base";
    this.player.radius = radiusFor(this.player.classId, "base");
    this.player.pendingHazardClear = false;
    this.player.jetShotTimer = 0;
    this.abilityLatch.clear();
    this.loadout.open = false;
    clearHazards(this.hazards);
    this.refreshStats();
    this.player.hp = this.player.maxHp || CLASS_KITS[this.player.classId].maxHp;
    this.lastHp = this.player.hp;
    this.playerClock.deathTimer = 0;
    this.playerClock.hitTimer = 0;
    this.playerClock.attackTimer = 0;
    this.playerClock.cast = null;
    this.camera = followCamera(this.player, this.map);
  }

  private tickPlayerAnim(dt: number, axis: { x: number; y: number }): void {
    const player = this.player;
    if (!player) return;
    this.playerClock.time += dt;
    this.playerClock.attackTimer = Math.max(0, this.playerClock.attackTimer - dt);
    this.playerClock.hitTimer = Math.max(0, this.playerClock.hitTimer - dt);
    this.playerClock.moving = axis.x !== 0 || axis.y !== 0;
    if (this.playerClock.moving) {
      this.playerClock.facing = facingFromVector(axis.x, axis.y, this.playerClock.facing);
    } else {
      this.playerClock.facing = facingFromAngle(player.aimAngle, this.playerClock.facing);
    }
    if (!player.alive) {
      this.playerClock.deathTimer += dt;
      this.playerClock.cast = null;
      return;
    }
    this.playerClock.deathTimer = 0;
    if (player.hp < this.lastHp - 0.01) this.playerClock.hitTimer = 0.3;
    this.lastHp = player.hp;
    if (player.classId === "chemist") {
      const cryoJet = (this.input.slotHeld(1) || this.input.mouseDown) && player.cryo > 0;
      const fireJet = this.input.slotHeld(2) && player.fire > 0;
      if (cryoJet) {
        this.playerClock.cast = "cryo";
        this.playerClock.attackTimer = 0.12;
      } else if (fireJet) {
        this.playerClock.cast = "thermite";
        this.playerClock.attackTimer = 0.12;
      } else if (this.input.slotHeld(3) && player.cryo >= 24) {
        this.playerClock.cast = "cryo";
        this.playerClock.attackTimer = 0.5;
      } else if (this.input.slotHeld(4) && player.fire >= 24) {
        this.playerClock.cast = "thermite";
        this.playerClock.attackTimer = 0.5;
      } else if (this.playerClock.attackTimer <= 0) {
        this.playerClock.cast = null;
      }
    } else if (
      this.input.slotHeld(1) ||
      this.input.slotHeld(2) ||
      this.input.slotHeld(3) ||
      this.input.slotHeld(4) ||
      this.input.slotHeld(6) ||
      this.input.mouseDown
    ) {
      this.playerClock.attackTimer = Math.max(this.playerClock.attackTimer, 0.28);
    }
  }

  private tickBossAnim(dt: number, player: PlayerState): void {
    if (!this.boss) return;
    this.bossClock.time += dt;
    this.bossClock.hitTimer = Math.max(0, this.bossClock.hitTimer - dt);
    this.bossClock.attackTimer = Math.max(0, this.bossClock.attackTimer - dt);
    this.bossFacing = facingFromVector(player.x - this.boss.x, player.y - this.boss.y, this.bossFacing);
    this.bossClock.facing = this.bossFacing;
    if (this.boss.hp < this.lastBossHp - 0.01) this.bossClock.hitTimer = 0.3;
    this.lastBossHp = this.boss.hp;
    if (this.boss.telegraph?.kind === "slam") this.bossClock.cast = "thermite";
    else if (this.boss.telegraph?.kind === "charge" || this.boss.chargeVx !== 0 || this.boss.chargeVy !== 0) {
      this.bossClock.cast = "cryo";
    } else this.bossClock.cast = null;
  }

  private refreshStats(): void {
    if (!this.player) return;
    this.derived = computeDerivedStats(this.player, this.loadout, this.hazards);
    applyDerivedStats(this.player, this.derived);
  }

  private equipLoot(id: string): boolean {
    if (!this.player) return false;
    const ok = equipItem(this.loadout, id, this.player.classId);
    this.refreshStats();
    return ok;
  }

  private unequipLoot(slot: LootSlot): void {
    unequipSlot(this.loadout, slot);
    this.refreshStats();
  }

  private grantSampleLoot(): void {
    if (!this.player) return;
    const sampleSeed = readQuerySeed(window.location.search) ?? QA_LOOT_SEED;
    const rolled = sampleTenDrops(sampleSeed, this.player.classId);
    for (const item of rolled) addToInventory(this.loadout, item);
    this.loadout.open = true;
    this.refreshStats();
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
    this.visibleTiles = sampleVisibleTiles(this.map, this.camera, this.time);
    drawBursts(ctx, this.world.bursts, this.camera);
    drawEnemies(ctx, this.world.enemies, this.camera);
    this.bossPose = this.boss ? drawBoss(ctx, this.boss, this.camera, this.bossClock, this.bossFacing) : null;
    drawLoot(ctx, this.lootDrops, this.camera, this.time);
    drawProjectiles(ctx, this.world.projectiles, this.camera);
    this.playerPose = drawPlayer(ctx, this.player, this.camera, this.playerClock);
    const mouse = this.input.canvasPoint();
    drawReticle(ctx, mouse.x, mouse.y);
    finishCanvas(ctx);
  }

  private exposeDebug(): void {
    const api = {
      getState: (): DebugState => this.snapshot(),
      getCanvasBox: () => this.canvas.getBoundingClientRect(),
      teleport: (x: number, y: number) => this.teleport(x, y),
      applyHazard: (id: HazardId) => {
        applyHazard(this.hazards, id);
        this.refreshStats();
      },
      clearHazards: () => {
        clearHazards(this.hazards);
        this.refreshStats();
      },
      resetBoss: () => this.resetBossFight(),
      sampleTenDrops: () => {
        this.grantSampleLoot();
        return this.loadout.inventory;
      },
      qaSeed: QA_LOOT_SEED,
      equipItem: (id: string) => this.equipLoot(id),
      unequipSlot: (slot: LootSlot) => this.unequipLoot(slot),
      collectLoot: () => {
        for (const drop of this.lootDrops) {
          if (!drop.collected) {
            drop.collected = true;
            addToInventory(this.loadout, drop.item);
          }
        }
      },
    };
    (window as unknown as { __REVOLVER__: typeof api }).__REVOLVER__ = api;
  }

  private teleport(x: number, y: number): void {
    if (!this.player) return;
    this.player.x = x;
    this.player.y = y;
    if (this.map) this.camera = followCamera(this.player, this.map);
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
    const zone = this.scene === "basin" || this.scene === "dungeon" ? this.scene : null;
    return {
      scene: this.scene,
      introBeat: beatAt(this.introElapsed).index,
      introElapsed: this.introElapsed,
      classId: player?.classId ?? null,
      form: player?.form ?? null,
      zone,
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
            alive: player.alive,
            screenX: worldToScreen(player.x, player.y, camera).x,
            screenY: worldToScreen(player.x, player.y, camera).y,
            damageMul: player.damageMul,
            moveMul: player.moveMul,
            takenMul: player.takenMul,
            cooldownRate: player.cooldownRate,
            resourceRate: player.resourceRate,
            exoticId: player.exoticId,
            exoticProcs: player.exoticProcs,
            projectileCount: this.world?.projectiles.length ?? 0,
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
      comms: this.comms,
      introTitle: beatAt(this.introElapsed).beat.title,
      introCaption: beatAt(this.introElapsed).beat.caption,
      selectorBanner: this.scene === "selector" ? selectorBannerLines() : null,
      pointer: this.input.canvasPoint(),
      pixelScale: Number(document.getElementById("stage")?.dataset.pixelScale ?? "1"),
      seed: this.seed,
      hazards: HAZARD_ZONES.map((hazard) => {
        const status = this.hazards.statuses.find((entry) => entry.id === hazard.id);
        const screen = worldToScreen(hazard.x, hazard.y, camera);
        return {
          id: hazard.id,
          name: hazard.name,
          x: hazard.x,
          y: hazard.y,
          radius: hazard.radius,
          screenX: screen.x,
          screenY: screen.y,
          active: Boolean(status),
          remaining: status?.remaining ?? 0,
          stacks: status?.stacks ?? 0,
          inside: status?.inside ?? false,
        };
      }),
      decon:
        zone === "basin"
          ? {
              x: DECON_PAD.x,
              y: DECON_PAD.y,
              radius: DECON_PAD.radius,
              screenX: worldToScreen(DECON_PAD.x, DECON_PAD.y, camera).x,
              screenY: worldToScreen(DECON_PAD.x, DECON_PAD.y, camera).y,
            }
          : null,
      boss: this.boss
        ? {
            id: this.boss.id,
            name: this.boss.name,
            x: this.boss.x,
            y: this.boss.y,
            hp: this.boss.hp,
            maxHp: this.boss.maxHp,
            alive: this.boss.alive,
            screenX: worldToScreen(this.boss.x, this.boss.y, camera).x,
            screenY: worldToScreen(this.boss.x, this.boss.y, camera).y,
            telegraph: this.boss.telegraph,
          }
        : null,
      lootDrops: this.lootDrops.map((drop) => ({
        id: drop.id,
        x: drop.x,
        y: drop.y,
        collected: drop.collected,
        rarity: drop.item.rarity,
        name: drop.item.name,
        screenX: worldToScreen(drop.x, drop.y, camera).x,
        screenY: worldToScreen(drop.x, drop.y, camera).y,
      })),
      inventory: this.loadout.inventory.map((item) => ({
        ...item,
        stats: { ...item.stats },
        perks: item.perks.map((perk) => ({ ...perk })),
      })),
      equipped: { ...this.loadout.equipped },
      loadoutOpen: this.loadout.open,
      lootToast: this.loadout.toast,
      bossKills: this.bossKills,
      derived: this.derived,
      deaths: this.deaths,
      lastDeathCause: this.lastDeathCause,
      visual: {
        assetsReady: this.assetsReady && Boolean(getVisualAssets()?.ready),
        paletteSize: LOCKED_PALETTE_HEX.length,
        playerSprite: this.playerPose
          ? {
              path: this.playerPose.path,
              anim: this.playerPose.anim,
              facing: this.playerPose.facing,
              frame: this.playerPose.frame,
              frames: this.playerPose.frames,
              width: this.playerPose.width,
              height: this.playerPose.height,
              pivotX: this.playerPose.pivotX,
              pivotY: this.playerPose.pivotY,
              mirrored: this.playerPose.mirrored,
              pivotScreenX: Math.round((player?.x ?? 0) - camera.x),
              pivotScreenY: Math.round((player?.y ?? 0) - camera.y),
            }
          : null,
        bossSprite: this.bossPose
          ? {
              path: this.bossPose.path,
              anim: this.bossPose.anim,
              facing: this.bossPose.facing,
              frame: this.bossPose.frame,
              frames: this.bossPose.frames,
              width: this.bossPose.width,
              height: this.bossPose.height,
              pivotX: this.bossPose.pivotX,
              pivotY: this.bossPose.pivotY,
              mirrored: this.bossPose.mirrored,
              pivotScreenX: Math.round((this.boss?.x ?? 0) - camera.x),
              pivotScreenY: Math.round((this.boss?.y ?? 0) - camera.y),
            }
          : null,
        tiles: this.visibleTiles,
        collision: map
          ? {
              wallCount: map.walls.length,
              portal: map.portal,
              exit: map.exit,
              hazards: HAZARD_ZONES.map((hazard) => ({
                id: hazard.id,
                x: hazard.x,
                y: hazard.y,
                radius: hazard.radius,
              })),
            }
          : null,
        catalog: spriteCatalog(),
      },
    };
  }
}
