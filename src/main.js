// Mier op de Muur — spel-lus, camera, besturing en HUD.
import * as THREE from 'three';
import './style.css';
import { Crawler } from './crawl.js';
import { buildAnt } from './ant.js';
import { loadCharacter } from './character.js';
import { Web } from './web.js';
import { addCeilingLamps } from './lights.js';
import { addAmbience } from './ambience.js';
import { buildPlaceholderRoom } from './room.js';
import { parseGlb, fetchGlb, prepareScan } from './scan.js';

const $ = id => document.getElementById(id);
const V3 = THREE.Vector3;

// ---------- renderer / scene ----------
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.shadowMap.enabled = true;               // spots werpen schaduw
renderer.shadowMap.type = THREE.PCFShadowMap; // harde schaduwranden
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x17120e);
const camera = new THREE.PerspectiveCamera(78, 1, 0.001, 100);

const hemi = new THREE.HemisphereLight(0xfff4e0, 0x6b5a48, 0.75); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d6, 0.7); sun.position.set(-3, 4, 2); scene.add(sun);
const lampLight = new THREE.PointLight(0xffd9a0, 0.6, 8); lampLight.position.set(0, 2.3, 0); scene.add(lampLight);

let world = new THREE.Group(); scene.add(world);
const crawler = new Crawler();
// "ant" is wie je bent: de mier, of een eigen personage uit public/personage.glb
let ant = buildAnt(); scene.add(ant);
const castShadows = g => g.traverse(o => { if (o.isMesh) o.castShadow = true; });
castShadows(ant);
const web = new Web(crawler);

// de draad van het web: een dun cilindertje van je hand naar het puntje
const webLine = new THREE.Mesh(
  new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0),
  new THREE.MeshBasicMaterial({ color: 0xf4f4f4 }),
);
webLine.visible = false; webLine.frustumCulled = false; scene.add(webLine);

// ---------- spel-state ----------
const S = {
  dispPos: new V3(), dispQ: new THREE.Quaternion(),
  pitch: 0, cam: 'kop', t: 0,
  spawn: null, spawnDir: null,
};

function spawn() {
  if (!S.spawn) return;
  web.flying = false; web.state = 'klaar';
  crawler.dropAt(scene, S.spawn, S.spawnDir);
  S.dispPos.copy(crawler.pos); crawler.quaternion(S.dispQ); S.pitch = 0;
}

// ---------- lampen ----------
let lamps = null;    // plafondspots van de gescande kamer (lights.js)
let ambience = null; // mist, lichtbundels en stofjes (ambience.js)
function showLamps() {
  const on = lamps ? lamps.on : lampLight.visible;
  $('lampBtn').textContent = 'Lampen: ' + (on ? 'aan' : 'uit');
  // sfeerlaag over het beeld: warm als de lampen aan zijn, blauwe nacht als ze uit zijn
  $('mood').className = lamps ? (on ? 'warm' : 'nacht') : '';
}
function toggleLamps() {
  if (lamps) { lamps.setOn(!lamps.on); ambience?.setOn(lamps.on); }
  else lampLight.visible = !lampLight.visible; // nepkamer: de plafondlamp
  showLamps();
}

function resetWorld() {
  scene.remove(world); world = new THREE.Group(); scene.add(world);
  crawler.colliders = [];
  lamps = null; // de lampen zaten in de oude wereld
  ambience?.dispose(); ambience = null;
}

// ---------- GLB laden ----------
function toast(msg, ms = 3500) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), ms);
}

