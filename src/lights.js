// Plafondlampen (spots) voor een gescande kamer.
//
//   1. waar hangen de spots? Staat de kamer in SPOTS, dan die plekken,
//      anders 4 spots in een 2×2-patroon boven het midden van de kamer
//   2. we zoeken met een straal recht omhoog het echte (gescande) plafond op
//      en zetten de lamp daar strak tegenaan, ook als het plafond schuin is
//   3. elke lamp is een spotlicht recht naar beneden, met scherpe lichtcirkel en schaduw
//   4. losse lampjes in de kamer (tafellamp, nachtlampje): licht naar alle kanten + gloed
//   5. setOn(true/false) zet alles aan of uit
//
// Spots verschuiven? Pas de [x, z] hieronder aan (in meters). Tip: loop er in
// het spel onder staan en typ in de console window.mier.crawler.pos
import * as THREE from 'three';

export const SPOTS = {
  // gevonden op de foto van het plafond: de lichtvlekken van de brandende spots
  'kamer.glb': [[-0.94, 0.37], [-2.12, 0.50], [-2.91, 0.36], [-1.64, -0.53]],
};

// Losse lampjes: [x, y, z] in meters is waar het licht zit (midden van de lamp).
export const LAMPJES = {
  'kamer.glb': [
    { naam: 'oranje tafellamp op de ladekast', pos: [-0.70, -0.60, 1.76], kleur: 0xff8a3d, sterkte: 2.6, bereik: 3.5, gloed: 0.6 },
    { naam: 'lampje achter het bed', pos: [-2.98, -1.06, -0.44], kleur: 0xffd36b, sterkte: 1.8, bereik: 2.0, gloed: 0.4 },
  ],
};

const V3 = THREE.Vector3;
const LAMP_COLOR = 0xffdcaa; // warm wit
const AMBIENT_ON = 0.3, AMBIENT_OFF = 0.18; // laag basislicht: dan vallen lichtcirkels en schaduwen op

/**
 * @param {THREE.Group} world       hierin komt alles (wordt weggegooid bij een nieuwe kamer)
 * @param {THREE.Mesh[]} colliders  de scan (de armaturen komen erbij, zodat je erop kunt lopen)
 * @param {THREE.Vector3} spawn     midden van de kamer (op de vloer)
 * @param {string} name             bestandsnaam van de scan, voor de lijst SPOTS
 */
export function addCeilingLamps(world, colliders, spawn, name) {
  const ray = new THREE.Raycaster(); ray.firstHitOnly = true;
  const cast = (o, d, far) => { ray.set(o, d); ray.far = far; return ray.intersectObjects(colliders, false)[0]; };
  const floorY = spawn.y;

  // 1. waar?
  let spots = SPOTS[name];
  if (!spots) {
    // vanuit het midden naar de muren meten (de verste treffer telt: meubels staan dichterbij)
    const reach = d => {
      let best = 0;
      for (const h of [1.2, 1.6]) { const hit = cast(new V3(spawn.x, floorY + h, spawn.z), d, 4); if (hit) best = Math.max(best, hit.distance); }
      return best || 1.5;
    };
    const x0 = spawn.x - reach(new V3(-1, 0, 0)), x1 = spawn.x + reach(new V3(1, 0, 0));
    const z0 = spawn.z - reach(new V3(0, 0, -1)), z1 = spawn.z + reach(new V3(0, 0, 1));
    spots = [];
    for (const fx of [0.25, 0.75]) for (const fz of [0.25, 0.75]) spots.push([x0 + (x1 - x0) * fx, z0 + (z1 - z0) * fz]);
  }

  // basislicht: hiermee ziet de foto-scan eruit zoals hij gescand is
  const ambient = new THREE.AmbientLight(0xffffff, AMBIENT_ON);
  world.add(ambient);

  const glowTex = makeGlow();
  const ringMat = new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.4, metalness: 0.3 });
  const down = new V3(0, -1, 0);
  const lamps = [];
  for (const [x, z] of spots) {
    // 2. het plafond boven dit punt opzoeken
    const hit = cast(new V3(x, floorY + 1.0, z), new V3(0, 1, 0), 3);
    if (!hit) continue; // gat in de scan: hier geen lamp
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    if (n.y > 0) n.negate(); // naar de kamer toe
    const height = hit.point.y - floorY;

    // armatuur: ringetje tegen het plafond, met een lichtgevend glaasje eronder
    const g = new THREE.Group();
    g.position.copy(hit.point);
    g.quaternion.setFromUnitVectors(down, n); // plat tegen het (schuine) plafond
    world.add(g);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.025, 24), ringMat);
    ring.position.y = -0.012; ring.castShadow = false; g.add(ring); colliders.push(ring);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.034, 24).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff4e0, side: THREE.DoubleSide }));
    lens.position.y = -0.026; g.add(lens);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: LAMP_COLOR, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    glow.scale.setScalar(0.35); glow.position.y = -0.04; g.add(glow);

    // 3. het licht: recht naar beneden (niet scheef met het plafond mee)
    // kegel van ±21° (hoek 0.37 rad), smalle zachte rand, fel
    const spot = new THREE.SpotLight(LAMP_COLOR, 2.2, height * 2.5, 0.37, 0.12, 1);
    spot.position.copy(hit.point).addScaledVector(n, 0.03);
    spot.target.position.copy(spot.position).add(new V3(0, -height, 0));
    spot.castShadow = true;
    spot.shadow.mapSize.set(2048, 2048); // scherpe schaduwen: meer pixels in de schaduwkaart
    spot.shadow.camera.near = 0.03;
    spot.shadow.bias = -0.0004;
    spot.shadow.normalBias = 0.008;
    world.add(spot, spot.target);
    lamps.push({ group: g, spot, lens, glow });
  }

  // 4. losse lampjes. Geen schaduw: het licht zit ín de gescande lampenkap, die zou alles tegenhouden.
  const small = (LAMPJES[name] || []).map(l => {
    const light = new THREE.PointLight(l.kleur, l.sterkte, l.bereik, 1.5);
    light.position.set(...l.pos);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: l.kleur, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 }));
    glow.scale.setScalar(l.gloed); glow.position.set(...l.pos);
    world.add(light, glow);
    return { light, glow, naam: l.naam };
  });

  // 4. aan / uit
  let on = true;
  function setOn(v) {
    on = v;
    for (const l of lamps) {
      l.spot.visible = on; l.glow.visible = on;
      l.lens.material.color.set(on ? 0xfff4e0 : 0x8a8680);
    }
    ambient.color.set(on ? 0xffffff : 0x9db2ff); // uit = koel maanlicht
    for (const l of small) { l.light.visible = on; l.glow.visible = on; }
    ambient.intensity = on ? AMBIENT_ON : AMBIENT_OFF; // uit = avondlicht
  }
  setOn(true);
  return { lamps, small, setOn, get on() { return on; } };
}

/** Zacht rondje licht (voor de gloed rond een lamp). */
function makeGlow() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; return t;
}
