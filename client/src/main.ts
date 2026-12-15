import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { Vector3, Color3, Color4 } from "@babylonjs/core/Maths/math";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import { HDRCubeTexture } from "@babylonjs/core/Materials/Textures/hdrCubeTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { SceneLoader } from "@babylonjs/core/Loading/sceneLoader";
import { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";
import "@babylonjs/core/Materials/Textures/Loaders/hdrTextureLoader";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import "@babylonjs/core/Rendering/depthRendererSceneComponent";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import "@babylonjs/core/Meshes/instancedMesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/loaders/glTF";
import "@shoelace-style/shoelace/dist/themes/dark.css";
import { setBasePath } from "@shoelace-style/shoelace/dist/utilities/base-path.js";
import "@shoelace-style/shoelace/dist/components/button/button.js";
import "@shoelace-style/shoelace/dist/components/icon/icon.js";
import "@shoelace-style/shoelace/dist/components/icon-button/icon-button.js";
import "@shoelace-style/shoelace/dist/components/tooltip/tooltip.js";
import "@shoelace-style/shoelace/dist/components/drawer/drawer.js";
import "@shoelace-style/shoelace/dist/components/card/card.js";
import "@shoelace-style/shoelace/dist/components/badge/badge.js";
import "@shoelace-style/shoelace/dist/components/avatar/avatar.js";
setBasePath("/shoelace");
import "@babylonjs/core/Culling/ray";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";

const COLS = 15, ROWS = 15, TILE = 1.4;
const canvas = document.getElementById("scene") as HTMLCanvasElement;
const engine = new Engine(canvas, true, { antialias: true });
const scene = new Scene(engine);
scene.clearColor = new Color4(0.6, 0.7, 0.8, 1);
scene.fogMode = Scene.FOGMODE_EXP2;
scene.fogColor = new Color3(0.72, 0.78, 0.84);
scene.fogDensity = 0.006;

// Seeded rng so the map is stable between reloads
let seed = 1337;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// Sky + IBL (Poly Haven, CC0)
const hdr = new HDRCubeTexture("/assets/sky.hdr", scene, 512);
scene.environmentTexture = hdr;
scene.environmentIntensity = 0.9;
scene.createDefaultSkybox(hdr, true, 1000, 0.15);

// Camera: tilted view of the board, like the mockup
const cam = new ArcRotateCamera("cam", -Math.PI / 2, 1.0, 27, new Vector3(0, 0, -2.5), scene);
cam.lowerRadiusLimit = 16; cam.upperRadiusLimit = 44;
cam.lowerBetaLimit = 0.5; cam.upperBetaLimit = 1.15;
cam.lowerAlphaLimit = -Math.PI / 2 - 0.5; cam.upperAlphaLimit = -Math.PI / 2 + 0.5;
cam.panningSensibility = 0; cam.wheelPrecision = 20;
cam.fov = 0.7;
cam.attachControl(canvas, true);

// Lights
const hemi = new HemisphericLight("hemi", new Vector3(0, 1, 0), scene);
hemi.intensity = 0.25;
const sun = new DirectionalLight("sun", new Vector3(-0.5, -1, 0.6), scene);
sun.position = new Vector3(20, 40, -20);
sun.intensity = 2.2;
sun.shadowMinZ = 1; sun.shadowMaxZ = 120;
const shadows = new ShadowGenerator(2048, sun);
shadows.useBlurExponentialShadowMap = true;
shadows.blurKernel = 16;
shadows.bias = 0.0005;

// Ground (Poly Haven aerial_grass_rock, CC0)
const ground = MeshBuilder.CreateGround("ground", { width: 140, height: 140, subdivisions: 250 }, scene);
const gm = new PBRMaterial("gm", scene);
const tex = (f: string) => { const t = new Texture(`/assets/ground/${f}.jpg`, scene); t.uScale = t.vScale = 28; return t; };
gm.albedoTexture = tex("diff");
gm.bumpTexture = tex("nor");
gm.metallicTexture = tex("rough");
gm.useRoughnessFromMetallicTextureGreen = true;
gm.useMetallnessFromMetallicTextureBlue = false;
gm.metallic = 0; gm.roughness = 1;
ground.material = gm;
ground.receiveShadows = true;

// Board overlay: translucent grid with thin lines
const W = COLS * TILE, H = ROWS * TILE;
const boardCenter = new Vector3(0, 0.03, 0);
const TEX = 2048;
const gridTex = new DynamicTexture("grid", { width: TEX, height: TEX }, scene, true);
{
  const c = gridTex.getContext() as CanvasRenderingContext2D;
  const s = TEX / COLS;
  c.clearRect(0, 0, TEX, TEX);
  for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) {
    c.fillStyle = (x + y) % 2 ? "rgba(225, 218, 180, 0.05)" : "rgba(40, 38, 28, 0.04)";
    c.fillRect(x * s, y * s, s, s);
  }
  c.strokeStyle = "rgba(255,255,255,0.7)"; c.lineWidth = 0.8 * (TEX / 1024);
  for (let i = 0; i <= COLS; i++) {
    c.beginPath(); c.moveTo(i * s, 0); c.lineTo(i * s, TEX); c.stroke();
    c.beginPath(); c.moveTo(0, i * s); c.lineTo(TEX, i * s); c.stroke();
  }
  c.strokeStyle = "rgba(255,255,255,0.95)"; c.lineWidth = 2 * (TEX / 1024); c.strokeRect(0, 0, TEX, TEX);
  gridTex.hasAlpha = true; gridTex.update();
}
const board = MeshBuilder.CreateGround("board", { width: W, height: H, subdivisions: 150 }, scene);
board.position = boardCenter;
const bm = new StandardMaterial("bm", scene);
bm.diffuseTexture = gridTex; bm.useAlphaFromDiffuseTexture = true;
bm.emissiveColor = new Color3(0.25, 0.25, 0.25); bm.specularColor = Color3.Black();
bm.zOffset = -2;
board.material = bm; board.receiveShadows = true;

