// Het hart van het spel: een mier die aan elk oppervlak blijft plakken.
//
// De mier heeft een positie (pos), een "omhoog" (n = normaal van het oppervlak
// waar hij op staat) en een "vooruit" (f, altijd loodrecht op n).
// Elke stap doen we een paar raycasts:
//   0. Ruimte boven je?     -> hoe ver mogen de voelsprieten uitsteken
//   1. Muur voor je?        -> klim erop (binnenhoek)
//   2. Grond onder je?      -> volg het oppervlak
//   3. Rand van oppervlak?  -> klap om de rand heen (buitenhoek)
//   4. Scheurtje in scan?   -> stap eroverheen
import * as THREE from 'three';

const V3 = THREE.Vector3;

export class Crawler {
  constructor() {
    this.colliders = [];          // meshes waar de mier op kan lopen
    this.size = 0.03;             // lengte van de mier in meters
    this.walkSpeed = 4;           // lichaamslengtes per seconde
    this.sprintFactor = 3;        // zoveel keer sneller met Shift
    this.pos = new V3();
    this.n = new V3(0, 1, 0);
    this.f = new V3(0, 0, -1);
    this.moving = false;
    this.ray = new THREE.Raycaster();
    this.ray.firstHitOnly = true; // gebruikt door three-mesh-bvh
    this._nm = new THREE.Matrix3();
  }

  /** Raycast tegen de kamer. Geeft { point, normal, dist } of null. */
  cast(origin, dir, far) {
    this.ray.set(origin, dir);
    this.ray.near = 0;
    this.ray.far = far;
    const hits = this.ray.intersectObjects(this.colliders, false);
    for (const h of hits) {
      if (!h.face) continue;
      this._nm.getNormalMatrix(h.object.matrixWorld);
      const normal = h.face.normal.clone().applyMatrix3(this._nm).normalize();
      if (normal.dot(dir) > 0) normal.negate(); // scans hebben soms omgedraaide vlakken
      return { point: h.point.clone(), normal, dist: h.distance };
    }
    return null;
  }

  /** Houd f loodrecht op n. */
  orth() {
    const { f, n } = this;
    f.addScaledVector(n, -f.dot(n));
    if (f.lengthSq() < 1e-8) {
      f.set(1, 0, 0).addScaledVector(n, -n.x);
      if (f.lengthSq() < 1e-8) f.set(0, 0, 1).addScaledVector(n, -n.z);
    }
    f.normalize();
  }

  blendNormal(gn) {
    if (this.n.angleTo(gn) < 0.6) this.n.lerp(gn, 0.4).normalize();
    else this.n.copy(gn);
  }