async function loadScan(source, name) {
  $('status').textContent = 'Laden: ' + name + '…';
  try {
    const root = typeof source === 'string' ? await fetchGlb(source) : await parseGlb(source);
    resetWorld();
    // licht van de nepkamer uit: de scan krijgt zijn eigen basislicht + plafondspots
    lampLight.visible = hemi.visible = sun.visible = false;
    const info = prepareScan(root, world, crawler.colliders);
    lamps = addCeilingLamps(world, crawler.colliders, info.spawn, name);
    ambience = addAmbience(scene, world, lamps, info.spawn);
    showLamps();
    S.spawn = info.spawn; S.spawnDir = info.spawnDir;
    spawn();
    const s = info.size;
    $('status').textContent = `${name} · ${s.x.toFixed(1)} × ${s.z.toFixed(1)} × ${s.y.toFixed(1)} m · ${info.triangles.toLocaleString('nl-NL')} driehoeken`;
    toast('Je kamer is geladen. Kruip maar!');
    $('start').hidden = true; canvas.focus();
    return true;
  } catch (err) {
    console.error(err);
    $('status').textContent = 'Laden mislukt';
    toast('Dit bestand kan ik niet openen. Exporteer in Polycam opnieuw als GLB zonder compressie.', 6000);
    return false;
  }
}

function loadFile(file) {
  if (!file) return;
  if (!/\.(glb|gltf)$/i.test(file.name)) { toast('Dat is geen .glb-bestand. Exporteer je scan in Polycam als GLB.'); return; }
  loadScan(file, file.name);
}

// ---------- invoer ----------
const keys = {};
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  keys[e.code] = true;
  if (e.code === 'KeyC') toggleCam();
  if (e.code === 'KeyR') spawn();
  if (e.code === 'KeyL') toggleLamps();
  if (e.code === 'Space') { e.preventDefault(); shootWeb(); }
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

// Rondkijken: draai om je eigen "omhoog" (links/rechts) en kantel de camera (op/neer).
function look(dx, dy, speed) {
  if (!web.flying) { crawler.f.applyAxisAngle(crawler.n, -dx * speed); crawler.orth(); }
  S.pitch = Math.max(-1.4, Math.min(1.4, S.pitch - dy * speed));
}

// Muis: klik in het beeld en de muis wordt "vastgezet" (pointer lock).
// Dan draait de camera mee met elke muisbeweging, het vizier blijft in het midden
// en richt dus mee. Klikken = web schieten. Esc = muis weer los.
const locked = () => document.pointerLockElement === canvas;
function lockMouse() {
  if (!canvas.requestPointerLock || locked()) return;
  // niet toegestaan (bijv. in een ingebouwd venster)? Dan werkt slepen nog steeds.
  try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* idem */ }
}
document.addEventListener('mousemove', e => { if (locked()) look(e.movementX, e.movementY, 0.0025); });
document.addEventListener('pointerlockchange', () => {
  document.body.classList.toggle('locked', locked());
  $('lockHint').hidden = locked() || !$('start').hidden;
});

// Slepen (touch, of muis als vastzetten niet lukt)
let drag = null;
canvas.addEventListener('pointerdown', e => {
  canvas.focus();
  if (e.pointerType === 'mouse') {
    if (locked()) { if (e.button === 0) shootWeb(); return; }
    lockMouse();
  }
  drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* muis is net vastgezet: geen slepen nodig */ }
});
canvas.addEventListener('pointermove', e => {
  if (locked() || !drag || drag.id !== e.pointerId) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
  look(dx, dy, 0.006);
});
canvas.addEventListener('pointerup', () => (drag = null));
canvas.addEventListener('pointercancel', () => (drag = null));

// joystick voor touch
const stick = $('stick'), knob = stick.querySelector('i');
let joy = { x: 0, y: 0, id: null };
stick.addEventListener('pointerdown', e => { joy.id = e.pointerId; stick.setPointerCapture(e.pointerId); moveJoy(e); });
stick.addEventListener('pointermove', e => { if (e.pointerId === joy.id) moveJoy(e); });
const endJoy = () => { joy = { x: 0, y: 0, id: null }; knob.style.transform = ''; };
stick.addEventListener('pointerup', endJoy);
stick.addEventListener('pointercancel', endJoy);
function moveJoy(e) {
  const r = stick.getBoundingClientRect();
  let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
  const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
  joy.x = x; joy.y = y; knob.style.transform = `translate(${x * 37}px, ${y * 37}px)`;
}

