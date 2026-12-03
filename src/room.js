// Nep-slaapkamer van blokken, zolang er nog geen Polycam-scan is geladen.
// Maten in meters. Alles wat de mier kan beklimmen gaat in `colliders`.
import * as THREE from 'three';

const ctx = { world: null, colliders: null };

function canvasTex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; if (rep) t.repeat.set(rep[0], rep[1]);
  t.anisotropy = 4; return t;
}
const floorTex = canvasTex(512, 512, (g, w, h) => {
  const cols = ['#a87a4f', '#9c6f45', '#b2865a', '#a17349'];
  for (let i = 0; i < 8; i++) { g.fillStyle = cols[i % 4]; g.fillRect(0, i * 64, w, 64);
    g.fillStyle = 'rgba(60,35,15,.5)'; g.fillRect(0, i * 64, w, 2); g.fillRect(((i * 197) % w), i * 64, 2, 64);
    for (let k = 0; k < 30; k++) { g.fillStyle = 'rgba(70,40,20,.08)'; g.fillRect(Math.random() * w, i * 64 + Math.random() * 64, 60 + Math.random() * 120, 1); } }
}, [4, 4]);
const rugTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#3c5a6e'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e8c58a'; g.lineWidth = 8; g.strokeRect(14, 14, w - 28, h - 28);
  g.fillStyle = '#c96f4a'; for (let y = 50; y < h - 40; y += 36) for (let x = 50; x < w - 40; x += 36) { g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); }
});
const wallTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#c9d3c0'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '90,100,80'},.05)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
}, [6, 3]);
const M = (color, extra) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.85 }, extra || {}));

function box(w, h, d, x, y, z, mat, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); (parent || ctx.world).add(m); ctx.colliders.push(m); return m;
}
function cyl(r, h, x, y, z, mat) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 16), mat);
  m.position.set(x, y, z); ctx.world.add(m); ctx.colliders.push(m); return m;
}

