import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { blit, decodePng, encodePng } from "./png-rgba.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const spriteRoot = join(root, "public/assets/sprites");
const atlasRoot = join(spriteRoot, "atlases");

const SETS = [
  { id: "chemist", dir: "chemist" },
  { id: "chassis_base", dir: "chassis_base" },
  { id: "bulwark", dir: "bulwark" },
  { id: "mantis", dir: "mantis" },
  { id: "symbiont", dir: "symbiont" },
  { id: "foreman_vex", dir: "foreman_vex" },
];

function walkPngs(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkPngs(path));
    else if (entry.name.endsWith(".png")) out.push(path);
  }
  return out.sort();
}

mkdirSync(atlasRoot, { recursive: true });

for (const set of SETS) {
  const files = walkPngs(join(spriteRoot, set.dir));
  if (files.length === 0) throw new Error(`No sprites for ${set.id}`);
  const frames = files.map((file) => {
    const decoded = decodePng(readFileSync(file));
    return {
      key: `sprites/${relative(spriteRoot, file).replaceAll("\\", "/")}`,
      ...decoded,
    };
  });
  const frameW = frames[0].width;
  const frameH = frames[0].height;
  if (frames.some((frame) => frame.width !== frameW || frame.height !== frameH)) {
    throw new Error(`${set.id} frames are not uniform`);
  }
  const cols = Math.ceil(Math.sqrt(frames.length));
  const rows = Math.ceil(frames.length / cols);
  const atlasW = cols * frameW;
  const atlasH = rows * frameH;
  const pixels = Buffer.alloc(atlasW * atlasH * 4);
  const manifest = {
    image: `sprites/atlases/${set.id}.png`,
    frames: {},
    meta: {
      image: `sprites/atlases/${set.id}.png`,
      frames: frames.length,
      frameWidth: frameW,
      frameHeight: frameH,
      cols,
      rows,
    },
  };
  frames.forEach((frame, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = col * frameW;
    const y = row * frameH;
    blit(pixels, atlasW, frame.pixels, frameW, frameH, x, y);
    manifest.frames[frame.key] = { x, y, w: frameW, h: frameH };
  });
  writeFileSync(join(atlasRoot, `${set.id}.png`), encodePng(atlasW, atlasH, pixels));
  writeFileSync(join(atlasRoot, `${set.id}.json`), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`${set.id}: ${frames.length} frames -> ${atlasW}x${atlasH}`);
}
