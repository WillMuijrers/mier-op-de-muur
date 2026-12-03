// Een eigen personage (.glb) in plaats van de mier.
// Zet een model in public/personage.glb en het spel gebruikt het automatisch.
//
// Veel gratis modellen hebben geen skelet, dus kunnen ze niet bewegen.
// Daarom maken we er zelf een ("auto-rig"):
//   1. Meet de vorm: waar houden de benen op (kruis), waar zitten de armen los van de romp?
//   2. Zet botten op de plekken van heupen, knieën, schouders, ellebogen, nek.
//   3. Koppel elk hoekpunt aan 1 of 2 botten (bij gewrichten zacht overvloeiend).
//   4. Elke frame draaien we de botten: stilstaan, lopen, rennen of vliegen.
// Werkt voor mensachtige modellen die rechtop staan met de armen omlaag.
import * as THREE from 'three';
import { fetchGlb } from './scan.js';

const V3 = THREE.Vector3;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Laadt het personage. Geeft een Group terug die je net als de mier kunt gebruiken. */
export async function loadCharacter(url) {
  const model = await fetchGlb(url);
  model.updateMatrixWorld(true);

  // Alles omrekenen naar "lichaamsmaat": voeten op y = 0, hoogte 1, midden op x = z = 0.
  const bb = new THREE.Box3().setFromObject(model);
  const H = bb.max.y - bb.min.y, c = bb.getCenter(new V3());
  const norm = new THREE.Matrix4().makeScale(1 / H, 1 / H, 1 / H)
    .multiply(new THREE.Matrix4().makeTranslation(-c.x, -bb.min.y, -c.z));

  const parts = [];
  let front = 0;
  model.traverse(o => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(norm, o.matrixWorld));
    if (o.material.map) o.material.map.encoding = THREE.sRGBEncoding;
    const isEye = /eye|oog/i.test(o.name);
    if (isEye) { geo.computeBoundingBox(); front += geo.boundingBox.getCenter(new V3()).z; }
    parts.push({ geo, material: o.material, count: geo.attributes.position.count, isEye });
  });
  // het grootste stuk is het lichaam
  parts.sort((a, b) => b.count - a.count);

  const pivot = new THREE.Group();
  if (front >= 0) pivot.rotation.y = Math.PI; // gezicht naar -Z, net als de mier

  const rig = buildRig(parts[0].geo);
  let animate;
  if (rig) {
    const body = new THREE.SkinnedMesh(parts[0].geo, parts[0].material);
    body.add(rig.root);
    body.updateMatrixWorld(true);
    body.bind(rig.skeleton);
    body.frustumCulled = false;
    pivot.add(body);
    // ogen, brillenglazen e.d. bewegen mee met het hoofd
    for (const p of parts.slice(1)) {
      p.geo.translate(-rig.headPos.x, -rig.headPos.y, -rig.headPos.z);
      const m = new THREE.Mesh(p.geo, p.material); m.frustumCulled = false;
      rig.bones.head.add(m);
    }
    animate = makeMotion(rig);
  } else {
    // geen bruikbare vorm gevonden: dan alleen deinen
    for (const p of parts) { const m = new THREE.Mesh(p.geo, p.material); m.frustumCulled = false; pivot.add(m); }
    let t = 0;
    animate = (dt, s) => {
      t += dt; const k = s.move ? 1 : 0;
      pivot.position.y = k * Math.abs(Math.sin(t * 11)) * 0.05;
      pivot.rotation.x = s.flying ? -0.5 : -k * 0.12;
    };
  }

  const g = new THREE.Group();
  g.add(pivot);
  g.userData = {
    legs: [],
    hideInFirstPerson: [pivot],          // in de kop-camera zie je jezelf niet
    eyeHeight: 0.88, eyeForward: 0.05,   // waar de kop-camera zit (in lichaamslengtes)
    behindDist: 3.2,                     // afstand achter-camera
    handHeight: 0.6,                     // waar het web uit komt
    walkSpeed: 1.6, sprintFactor: 2.6,   // een mens loopt rustiger dan een mier
    animate,
    rigged: !!rig,
  };
  return g;
}