// Terrain map, written top (enemy side) to bottom (player side).
// . grass  r road  m mud  w pond  s swamp  v valley  f forest  h hill
const TERRAIN = [
  "...............",
  "...............",
  ".hhh...........",
  "hhhhh..........",
  "hhhhh.......fff",
  ".hhh........fff",
  ".............ff",
  "..............f",
  "..............f",
  "...........hhh.",
  "...........hhhh",
  "...........hhhh",
  "...........hhh.",
  "...............",
  "...............",
].reverse();
const terrainAt = (cx: number, cy: number) => TERRAIN[cy][cx];
const terrainCells = (t: string) => {
  const out: [number, number][] = [];
  for (let cy = 0; cy < ROWS; cy++) for (let cx = 0; cx < COLS; cx++) if (terrainAt(cx, cy) === t) out.push([cx, cy]);
  return out;
};
const cellPos = (cx: number, cy: number) => [(cx - (COLS - 1) / 2) * TILE, (cy - (ROWS - 1) / 2) * TILE];

const CELL_HEIGHT: Record<string, number> = { h: 2.2, v: -1.2, w: -0.3, s: -0.12 };
const rawH = (cx: number, cy: number) =>
  cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS ? 0 : CELL_HEIGHT[terrainAt(cx, cy)] ?? 0;
// Box-blur the per-cell heights so hills and valleys have wide, gentle slopes
let heightGrid = Array.from({ length: ROWS }, (_, cy) => Array.from({ length: COLS }, (_, cx) => rawH(cx, cy)));
for (let pass = 0; pass < 3; pass++) {
  const g = heightGrid;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= COLS || y >= ROWS ? 0 : g[y][x]);
  heightGrid = g.map((row, y) =>
    row.map((_, x) => {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += at(x + dx, y + dy);
      return sum / 9;
    })
  );
}
const cellH = (cx: number, cy: number) => (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS ? 0 : heightGrid[cy][cx]);
const smooth = (t: number) => t * t * (3 - 2 * t);
// Smooth height field: bilinear blend of per-cell heights, fading to 0 outside the board
function heightAt(x: number, z: number) {
  const fx = x / TILE + (COLS - 1) / 2, fz = z / TILE + (ROWS - 1) / 2;
  const x0 = Math.floor(fx), z0 = Math.floor(fz);
  const tx = smooth(fx - x0), tz = smooth(fz - z0);
  const top = cellH(x0, z0) * (1 - tx) + cellH(x0 + 1, z0) * tx;
  const bot = cellH(x0, z0 + 1) * (1 - tx) + cellH(x0 + 1, z0 + 1) * tx;
  return top * (1 - tz) + bot * tz;
}
function displace(m: Mesh, offset: number) {
  const pos = m.getVerticesData(VertexBuffer.PositionKind)!;
  const idx = m.getIndices()!;
  for (let i = 0; i < pos.length; i += 3) pos[i + 1] = heightAt(pos[i] + m.position.x, pos[i + 2] + m.position.z) + offset;
  const nor = new Float32Array(pos.length);
  VertexData.ComputeNormals(pos, idx, nor);
  m.setVerticesData(VertexBuffer.PositionKind, pos, true);
  m.setVerticesData(VertexBuffer.NormalKind, nor, true);
  m.refreshBoundingInfo();
  m.position.y = 0;
}

