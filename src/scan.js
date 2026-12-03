// Polycam-scan (.glb) inladen en klaarmaken als speelwereld.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { computeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';

// BVH maakt raycasts op scans met honderdduizenden driehoeken snel genoeg.
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const loader = new GLTFLoader();

/** Leest een File (of ArrayBuffer) en geeft de gltf.scene terug. */
export function parseGlb(data) {
  return new Promise((resolve, reject) => {
    const go = buf => loader.parse(buf, '', gltf => resolve(gltf.scene), reject);
    if (data instanceof ArrayBuffer) return go(data);
    const rd = new FileReader();
    rd.onload = () => go(rd.result);
    rd.onerror = reject;
    rd.readAsArrayBuffer(data);
  });
}

/** Laadt een .glb van een URL (bijv. /kamer.glb uit de map public). */
export async function fetchGlb(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return parseGlb(await res.arrayBuffer());
}

/**
 * Zet de scan in `world`, vult `colliders` en geeft info terug.
 * Scans hebben de belichting al in de foto's zitten. We gebruiken toch een
 * materiaal dat op licht reageert, zodat de lampen (lights.js) lichtcirkels
 * en schaduwen kunnen geven. Het zachte basislicht zorgt dat de foto er
 * gewoon uitziet.
 */
export function prepareScan(root, world, colliders) {
  world.add(root);
  let bb = new THREE.Box3().setFromObject(root);
  let sz = bb.getSize(new THREE.Vector3());
  // Polycam exporteert in meters; is het groter dan 60, dan waren het centimeters
  if (Math.max(sz.x, sz.y, sz.z) > 60) root.scale.multiplyScalar(0.01);
  root.updateMatrixWorld(true);

  let tris = 0;
  root.traverse(o => {
    if (!o.isMesh) return;
    const old = o.material;
    o.material = new THREE.MeshStandardMaterial({
      map: old.map || null,
      color: old.map ? 0xffffff : (old.color || 0xcccccc),
      vertexColors: !!o.geometry.attributes.color,
      side: THREE.DoubleSide,
      roughness: 1, metalness: 0,
    });
    // Polycam levert vaak geen normalen mee; zonder normalen werkt licht niet
    if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
    o.castShadow = o.receiveShadow = true;
    if (o.material.map) o.material.map.encoding = THREE.sRGBEncoding;
    o.geometry.computeBoundsTree();
    const g = o.geometry;
    tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
    colliders.push(o);
  });

  bb = new THREE.Box3().setFromObject(root);
  sz = bb.getSize(new THREE.Vector3());
  return {
    size: sz,
    bounds: bb,
    triangles: Math.round(tris),
    spawn: findOpenFloor(bb, colliders),
    spawnDir: new THREE.Vector3(0, 0, -1),
  };
}

/**
 * Zoekt de plek met de meeste vrije vloer eromheen (het midden van de kamer).
 * Het midden van de bounding box is dat vaak niet: een gang of een hoek
 * maakt de box scheef.
 * We schieten op een raster van onder de vloer omhoog: de eerste treffer is
 * de vloer, of een meubel als daar geen vloer gescand is.
 */
function findOpenFloor(bb, colliders) {
  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  const step = 0.15, up = new THREE.Vector3(0, 1, 0);
  const nx = Math.ceil((bb.max.x - bb.min.x) / step), nz = Math.ceil((bb.max.z - bb.min.z) / step);

  // 1. hoogte van de eerste treffer per rastervak (of null bij een gat)
  const h = [];
  let floorY = Infinity;
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    ray.set(new THREE.Vector3(bb.min.x + (i + 0.5) * step, bb.min.y - 0.1, bb.min.z + (k + 0.5) * step), up);
    const hit = ray.intersectObjects(colliders, false)[0];
    const y = hit && Math.abs(hit.face.normal.clone().transformDirection(hit.object.matrixWorld).y) > 0.85 ? hit.point.y : null;
    h.push(y);
    if (y !== null) floorY = Math.min(floorY, y);
  }
  // 2. vloer = bijna net zo laag als het laagste punt
  const isFloor = (i, k) => i >= 0 && k >= 0 && i < nx && k < nz && h[i * nz + k] !== null && h[i * nz + k] < floorY + 0.08;

  // 3. per vloervak: hoe ver kun je in alle richtingen kijken voordat de vloer ophoudt?
  let best = null, bestScore = -1;
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    if (!isFloor(i, k)) continue;
    let d = 1;
    while (d < 20) {
      let ok = true;
      for (let a = -d; a <= d && ok; a++) ok = isFloor(i + a, k - d) && isFloor(i + a, k + d) && isFloor(i - d, k + a) && isFloor(i + d, k + a);
      if (!ok) break;
      d++;
    }
    if (d > bestScore) { bestScore = d; best = [i, k]; }
  }
  if (!best) return bb.getCenter(new THREE.Vector3());
  return new THREE.Vector3(bb.min.x + (best[0] + 0.5) * step, floorY + 0.05, bb.min.z + (best[1] + 0.5) * step);
}