// ---------------------------------------------------------------------------
// 1 + 2 + 3: vorm meten, botten plaatsen, hoekpunten koppelen
// ---------------------------------------------------------------------------
function buildRig(geo) {
  const pos = geo.attributes.position, n = pos.count;
  const P = i => [pos.getX(i), pos.getY(i), pos.getZ(i)];

  // Meet per hoogteschijf waar de vorm "uit elkaar valt" in losse stukken.
  const slices = [];
  for (let s = 0; s < 50; s++) slices.push([]);
  for (let i = 0; i < n; i++) { const [x, y] = P(i); slices[Math.min(49, Math.floor(y * 50))].push(x); }
  const gaps = slices.map(xs => {
    xs.sort((a, b) => a - b);
    const out = []; for (let i = 1; i < xs.length; i++) if (xs[i] - xs[i - 1] > 0.015) out.push([xs[i - 1], xs[i]]);
    return out;
  });
  // kruis: het hoogste punt (onder de helft) waar nog een gat precies in het midden zit
  let crotch = 0;
  for (let s = 0; s < 30; s++) if (gaps[s].some(([a, b]) => a < 0 && b > 0)) crotch = (s + 1) / 50;
  // armen: schijven boven het kruis met een gat aan beide kanten van het midden
  let armTop = 0, armBottom = 1, armGap = 0, k = 0;
  for (let s = 15; s < 45; s++) {
    const side = gaps[s].filter(([a, b]) => Math.abs(a + b) / 2 > 0.05);
    if (side.length >= 2) { armTop = Math.max(armTop, (s + 1) / 50); armBottom = Math.min(armBottom, s / 50); armGap += side.reduce((t, [a, b]) => t + Math.abs(a + b) / 2, 0) / side.length; k++; }
  }
  if (crotch < 0.3 || crotch > 0.6 || k < 4 || armTop < crotch + 0.1) return null; // geen rechtopstaand figuur met armen omlaag
  armGap /= k; // hoe ver van het midden de grens romp/arm ligt

  // gewrichten (verhoudingen van een gewoon mensenlichaam, vastgeprikt op wat we gemeten hebben)
  const hipY = crotch + 0.03, kneeY = crotch * 0.56, ankleY = crotch * 0.1;
  const shoulderY = armTop + 0.09, wristY = armBottom + 0.075, elbowY = (shoulderY + wristY) / 2 + 0.02;
  const neckY = shoulderY + 0.06, spineY = (hipY + shoulderY) / 2, chestY = shoulderY - 0.08;

  // gemiddelde x en z van hoekpunten in een gebied, om botten in het midden van een ledemaat te zetten
  const mean = (test, fallback) => {
    let sx = 0, sz = 0, m = 0;
    for (let i = 0; i < n; i++) { const [x, y, z] = P(i); if (test(x, y)) { sx += x; sz += z; m++; } }
    return m ? [sx / m, sz / m] : fallback;
  };
  const near = (y0, d) => y => Math.abs(y - y0) < d;
  const legX = s => mean((x, y) => s * x > 0.005 && near(kneeY, 0.04)(y), [s * 0.06, 0]);
  const armX = s => mean((x, y) => s * x > armGap && near(elbowY, 0.04)(y), [s * 0.16, 0]);
  const torsoZ = y0 => mean((x, y) => Math.abs(x) < armGap && near(y0, 0.03)(y), [0, 0])[1];

  // botten maken; positie in "lichaamsmaat", daarna omrekenen naar t.o.v. de ouder
  const bones = {}, list = [], world = {};
  const bone = (name, parent, x, y, z) => {
    const b = new THREE.Bone(); b.name = name;
    world[name] = new V3(x, y, z);
    b.position.copy(world[name]); if (parent) { b.position.sub(world[parent]); bones[parent].add(b); }
    bones[name] = b; list.push(b); return b;
  };
  const root = bone('hips', null, 0, hipY, torsoZ(hipY));
  bone('spine', 'hips', 0, spineY, torsoZ(spineY));
  bone('chest', 'spine', 0, chestY, torsoZ(chestY));
  bone('head', 'chest', 0, neckY, torsoZ(neckY));
  for (const [s, L] of [[1, 'A'], [-1, 'B']]) {
    const [lx, lz] = legX(s), [ax, az] = armX(s);
    bone('thigh' + L, 'hips', lx, hipY - 0.02, lz);
    bone('shin' + L, 'thigh' + L, lx, kneeY, lz);
    bone('foot' + L, 'shin' + L, lx, ankleY, lz);
    bone('arm' + L, 'chest', ax * 0.85, shoulderY, az);
    bone('fore' + L, 'arm' + L, ax, elbowY, az);
    bone('hand' + L, 'fore' + L, ax, wristY, az);
  }
  const idx = Object.fromEntries(list.map((b, i) => [b.name, i]));

  // per hoekpunt: welk(e) bot(ten) en hoeveel
  const skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4);
  const blendY = (y, edge, width, below, above) => { const w = smooth(edge - width, edge + width, y); return [below, above, w]; };
  for (let i = 0; i < n; i++) {
    const [x, y] = P(i), L = x > 0 ? 'A' : 'B', ax = Math.abs(x);
    let a, b, w; // bot a met gewicht (1 - w), bot b met gewicht w
    const armness = y < armTop ? (ax > armGap ? 1 : 0) : smooth(armGap - 0.02, armGap + 0.02, ax) * (1 - smooth(shoulderY, shoulderY + 0.04, y));
    if (armness > 0 && y > armBottom - 0.02) {
      if (y > elbowY) [a, b, w] = blendY(y, elbowY + 0.02, 0.03, 'fore' + L, 'arm' + L);
      else [a, b, w] = blendY(y, wristY, 0.02, 'hand' + L, 'fore' + L);
      if (armness < 1) { b = 'chest'; w = 1 - armness; a = 'arm' + L; } // schouder: arm vloeit over in de borst
    } else if (y < crotch + 0.04) {
      if (y > kneeY + 0.04) [a, b, w] = blendY(y, crotch, 0.04, 'thigh' + L, 'hips');
      else if (y > ankleY + 0.02) [a, b, w] = blendY(y, kneeY, 0.03, 'shin' + L, 'thigh' + L);
      else [a, b, w] = blendY(y, ankleY, 0.015, 'foot' + L, 'shin' + L);
    } else if (y < chestY) [a, b, w] = blendY(y, spineY, 0.05, 'hips', 'spine');
    else if (y < neckY - 0.03) [a, b, w] = blendY(y, chestY, 0.04, 'spine', 'chest');
    else [a, b, w] = blendY(y, neckY, 0.025, 'chest', 'head');
    skinIndex[i * 4] = idx[a]; skinWeight[i * 4] = 1 - w;
    skinIndex[i * 4 + 1] = idx[b]; skinWeight[i * 4 + 1] = w;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));

  return { root, bones, skeleton: new THREE.Skeleton(list), headPos: world.head, hipY };
}