{
  const tTex = new DynamicTexture("terrainTex", { width: 2048, height: 2048 }, scene, true);
  const c = tTex.getContext() as CanvasRenderingContext2D;
  const s = 2048 / COLS;
  c.clearRect(0, 0, 2048, 2048);
  const paint = (t: string, fill: string, inner?: string) => {
    for (const [cx, cy] of terrainCells(t)) {
      // texture v runs opposite to cell y
      const px = cx * s, py = (ROWS - 1 - cy) * s;
      c.filter = "blur(14px)";
      c.fillStyle = fill;
      c.beginPath(); c.roundRect(px - 6, py - 6, s + 12, s + 12, 50); c.fill();
      if (inner) {
        c.filter = "blur(24px)"; c.fillStyle = inner;
        c.beginPath(); c.roundRect(px + s * 0.2, py + s * 0.2, s * 0.6, s * 0.6, 40); c.fill();
      }
    }
  };
  paint("r", "rgba(150,122,84,0.92)", "rgba(172,146,104,0.7)");
  paint("m", "rgba(66,46,30,0.92)", "rgba(46,32,22,0.8)");
  paint("w", "rgba(36,88,120,0.95)", "rgba(70,140,170,0.75)");
  paint("v", "rgba(72,58,36,0.55)");
  paint("s", "rgba(58,72,38,0.93)", "rgba(34,50,30,0.85)");
  paint("f", "rgba(24,52,20,0.55)");
  c.filter = "none";
  tTex.hasAlpha = true; tTex.update();
  const tPlane = MeshBuilder.CreateGround("terrain", { width: W, height: H, subdivisions: 150 }, scene);
  tPlane.position.y = 0.02;
  const tm = new StandardMaterial("tm", scene);
  tm.diffuseTexture = tTex; tm.useAlphaFromDiffuseTexture = true;
  tm.specularColor = new Color3(0.15, 0.15, 0.15); tm.zOffset = -1;
  tPlane.material = tm; tPlane.receiveShadows = true;
  // Coarse far-field ground follows the height field too (slightly lower so the detailed patch always covers it)
  const gpos0 = ground.getVerticesData(VertexBuffer.PositionKind)!;
  const guv = ground.getVerticesData(VertexBuffer.UVKind)!;
  // Detailed, displaced patch under the board; matches the flat ground's UV mapping so textures line up
  const gpos = gpos0;
  const slope = (axis: number, uvAxis: number) => {
    for (let j = 1; j < 300; j++) {
      const d = gpos[j * 3 + axis] - gpos[axis];
      if (Math.abs(d) > 1e-3) return { k: (guv[j * 2 + uvAxis] - guv[uvAxis]) / d, p0: gpos[axis], u0: guv[uvAxis] };
    }
    throw new Error("degenerate ground");
  };
  const su = slope(0, 0), sv = slope(2, 1);
  const patch = MeshBuilder.CreateGround("groundPatch", { width: W + 6, height: H + 6, subdivisions: 200 }, scene);
  const ppos = patch.getVerticesData(VertexBuffer.PositionKind)!;
  const puv = new Float32Array((ppos.length / 3) * 2);
  for (let i = 0, j = 0; i < ppos.length; i += 3, j += 2) {
    puv[j] = su.u0 + (ppos[i] - su.p0) * su.k;
    puv[j + 1] = sv.u0 + (ppos[i + 2] - sv.p0) * sv.k;
  }
  patch.setVerticesData(VertexBuffer.UVKind, puv, true);
  patch.material = gm; patch.receiveShadows = true;
  displace(patch, 0);
  displace(ground, -0.08);
  displace(board as Mesh, 0.1);
  displace(tPlane, 0.07);
  const water = new StandardMaterial("wm", scene);
  water.diffuseColor = new Color3(0.1, 0.3, 0.45); water.specularColor = new Color3(1, 1, 1); water.specularPower = 120; water.alpha = 0.4;
  const bog = new StandardMaterial("bog", scene);
  bog.diffuseColor = new Color3(0.16, 0.22, 0.1); bog.specularColor = new Color3(0.6, 0.6, 0.5); bog.specularPower = 60; bog.alpha = 0.6;
  const sheet = (name: string, cx: number, cy: number, y: number, mat: StandardMaterial) => {
    const p = MeshBuilder.CreateGround(name, { width: TILE * 1.1, height: TILE * 1.1 }, scene);
    const [x, z] = cellPos(cx, cy); p.position.set(x, y, z); p.material = mat;
  };
  for (const [cx, cy] of terrainCells("w")) sheet(`water_${cx}_${cy}`, cx, cy, -0.08, water);
  for (const [cx, cy] of terrainCells("s")) sheet(`bog_${cx}_${cy}`, cx, cy, -0.06, bog);
}

