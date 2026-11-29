import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/*
  Voltix can scene (vanilla three.js, driven from React).
  Every <section data-can="x:..;y:..;ry:.."> on the page is a keyframe;
  data-can-m overrides it on narrow screens. The can eases between them as you scroll.
    x, y  position as a fraction of the visible width / height (y up)
    rx rz tilt in radians, ry turn in full rotations (0.5 = back of can)
    s     scale, spin  auto-rotate amount 0..1, word  wordmark opacity, glow  ribbon strength
    pour  1 = play the pour into the glass (gx, gy glass position as fractions, gs glass scale)
    crack 1 = pop the tab with a fizz burst when the section arrives
    ca, cb  bring in the extra cans: ca = floating hero formation, cb = lined-up pack
*/

const KEYS = ['x', 'y', 'rx', 'ry', 'rz', 's', 'spin', 'word', 'glow', 'pour', 'gx', 'gy', 'gs', 'crack', 'ca', 'cb'];
const BASE_KF = { x: 0, y: 0, rx: 0, ry: 0, rz: 0, s: 1, spin: 0, word: 0, glow: 0.6, pour: 0, gx: -0.31, gy: -0.38, gs: 0.9, crack: 0, ca: 0, cb: 0 };
const TAU = Math.PI * 2;
const LIME = '#c8f031';

function parseKf(str) {
  const kf = { ...BASE_KF };
  (str || '').split(';').forEach((pair) => {
    const [k, v] = pair.split(':').map((s) => s && s.trim());
    if (k in kf && v !== undefined && !Number.isNaN(parseFloat(v))) kf[k] = parseFloat(v);
  });
  return kf;
}