// ---------- web schieten ----------
const aimDir = new V3();
function shootWeb() {
  camera.getWorldDirection(aimDir);
  if (!web.shoot(camera.position, aimDir)) return;
  $('webBtn').classList.add('fired'); setTimeout(() => $('webBtn').classList.remove('fired'), 150);
}
$('webBtn').onclick = () => { shootWeb(); canvas.focus(); };
$('webTouch').addEventListener('pointerdown', e => { e.preventDefault(); shootWeb(); });

function toggleCam() { S.cam = S.cam === 'kop' ? 'achter' : 'kop'; $('camBtn').textContent = 'Camera: ' + S.cam; }
$('camBtn').onclick = toggleCam;
$('lampBtn').onclick = () => { toggleLamps(); canvas.focus(); };
$('resetBtn').onclick = () => { spawn(); canvas.focus(); };
$('goBtn').onclick = () => { $('start').hidden = true; $('lockHint').hidden = false; canvas.focus(); lockMouse(); };
$('fileIn').onchange = e => { loadFile(e.target.files[0]); e.target.value = ''; };

const sizeRange = $('sizeRange');
function setSize() {
  crawler.size = sizeRange.value / 100;
  $('sizeOut').textContent = String(sizeRange.value).replace('.', ',') + ' cm';
  camera.near = crawler.size * 0.04; camera.updateProjectionMatrix();
}
sizeRange.oninput = setSize;

let dragDepth = 0;
addEventListener('dragenter', e => { e.preventDefault(); dragDepth++; $('drop').hidden = false; });
addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop').hidden = true; } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); dragDepth = 0; $('drop').hidden = true; loadFile(e.dataTransfer.files[0]); });

// ---------- lus ----------
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const tmpQ = new THREE.Quaternion(), pitchQ = new THREE.Quaternion(), targetQ = new THREE.Quaternion(), X = new V3(1, 0, 0), Y = new V3(0, 1, 0);
// Hoeveel de camera omhoog/omlaag kijkt. Achter de mier kijk je standaard iets omlaag,
// maar je kunt ver genoeg omhoog kijken om op het plafond te richten.
const camPitch = () => S.cam === 'kop' ? S.pitch : -0.3 + S.pitch * 0.85;
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000); last = now; S.t += dt;
  let move = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  let turn = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0);
  if (joy.id !== null) { move = -joy.y; turn = -joy.x; if (Math.abs(move) < 0.15) move = 0; }
  const sprint = keys.ShiftLeft || keys.ShiftRight;
  // sub-stappen zodat een snelle mier niet door dunne meubels schiet
  const wasFlying = web.flying;
  if (!web.flying) for (let i = 0; i < 3; i++) crawler.step(dt / 3, move, turn, sprint);
  else crawler.moving = false;
  web.update(dt);
  if (web.flying && !wasFlying) {
    // opstijgen: de camera kijkt al in de goede richting, dus de kijkhoek gaat in de mier zelf zitten
    S.dispQ.multiply(pitchQ.setFromAxisAngle(X, camPitch())); S.pitch = 0;
  }

  // wat we tonen is gladgestreken, de natuurkunde blijft exact
  S.dispPos.lerp(crawler.pos, 1 - Math.exp(-30 * dt));
  S.dispQ.slerp(crawler.quaternion(targetQ), 1 - Math.exp(-12 * dt));
  ant.position.copy(S.dispPos); ant.quaternion.copy(S.dispQ); ant.scale.setScalar(crawler.size);
  const A = ant.userData;
  for (const p of A.legs) p.rotation.y = p.userData.base + (crawler.moving ? Math.sin(S.t * 22 + p.userData.phase) * 0.35 : 0);
  if (A.animate) A.animate(dt, { move: web.flying ? 0 : move, turn, sprint, flying: web.flying });

  const up = new V3(0, 1, 0).applyQuaternion(S.dispQ), fw = new V3(0, 0, -1).applyQuaternion(S.dispQ);
  const h = crawler.size;
  for (const o of A.hideInFirstPerson) o.visible = S.cam !== 'kop';
  if (S.vrijeCamera) {
    // debuggen: de camera blijft waar je hem in de console neerzet
  } else if (S.cam === 'kop') {
    camera.position.copy(S.dispPos).addScaledVector(up, h * A.eyeHeight).addScaledVector(fw, h * A.eyeForward);
    pitchQ.setFromAxisAngle(X, camPitch());
    camera.quaternion.copy(S.dispQ).multiply(pitchQ);
  } else {
    const headP = S.dispPos.clone().addScaledVector(up, h * A.eyeHeight);
    pitchQ.setFromAxisAngle(X, camPitch());
    tmpQ.copy(S.dispQ).multiply(pitchQ);
    const back = new V3(0, 0, 1).applyQuaternion(tmpQ);
    let dist = h * A.behindDist;
    const block = crawler.cast(headP, back, dist);
    if (block) dist = Math.max(h * 0.5, block.dist - h * 0.2);
    camera.position.copy(headP).addScaledVector(back, dist);
    camera.quaternion.copy(tmpQ);
  }

  // HUD: op welk vlak, en waar "beneden" is op het scherm
  $('surfName').textContent = crawler.surfaceName();
  const g = new V3(0, -1, 0).applyQuaternion(camera.quaternion.clone().invert());
  $('gArrow').setAttribute('transform', `rotate(${(Math.atan2(-g.x, -g.y) * 180 / Math.PI).toFixed(1)})`);

  // web: hand volgt het (gladgestreken) lichaam, draad van hand naar puntje
  web.hand.copy(S.dispPos).addScaledVector(up, h * A.handHeight);
  if (web.state === 'klaar' && !web.flying) web.tip.copy(web.hand);
  webLine.visible = web.visible;
  if (webLine.visible) {
    const d = web.tip.clone().sub(web.hand), len = d.length();
    webLine.position.copy(web.hand);
    webLine.quaternion.setFromUnitVectors(Y, d.divideScalar(len || 1));
    const w = Math.max(0.0006, h * 0.012);
    webLine.scale.set(w, len, w);
  }
  // vizier: lichter als je iets kunt raken
  camera.getWorldDirection(aimDir);
  $('aim').classList.toggle('raak', !!web.aim(camera.position, aimDir));

  ambience?.update(dt, camera, renderer);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// ---------- start ----------