// Props (Poly Haven glTF, CC0)
type Prop = { name: string; count: number; scale: [number, number]; ring: [number, number]; shadow?: boolean };
const props: Prop[] = [
  { name: "pine_sapling_small", count: 14, scale: [1.5, 2.5], ring: [12, 50] },
  { name: "namaqualand_boulder_02", count: 5, scale: [0.75, 1.5], ring: [8.5, 25] },
  { name: "boulder_01", count: 4, scale: [0.75, 1.5], ring: [8.5, 30] },
  { name: "rock_07", count: 4, scale: [0.5, 1], ring: [8, 20] },
];

const inBoard = (x: number, z: number, m: number) => Math.abs(x) < W / 2 + m && Math.abs(z) < H / 2 + m;

// Terrain placed on board cells (kept out of the two deployment zones nearest each edge)
type Obstacle = { name: string; count: number; scale: [number, number] };
const obstacles: Obstacle[] = [
  { name: "namaqualand_boulder_02", count: 3, scale: [0.35, 0.5] },
  { name: "boulder_01", count: 2, scale: [0.3, 0.45] },
  { name: "rock_07", count: 3, scale: [0.3, 0.5] },
];
const usedCells = new Set<string>();
async function loadObstacle(o: Obstacle) {
  const res = await SceneLoader.ImportMeshAsync("", `/assets/models/${o.name}/`, `${o.name}.gltf`, scene);
  const root = res.meshes[0];
  root.setEnabled(false);
  for (let i = 0; i < o.count; i++) {
    let cx = 0, cy = 0, key = "", tries = 0;
    do {
      cx = Math.floor(rnd() * COLS); cy = 3 + Math.floor(rnd() * (ROWS - 6));
      key = `${cx},${cy}`;
    } while ((usedCells.has(key) || terrainAt(cx, cy) !== ".") && ++tries < 200);
    usedCells.add(key);
    const [x, z] = cellPos(cx, cy);
    const holder = root.clone(`${o.name}_in_${i}`, null)!;
    holder.setEnabled(true);
    const jx = x + (rnd() - 0.5) * 0.3, jz = z + (rnd() - 0.5) * 0.3;
    holder.position.set(jx, heightAt(jx, jz) + 0.05, jz);
    holder.scaling.scaleInPlace(o.scale[0] + rnd() * (o.scale[1] - o.scale[0]));
    holder.rotationQuaternion = null;
    holder.rotation.y = rnd() * Math.PI * 2;
    for (const c of holder.getChildMeshes()) shadows.addShadowCaster(c);
  }
}