// ---------------------------------------------------------------------------
// 4: bewegen. Het model kijkt hier naar +Z (de pivot draait het later om).
//    Draaien om X:  negatief = naar voren zwaaien (been/arm), positief = knie buigen.
// ---------------------------------------------------------------------------
function makeMotion(rig) {
  const B = rig.bones;
  const st = { phase: 0, t: 0, walk: 0, run: 0, fly: 0, dir: 1 };
  const ease = (cur, target, dt, speed) => cur + (target - cur) * (1 - Math.exp(-speed * dt));

  return function animate(dt, s) {
    st.t += dt;
    // hoe hard lopen we? (0 = stil, 1 = lopen/rennen), vloeiend overgaan
    const moving = s.move ? Math.abs(s.move) : (s.turn ? 0.35 : 0);
    st.walk = ease(st.walk, s.flying ? 0 : moving, dt, 8);
    st.run = ease(st.run, s.sprint && s.move && !s.flying ? 1 : 0, dt, 6);
    st.fly = ease(st.fly, s.flying ? 1 : 0, dt, 8);
    if (s.move) st.dir = Math.sign(s.move);

    // fase van de stap: hoe sneller je gaat, hoe sneller de benen (stapgrootte in lichaamslengtes)
    const speed = 1.6 * (1 + st.run * 1.6) * Math.max(moving, 0.0001);
    const stride = 1.1 + st.run * 0.7;
    st.phase += dt * speed / stride * Math.PI * 2 * st.dir;
    const p = st.phase, sin = Math.sin(p), cos = Math.cos(p);
    const W = st.walk, R = st.run, F = st.fly;

    // benen: dij zwaait heen en weer, knie buigt als het been naar voren zwaait
    const legAmp = (0.45 + R * 0.35) * W;
    const knee = ph => (0.1 + (0.9 + R * 0.6) * Math.pow(Math.max(0, Math.cos(ph)), 1.5)) * W;
    B.thighA.rotation.x = -Math.sin(p) * legAmp;
    B.thighB.rotation.x = Math.sin(p) * legAmp;
    B.shinA.rotation.x = knee(p);
    B.shinB.rotation.x = knee(p + Math.PI);
    B.footA.rotation.x = -B.thighA.rotation.x * 0.4 - B.shinA.rotation.x * 0.3;
    B.footB.rotation.x = -B.thighB.rotation.x * 0.4 - B.shinB.rotation.x * 0.3;

    // armen zwaaien tegengesteld aan de benen; bij rennen zijn de ellebogen gebogen
    const armAmp = (0.35 + R * 0.3) * W;
    B.armA.rotation.x = Math.sin(p) * armAmp;
    B.armB.rotation.x = -Math.sin(p) * armAmp;
    B.foreA.rotation.x = -(0.15 + R * 1.0) * W - Math.max(0, -Math.sin(p)) * 0.3 * W;
    B.foreB.rotation.x = -(0.15 + R * 1.0) * W - Math.max(0, Math.sin(p)) * 0.3 * W;
    // armen een klein beetje van het lichaam af, zodat ze niet door de heupen gaan
    B.armA.rotation.z = 0.06 * W; B.armB.rotation.z = -0.06 * W;

    // romp: op en neer, heupen draaien mee, borst draait terug, voorover leunen bij rennen
    const breathe = Math.sin(st.t * 1.8) * 0.015 * (1 - W);
    B.hips.position.y = rig.hipY - Math.abs(sin) * 0.018 * W - R * 0.02 * W;
    B.hips.rotation.y = sin * 0.12 * W;
    B.spine.rotation.y = -sin * 0.08 * W;
    B.chest.rotation.y = -sin * 0.06 * W;
    B.hips.rotation.x = (0.04 + R * 0.22) * W;
    B.chest.rotation.x = breathe + R * 0.05 * W;
    B.head.rotation.x = -(0.04 + R * 0.2) * W; // hoofd blijft vooruit kijken
    B.hips.rotation.z = cos * 0.03 * W;

    // vliegen: lichaam schuin voorover, één arm grijpt omhoog naar het web, benen slepen mee
    if (F > 0.001) {
      const mix = (bone, axis, val) => { bone.rotation[axis] = bone.rotation[axis] * (1 - F) + val * F; };
      mix(B.hips, 'x', 0.9);
      mix(B.armA, 'x', -2.7); mix(B.armA, 'z', 0.15); mix(B.foreA, 'x', -0.2);
      mix(B.armB, 'x', 0.5);  mix(B.armB, 'z', -0.35); mix(B.foreB, 'x', -0.9);
      mix(B.thighA, 'x', 0.15); mix(B.shinA, 'x', 0.5);
      mix(B.thighB, 'x', -0.35); mix(B.shinB, 'x', 1.2);
      mix(B.head, 'x', -0.7);
      mix(B.hips, 'y', 0); mix(B.spine, 'y', 0); mix(B.chest, 'y', 0);
    }
  };
}
