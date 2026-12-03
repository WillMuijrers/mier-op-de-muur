// Sfeer: mist, zichtbare lichtbundels onder de spots en zwevende stofjes.
//
//   - mist:        verre dingen vervagen, de kamer voelt groot (je bent piepklein!)
//   - lichtbundels: een doorzichtige kegel onder elke spot, fel bij de lamp, vervagend naar de vloer
//   - stofjes:     kleine deeltjes die langzaam zweven en alleen oplichten ín een lichtbundel
//   - setOn():     lampen aan = warm; lampen uit = blauwige nacht, geen bundels
import * as THREE from 'three';

const V3 = THREE.Vector3;
const MOOD = {
  aan: { fog: 0x241a12, density: 0.13 },
  uit: { fog: 0x0b1020, density: 0.2 },
};

/**
 * @param {THREE.Scene} scene
 * @param {THREE.Group} world   hierin komen bundels en stofjes (weg bij een nieuwe kamer)
 * @param {object} lamps        resultaat van addCeilingLamps (lights.js)
 * @param {THREE.Vector3} spawn midden van de kamer (op de vloer)
 */
export function addAmbience(scene, world, lamps, spawn) {
  scene.fog = new THREE.FogExp2(MOOD.aan.fog, MOOD.aan.density);
  const spots = lamps.lamps.map(l => l.spot);

  // ---------- lichtbundels ----------
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0xffd7a0) }, uStrength: { value: 0.16 } },
    vertexShader: /* glsl */`
      varying float vDown;      // 0 bij de lamp, 1 bij de vloer
      varying float vFacing;    // 1 = kegel kijkt naar je toe, 0 = je kijkt langs de rand
      void main() {
        vDown = clamp(-position.y, 0.0, 1.0);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        vFacing = abs(dot(n, normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      uniform float uStrength;
      varying float vDown;
      varying float vFacing;
      void main() {
        float a = pow(1.0 - vDown, 1.6) * pow(vFacing, 1.5) * uStrength;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const beams = spots.map(spot => {
    const h = spot.position.y - spawn.y;
    const r = Math.tan(spot.angle) * h;
    // kegel met de punt bij de lamp; geometrie is 1 hoog zodat de shader 0..1 krijgt
    const geo = new THREE.ConeGeometry(r / h, 1, 40, 1, true).translate(0, -0.5, 0);
    const beam = new THREE.Mesh(geo, beamMat);
    beam.position.copy(spot.position);
    beam.scale.set(h, h, h);
    beam.renderOrder = 2;
    world.add(beam);
    return beam;
  });

  // ---------- stofjes ----------
  // verspreid door de kamer rond de spots: van vloer tot plafond, 1 m buiten de buitenste spots
  const box = new THREE.Box3();
  for (const s of spots) box.expandByPoint(s.position);
  if (box.isEmpty()) box.setFromCenterAndSize(spawn.clone().setY(spawn.y + 1.2), new V3(2, 2.4, 2));
  box.min.x -= 1; box.max.x += 1; box.min.z -= 1; box.max.z += 1;
  box.min.y = spawn.y + 0.02;
  const N = 2600;
  const pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = THREE.MathUtils.lerp(box.min.x, box.max.x, Math.random());
    pos[i * 3 + 1] = THREE.MathUtils.lerp(box.min.y, box.max.y, Math.random());
    pos[i * 3 + 2] = THREE.MathUtils.lerp(box.min.z, box.max.z, Math.random());
    seed[i] = Math.random();
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dustGeo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const MAX = 4; // zoveel spots kent de shader
  const spotPos = [], spotDir = [];
  for (let i = 0; i < MAX; i++) {
    const s = spots[i];
    spotPos.push(s ? s.position.clone() : new V3(0, -999, 0));
    spotDir.push(s ? s.target.position.clone().sub(s.position).normalize() : new V3(0, -1, 0));
  }
  const dustMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSize: { value: 0.0022 },          // stofje van ruim 2 mm (op mierenformaat goed te zien)
      uScale: { value: 500 },            // wordt elke frame gezet: pixels per meter op 1 m afstand
      uSpotPos: { value: spotPos },
      uSpotDir: { value: spotDir },
      uCos: { value: Math.cos(spots[0] ? spots[0].angle : 0.4) },
      uOn: { value: 1 },
      uColor: { value: new THREE.Color(0xffe6c0) },
    },
    vertexShader: /* glsl */`
      attribute float seed;
      uniform float uTime, uSize, uScale, uCos, uOn;
      uniform vec3 uSpotPos[${MAX}];
      uniform vec3 uSpotDir[${MAX}];
      varying float vLight;
      void main() {
        // langzaam zweven: elk stofje draait zijn eigen kringetje
        vec3 p = position;
        float t = uTime * (0.15 + seed * 0.2) + seed * 40.0;
        p += vec3(sin(t) * 0.05, sin(t * 0.7) * 0.03, cos(t * 0.8) * 0.05);
        // licht: zit het stofje in een lichtbundel?
        float light = 0.0;
        for (int i = 0; i < ${MAX}; i++) {
          vec3 d = p - uSpotPos[i];
          float c = dot(normalize(d), uSpotDir[i]);
          light = max(light, smoothstep(uCos - 0.02, uCos + 0.05, c));
        }
        vLight = mix(0.06, 1.0, light) * uOn;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(uSize * uScale / -mv.z, 0.0, 24.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      varying float vLight;
      void main() {
        float d = length(gl_PointCoord - 0.5);      // rond, met zachte rand
        float a = smoothstep(0.5, 0.0, d) * vLight * 0.8;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  world.add(dust);

  let on = true;
  return {
    setOn(v) {
      on = v;
      const m = on ? MOOD.aan : MOOD.uit;
      scene.fog.color.set(m.fog); scene.fog.density = m.density;
      for (const b of beams) b.visible = on;
      dustMat.uniforms.uOn.value = on ? 1 : 0.35; // in het donker zie je nog een paar stofjes
    },
    /** Elke frame: stofjes laten zweven en de puntgrootte bij de camera laten passen. */
    update(dt, camera, renderer) {
      dustMat.uniforms.uTime.value += dt;
      const h = renderer.domElement.height;
      dustMat.uniforms.uScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    },
    dispose() { scene.fog = null; },
  };
}