async function loadForest() {
  const res = await SceneLoader.ImportMeshAsync("", "/assets/models/pine_sapling_small/", "pine_sapling_small.gltf", scene);
  const root = res.meshes[0];
  root.setEnabled(false);
  let n = 0;
  for (const [cx, cy] of terrainCells("f")) {
    const [x, z] = cellPos(cx, cy);
    for (let i = 0; i < 3; i++) {
      const holder = root.clone(`forest_${n++}`, null)!;
      holder.setEnabled(true);
      const jx = x + (rnd() - 0.5) * TILE * 0.8, jz = z + (rnd() - 0.5) * TILE * 0.8;
      holder.position.set(jx, heightAt(jx, jz), jz);
      holder.scaling.scaleInPlace(0.65 + rnd() * 0.45);
      holder.rotationQuaternion = null;
      holder.rotation.y = rnd() * Math.PI * 2;
      for (const c of holder.getChildMeshes()) shadows.addShadowCaster(c);
    }
  }
}

const RING = W / 2 - 8;
async function loadProp(p: Prop) {
  if (!p.count) return;
  const res = await SceneLoader.ImportMeshAsync("", `/assets/models/${p.name}/`, `${p.name}.gltf`, scene);
  const root = res.meshes[0];
  root.setEnabled(false);
  for (let i = 0; i < p.count; i++) {
    let x = 0, z = 0, tries = 0;
    do {
      const a = rnd() * Math.PI * 2;
      const r = p.ring[0] + RING + rnd() * (p.ring[1] - p.ring[0]);
      x = Math.cos(a) * r * 1.2; z = Math.sin(a) * r;
      tries++;
    } while ((inBoard(x, z, 1.5) || (z < -H / 2 - 1 && z > -H / 2 - 9 && Math.abs(x) < W / 2 + 6)) && tries < 40);
    const s = p.scale[0] + rnd() * (p.scale[1] - p.scale[0]);
    const holder = root.clone(`${p.name}_${i}`, null)!;
    holder.setEnabled(true);
    holder.position.set(x, 0, z);
    holder.scaling.scaleInPlace(s);
    holder.rotationQuaternion = null;
    holder.rotation.y = rnd() * Math.PI * 2;
    for (const c of holder.getChildMeshes()) shadows.addShadowCaster(c);
  }
}

const loading = Promise.all([loadForest().catch((e) => console.warn("forest failed", e)), ...obstacles.map((o) => loadObstacle(o).catch((e) => console.warn("obstacle failed", o.name, e))), ...props.map((p) => loadProp(p).catch((e) => console.warn("prop failed", p.name, e)))]);

