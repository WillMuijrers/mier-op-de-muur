// Het mierenmodel: 1 eenheid lang, kijkt naar -Z. Wordt geschaald naar crawler.size.
import * as THREE from 'three';

export function buildAnt() {
  const g = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: 0x3a120a, roughness: 0.35, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a0f08, roughness: 0.5 });
  const sph = (sx, sy, sz, x, y, z, m) => { const s = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), m); s.scale.set(sx, sy, sz); s.position.set(x, y, z); g.add(s); return s; };
  sph(0.2, 0.17, 0.3, 0, 0.2, 0.36, shell);       // abdomen
  sph(0.09, 0.09, 0.15, 0, 0.17, 0.02, shell);    // thorax
  const head = sph(0.14, 0.12, 0.13, 0, 0.2, -0.24, shell);
  sph(0.035, 0.035, 0.035, 0.1, 0.24, -0.3, new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.1 }));
  sph(0.035, 0.035, 0.035, -0.1, 0.24, -0.3, new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.1 }));
  const legs = [];
  const legGeo = new THREE.CylinderGeometry(0.012, 0.01, 0.42, 6); legGeo.translate(0, -0.21, 0);
  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? 1 : -1, row = i % 3;
    const pivot = new THREE.Group(); pivot.position.set(0.05 * side, 0.17, -0.06 + row * 0.08);
    const leg = new THREE.Mesh(legGeo, dark); leg.rotation.z = side * 1.05; pivot.add(leg);
    pivot.rotation.y = side * (row - 1) * -0.5; pivot.userData = { base: pivot.rotation.y, phase: (i + row) % 2 ? 0 : Math.PI, side };
    g.add(pivot); legs.push(pivot);
  }
  const antGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.3, 4); antGeo.translate(0, 0.15, 0);
  for (const s of [1, -1]) { const a = new THREE.Mesh(antGeo, dark); a.position.set(0.05 * s, 0.27, -0.32); a.rotation.set(-0.9, 0, s * -0.5); g.add(a); }
  g.userData = {
    legs, head,
    hideInFirstPerson: [head],       // in de kop-camera zie je je eigen kop niet
    eyeHeight: 0.27, eyeForward: 0.3, // waar de kop-camera zit (in mierlengtes)
    behindDist: 4.5,                  // afstand achter-camera
    handHeight: 0.3,                  // waar het web uit komt
  };
  return g;
}