const smooth = (t) => t * t * (3 - 2 * t);

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Condensation: a tileable normal map of water droplets, drawn once on a canvas. */
function makeDropletNormals(size = 1024, count = 1100) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) { d[i] = 128; d[i + 1] = 128; d[i + 2] = 255; d[i + 3] = 255; }
  const rand = mulberry32(11);
  for (let n = 0; n < count; n++) {
    const r = 1.5 + rand() ** 3 * 13;
    const ry = r * (1 + rand() * 0.4);
    const cx = rand() * size;
    const cy = rand() * size;
    for (let y = -Math.ceil(ry); y <= ry; y++) {
      for (let x = -Math.ceil(r); x <= r; x++) {
        const nx = x / r;
        const ny = y / ry;
        const q = nx * nx + ny * ny;
        if (q >= 1) continue;
        const nz = Math.sqrt(1 - q);
        const px = (((Math.round(cx + x)) % size) + size) % size;
        const py = (((Math.round(cy + y)) % size) + size) % size;
        const k = (py * size + px) * 4;
        d[k] = (nx * 0.5 + 0.5) * 255;
        d[k + 1] = (-ny * 0.5 + 0.5) * 255;
        d[k + 2] = nz * 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/* Faint VOLTIX wordmark that sits behind the can in the hero. */
function makeWordmark() {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 560;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const draw = () => {
    ctx.clearRect(0, 0, c.width, c.height);
    if ('fontStretch' in ctx) ctx.fontStretch = 'expanded';
    ctx.font = 'italic 900 420px Archivo, "Arial Black", Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText('VOLTIX').width;
    const k = Math.min(1, (c.width * 0.94) / w);
    ctx.save();
    ctx.translate(c.width / 2, c.height / 2 + 16);
    ctx.scale(k, k);
    const g = ctx.createLinearGradient(0, -210, 0, 210);
    g.addColorStop(0, 'rgba(200,240,49,0.12)');
    g.addColorStop(1, 'rgba(200,240,49,0.01)');
    ctx.fillStyle = g;
    ctx.fillText('VOLTIX', 0, 0);
    ctx.lineWidth = 2.5 / k;
    ctx.strokeStyle = 'rgba(214,247,90,0.22)';
    ctx.strokeText('VOLTIX', 0, 0);
    ctx.restore();
    tex.needsUpdate = true;
  };
  draw();
  if (document.fonts && document.fonts.load) {
    document.fonts.load('italic 900 100px Archivo').then(draw).catch(() => {});
  }
  return new THREE.Mesh(
    new THREE.PlaneGeometry(1, c.height / c.width),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false })
  );
}

/* Glowing lime ribbon orbiting the can: the label swoosh, in 3D. */
function makeRibbon({ radius, rise, turns, tilt, speed, offset, thickness, phase }) {
  const pts = [];
  for (let i = 0; i <= 240; i++) {
    const t = i / 240;
    const a = t * turns * TAU + phase;
    pts.push(new THREE.Vector3(
      Math.cos(a) * radius * (1 + 0.07 * Math.sin(a * 2)),
      (t - 0.5) * rise + Math.sin(a * 1.5) * 0.18,
      Math.sin(a) * radius
    ));
  }
  const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 260, thickness, 6, false);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uSpeed: { value: speed }, uOffset: { value: offset },
      uOpacity: { value: 1 }, uColor: { value: new THREE.Color(LIME) },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      uniform float uTime, uSpeed, uOffset, uOpacity;
      uniform vec3 uColor;
      void main(){
        float x = fract(vUv.x * 1.6 - uTime * uSpeed + uOffset);
        float streak = pow(x, 7.0) * smoothstep(1.0, 0.975, x);
        float ends = smoothstep(0.0, 0.1, vUv.x) * smoothstep(1.0, 0.9, vUv.x);
        float a = (0.05 + streak * 0.8) * ends * uOpacity;
        gl_FragColor = vec4(uColor * (0.8 + streak * 1.4), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.z = tilt;
  return mesh;
}

/* Rising carbonation bubbles filling the stage. */
function makeBubbles(count) {
  const rand = mulberry32(5);
  const pos = new Float32Array(count * 3);
  const speed = new Float32Array(count);
  const size = new Float32Array(count);
  const phase = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (rand() - 0.5) * 22;
    pos[i * 3 + 1] = (rand() - 0.5) * 14;
    pos[i * 3 + 2] = -7 + rand() * 10;
    speed[i] = 0.25 + rand() * 0.9;
    size[i] = 5 + rand() ** 2 * 26;
    phase[i] = rand() * TAU;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uPR: { value: 1 }, uHeight: { value: 14 },
      uOpacity: { value: 0.26 }, uColor: { value: new THREE.Color('#d4f07a') },
    },
    vertexShader: /* glsl */`
      attribute float aSpeed; attribute float aSize; attribute float aPhase;
      uniform float uTime, uPR, uHeight;
      varying float vFade;
      void main(){
        vec3 p = position;
        p.y = mod(p.y + uTime * aSpeed + uHeight * 0.5, uHeight) - uHeight * 0.5;
        p.x += sin(uTime * 0.9 + aPhase) * 0.12;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uPR * (10.0 / -mv.z);
        vFade = smoothstep(uHeight * 0.5, uHeight * 0.32, abs(p.y));
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uOpacity;
      varying float vFade;
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        if (d > 0.5) discard;
        float ring = smoothstep(0.5, 0.43, d) * (0.18 + smoothstep(0.28, 0.46, d));
        float hl = smoothstep(0.14, 0.0, length(c - vec2(-0.14, -0.14)));
        gl_FragColor = vec4(uColor, (ring * 0.55 + hl * 0.8) * vFade * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return new THREE.Points(geo, mat);
}

function roundedRect(path, x, y, w, h, r) {
  path.moveTo(x + r, y);
  path.lineTo(x + w - r, y);
  path.quadraticCurveTo(x + w, y, x + w, y + r);
  path.lineTo(x + w, y + h - r);
  path.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  path.lineTo(x + r, y + h);
  path.quadraticCurveTo(x, y + h, x, y + h - r);
  path.lineTo(x, y + r);
  path.quadraticCurveTo(x, y, x + r, y);
}

/* The can itself: printed label cylinder, lime shoulder, aluminium base, rim, lid and tab. */
function makeCan(labelTex, drops, anisotropy) {
  const can = new THREE.Group();
  const LABEL_H = 4.6;
  const half = LABEL_H / 2;
  const v = (r, y) => new THREE.Vector2(r, y);

  labelTex.colorSpace = THREE.SRGBColorSpace;
  labelTex.anisotropy = anisotropy;

  const dropsLabel = drops.clone(); dropsLabel.repeat.set(4, 3); dropsLabel.needsUpdate = true;
  const dropsBand = drops.clone(); dropsBand.repeat.set(4, 0.35); dropsBand.needsUpdate = true;

  const labelMat = new THREE.MeshPhysicalMaterial({
    map: labelTex, metalness: 0.22, roughness: 0.42,
    clearcoat: 1, clearcoatRoughness: 0.08,
    clearcoatNormalMap: dropsLabel, clearcoatNormalScale: new THREE.Vector2(0.9, 0.9),
  });
  const limeMat = new THREE.MeshPhysicalMaterial({
    color: '#b9de25', metalness: 0.7, roughness: 0.3,
    clearcoat: 1, clearcoatRoughness: 0.1,
    clearcoatNormalMap: dropsBand, clearcoatNormalScale: new THREE.Vector2(0.7, 0.7),
  });
  const alu = new THREE.MeshPhysicalMaterial({ color: '#dfe3e8', metalness: 1, roughness: 0.24 });
  const aluDark = new THREE.MeshPhysicalMaterial({ color: '#b9bec6', metalness: 1, roughness: 0.34 });

  const label = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, LABEL_H, 96, 1, true), labelMat);
  can.add(label);

  const bottom = new THREE.LatheGeometry([
    v(0, -half - 0.1), v(0.45, -half - 0.14), v(0.7, -half - 0.23), v(0.78, -half - 0.28),
    v(0.85, -half - 0.27), v(0.93, -half - 0.2), v(0.985, -half - 0.1), v(1, -half + 0.02),
  ], 64);
  can.add(new THREE.Mesh(bottom, alu));

  const shoulder = new THREE.LatheGeometry([
    v(1, half - 0.03), v(1, half + 0.02), v(0.99, half + 0.12), v(0.955, half + 0.22),
    v(0.905, half + 0.3), v(0.875, half + 0.34),
  ], 64);
  can.add(new THREE.Mesh(shoulder, limeMat));

  const lidY = half + 0.325;
  const rim = new THREE.LatheGeometry([
    v(0.875, half + 0.34), v(0.872, half + 0.38), v(0.89, half + 0.42), v(0.885, half + 0.46),
    v(0.86, half + 0.48), v(0.835, half + 0.46), v(0.825, half + 0.42), v(0.82, half + 0.36),
    v(0.78, lidY + 0.005), v(0.4, lidY), v(0, lidY - 0.005),
  ], 64);
  can.add(new THREE.Mesh(rim, alu));

  const groove = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.012, 8, 96), aluDark);
  groove.rotation.x = Math.PI / 2;
  groove.position.y = lidY + 0.004;
  can.add(groove);

  const tabShape = new THREE.Shape();
  roundedRect(tabShape, -0.2, -0.16, 0.4, 0.8, 0.16);
  const hole = new THREE.Path();
  roundedRect(hole, -0.12, 0.28, 0.24, 0.26, 0.1);
  tabShape.holes.push(hole);
  const tabGeo = new THREE.ExtrudeGeometry(tabShape, {
    depth: 0.02, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 14,
  });
  tabGeo.rotateX(Math.PI / 2);
  const tab = new THREE.Mesh(tabGeo, alu);
  tab.position.y = lidY + 0.04;
  can.add(tab);

  const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.04, 24), aluDark);
  rivet.position.y = lidY + 0.02;
  can.add(rivet);

  can.position.y = -0.1;
  can.userData = { tab, rimY: half + 0.46 - 0.1, lidY: lidY - 0.1 };
  return can;
}

/* Glass, liquid, ice, in-glass bubbles and the pour stream. */
function makePourRig(scene) {
  // Slim highball to match the slim can: smoky navy glass with a lime base ring.
  const G_H = 2.5, G_R = 0.62, G_IN = 0.57, G_BASE = 0.22, L_R = 0.565;
  const v = (r, y) => new THREE.Vector2(r, y);
  const root = new THREE.Group();
  scene.add(root);

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#6f86ab', metalness: 0, roughness: 0.05, transparent: true, opacity: 0.3,
    side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 2.2,
  });
  const glass = new THREE.Mesh(new THREE.LatheGeometry([
    v(0, 0), v(G_R - 0.06, 0), v(G_R, 0.06), v(G_R, G_H), v(G_R - 0.025, G_H + 0.015), v(G_IN, G_H), v(G_IN, G_BASE), v(0, G_BASE),
  ], 72), glassMat);
  glass.renderOrder = 4;
  root.add(glass);

  // Solid navy foot so the glass sits on something with weight.
  const foot = new THREE.Mesh(
    new THREE.CylinderGeometry(G_R, G_R - 0.02, G_BASE, 64),
    new THREE.MeshPhysicalMaterial({ color: '#1a2c4a', metalness: 0.2, roughness: 0.25, clearcoat: 1, transparent: true, opacity: 0.85 })
  );
  foot.position.y = G_BASE / 2;
  foot.renderOrder = 0;
  root.add(foot);

  const limeTrim = new THREE.MeshStandardMaterial({ color: '#c8f031', emissive: '#c8f031', emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.2 });
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(G_R + 0.002, 0.016, 8, 96), limeTrim);
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = G_BASE + 0.01;
  root.add(baseRing);


  const liquidMat = new THREE.MeshPhysicalMaterial({
    color: '#a9cc16', emissive: '#2c4600', emissiveIntensity: 0.7, roughness: 0.12, metalness: 0,
    transparent: true, opacity: 0.8, depthWrite: false,
  });
  const liquidGeo = new THREE.CylinderGeometry(L_R, L_R, 1, 56, 1, false);
  liquidGeo.translate(0, 0.5, 0);
  const liquid = new THREE.Mesh(liquidGeo, liquidMat);
  liquid.position.y = G_BASE;
  liquid.renderOrder = 1;
  root.add(liquid);

  const foamMat = new THREE.MeshBasicMaterial({ color: '#eaffb8', transparent: true, opacity: 0.4, depthWrite: false });
  const foamGeo = new THREE.CircleGeometry(L_R, 56);
  foamGeo.rotateX(-Math.PI / 2);
  const foam = new THREE.Mesh(foamGeo, foamMat);
  foam.renderOrder = 2;
  root.add(foam);

  const iceMat = new THREE.MeshPhysicalMaterial({
    color: '#effcff', roughness: 0.12, metalness: 0, transparent: true, opacity: 0.42, depthWrite: false,
  });
  const iceGeo = new RoundedBoxGeometry(0.34, 0.34, 0.34, 3, 0.07);
  const ice = [[-0.16, 0.2, 0.08, 0.3], [0.16, 0.22, -0.12, 1.1], [0.0, 0.56, 0.1, 2.2]].map(([x, y, z, r]) => {
    const m = new THREE.Mesh(iceGeo, iceMat);
    m.position.set(x, G_BASE + y, z);
    m.rotation.set(r, r * 1.7, r * 0.6);
    m.userData = { x, y: G_BASE + y, z, r };
    m.renderOrder = 3;
    root.add(m);
    return m;
  });

  // Carbonation inside the glass.
  const N = 110;
  const rand = mulberry32(21);
  const bp = new Float32Array(N * 3), bs = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = rand() * TAU, r = Math.sqrt(rand()) * 0.5;
    bp[i * 3] = Math.cos(a) * r; bp[i * 3 + 1] = rand(); bp[i * 3 + 2] = Math.sin(a) * r;
    bs[i] = 0.25 + rand() * 0.6;
  }
  const bGeo = new THREE.BufferGeometry();
  bGeo.setAttribute('position', new THREE.BufferAttribute(bp, 3));
  bGeo.setAttribute('aSpeed', new THREE.BufferAttribute(bs, 1));
  const bMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uH: { value: 0 }, uBase: { value: G_BASE }, uSize: { value: 1 }, uOpacity: { value: 0 } },
    vertexShader: /* glsl */`
      attribute float aSpeed; uniform float uTime, uH, uBase, uSize;
      void main(){
        vec3 p = position;
        p.y = uBase + fract(p.y + uTime * aSpeed) * max(uH - 0.04, 0.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * (2.0 + aSpeed * 4.0) * (14.0 / -mv.z);
      }`,
    fragmentShader: /* glsl */`
      uniform float uOpacity;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        gl_FragColor = vec4(vec3(0.95, 1.0, 0.8), smoothstep(0.5, 0.2, d) * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const inBubbles = new THREE.Points(bGeo, bMat);
  inBubbles.renderOrder = 2;
  root.add(inBubbles);

  // Stream from the can's lip to the liquid surface (rebuilt each frame while pouring).
  const streamMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uHead: { value: 0 }, uTail: { value: 0 }, uColor: { value: new THREE.Color('#c2e33a') } },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      varying vec2 vUv; uniform float uTime, uHead, uTail; uniform vec3 uColor;
      void main(){
        if (vUv.x > uHead || vUv.x < uTail) discard;
        float band = 0.78 + 0.22 * sin(vUv.x * 46.0 - uTime * 20.0 + sin(vUv.y * 6.2832) * 1.6);
        float rim = 0.7 + 0.3 * cos(vUv.y * 6.2832);
        gl_FragColor = vec4(uColor * band * rim, 0.88);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const stream = new THREE.Mesh(new THREE.BufferGeometry(), streamMat);
  stream.renderOrder = 2;
  stream.frustumCulled = false;
  scene.add(stream);

  const tmp = new THREE.Vector3(), lip = new THREE.Vector3(), surf = new THREE.Vector3();
  const c1 = new THREE.Vector3(), c2 = new THREE.Vector3();

  return {
    update({ t, dt, cur, pourT, reduced, visW, visH, spin, can }) {
      const w = cur.pour;
      root.visible = w > 0.002;
      if (!root.visible) { stream.visible = false; return; }
      // Slide up from below the screen on the way in, drop back out on the way out.
      const baseY = cur.gy * visH;
      const offscreen = -visH / 2 - G_H * cur.gs - 0.4 - baseY;
      const e = 1 - (1 - w) ** 3;
      root.position.set(cur.gx * visW, baseY + offscreen * (1 - e), 0.4);
      root.rotation.z = (1 - e) * 0.18;
      root.scale.setScalar(cur.gs);

      const fill = reduced ? (w > 0.5 ? 1 : 0) : smooth(THREE.MathUtils.clamp((pourT - 0.45) / 3.3, 0, 1));
      const h = fill * (G_H - G_BASE - 0.12);
      liquid.scale.y = Math.max(h, 0.0001);
      liquid.visible = h > 0.005;
      foam.visible = liquid.visible;
      foam.position.y = G_BASE + h + 0.004;
      const pouring = pourT > 0.1 && pourT < 3.9;
      foamMat.opacity = pouring ? 0.55 : 0.32;
      bMat.uniforms.uTime.value = reduced ? 0 : t;
      bMat.uniforms.uH.value = h;
      bMat.uniforms.uSize.value = cur.gs * (window.devicePixelRatio > 1 ? 1.4 : 1);
      bMat.uniforms.uOpacity.value = pouring ? 0.9 : 0.55;
      ice.forEach((m, i) => {
        const d = m.userData;
        const floatY = G_BASE + h - 0.16 + Math.sin(t * 1.3 + i) * 0.02;
        m.position.y = Math.max(d.y, floatY);
        m.rotation.y = d.r * 1.7 + (reduced ? 0 : Math.sin(t * 0.5 + i) * 0.08);
      });

      // Stream
      const head = THREE.MathUtils.clamp((pourT - 0.1) / 0.35, 0, 1);
      const tail = THREE.MathUtils.clamp((pourT - 3.55) / 0.35, 0, 1);
      stream.visible = !reduced && w > 0.92 && head > 0 && tail < 1;
      if (!stream.visible) return;
      // Lowest point of the can's rim in world space = where the drink leaves the can.
      let best = Infinity;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU;
        tmp.set(Math.cos(a) * 0.84, can.userData.rimY, Math.sin(a) * 0.84);
        spin.localToWorld(tmp);
        if (tmp.y < best) { best = tmp.y; lip.copy(tmp); }
      }
      root.updateMatrixWorld(true);
      surf.set(0, G_BASE + h, 0);
      root.localToWorld(surf);
      const drop = Math.max(lip.y - surf.y, 0.3);
      c1.set(lip.x + (surf.x - lip.x) * 0.15, lip.y + 0.05, lip.z);
      c2.set(surf.x, surf.y + drop * 0.55, surf.z);
      const curve = new THREE.CubicBezierCurve3(lip, c1, c2, surf);
      stream.geometry.dispose();
      stream.geometry = new THREE.TubeGeometry(curve, 48, 0.05 * cur.gs, 8, false);
      streamMat.uniforms.uTime.value = t;
      streamMat.uniforms.uHead.value = head;
      streamMat.uniforms.uTail.value = tail;
    },
  };
}

/* Fizz burst when the tab pops. Particles live in world space with gravity. */
function makeSpray(scene, count) {
  const pos = new Float32Array(count * 3);
  const life = new Float32Array(count);
  const size = new Float32Array(count);
  const vel = new Float32Array(count * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aLife', new THREE.BufferAttribute(life, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uPR: { value: Math.min(window.devicePixelRatio || 1, 1.75) } },
    vertexShader: /* glsl */`
      attribute float aLife; attribute float aSize; uniform float uPR; varying float vLife;
      void main(){
        vLife = aLife;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aLife > 0.0 ? aSize * uPR * (12.0 / -mv.z) : 0.0;
      }`,
    fragmentShader: /* glsl */`
      varying float vLife;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5 || vLife <= 0.0) discard;
        vec3 col = mix(vec3(0.78, 0.94, 0.2), vec3(1.0), 0.45);
        gl_FragColor = vec4(col, smoothstep(0.5, 0.1, d) * min(vLife * 2.5, 1.0) * 0.8);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  const rand = mulberry32(99);
  const origin = new THREE.Vector3(), up = new THREE.Vector3(), q = new THREE.Quaternion();
  let alive = false;

  return {
    burst(spin, can) {
      origin.set(0, can.userData.lidY + 0.03, -0.42);
      spin.localToWorld(origin);
      spin.getWorldQuaternion(q);
      up.set(0, 1, 0).applyQuaternion(q);
      const sc = spin.getWorldScale(new THREE.Vector3()).x;
      for (let i = 0; i < count; i++) {
        const sp = (1.8 + rand() * 3.4) * sc;
        pos[i * 3] = origin.x; pos[i * 3 + 1] = origin.y; pos[i * 3 + 2] = origin.z;
        vel[i * 3] = up.x * sp + (rand() - 0.5) * 2.4 * sc;
        vel[i * 3 + 1] = up.y * sp + (rand() - 0.5) * 1.2 * sc;
        vel[i * 3 + 2] = up.z * sp + (rand() - 0.5) * 2.4 * sc;
        life[i] = 0.5 + rand() * 0.9;
        size[i] = 3 + rand() * 9;
      }
      geo.attributes.aSize.needsUpdate = true;
      alive = true;
    },
    update(dt) {
      if (!alive) return;
      let any = false;
      for (let i = 0; i < count; i++) {
        if (life[i] <= 0) continue;
        any = true;
        life[i] -= dt;
        vel[i * 3 + 1] -= 6.5 * dt;
        const drag = Math.exp(-dt * 1.6);
        vel[i * 3] *= drag; vel[i * 3 + 2] *= drag;
        pos[i * 3] += vel[i * 3] * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aLife.needsUpdate = true;
      alive = any;
    },
  };
}

/* Extra cans. Formation A floats around the hero at different depths; formation B lines up as a pack.
   Each slot: [x, y (fractions of the view), z, scale, tilt]. */
const CREW = {
  A: [[0.4, 0.2, -4, 0.55, -0.36], [0.03, 0.25, -5, 0.5, 0.42], [0.46, -0.22, -7, 0.5, 0.5], [0.2, 0.36, -10, 0.45, -0.55]],
  B: [[-0.15, 0.1, -1.6, 0.52, 0.08], [0.15, 0.1, -1.6, 0.52, -0.08], [-0.28, 0.06, -3.4, 0.5, 0.14], [0.28, 0.06, -3.4, 0.5, -0.14]],
  Am: [[-0.36, 0.33, -5, 0.4, 0.42], [0.38, 0.24, -4, 0.4, -0.36], [-0.3, -0.06, -10, 0.4, -0.55], [0.36, 0.42, -9, 0.4, 0.5]],
  Bm: [[-0.3, 0.2, -2, 0.4, 0.1], [0.3, 0.2, -2, 0.4, -0.1], [-0.5, 0.16, -4.5, 0.38, 0.16], [0.5, 0.16, -4.5, 0.38, -0.16]],
};

function makeCrew(scene, source) {
  const cans = CREW.A.map((_, i) => {
    const g = new THREE.Group();
    const spinner = new THREE.Group();
    spinner.add(source.clone());
    spinner.rotation.y = i * 1.7;
    g.add(spinner);
    g.visible = false;
    g.userData = { spinner, speed: (i % 2 ? -1 : 1) * (0.25 + i * 0.07), phase: i * 1.3 };
    scene.add(g);
    return g;
  });
  const lerp = THREE.MathUtils.lerp;
  return {
    update({ t, dt, cur, reduced, visW, visH, narrow }) {
      const A = narrow ? CREW.Am : CREW.A;
      const B = narrow ? CREW.Bm : CREW.B;
      cans.forEach((g, i) => {
        // Staggered arrival: each can follows a beat behind the one before.
        const ea = smooth(THREE.MathUtils.clamp(cur.ca * 1.3 - i * 0.1, 0, 1));
        const eb = smooth(THREE.MathUtils.clamp(cur.cb * 1.3 - i * 0.1, 0, 1));
        g.visible = ea + eb > 0.002;
        if (!g.visible) return;
        const a = A[i], b = B[i];
        const on = Math.min(ea + eb, 1);
        const wa = ea / Math.max(ea + eb, 1e-5), wb = 1 - wa;
        const fx = (a[0] * wa + b[0] * wb) * visW;
        const fy = (a[1] * wa + b[1] * wb) * visH;
        const fz = a[2] * wa + b[2] * wb;
        const offY = -visH * 0.95 - 3 + fz * 0.25;
        const bob = reduced ? 0 : Math.sin(t * 1.1 + g.userData.phase) * 0.08;
        g.position.set(fx, lerp(offY, fy, on) + bob, fz);
        const tilt = a[4] * wa + b[4] * wb;
        g.rotation.set(0.06, 0, lerp(tilt * 2.4, tilt, on));
        g.scale.setScalar(a[3] * wa + b[3] * wb);
        if (!reduced) g.userData.spinner.rotation.y += g.userData.speed * dt;
      });
    },
  };
}

export function createCanScene({ canvas, labelUrl, onProgress = () => {}, onReady = () => {} }) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrow = () => window.innerWidth < 760;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0b1728');
  scene.fog = new THREE.Fog('#0b1728', 16.5, 27);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0, 14);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.6;

  const key = new THREE.DirectionalLight('#ffffff', 1.0);
  key.position.set(4, 5, 7);
  const limeRim = new THREE.PointLight(LIME, 22, 0, 2);
  limeRim.position.set(-4, 2.5, -2.5);
  const blueRim = new THREE.PointLight('#5aa8ff', 14, 0, 2);
  blueRim.position.set(4.5, -1.5, -2.5);
  scene.add(key, limeRim, blueRim);

  // Backdrop: deep can-navy with a soft lime halo that follows the can.
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 40),
    new THREE.ShaderMaterial({
      uniforms: { uCenter: { value: new THREE.Vector2() }, uGlow: { value: 1 } },
      vertexShader: /* glsl */`
        varying vec2 vP;
        void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        varying vec2 vP; uniform vec2 uCenter; uniform float uGlow;
        void main(){
          vec2 d = vP - uCenter; d.y *= 0.75;
          float r2 = dot(d, d);
          vec3 col = vec3(0.005, 0.012, 0.03);
          col += vec3(0.5, 0.8, 0.04) * (exp(-r2 * 0.05) * 0.05 + exp(-r2 * 0.35) * 0.025) * uGlow;
          col += vec3(0.0, 0.03, 0.09) * exp(-length(vP - vec2(-12.0, 9.0)) * 0.1);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
      depthWrite: false,
    })
  );
  backdrop.position.z = -8;
  scene.add(backdrop);

  const wordmark = makeWordmark();
  wordmark.position.z = -3;
  scene.add(wordmark);

  const bubbles = makeBubbles(narrow() ? 140 : 260);
  scene.add(bubbles);

  // Can rig: group (position/tilt) > spin (turns on the can's own axis) > can.
  const group = new THREE.Group();
  const spin = new THREE.Group();
  group.add(spin);
  scene.add(group);

  const ribbons = new THREE.Group();
  [
    { radius: 1.55, rise: 5.2, turns: 1.15, tilt: 0.38, speed: 0.22, offset: 0.0, thickness: 0.022, phase: 0 },
    { radius: 1.85, rise: 4.2, turns: 0.9, tilt: -0.3, speed: 0.17, offset: 0.45, thickness: 0.014, phase: 2.2 },
  ].forEach((o) => ribbons.add(makeRibbon(o)));
  group.add(ribbons);
  const ribbonMats = ribbons.children.map((m) => m.material);

  // Load the label (unwrapped from the product photos).
  let loaded = false;
  let readyFired = false;
  const manager = new THREE.LoadingManager(
    () => { loaded = true; },
    (_url, done, total) => onProgress(done / total)
  );
  const labelTex = new THREE.TextureLoader(manager).load(labelUrl);
  const drops = makeDropletNormals();
  const can = makeCan(labelTex, drops, renderer.capabilities.getMaxAnisotropy());
  spin.add(can);
  const pour = makePourRig(scene);
  const crew = makeCrew(scene, can);
  const spray = makeSpray(scene, narrow() ? 140 : 240);

  // ----- scroll keyframes -----
  let holds = [];
  function readSections() {
    const vh = window.innerHeight;
    holds = [...document.querySelectorAll('[data-can]')].map((el) => {
      const r = el.getBoundingClientRect();
      const top = r.top + window.scrollY;
      let s = top + vh * 0.35;
      let e = top + r.height - vh * 0.35;
      if (s > e) s = e = top + r.height / 2;
      const src = narrow() && el.dataset.canM ? el.dataset.canM : el.dataset.can;
      return { s, e, kf: parseKf(src) };
    });
  }

  const target = { ...BASE_KF };
  function computeTarget() {
    if (!holds.length) return target;
    const ref = window.scrollY + window.innerHeight * 0.5;
    let a = holds[0].kf, b = a, t = 0;
    if (ref >= holds[holds.length - 1].s) {
      a = b = holds[holds.length - 1].kf;
    } else {
      for (let i = 0; i < holds.length; i++) {
        const h = holds[i];
        if (ref <= h.e) { a = b = h.kf; break; }
        const n = holds[i + 1];
        if (n && ref < n.s) { a = h.kf; b = n.kf; t = smooth((ref - h.e) / (n.s - h.e)); break; }
      }
    }
    for (const k of KEYS) target[k] = a[k] + (b[k] - a[k]) * t;
    return target;
  }

  // ----- input: drag to spin, mouse parallax -----
  let spinAngle = 0, spinVel = 0, dragging = false, lastX = 0, lastT = 0;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  const dragEls = [...document.querySelectorAll('[data-drag]')];
  const onDown = (e) => {
    dragging = true; lastX = e.clientX; lastT = performance.now(); spinVel = 0;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e) => {
    if (e.pointerType === 'mouse') {
      mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.ty = (e.clientY / window.innerHeight) * 2 - 1;
    }
    if (!dragging) return;
    const now = performance.now();
    const delta = (e.clientX - lastX) * 0.012;
    const dtm = Math.max((now - lastT) / 1000, 0.008);
    spinAngle += delta;
    spinVel = THREE.MathUtils.clamp(spinVel * 0.6 + (delta / dtm) * 0.4, -18, 18);
    lastX = e.clientX; lastT = now;
  };
  const onUp = () => { dragging = false; };
  dragEls.forEach((el) => el.addEventListener('pointerdown', onDown));
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);

  // ----- sizing -----
  let prScale = 1;
  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // Resolution: capped, and lowered further if the device can't keep up (see loop).
    const pr = Math.max(0.75, Math.min(window.devicePixelRatio || 1, narrow() ? 1.25 : 1.5) * prScale);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    bubbles.material.uniforms.uPR.value = pr;
    const dist = camera.position.z - wordmark.position.z;
    const wH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    wordmark.scale.setScalar(Math.min(wH * camera.aspect * 0.94, wH * 2.6));
    readSections();
  }
  resize();
  window.addEventListener('resize', resize);
  const ro = new ResizeObserver(() => readSections());
  ro.observe(document.body);

  // ----- loop -----
  const clock = new THREE.Clock();
  const cur = { ...BASE_KF };
  let first = true, frames = 0, raf = 0;
  let pourT = 0, crackT = -1, tabLift = 0, burstDone = false;
  let frameAvg = 1 / 60, lastDrop = 0;

  function frame() {
    raf = requestAnimationFrame(frame);
    const rawDt = clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    // Adaptive quality: if frames average slower than ~40 fps, step the resolution down.
    if (rawDt < 0.25) frameAvg += (rawDt - frameAvg) * 0.05;
    if (clock.elapsedTime > 3 && clock.elapsedTime - lastDrop > 2.5 && frameAvg > 0.025 && prScale > 0.6) {
      prScale -= 0.15;
      lastDrop = clock.elapsedTime;
      resize();
    }
    const t = clock.elapsedTime;
    const tgt = computeTarget();
    const k = first ? 1 : 1 - Math.exp(-dt * (reduced ? 10 : 4.2));
    first = false;
    for (const key2 of KEYS) cur[key2] += (tgt[key2] - cur[key2]) * k;

    if (!dragging) {
      spinAngle += spinVel * dt;
      spinVel *= Math.exp(-dt * 2.2);
      if (!reduced) spinAngle += cur.spin * 0.42 * dt;
      // Where the keyframe doesn't spin, settle onto its exact face.
      if (Math.abs(spinVel) < 0.15 && cur.spin < 0.98) {
        const nearest = Math.round(spinAngle / TAU) * TAU;
        spinAngle += (nearest - spinAngle) * (1 - Math.exp(-dt * 3 * (1 - cur.spin)));
      }
    }
    mouse.x += (mouse.tx - mouse.x) * 0.05;
    mouse.y += (mouse.ty - mouse.y) * 0.05;

    const visH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const visW = visH * camera.aspect;
    const float = reduced ? 0 : Math.sin(t * 1.2) * 0.07;

    group.position.set(cur.x * visW + mouse.x * 0.12, cur.y * visH + float - mouse.y * 0.06, 0);
    group.rotation.set(cur.rx + mouse.y * 0.07, 0, cur.rz - mouse.x * 0.05 + (reduced ? 0 : Math.sin(t * 0.7) * 0.025));
    group.scale.setScalar(cur.s);
    // Pour: once the can has tipped over the glass, stream in, fill, then stand the can back up.
    if (cur.pour > 0.92) pourT += dt;
    else if (cur.pour < 0.05) pourT = 0;
    const pourDone = reduced ? 0 : smooth(THREE.MathUtils.clamp((pourT - 3.9) / 0.9, 0, 1));
    const tipZ = reduced ? cur.rz * (1 - cur.pour * 0.85) : cur.rz * (1 - pourDone * 0.85);
    group.rotation.z = tipZ - mouse.x * 0.05 + (reduced ? 0 : Math.sin(t * 0.7) * 0.025);
    spin.rotation.y = cur.ry * TAU + spinAngle;
    group.updateMatrixWorld(true);
    pour.update({ t, dt, cur, pourT, reduced, visW, visH, spin, can });
    crew.update({ t, dt, cur, reduced, visW, visH, narrow: narrow() });

    // Crack: tab pops up, fizz sprays out of the opening.
    if (cur.crack > 0.9 && crackT < 0) crackT = 0;
    if (crackT >= 0) crackT += dt;
    if (cur.crack < 0.2) crackT = -1;
    let lift = 0;
    if (crackT >= 0) lift = crackT < 0.22 ? smooth(crackT / 0.22) * 1.2 : 1.2 - smooth(THREE.MathUtils.clamp((crackT - 0.22) / 0.7, 0, 1)) * 1.02;
    tabLift += (lift - tabLift) * Math.min(1, dt * 18);
    can.userData.tab.rotation.x = -tabLift;
    if (!burstDone && crackT > 0.16) {
      burstDone = true;
      if (!reduced) spray.burst(spin, can);
    }
    if (crackT < 0) burstDone = false;
    spray.update(dt);

    const tm = reduced ? t * 0.25 : t;
    ribbons.rotation.y = tm * 0.18;
    ribbonMats.forEach((m) => { m.uniforms.uTime.value = tm; m.uniforms.uOpacity.value = cur.glow; });
    bubbles.material.uniforms.uTime.value = reduced ? 0 : t;

    wordmark.material.opacity = cur.word;
    wordmark.visible = cur.word > 0.01;
    wordmark.position.y = group.position.y * ((camera.position.z - wordmark.position.z) / camera.position.z) + 1.05;

    const back = (camera.position.z - backdrop.position.z) / camera.position.z;
    backdrop.material.uniforms.uCenter.value.set(group.position.x * back, group.position.y * back);
    backdrop.material.uniforms.uGlow.value = 0.5 + cur.glow * 0.5;

    renderer.render(scene, camera);

    if (loaded && !readyFired && ++frames > 2) { readyFired = true; onReady(); }
  }
  frame();

  return {
    refresh: readSections,
    dispose() {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      dragEls.forEach((el) => el.removeEventListener('pointerdown', onDown));
      ro.disconnect();
      scene.traverse((o) => {
        o.geometry?.dispose?.();
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        mats.forEach((m) => { Object.values(m).forEach((v) => v?.isTexture && v.dispose()); m.dispose(); });
      });
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