const TANK_LENGTH = TILE * 0.675;
const tankTypes = {
  tiger: { name: "Tiger I", file: "tiger_i_pzkpfw_vi_ausf._e.glb", yaw: 0 },
  pershing: { name: "M26 Pershing", file: "m26_pershing.glb", yaw: Math.PI },
  t34: { name: "T-34", file: "t-34_85_tank.glb", yaw: Math.PI },
} as const;
type TankType = keyof typeof tankTypes;
function tankPortrait(type: TankType) {
  const image = document.createElement("img");
  image.src = `/assets/ui/${type}-portrait.png`;
  image.alt = "";
  image.draggable = false;
  return image;
}
const units: TransformNode[] = [];
const slots = [...document.querySelectorAll<HTMLElement>(".bench .slot")];
const reservedSlots = new Set<number>();
const sellTarget = document.getElementById("sellTarget")!;
const sellValueDisplay = sellTarget.querySelector<HTMLElement>(".sell-value")!;
const coinDisplay = document.getElementById("coins")!;
const shopStatus = document.getElementById("shopStatus")!;
let coins = 10;
function sellTank(unit: TransformNode) {
  const index = units.indexOf(unit);
  if (index < 0 || unit.metadata.team !== "player") throw new Error("Cannot sell an unowned tank");
  const name = tankTypes[unit.metadata.type as TankType].name;
  const value: number = unit.metadata.sellValue;
  units.splice(index, 1);
  const meshes = unit.getChildMeshes();
  for (const mesh of meshes) shadows.removeShadowCaster(mesh);
  meshes.find((mesh) => mesh.name === "ring")?.material?.dispose();
  unit.dispose();
  coins += value;
  coinDisplay.textContent = String(coins);
  shopStatus.textContent = `${name} sold for ${value} coins.`;
}
function refreshBench() {
  slots.forEach((el, i) => {
    const unit = units.find((u) => u.metadata.team === "player" && u.metadata.bench === i);
    const type: TankType | undefined = unit?.metadata.type;
    const name = type ? tankTypes[type].name : "";
    el.classList.toggle("filled", !!unit);
    el.replaceChildren(...(type ? [tankPortrait(type)] : []));
    el.title = name ? `${name} - drag to deploy` : "Empty bench slot";
  });
}
const DEPLOY_ROWS = 3; // player may place tanks on the first rows nearest their edge
function placeUnit(u: TransformNode, cx: number, cy: number) {
  const [x, z] = cellPos(cx, cy);
  u.position.set(x, heightAt(x, z) + 0.1, z);
  u.metadata.cx = cx; u.metadata.cy = cy;
}
type Loc = { cell: [number, number] } | { bench: number };
function setupDragging() {
  const zone = MeshBuilder.CreateGround("deployZone", { width: W, height: DEPLOY_ROWS * TILE, subdivisions: 60 }, scene);
  zone.position.z = cellPos(0, (DEPLOY_ROWS - 1) / 2)[1];
  displace(zone, 0.12);
  zone.isPickable = false; zone.setEnabled(false);
  const zm = new StandardMaterial("zoneMat", scene);
  zm.diffuseColor = zm.emissiveColor = new Color3(0.3, 0.7, 1); zm.alpha = 0.18; zm.disableLighting = true; zm.zOffset = -3;
  zone.material = zm;
  const target = MeshBuilder.CreateGround("dragTarget", { width: TILE * 0.96, height: TILE * 0.96 }, scene);
  target.isPickable = false; target.setEnabled(false);
  const tm = new StandardMaterial("targetMat", scene);
  tm.emissiveColor = new Color3(1, 1, 1); tm.disableLighting = true; tm.alpha = 0.35; tm.zOffset = -4;
  target.material = tm;

  const ghost = document.createElement("div");
  ghost.className = "ghost"; document.body.appendChild(ghost);

  const cellAt = (x: number, z: number): [number, number] => [
    Math.round(x / TILE + (COLS - 1) / 2), Math.round(z / TILE + (ROWS - 1) / 2),
  ];
  const inZone = (cx: number, cy: number) => cx >= 0 && cx < COLS && cy >= 0 && cy < DEPLOY_ROWS;
  const pickBoard = (x: number, y: number) => scene.pick(x, y, (m) => m === board)?.pickedPoint ?? null;
  const slotAt = (x: number, y: number) => slots.indexOf(document.elementFromPoint(x, y)?.closest(".slot") as HTMLElement);
  const overSell = (x: number, y: number) => sellTarget.contains(document.elementFromPoint(x, y));
  const occupant = (loc: Loc, except: TransformNode) =>
    units.find((u) => u !== except && u.metadata.team === "player" &&
      ("bench" in loc ? u.metadata.bench === loc.bench : u.metadata.bench === undefined && u.metadata.cx === loc.cell[0] && u.metadata.cy === loc.cell[1]));
  const place = (u: TransformNode, loc: Loc) => {
    if ("bench" in loc) {
      u.metadata.bench = loc.bench; u.metadata.cx = u.metadata.cy = -1; u.setEnabled(false);
    } else {
      u.metadata.bench = undefined; u.setEnabled(true); placeUnit(u, loc.cell[0], loc.cell[1]);
    }
  };
  let drag: { u: TransformNode; origin: Loc; fromBench: boolean } | null = null;
  const begin = (u: TransformNode, origin: Loc, fromBench: boolean) => {
    drag = { u, origin, fromBench };
    ghost.replaceChildren(tankPortrait(u.metadata.type as TankType));
    cam.detachControl();
    zone.setEnabled(true);
    document.body.classList.add("dragging");
  };
  const end = () => {
    drag = null;
    zone.setEnabled(false); target.setEnabled(false);
    ghost.style.display = "none";
    slots.forEach((el) => el.classList.remove("over"));
    sellTarget.classList.remove("over");
    sellValueDisplay.hidden = true;
    sellValueDisplay.textContent = "";
    sellTarget.setAttribute("aria-label", "Drag a tank here to sell it");
    cam.attachControl(canvas, true);
    document.body.classList.remove("dragging");
    refreshBench();
  };

  scene.onPointerObservable.add((info) => {
    if (info.type !== PointerEventTypes.POINTERDOWN || (info.event as PointerEvent).button !== 0) return;
    let n: any = scene.pick(scene.pointerX, scene.pointerY, (m) => m.isPickable && m.isEnabled() && m !== board)?.pickedMesh;
    while (n && !(n.metadata && n.metadata.team)) n = n.parent;
    if (n?.metadata.team === "player") begin(n, { cell: [n.metadata.cx, n.metadata.cy] }, false);
  });

  slots.forEach((el, i) =>
    el.addEventListener("pointerdown", (e) => {
      const u = units.find((t) => t.metadata.bench === i);
      if (!u || e.button !== 0) return;
      begin(u, { bench: i }, true);
      ghost.style.display = "block";
      ghost.style.left = e.clientX + "px"; ghost.style.top = e.clientY + "px";
    })
  );

  addEventListener("pointermove", (e) => {
    if (!drag) return;
    const si = slotAt(e.clientX, e.clientY);
    const selling = overSell(e.clientX, e.clientY);
    slots.forEach((el, i) => el.classList.toggle("over", i === si));
    sellTarget.classList.toggle("over", selling);
    sellValueDisplay.hidden = !selling;
    sellValueDisplay.textContent = selling ? `+${drag.u.metadata.sellValue}` : "";
    sellTarget.setAttribute("aria-label", selling ? `Sell tank for ${drag.u.metadata.sellValue} coins` : "Drag a tank here to sell it");
    const p = selling ? null : pickBoard(e.clientX, e.clientY);
    let cell: [number, number] | null = null;
    if (p && si < 0) {
      const c = cellAt(p.x, p.z);
      if (inZone(c[0], c[1])) cell = c;
    }
    if (!drag.fromBench) {
      if (si >= 0 || !p) {
        // over the bench: show the tank as a ghost instead of in the world
        drag.u.setEnabled(false);
        ghost.style.display = "block";
      } else {
        drag.u.setEnabled(true);
        ghost.style.display = "none";
        drag.u.position.set(p.x, p.y + 0.35, p.z);
      }
    }
    ghost.style.left = e.clientX + "px"; ghost.style.top = e.clientY + "px";
    target.setEnabled(!!cell);
    if (cell) {
      const [tx, tz] = cellPos(cell[0], cell[1]);
      target.position.set(tx, heightAt(tx, tz) + 0.13, tz);
    }
  });

  addEventListener("pointerup", (e) => {
    if (!drag) return;
    const { u, origin } = drag;
    if (overSell(e.clientX, e.clientY)) {
      sellTank(u);
      end();
      return;
    }
    let dest: Loc = origin;
    const si = slotAt(e.clientX, e.clientY);
    if (si >= 0 && !reservedSlots.has(si)) dest = { bench: si };
    else {
      const p = pickBoard(e.clientX, e.clientY);
      if (p) {
        const c = cellAt(p.x, p.z);
        if (inZone(c[0], c[1])) dest = { cell: c };
      }
    }
    const other = occupant(dest, u);
    place(u, dest);
    if (other) place(other, origin);
    end();
  });

  addEventListener("pointercancel", () => {
    if (!drag) return;
    place(drag.u, drag.origin);
    end();
  });

  // Cursor hint over player tanks
  scene.onPointerObservable.add((info) => {
    if (drag || info.type !== PointerEventTypes.POINTERMOVE) return;
    let n: any = info.pickInfo?.pickedMesh;
    while (n && !(n.metadata && n.metadata.team)) n = n.parent;
    canvas.style.cursor = n?.metadata.team === "player" ? "grab" : "";
  });
  refreshBench();
}

