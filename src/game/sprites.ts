import type { Facing } from "./assets";
import {
  chassisSpritePath,
  chemistSpritePath,
  spriteFrame,
  vexSpritePath,
} from "./assets";
import type { BossState, ClassId, FormId, PlayerState } from "./types";

export interface SpritePose {
  path: string;
  anim: string;
  facing: Facing;
  frame: number;
  frames: number;
  fps: number;
  width: number;
  height: number;
  pivotX: number;
  pivotY: number;
  mirrored: false;
}

export interface AnimClock {
  facing: Facing;
  moving: boolean;
  attackTimer: number;
  hitTimer: number;
  deathTimer: number;
  cast: "cryo" | "thermite" | null;
  time: number;
}

export function facingFromVector(dx: number, dy: number, fallback: Facing = "s"): Facing {
  if (dx === 0 && dy === 0) return fallback;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? "w" : "e";
  return dy < 0 ? "n" : "s";
}

export function facingFromAngle(angle: number, fallback: Facing = "s"): Facing {
  return facingFromVector(Math.cos(angle), Math.sin(angle), fallback);
}

function loopFrame(time: number, frames: number, fps: number): number {
  if (frames <= 1) return 1;
  return (Math.floor(time * fps) % frames) + 1;
}

function onceFrame(elapsed: number, frames: number, fps: number): number {
  return Math.min(frames, Math.floor(elapsed * fps) + 1);
}

export function chemistPose(player: PlayerState, clock: AnimClock): SpritePose {
  const facing = clock.facing;
  if (!player.alive) {
    const frames = facing === "w" ? 1 : 9;
    const frame = facing === "w" ? 1 : onceFrame(clock.deathTimer, 9, 5);
    return {
      path: chemistSpritePath("death", facing, frame),
      anim: facing === "w" ? "idle" : "death",
      facing,
      frame,
      frames,
      fps: 5,
      width: 32,
      height: 32,
      pivotX: 16,
      pivotY: 28,
      mirrored: false,
    };
  }
  if (clock.cast) {
    const frame = loopFrame(clock.time, 5, 10);
    const anim = clock.cast === "cryo" ? "cast_cryo" : "cast_thermite";
    return {
      path: chemistSpritePath(anim, facing, frame),
      anim,
      facing,
      frame,
      frames: 5,
      fps: 10,
      width: 32,
      height: 32,
      pivotX: 16,
      pivotY: 28,
      mirrored: false,
    };
  }
  if (clock.moving) {
    if (facing === "w") {
      return {
        path: chemistSpritePath("idle", "w", 1),
        anim: "idle",
        facing: "w",
        frame: 1,
        frames: 1,
        fps: 5,
        width: 32,
        height: 32,
        pivotX: 16,
        pivotY: 28,
        mirrored: false,
      };
    }
    const frame = loopFrame(clock.time, 9, 5);
    return {
      path: chemistSpritePath("walk", facing, frame),
      anim: "walk",
      facing,
      frame,
      frames: 9,
      fps: 5,
      width: 32,
      height: 32,
      pivotX: 16,
      pivotY: 28,
      mirrored: false,
    };
  }
  return {
    path: chemistSpritePath("idle", facing, 1),
    anim: "idle",
    facing,
    frame: 1,
    frames: 1,
    fps: 1,
    width: 32,
    height: 32,
    pivotX: 16,
    pivotY: 28,
    mirrored: false,
  };
}

export function chassisPose(player: PlayerState, clock: AnimClock): SpritePose {
  const form: FormId = player.form;
  const size = classSpriteSize(player.classId, form);
  const width = size.w;
  const height = size.h;
  const pivotX = size.pivotX;
  const pivotY = size.pivotY;
  const facing = clock.facing;
  let anim: "idle" | "attack" | "hit" = "idle";
  let frames = 4;
  let frame = loopFrame(clock.time, 4, 5);
  if (clock.hitTimer > 0) {
    anim = "hit";
    frames = 3;
    frame = onceFrame(0.3 - clock.hitTimer, 3, 10);
  } else if (clock.attackTimer > 0) {
    anim = "attack";
    frames = 5;
    frame = onceFrame(0.4 - clock.attackTimer, 5, 12);
  }
  return {
    path: chassisSpritePath(form, anim, facing, frame),
    anim: clock.moving && anim === "idle" ? "idle" : anim,
    facing,
    frame,
    frames,
    fps: anim === "idle" ? 5 : 12,
    width,
    height,
    pivotX,
    pivotY,
    mirrored: false,
  };
}

export function playerPose(player: PlayerState, clock: AnimClock): SpritePose {
  if (player.classId === "chemist") return chemistPose(player, clock);
  return chassisPose(player, clock);
}