export function buildPlaceholderRoom(world, colliders) {
  ctx.world = world; ctx.colliders = colliders;
  const W = 4, D = 3.4, H = 2.6, T = 0.2; // inner size in meters
  box(W + 2 * T, T, D + 2 * T, 0, -T / 2, 0, M(0xffffff, { map: floorTex, roughness: 0.6 }));
  box(W + 2 * T, T, D + 2 * T, 0, H + T / 2, 0, M(0xf1ece2));
  const wall = M(0xffffff, { map: wallTex });
  box(W + 2 * T, H, T, 0, H / 2, -D / 2 - T / 2, wall);
  box(W + 2 * T, H, T, 0, H / 2, D / 2 + T / 2, wall);
  box(T, H, D, -W / 2 - T / 2, H / 2, 0, wall);
  box(T, H, D, W / 2 + T / 2, H / 2, 0, wall);
  // skirting
  const skirt = M(0xf4efe6);
  box(W, 0.08, 0.015, 0, 0.04, -D / 2 + 0.0075, skirt); box(W, 0.08, 0.015, 0, 0.04, D / 2 - 0.0075, skirt);
  // window on back wall
  box(1.3, 1.1, 0.04, 0.6, 1.45, -D / 2 + 0.02, M(0xbfe0f2, { emissive: 0x9cc9e6, emissiveIntensity: 0.55, roughness: 0.2 }));
  box(1.42, 0.06, 0.12, 0.6, 0.87, -D / 2 + 0.06, M(0xf4efe6));
  // rug
  box(1.8, 0.012, 1.2, 0.2, 0.006, 0.35, M(0xffffff, { map: rugTex }));
  // bed (against left wall)
  const wood = M(0x7a5232, { roughness: 0.7 });
  box(1.45, 0.3, 2.05, -W / 2 + 0.75, 0.15, -0.3, wood);
  box(1.4, 0.22, 2.0, -W / 2 + 0.75, 0.41, -0.3, M(0xf2f0ea));
  box(1.42, 0.06, 1.35, -W / 2 + 0.75, 0.55, 0.0, M(0x5b7fa6));
  box(0.55, 0.12, 0.35, -W / 2 + 0.45, 0.58, -1.05, M(0xffffff));
  box(0.55, 0.12, 0.35, -W / 2 + 1.07, 0.58, -1.05, M(0xffffff));
  box(1.45, 0.9, 0.08, -W / 2 + 0.75, 0.45, -1.36, wood);
  // nightstand + lamp
  box(0.45, 0.5, 0.4, -W / 2 + 1.75, 0.25, -1.45, wood);
  cyl(0.06, 0.03, -W / 2 + 1.75, 0.515, -1.45, M(0x2b2b2b));
  cyl(0.012, 0.28, -W / 2 + 1.75, 0.66, -1.45, M(0x2b2b2b));
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 0.16, 20, 1, true), M(0xf6d9a8, { side: THREE.DoubleSide, emissive: 0xf2b45a, emissiveIntensity: 0.5 }));
  shade.position.set(-W / 2 + 1.75, 0.84, -1.45); ctx.world.add(shade); ctx.colliders.push(shade);
  // desk (right wall) with legs
  const deskTop = M(0xd9c3a0, { roughness: 0.6 });
  box(1.3, 0.04, 0.65, W / 2 - 0.65, 0.75, -0.6, deskTop);
  for (const [dx, dz] of [[-0.6, -0.28], [0.6, -0.28], [-0.6, 0.28], [0.6, 0.28]]) cyl(0.022, 0.73, W / 2 - 0.65 + dx, 0.365, -0.6 + dz, M(0x333333));
  box(0.5, 0.32, 0.03, W / 2 - 0.65, 0.95, -0.85, M(0x1b1b1b)); // monitor
  box(0.08, 0.16, 0.06, W / 2 - 0.65, 0.84, -0.86, M(0x333333));
  // books on desk
  const bookCols = [0xc96f4a, 0x3c5a6e, 0xe8c58a, 0x6e8b5b, 0x8a4f6e];
  for (let i = 0; i < 5; i++) box(0.035, 0.2 + (i % 3) * 0.02, 0.15, W / 2 - 0.15 - i * 0.04, 0.87 + (i % 3) * 0.01, -0.75, M(bookCols[i]));
  // chair
  const chair = M(0x3c5a6e);
  box(0.45, 0.05, 0.45, W / 2 - 0.7, 0.45, 0.0, chair);
  box(0.45, 0.45, 0.05, W / 2 - 0.7, 0.7, 0.21, chair);
  for (const [dx, dz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) cyl(0.018, 0.43, W / 2 - 0.7 + dx, 0.215, dz, M(0x333333));
  // wardrobe (front-right)
  box(1.0, 2.1, 0.6, W / 2 - 0.5, 1.05, D / 2 - 0.3, M(0xe6ddcf));
  box(0.02, 1.9, 0.01, W / 2 - 0.5, 1.05, D / 2 - 0.605, M(0x9a8f80));
  cyl(0.012, 0.03, W / 2 - 0.55, 1.1, D / 2 - 0.62, M(0x8c7a5a)).rotation.x = Math.PI / 2;
  // ceiling lamp
  cyl(0.008, 0.4, 0, H - 0.2, 0, M(0x222222));
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 20, 14), M(0xfff2d0, { emissive: 0xffe2a8, emissiveIntensity: 1 }));
  bulb.position.set(0, H - 0.45, 0); ctx.world.add(bulb); ctx.colliders.push(bulb);
  // poster on front wall
  box(0.6, 0.85, 0.01, -0.6, 1.5, D / 2 - 0.005, M(0xffffff, { map: canvasTex(128, 180, (g, w, h) => {
    g.fillStyle = '#e8a33d'; g.fillRect(0, 0, w, h); g.fillStyle = '#22170b'; g.beginPath(); g.ellipse(64, 120, 22, 30, 0, 0, 7); g.fill();
    g.beginPath(); g.arc(64, 78, 14, 0, 7); g.fill(); g.beginPath(); g.arc(64, 50, 17, 0, 7); g.fill();
  }) }));
  return { spawn: new THREE.Vector3(0.4, 0, 0.9), spawnDir: new THREE.Vector3(0, 0, -1) };
}