const tankModels = new Map<TankType, Promise<TransformNode>>();
function loadTank(type: TankType): Promise<TransformNode> {
  const existing = tankModels.get(type);
  if (existing) return existing;
  const loading = importTank(type);
  tankModels.set(type, loading);
  loading.catch(() => tankModels.delete(type));
  return loading;
}

async function importTank(type: TankType) {
  const res = await SceneLoader.ImportMeshAsync("", `/assets/models/${type}/`, tankTypes[type].file, scene);
  const root = res.meshes[0];
  root.computeWorldMatrix(true);
  const { min, max } = root.getHierarchyBoundingVectors(true);
  const size = max.subtract(min);
  const base = new TransformNode(`${type}Base`, scene);
  root.parent = base;
  root.position.addInPlace(new Vector3(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2));
  const longX = size.x > size.z;
  base.rotation.y = (longX ? Math.PI / 2 : 0) + tankTypes[type].yaw;
  base.scaling.setAll(TANK_LENGTH / Math.max(size.x, size.z));
  base.setEnabled(false);
  return base;
}

function spawnTank(base: TransformNode, type: TankType, team: "player" | "enemy") {
  const unit = new TransformNode(`${type}_unit`, scene);
  unit.metadata = { team, type, sellValue: 2 };
  const inst = base.instantiateHierarchy(unit, { doNotInstantiate: false })!;
  inst.setEnabled(true);
  for (const m of inst.getChildMeshes()) shadows.addShadowCaster(m);
  const marker = MeshBuilder.CreateTorus("ring", { diameter: TILE * 0.45, thickness: 0.03, tessellation: 32 }, scene);
  marker.parent = unit; marker.position.y = 0.02;
  const mm = new StandardMaterial("ringMaterial", scene);
  mm.emissiveColor = team === "player" ? new Color3(0.3, 0.7, 1) : new Color3(1, 0.35, 0.3);
  mm.disableLighting = true;
  marker.material = mm;
  units.push(unit);
  return unit;
}

