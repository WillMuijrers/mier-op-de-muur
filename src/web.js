// Webschieter: schiet een draad naar waar je kijkt en vlieg erheen.
// Alleen logica (geen tekenen), net als crawl.js. main.js tekent de draad.
//
// Hoe het werkt:
//   1. schieten:  het puntje van het web vliegt van je hand naar het doel
//   2. raak?      dan trekt het web je erheen (je versnelt tot topsnelheid)
//      mis?       dan komt het web terug naar je hand
//   3. landen:    je komt aan op het vlak waar het web aan vastzit,
//                 of eerder als je onderweg ergens tegenaan botst
import * as THREE from 'three';

const V3 = THREE.Vector3;

export class Web {
  constructor(crawler) {
    this.c = crawler;
    this.range = 6;          // meter: zo ver kun je schieten
    this.tipSpeed = 30;      // m/s: snelheid van het puntje van het web
    this.state = 'klaar';    // klaar | schiet | terug
    this.flying = false;     // word je nu naar een anker getrokken?
    this.tip = new V3();     // waar het puntje van het web nu is
    this.target = null;      // waar het puntje heen gaat: { point, normal } of null bij mis
    this.missPoint = new V3();
    this.anchor = null;      // waar je heen vliegt: { point, normal }
    this.speed = 0;
    this.hand = new V3();    // wordt elke frame door main.js gezet
  }

  /** Wat zou je raken als je nu schiet? (voor het vizier) */
  aim(origin, dir) {
    return this.c.cast(origin, dir, this.range);
  }

  /** Schiet vanuit de camera (origin) in kijkrichting (dir). */
  shoot(origin, dir) {
    if (this.state !== 'klaar') return false;
    const hit = this.aim(origin, dir);
    this.target = hit ? { point: hit.point, normal: hit.normal } : null;
    this.missPoint.copy(origin).addScaledVector(dir, this.range);
    this.tip.copy(this.hand);
    this.state = 'schiet';
    return true;
  }

  /** Is er nu een draad te zien? */
  get visible() { return this.state !== 'klaar' || this.flying; }

  update(dt) {
    // het puntje van het web bewegen
    if (this.state === 'schiet') {
      const goal = this.target ? this.target.point : this.missPoint;
      if (this.moveTip(goal, dt)) {
        if (this.target) { this.startFlight(this.target); this.state = 'klaar'; }
        else this.state = 'terug';
      }
    } else if (this.state === 'terug') {
      if (this.moveTip(this.hand, dt * 1.5)) this.state = 'klaar';
    }
    if (this.flying) this.fly(dt);
  }

  moveTip(goal, dt) {
    const d = goal.clone().sub(this.tip), len = d.length(), step = this.tipSpeed * dt;
    if (len <= step) { this.tip.copy(goal); return true; }
    this.tip.addScaledVector(d, step / len);
    return false;
  }

  startFlight(anchor) {
    const c = this.c;
    if (!this.flying) {
      // loskomen van het oppervlak, anders botst de eerste straal meteen tegen de vloer
      c.pos.addScaledVector(c.n, c.size * 0.5);
      this.speed = 1.5;
    }
    this.anchor = anchor;
    this.flying = true;
    this.tip.copy(anchor.point);
  }

  fly(dt) {
    const c = this.c, r = c.size * 0.5;
    this.speed = Math.min(8, this.speed + 14 * dt);
    const toAnchor = this.anchor.point.clone().sub(c.pos);
    const dist = toAnchor.length();
    const dir = toAnchor.divideScalar(dist || 1);
    this.faceAlong(dir);

    const step = this.speed * dt;
    // botsen we onderweg ergens tegenaan (bijv. een lamp tussen jou en het doel)?
    const bump = dist > r * 2 ? c.cast(c.pos, dir, Math.min(step + r, dist - r)) : null;
    if (bump) return this.land(bump.point, bump.normal, dir);
    if (dist <= step + r * 0.5) return this.land(this.anchor.point, this.anchor.normal, dir);
    c.pos.addScaledVector(dir, step);
  }

  /** Tijdens het vliegen: neus in de vliegrichting, "omhoog" zo dicht mogelijk bij het oude omhoog. */
  faceAlong(dir) {
    const c = this.c;
    c.f.copy(dir);
    c.n.addScaledVector(dir, -c.n.dot(dir));
    if (c.n.lengthSq() < 1e-6) c.n.set(0, 1, 0).addScaledVector(dir, -dir.y);
    if (c.n.lengthSq() < 1e-6) c.n.set(1, 0, 0).addScaledVector(dir, -dir.x);
    c.n.normalize();
  }

  land(point, normal, dir) {
    const c = this.c;
    // vooruit = vliegrichting langs het nieuwe vlak; vlieg je er recht op af, dan omhoog kijken
    let fw = dir.clone().addScaledVector(normal, -dir.dot(normal));
    if (fw.lengthSq() < 0.04) fw = new V3(0, 1, 0).addScaledVector(normal, -normal.y);
    if (fw.lengthSq() < 0.04) fw = c.f.clone();
    c.placeAt(point.clone().addScaledVector(normal, c.size * 0.01), normal, fw);
    this.flying = false;
    this.anchor = null;
    if (this.state === 'klaar') this.tip.copy(this.hand);
  }
}