export function vexPose(boss: BossState, clock: AnimClock, facing: Facing): SpritePose {
  let anim: "idle" | "attack_hose" | "attack_wrench" | "hit" = "idle";
  let frames = 4;
  let frame = loopFrame(clock.time, 4, 5);
  if (!boss.alive) {
    anim = "idle";
    frames = 4;
    frame = 1;
  } else if (boss.hitFlash > 0 || clock.hitTimer > 0) {
    anim = "hit";
    frames = 3;
    frame = onceFrame(0.3 - Math.max(clock.hitTimer, boss.hitFlash), 3, 10);
  } else if (boss.telegraph?.kind === "slam" || clock.cast === "thermite") {
    anim = "attack_wrench";
    frames = 5;
    const elapsed = boss.telegraph ? boss.telegraph.duration - boss.telegraph.remaining : 0.4 - clock.attackTimer;
    frame = onceFrame(Math.max(0, elapsed), 5, 6);
  } else if (boss.telegraph?.kind === "charge" || boss.chargeVx !== 0 || boss.chargeVy !== 0 || clock.cast === "cryo") {
    anim = "attack_hose";
    frames = 5;
    const elapsed = boss.telegraph ? boss.telegraph.duration - boss.telegraph.remaining : clock.time;
    frame = onceFrame(Math.max(0, elapsed), 5, 6);
  }
  return {
    path: vexSpritePath(anim, facing, frame),
    anim,
    facing,
    frame,
    frames,
    fps: anim === "idle" ? 5 : 6,
    width: 64,
    height: 64,
    pivotX: 32,
    pivotY: 56,
    mirrored: false,
  };
}

export function drawSprite(
  ctx: CanvasRenderingContext2D,
  pose: SpritePose,
  worldX: number,
  worldY: number,
  cameraX: number,
  cameraY: number,
): { x: number; y: number } {
  const frame = spriteFrame(pose.path);
  const pivotScreenX = Math.round(worldX - cameraX);
  const pivotScreenY = Math.round(worldY - cameraY);
  const dx = pivotScreenX - pose.pivotX;
  const dy = pivotScreenY - pose.pivotY;
  if (frame) {
    ctx.drawImage(frame.image, frame.x, frame.y, frame.w, frame.h, dx, dy, frame.w, frame.h);
  }
  return { x: pivotScreenX, y: pivotScreenY };
}

export function spriteCatalog(): {
  chemist: Record<string, string[]>;
  chassis_base: Record<string, string[]>;
  bulwark: Record<string, string[]>;
  mantis: Record<string, string[]>;
  symbiont: Record<string, string[]>;
  foreman_vex: Record<string, string[]>;
} {
  const facings: Facing[] = ["n", "s", "e", "w"];
  const chemist: Record<string, string[]> = { idle: [], walk: [], death: [], cast_cryo: [], cast_thermite: [] };
  for (const facing of facings) {
    chemist.idle!.push(chemistSpritePath("idle", facing, 1));
    if (facing === "w") {
      chemist.walk!.push(chemistSpritePath("walk", "w", 1));
      chemist.death!.push(chemistSpritePath("death", "w", 1));
    } else {
      for (let i = 1; i <= 9; i += 1) {
        chemist.walk!.push(chemistSpritePath("walk", facing, i));
        chemist.death!.push(chemistSpritePath("death", facing, i));
      }
    }
    for (let i = 1; i <= 5; i += 1) {
      chemist.cast_cryo!.push(chemistSpritePath("cast_cryo", facing, i));
      chemist.cast_thermite!.push(chemistSpritePath("cast_thermite", facing, i));
    }
  }
  const pack = (form: FormId) => {
    const out: Record<string, string[]> = { idle: [], attack: [], hit: [] };
    for (const facing of facings) {
      for (let i = 1; i <= 4; i += 1) out.idle!.push(chassisSpritePath(form, "idle", facing, i));
      for (let i = 1; i <= 5; i += 1) out.attack!.push(chassisSpritePath(form, "attack", facing, i));
      for (let i = 1; i <= 3; i += 1) out.hit!.push(chassisSpritePath(form, "hit", facing, i));
    }
    return out;
  };
  const vex: Record<string, string[]> = { idle: [], attack_hose: [], attack_wrench: [], hit: [] };
  for (const facing of facings) {
    for (let i = 1; i <= 4; i += 1) vex.idle!.push(vexSpritePath("idle", facing, i));
    for (let i = 1; i <= 5; i += 1) {
      vex.attack_hose!.push(vexSpritePath("attack_hose", facing, i));
      vex.attack_wrench!.push(vexSpritePath("attack_wrench", facing, i));
    }
    for (let i = 1; i <= 3; i += 1) vex.hit!.push(vexSpritePath("hit", facing, i));
  }
  return {
    chemist,
    chassis_base: pack("base"),
    bulwark: pack("combat"),
    mantis: pack("mantis"),
    symbiont: pack("symbiont"),
    foreman_vex: vex,
  };
}

export function classSpriteSize(classId: ClassId, form: FormId): { w: number; h: number; pivotX: number; pivotY: number } {
  if (classId === "chemist") return { w: 32, h: 32, pivotX: 16, pivotY: 28 };
  if (form === "combat" || form === "mantis") return { w: 48, h: 48, pivotX: 24, pivotY: 42 };
  return { w: 32, h: 32, pivotX: 16, pivotY: 28 };
}