setupDragging();
loadTank("tiger").then((base) => {
  [2, 5, 7, 9, 12].forEach((c) => placeUnit(spawnTank(base, "tiger", "player"), c, 1));
  [3, 6, 8, 11].forEach((c) => {
    const unit = spawnTank(base, "tiger", "enemy");
    unit.rotation.y = Math.PI;
    placeUnit(unit, c, ROWS - 2);
  });
}).catch((e) => console.error("Tiger models failed to load", e));

const shopTanks: TankType[] = ["tiger", "pershing", "t34", "tiger", "pershing"];
document.querySelectorAll<HTMLButtonElement>(".shop-card").forEach((card, i) => {
  const type = shopTanks[i];
  const name = tankTypes[type].name;
  card.appendChild(tankPortrait(type));
  card.setAttribute("aria-label", `Add ${name} to bench`);
  card.title = name;
  card.addEventListener("click", async () => {
    const slot = slots.findIndex((_, index) =>
      !reservedSlots.has(index) && !units.some((u) => u.metadata.team === "player" && u.metadata.bench === index));
    if (slot < 0) {
      shopStatus.textContent = "Bench is full.";
      return;
    }
    reservedSlots.add(slot);
    card.disabled = true;
    shopStatus.textContent = `Loading ${name}...`;
    try {
      const base = await loadTank(type);
      const unit = spawnTank(base, type, "player");
      unit.metadata.bench = slot;
      unit.setEnabled(false);
      refreshBench();
      shopStatus.textContent = `${name} added to bench.`;
    } catch (error) {
      console.error(`Failed to load ${name}`, error);
      shopStatus.textContent = `Could not load ${name}. Please try again.`;
    } finally {
      reservedSlots.delete(slot);
      card.disabled = false;
    }
  });
});

const pipe = new DefaultRenderingPipeline("pipe", true, scene, [cam]);
pipe.fxaaEnabled = true;
pipe.bloomEnabled = true; pipe.bloomThreshold = 0.9; pipe.bloomWeight = 0.15;
pipe.imageProcessingEnabled = true;
pipe.imageProcessing.toneMappingEnabled = true;
pipe.imageProcessing.contrast = 1.15;
pipe.imageProcessing.vignetteEnabled = true;
pipe.imageProcessing.vignetteWeight = 2;

// Gentle idle camera drift
let t = 0;
scene.onBeforeRenderObservable.add(() => {
  t += engine.getDeltaTime() / 1000;
  if (!cam.inertialAlphaOffset) cam.alpha += Math.sin(t * 0.15) * 0.0002;
});

engine.runRenderLoop(() => scene.render());
addEventListener("resize", () => engine.resize());
loading.then(() => document.body.classList.add("ready"));
(window as any).__scene = scene;

const openDrawer = (btn: string, drawer: string) =>
  document.getElementById(btn)!.addEventListener("click", () => ((document.getElementById(drawer) as any).show()));
openDrawer("crewBtn", "crewDrawer");
openDrawer("itemsBtn", "itemsDrawer");