const ph = buildPlaceholderRoom(world, crawler.colliders);
S.spawn = ph.spawn; S.spawnDir = ph.spawnDir;
setSize(); spawn();
requestAnimationFrame(frame);

// Staat er een kamer.glb in de map public? Dan laden we die automatisch.
// BASE_URL: lokaal is dat '/', op GitHub Pages de map van het project
const BASE = import.meta.env.BASE_URL;
fetch(BASE + 'kamer.glb', { method: 'HEAD' })
  .then(r => { if (r.ok && !(r.headers.get('content-type') || '').includes('text/html')) loadScan(BASE + 'kamer.glb', 'kamer.glb'); })
  .catch(() => {});

// Staat er een personage.glb in de map public? Dan speel je met dat personage.
// (personage.glb staat in .gitignore: het blijft op je eigen computer en gaat niet online)
fetch(BASE + 'personage.glb', { method: 'HEAD' })
  .then(r => (r.ok && !(r.headers.get('content-type') || '').includes('text/html')) ? loadCharacter(BASE + 'personage.glb') : null)
  .then(g => {
    if (!g) return;
    scene.remove(ant); ant = g; scene.add(ant); castShadows(ant);
    if (S.cam === 'kop') toggleCam(); // je wilt je personage zien
    sizeRange.value = 5; setSize();
    crawler.walkSpeed = g.userData.walkSpeed; crawler.sprintFactor = g.userData.sprintFactor;
  })
  .catch(err => console.warn('personage niet geladen', err));

// handig voor debuggen in de console
window.mier = {
  crawler, scene, camera, renderer, spawn, web, shootWeb, get lamps() { return lamps; }, get ambience() { return ambience; },
  // window.mier.vrijeCamera = true: de spel-lus laat de camera met rust
  get vrijeCamera() { return !!S.vrijeCamera; }, set vrijeCamera(v) { S.vrijeCamera = v; }, get avatar() { return ant; } };
