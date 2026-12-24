export type Facing = "n" | "s" | "e" | "w";

export interface AtlasFrame {
  frame: { x: number; y: number; w: number; h: number };
  cell: { x: number; y: number; w: number; h: number };
  extrude: number;
  tileSize: number;
}

export interface AtlasJson {
  frames: Record<string, AtlasFrame>;
  meta: {
    image: string;
    extrude: number;
    cellSize: number;
    tileSize: number;
    tileset: string;
  };
}

export interface LoadedAtlas {
  id: string;
  image: HTMLImageElement;
  json: AtlasJson;
}

export interface SpriteAtlasFrame {
  image: HTMLImageElement;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SpriteAtlasJson {
  image: string;
  frames: Record<string, { x: number; y: number; w: number; h: number }>;
  meta: {
    image: string;
    frames: number;
    frameWidth: number;
    frameHeight: number;
    cols: number;
    rows: number;
  };
}

export const SPRITE_ATLAS_IDS = ["chemist", "chassis_base", "bulwark", "mantis", "symbiont", "foreman_vex"] as const;
export type SpriteAtlasId = (typeof SPRITE_ATLAS_IDS)[number];

export interface VisualAssets {
  ready: boolean;
  paletteHex: string[];
  frames: Map<string, SpriteAtlasFrame>;
  spriteAtlases: Record<SpriteAtlasId, { image: HTMLImageElement; json: SpriteAtlasJson }>;
  atlases: {
    salvage_basin: LoadedAtlas;
    pumphouse_04: LoadedAtlas;
    contaminated_water: LoadedAtlas;
  };
}

const ASSET_ROOT = "./assets";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Failed to load ${src}`));
    image.src = src;
  });
}

async function loadJson<T>(src: string): Promise<T> {
  const response = await fetch(src, { cache: "no-store" });
  if (!response.ok) throw new Error(`Failed to load ${src}`);
  return (await response.json()) as T;
}

export function formSpriteKind(form: "base" | "combat" | "mantis" | "symbiont"): "chassis_base" | "bulwark" | "mantis" | "symbiont" {
  if (form === "combat") return "bulwark";
  if (form === "mantis") return "mantis";
  if (form === "symbiont") return "symbiont";
  return "chassis_base";
}

let loaded: VisualAssets | null = null;
let loading: Promise<VisualAssets> | null = null;

export function getVisualAssets(): VisualAssets | null {
  return loaded;
}

export async function loadVisualAssets(): Promise<VisualAssets> {
  if (loaded) return loaded;
  if (loading) return loading;
  loading = (async () => {
    const paletteText = await fetch(`${ASSET_ROOT}/palette.hex`, { cache: "no-store" }).then((response) => {
      if (!response.ok) throw new Error("Failed to load palette.hex");
      return response.text();
    });
    const paletteHex = paletteText
      .split(/\s+/)
      .map((entry) => entry.trim().replace("#", "").toUpperCase())
      .filter(Boolean);
    if (paletteHex.length !== 39) {
      throw new Error(`Locked palette must contain 39 colors, found ${paletteHex.length}`);
    }

    const frames = new Map<string, SpriteAtlasFrame>();
    const spriteAtlases = {} as Record<SpriteAtlasId, { image: HTMLImageElement; json: SpriteAtlasJson }>;
    await Promise.all(
      SPRITE_ATLAS_IDS.map(async (id) => {
        const json = await loadJson<SpriteAtlasJson>(`${ASSET_ROOT}/sprites/atlases/${id}.json`);
        const image = await loadImage(`${ASSET_ROOT}/sprites/atlases/${id}.png`);
        spriteAtlases[id] = { image, json };
        for (const [path, rect] of Object.entries(json.frames)) {
          frames.set(path, { image, x: rect.x, y: rect.y, w: rect.w, h: rect.h });
        }
      }),
    );

    const loadAtlas = async (id: "salvage_basin" | "pumphouse_04" | "contaminated_water"): Promise<LoadedAtlas> => {
      const json = await loadJson<AtlasJson>(`${ASSET_ROOT}/tilesets/${id}/${id}_atlas.json`);
      const image = await loadImage(`${ASSET_ROOT}/tilesets/${id}/${id}_extruded_2px.png`);
      return { id, image, json };
    };

    loaded = {
      ready: true,
      paletteHex,
      frames,
      spriteAtlases,
      atlases: {
        salvage_basin: await loadAtlas("salvage_basin"),
        pumphouse_04: await loadAtlas("pumphouse_04"),
        contaminated_water: await loadAtlas("contaminated_water"),
      },
    };
    return loaded;
  })();
  return loading;
}

export function spriteFrame(path: string): SpriteAtlasFrame | null {
  return loaded?.frames.get(path) ?? null;
}

export function chemistSpritePath(
  anim: "idle" | "walk" | "death" | "cast_cryo" | "cast_thermite",
  facing: Facing,
  frame: number,
): string {
  const index = String(frame).padStart(2, "0");
  if (anim === "idle") return `sprites/chemist/idle/chemist_idle_${facing}_01.png`;
  if (anim === "walk") {
    if (facing === "w") return `sprites/chemist/idle/chemist_idle_w_01.png`;
    return `sprites/chemist/walk/chemist_walk_${facing}_${index}.png`;
  }
  if (anim === "death") {
    if (facing === "w") return `sprites/chemist/idle/chemist_idle_w_01.png`;
    return `sprites/chemist/death/chemist_death_${facing}_${index}.png`;
  }
  const kind = anim === "cast_cryo" ? "cryo" : "thermite";
  return `sprites/chemist/casts/chemist_cast_${kind}_${facing}_${index}.png`;
}

export function chassisSpritePath(
  form: "base" | "combat" | "mantis" | "symbiont",
  anim: "idle" | "attack" | "hit",
  facing: Facing,
  frame: number,
): string {
  const kind = formSpriteKind(form);
  const index = String(frame).padStart(2, "0");
  return `sprites/${kind}/${anim}/${kind}_${anim}_${facing}_${index}.png`;
}

export function vexSpritePath(
  anim: "idle" | "attack_hose" | "attack_wrench" | "hit",
  facing: Facing,
  frame: number,
): string {
  const index = String(frame).padStart(2, "0");
  return `sprites/foreman_vex/${anim}/vex_${anim}_${facing}_${index}.png`;
}