  /**
   * Eén natuurkunde-stap.
   * @param {number} dt     seconden
   * @param {number} move   -1..1 (vooruit/achteruit)
   * @param {number} turn   -1..1 (links/rechts)
   * @param {boolean} sprint
   */
  step(dt, move, turn, sprint) {
    if (turn) { this.f.applyAxisAngle(this.n, turn * 2.6 * dt); this.orth(); }
    this.moving = !!move;
    if (!move) return;

    const r = this.size * 0.5;
    const speed = this.size * this.walkSpeed * (sprint ? this.sprintFactor : 1);
    const sgn = Math.sign(move);
    const ad = Math.abs(move) * speed * dt;
    const dir = this.f.clone().multiplyScalar(sgn);

    // 0. hoeveel ruimte is er boven je? In een smalle spleet (bed tegen de muur)
    //    mogen de "voelsprieten" niet in het andere oppervlak steken, want een
    //    straal die binnen in een blok begint ziet dat blok niet.
    const lift = this.headroom(r);

    // 1. muur vóór je -> erop klimmen (binnenhoek)
    const wall = this.cast(this.pos.clone().addScaledVector(this.n, Math.min(r * 0.6, lift)), dir, ad + r * 0.8);
    if (wall && wall.normal.dot(this.n) < 0.75) {
      const oldN = this.n.clone();
      this.n.copy(wall.normal);
      this.f.copy(oldN).multiplyScalar(sgn);
      this.orth();
      this.pos.copy(wall.point).addScaledVector(this.n, r * 0.02);
      return;
    }

    // 2. gewone stap: volg het oppervlak onder je
    const cand = this.pos.clone().addScaledVector(dir, ad);
    const up = Math.min(r, lift);
    const g = this.cast(cand.clone().addScaledVector(this.n, up), this.n.clone().negate(), up + r * 1.2);
    if (g) { this.pos.copy(g.point); this.blendNormal(g.normal); this.orth(); return; }

    // 3. oppervlak houdt op -> om de rand heen (buitenhoek).
    //    Eerst diep onder de rand zoeken; is het ding dun (een monitor, een boek),
    //    dan mist die straal en proberen we het dichter bij het oppervlak.
    for (const depth of [0.6, 0.25, 0.08]) {
      const e = this.cast(cand.clone().addScaledVector(this.n, -r * depth), dir.clone().negate(), ad + r * 1.5);
      if (!e) continue;
      const oldN = this.n.clone();
      this.n.copy(e.normal);
      this.f.copy(oldN).multiplyScalar(-sgn);
      this.orth();
      this.pos.copy(e.point).addScaledVector(this.n, r * 0.02);
      return;
    }

    // 4. scheurtje of randje in de scan? Stap eroverheen of een stukje omlaag
    //    (maximaal ongeveer een mierlengte vooruit, twee mierlengtes omlaag).
    //    Een gescande kamer is een dun vel zonder achterkant, dus bij een gat
    //    of de rand van een dekbed is er geen zijkant om omheen te klappen.
    for (const k of [0.5, 1, 1.5, 2]) {
      const far = this.pos.clone().addScaledVector(dir, ad + r * k);
      const b = this.cast(far.addScaledVector(this.n, up), this.n.clone().negate(), up + r * 4);
      if (!b || b.normal.dot(this.n) < 0.5) continue;
      this.pos.copy(b.point); this.blendNormal(b.normal); this.orth();
      return;
    }
    // 5. groot gat: blijf staan, de speler moet omdraaien
  }

  /** Vrije ruimte boven de mier (langs n), gehalveerd zodat we er nooit doorheen steken. */
  headroom(r) {
    const start = this.pos.clone().addScaledVector(this.n, r * 0.01);
    const hit = this.cast(start, this.n, r * 2);
    return hit ? Math.max(r * 0.02, (hit.dist + r * 0.01) * 0.5) : r * 2;
  }

  /** Oriëntatie als quaternion: -Z = vooruit, +Y = omhoog (net als een camera). */
  quaternion(out = new THREE.Quaternion()) {
    const x = new V3().crossVectors(this.f, this.n).normalize();
    const m = new THREE.Matrix4().makeBasis(x, this.n, this.f.clone().negate());
    return out.setFromRotationMatrix(m);
  }

  placeAt(p, n, f) {
    this.pos.copy(p);
    this.n.copy(n).normalize();
    this.f.copy(f);
    this.orth();
  }

  /** Zet de mier op het eerste oppervlak onder `point`. */
  dropAt(scene, point, forward) {
    scene.updateMatrixWorld(true);
    const down = new V3(0, -1, 0);
    const hit = this.cast(point.clone().add(new V3(0, 0.5, 0)), down, 3)
      || this.cast(point.clone().add(new V3(0, 5, 0)), down, 20);
    if (hit) this.placeAt(hit.point, hit.normal, forward);
    else this.placeAt(point, new V3(0, 1, 0), forward);
  }

  /** Waar zit de mier op? */
  surfaceName() {
    return this.n.y > 0.7 ? 'vloer' : this.n.y < -0.7 ? 'plafond' : 'muur';
  }
}
