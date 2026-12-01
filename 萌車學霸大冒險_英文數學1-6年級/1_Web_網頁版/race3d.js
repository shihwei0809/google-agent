// 3D 夢幻造車與競速引擎 (Three.js r128 + Sculpted ExtrudeGeometry + 金屬烤漆 + DIY 造車展示台)
window.Race3D = (() => {
  'use strict';

  const CUSTOM_OPTIONS = {
    bodies: [
      { id: 'supercar', name: '流線超跑', emoji: '🏎️' },
      { id: 'f1', name: 'F1 方程式', emoji: '🏁' },
      { id: 'coupe', name: '迷你龜車', emoji: '🚗' },
      { id: 'jeep', name: '越野吉普', emoji: '🚙' },
      { id: 'rocket', name: '星際火箭', emoji: '🚀' },
      { id: 'monster', name: '怪獸大腳', emoji: '🛻' }
    ],
    decals: [
      { id: 'none', name: '純色亮漆' },
      { id: 'stripes', name: '賽車雙條紋' },
      { id: 'lightning', name: '閃電塗裝' },
      { id: 'stars', name: '星光點點' },
      { id: 'flames', name: '烈焰戰紋' }
    ],
    faces: [
      { id: 'cool-led', name: '帥氣 LED 燈' },
      { id: 'kawaii', name: '萌萌大眼' },
      { id: 'star-eyes', name: '閃亮星星眼' },
      { id: 'sunglasses', name: '酷炫墨鏡' }
    ],
    toppers: [
      { id: 'none', name: '極簡無配件' },
      { id: 'gt-wing', name: 'GT 大尾翼' },
      { id: 'rabbit', name: '草莓兔耳' },
      { id: 'cat', name: '萌萌貓耳' },
      { id: 'crown', name: '黃金皇冠' },
      { id: 'unicorn', name: '獨角獸角' },
      { id: 'devil', name: '小惡魔角' },
      { id: 'rocket-pack', name: '雙管噴射器' },
      { id: 'helmet', name: '熊耳小車手' }
    ],
    wheelStyles: [
      { id: 'sport', name: '競速五輻框' },
      { id: 'star', name: '星芒炫彩框' },
      { id: 'neon', name: '霓虹發光輪' },
      { id: 'offroad', name: '越野大齒胎' }
    ],
    wheelSizes: [
      { id: 0.85, name: '小巧胎' },
      { id: 1.0, name: '標準胎' },
      { id: 1.28, name: '怪獸大胎' }
    ],
    bodyWidths: [
      { id: 1.1, name: '修長車身' },
      { id: 1.65, name: '標準寬度' },
      { id: 2.05, name: '霸氣寬體' }
    ],
    blockShapes: [
      { id: 'box', name: '方形', emoji: '🟦' },
      { id: 'circle', name: '圓形', emoji: '🟠' },
      { id: 'triangle', name: '三角形', emoji: '🔺' },
      { id: 'wedge', name: '斜坡', emoji: '📐' },
      { id: 'capsule', name: '膠囊', emoji: '💊' },
      { id: 'star', name: '星星', emoji: '⭐' },
      { id: 'window', name: '玻璃窗', emoji: '🪟' },
      { id: 'thruster', name: '噴射管', emoji: '🚀' },
      { id: 'wing', name: '尾翼', emoji: '🪽' }
    ],
    swatches: [
      '#ff6b2b', '#ff4757', '#ff6fa5', '#ffd43b', '#2ecc71',
      '#00d2d3', '#228be6', '#7c5cff', '#f1f5f9', '#1e293b'
    ]
  };

  const CARS = [
    {
      id: 'orange-turbo', name: '橘色渦輪超跑', emoji: '🏎️', cost: 0,
      body: 'supercar', primary: '#ff6b2b', secondary: '#ffd166',
      decal: 'stripes', topper: 'gt-wing', face: 'cool-led', wheelStyle: 'sport'
    },
    {
      id: 'strawberry-gt', name: '草莓兔兔跑車', emoji: '🍓', cost: 15,
      body: 'coupe', primary: '#ff6fa5', secondary: '#fff0f6',
      decal: 'stars', topper: 'rabbit', face: 'kawaii', wheelStyle: 'star'
    },
    {
      id: 'mint-jeep', name: '薄荷探險吉普', emoji: '🚙', cost: 25,
      body: 'jeep', primary: '#2ecc71', secondary: '#ffe066',
      decal: 'stripes', topper: 'helmet', face: 'sunglasses', wheelStyle: 'offroad'
    },
    {
      id: 'star-rocket', name: '星際光速火箭', emoji: '🚀', cost: 40,
      body: 'rocket', primary: '#7c5cff', secondary: '#38bdf8',
      decal: 'stars', topper: 'rocket-pack', face: 'cool-led', wheelStyle: 'neon'
    },
    {
      id: 'flash-super', name: '閃電 F1 賽車', emoji: '⚡', cost: 60,
      body: 'f1', primary: '#ffd43b', secondary: '#228be6',
      decal: 'lightning', topper: 'gt-wing', face: 'cool-led', wheelStyle: 'neon'
    },
    {
      id: 'gold-champ', name: '黃金王者超跑', emoji: '👑', cost: 90,
      body: 'supercar', primary: '#f5b800', secondary: '#fff3bf',
      decal: 'flames', topper: 'crown', face: 'star-eyes', wheelStyle: 'star'
    }
  ];

  const RIVAL_SPEC = {
    id: 'rival-abu', name: 'AI 閃電阿布',
    body: 'supercar', primary: '#f1f5f9', secondary: '#38bdf8',
    decal: 'stripes', topper: 'gt-wing', face: 'sunglasses', wheelStyle: 'neon'
  };

  const THEMES = [
    { id: 'meadow', name: '陽光草原', sky: 0xfff6e3, ground: 0x88dc96, stars: false, cost: 0 },
    { id: 'sunset', name: '夕陽海灣', sky: 0xd8f3ff, ground: 0xf7d99c, stars: false, cost: 20 },
    { id: 'candy', name: '糖果王國', sky: 0xffeef6, ground: 0xfcc2d7, stars: false, cost: 35 },
    { id: 'space', name: '星際跑道', sky: 0x24294c, ground: 0x394867, stars: true, cost: 50 }
  ];

  const NITROS = [
    { id: 'fire', name: '烈焰噴射', cost: 0 },
    { id: 'rainbow', name: '彩虹尾焰', cost: 20 },
    { id: 'stardust', name: '星塵光束', cost: 35 },
    { id: 'ice', name: '冰晶極光', cost: 45 }
  ];

  let customCars = [];
  let container = null;
  let scene = null;
  let camera = null;
  let renderer = null;
  let rafId = null;

  let playerCar = null;
  let rivalCar = null;
  let groundMesh = null;
  let skyStarsGroup = null;
  let clouds = [];
  let nitroParticles = [];
  let wheels = [];

  // 造車工坊獨立 3D 展示台狀態
  const preview = {
    el: null,
    scene: null,
    camera: null,
    renderer: null,
    rafId: null,
    carGroup: null,
    turntable: null,
    yaw: 0.55,
    pitch: 0.25,
    dragging: false,
    lastX: 0,
    lastY: 0
  };

  const TRACK_LENGTH = 56;
  const state = {
    ready: false,
    fallback2D: false,
    carId: 'orange-turbo',
    theme: 'meadow',
    nitroStyle: 'fire',
    playerProgress: 0,
    rivalProgress: 0,
    playerZ: 0,
    rivalZ: 0,
    boostTimer: 0,
    wobbleTimer: 0,
    victoryMode: false,
    camMode: 0,
    orbitYaw: 0,
    orbitPitch: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    clockTime: 0
  };

  function getCarMeta(id) {
    return CARS.find(c => c.id === id) || customCars.find(c => c.id === id) || CARS[0];
  }
  function getThemeMeta(id) { return THEMES.find(t => t.id === id) || THEMES[0]; }
  function getNitroMeta(id) { return NITROS.find(n => n.id === id) || NITROS[0]; }

  function parseColor(c, fallback = 0xff6b2b) {
    if (typeof c === 'number') return c;
    if (typeof c === 'string') return new THREE.Color(c);
    return fallback;
  }

  function toonMat(hex, emissiveHex = 0x000000) {
    return new THREE.MeshStandardMaterial({
      color: parseColor(hex),
      roughness: 0.42,
      metalness: 0.08,
      emissive: emissiveHex ? parseColor(emissiveHex) : 0x000000,
      emissiveIntensity: emissiveHex ? 0.35 : 0
    });
  }

  function paintMat(hex, roughness = 0.24, metalness = 0.34) {
    return new THREE.MeshStandardMaterial({
      color: parseColor(hex),
      roughness,
      metalness
    });
  }

  function glassMat() {
    return new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.08,
      metalness: 0.72,
      transparent: true,
      opacity: 0.88
    });
  }

  function chromeMat() {
    return new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.16,
      metalness: 0.88
    });
  }

  function darkTrimMat() {
    return new THREE.MeshStandardMaterial({
      color: 0x1f2430,
      roughness: 0.6,
      metalness: 0.18
    });
  }

  function glowMat(hex, intensity = 0.85) {
    const col = parseColor(hex);
    return new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: intensity,
      roughness: 0.2,
      metalness: 0.1
    });
  }

  // 將 2D 側視輪廓 (+x=車頭, -x=車尾, +y=上方) 擠出並旋轉為 -Z 朝前的 3D 車體
  function extrudeProfile(shape, width, bevel = 0.07) {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: width,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel * 0.85,
      bevelSegments: 3,
      curveSegments: 16
    });
    geo.translate(0, 0, -width / 2);
    geo.rotateY(Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  }

  function addShadow(mesh) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  // ===== 6 種獨立 3D 雕塑車型 =====
  function buildBodyGeometry(bodyType, primaryHex, secondaryHex, root) {
    const bodyM = paintMat(primaryHex);
    const secM = paintMat(secondaryHex, 0.28, 0.25);
    const trimM = darkTrimMat();
    const gM = glassMat();
    const cM = chromeMat();
    const tailGlow = glowMat(0xff2a5f, 0.9);

    let cfg = {
      faceZ: -1.62,
      faceY: 0.72,
      roofY: 1.24,
      roofZ: 0.05,
      rearZ: 1.56,
      rearY: 0.86,
      wheelScale: 1.0,
      wheelPositions: [
        [-0.98, 0.42, -0.96],
        [0.98, 0.42, -0.96],
        [-1.02, 0.42, 0.94],
        [1.02, 0.42, 0.94]
      ]
    };

    if (bodyType === 'supercar') {
      const s = new THREE.Shape();
      s.moveTo(-1.55, 0.34);
      s.lineTo(1.42, 0.32);
      s.quadraticCurveTo(1.66, 0.36, 1.66, 0.52);
      s.quadraticCurveTo(1.52, 0.74, 0.82, 0.84);
      s.lineTo(0.28, 1.18);
      s.quadraticCurveTo(-0.18, 1.26, -0.68, 1.12);
      s.lineTo(-1.38, 0.86);
      s.lineTo(-1.58, 0.72);
      s.closePath();
      const shell = addShadow(new THREE.Mesh(extrudeProfile(s, 1.72, 0.08), bodyM));
      root.add(shell);

      // 流線暗色玻璃座艙
      const cs = new THREE.Shape();
      cs.moveTo(-0.72, 0.88);
      cs.lineTo(0.68, 0.84);
      cs.lineTo(0.24, 1.19);
      cs.quadraticCurveTo(-0.16, 1.27, -0.62, 1.13);
      cs.closePath();
      const canopy = new THREE.Mesh(extrudeProfile(cs, 1.38, 0.04), gM);
      root.add(canopy);

      // 前下擾流板 & 側裙
      const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.09, 0.38), trimM);
      splitter.position.set(0, 0.3, -1.52);
      const lipAccent = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.05, 0.12), secM);
      lipAccent.position.set(0, 0.31, -1.7);
      root.add(splitter, lipAccent);

      // 側進氣口
      [-0.92, 0.92].forEach(sx => {
        const intake = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.32, 0.76), trimM);
        intake.position.set(sx, 0.62, 0.28);
        root.add(intake);
      });

      // 後擴散器 & 貫穿式 LED 尾燈 & 雙排氣管
      const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.22, 0.24), trimM);
      diffuser.position.set(0, 0.36, 1.54);
      const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.1, 0.08), tailGlow);
      tailBar.position.set(0, 0.72, 1.62);
      root.add(diffuser, tailBar);
      [-0.45, 0.45].forEach(px => {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.28, 14), cM);
        pipe.rotation.x = Math.PI / 2;
        pipe.position.set(px, 0.38, 1.64);
        root.add(pipe);
      });

      cfg.faceZ = -1.68;
      cfg.faceY = 0.62;
      cfg.roofY = 1.24;
      cfg.roofZ = 0.02;
      cfg.rearZ = 1.48;
      cfg.rearY = 0.88;
    } else if (bodyType === 'f1') {
      // 中央單體殼與尖鼻錐
      const s = new THREE.Shape();
      s.moveTo(-1.45, 0.32);
      s.lineTo(1.78, 0.3);
      s.lineTo(1.9, 0.42);
      s.lineTo(1.05, 0.68);
      s.lineTo(0.25, 0.76);
      s.lineTo(-0.35, 1.06);
      s.lineTo(-0.85, 1.06);
      s.lineTo(-1.38, 0.66);
      s.closePath();
      const mono = addShadow(new THREE.Mesh(extrudeProfile(s, 0.66, 0.05), bodyM));
      root.add(mono);

      // 雙側箱 (Sidepods)
      [-0.58, 0.58].forEach(sx => {
        const pod = addShadow(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 1.42), bodyM));
        pod.position.set(sx, 0.48, 0.25);
        const vent = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.1), trimM);
        vent.position.set(sx, 0.5, -0.46);
        root.add(pod, vent);
      });

      // 寬大前翼 + 端板
      const fWing = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.08, 0.42), secM);
      fWing.position.set(0, 0.26, -1.78);
      root.add(fWing);
      [-1.12, 1.12].forEach(ex => {
        const ep = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, 0.48), bodyM);
        ep.position.set(ex, 0.34, -1.78);
        root.add(ep);
      });

      // 開放座艙 + 賽車手頭盔 + Halo 護架
      const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.65), trimM);
      cockpit.position.set(0, 0.72, 0.02);
      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 16), secM);
      helmet.position.set(0, 0.88, 0.08);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.16), gM);
      visor.position.set(0, 0.9, -0.08);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.04, 8, 18, Math.PI), trimM);
      halo.rotation.x = Math.PI / 2;
      halo.position.set(0, 0.94, 0.06);
      root.add(cockpit, helmet, visor, halo);

      // 懸吊連桿
      [-0.96, 0.96].forEach(z => {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.1), trimM);
        arm.position.set(0, 0.42, z);
        root.add(arm);
      });

      // 中央 F1 尾燈
      const rainLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.08), tailGlow);
      rainLight.position.set(0, 0.46, 1.5);
      root.add(rainLight);

      cfg.faceZ = -1.88;
      cfg.faceY = 0.46;
      cfg.roofY = 1.08;
      cfg.roofZ = 0.52;
      cfg.rearZ = 1.38;
      cfg.rearY = 0.76;
      cfg.wheelPositions = [
        [-1.06, 0.42, -0.96],
        [1.06, 0.42, -0.96],
        [-1.08, 0.46, 0.96],
        [1.08, 0.46, 0.96]
      ];
    } else if (bodyType === 'coupe') {
      // Choro-Q / 可愛迷你龜車拱形輪廓
      const s = new THREE.Shape();
      s.moveTo(-1.38, 0.34);
      s.lineTo(1.36, 0.34);
      s.quadraticCurveTo(1.56, 0.46, 1.44, 0.72);
      s.quadraticCurveTo(1.16, 0.92, 0.78, 0.98);
      s.quadraticCurveTo(0.42, 1.48, -0.18, 1.48);
      s.quadraticCurveTo(-0.88, 1.46, -1.26, 0.94);
      s.quadraticCurveTo(-1.5, 0.68, -1.38, 0.34);
      s.closePath();
      const shell = addShadow(new THREE.Mesh(extrudeProfile(s, 1.68, 0.12), bodyM));
      root.add(shell);

      // 弧形擋風玻璃與側窗
      const ws = new THREE.Shape();
      ws.moveTo(-0.78, 0.96);
      ws.lineTo(0.72, 0.96);
      ws.quadraticCurveTo(0.38, 1.42, -0.18, 1.42);
      ws.quadraticCurveTo(-0.62, 1.4, -0.78, 0.96);
      const win = new THREE.Mesh(extrudeProfile(ws, 1.52, 0.03), gM);
      root.add(win);

      // 鍍鉻前後保桿
      [-1.5, 1.48].forEach(bz => {
        const bumper = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.66, 12), cM);
        bumper.rotation.z = Math.PI / 2;
        bumper.position.set(0, 0.42, bz);
        root.add(bumper);
      });

      // 圓潤尾燈
      [-0.58, 0.58].forEach(tx => {
        const tl = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), tailGlow);
        tl.scale.set(1, 1, 0.5);
        tl.position.set(tx, 0.68, 1.46);
        root.add(tl);
      });

      cfg.faceZ = -1.5;
      cfg.faceY = 0.72;
      cfg.roofY = 1.52;
      cfg.roofZ = 0.12;
      cfg.rearZ = 1.32;
      cfg.rearY = 0.95;
    } else if (bodyType === 'jeep') {
      // 硬派吉普車體
      const s = new THREE.Shape();
      s.moveTo(-1.44, 0.52);
      s.lineTo(1.42, 0.52);
      s.lineTo(1.48, 1.02);
      s.lineTo(0.68, 1.06);
      s.lineTo(0.48, 1.56);
      s.lineTo(-1.28, 1.56);
      s.lineTo(-1.44, 1.06);
      s.closePath();
      const shell = addShadow(new THREE.Mesh(extrudeProfile(s, 1.72, 0.06), bodyM));
      root.add(shell);

      // 擋風玻璃 & 側窗
      const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.44, 0.1), gM);
      frontGlass.rotation.x = 0.34;
      frontGlass.position.set(0, 1.32, -0.58);
      const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.38, 1.45), gM);
      sideGlass.position.set(0, 1.3, 0.42);
      root.add(frontGlass, sideGlass);

      // 前防撞牛欄桿 + 水箱格柵
      const bullbar = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.24, 0.22), trimM);
      bullbar.position.set(0, 0.62, -1.56);
      const grille = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.34, 0.08), trimM);
      grille.position.set(0, 0.84, -1.5);
      root.add(bullbar, grille);

      // 車頂行李架
      [-0.65, 0.65].forEach(rx => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.42), secM);
        rail.position.set(rx, 1.64, 0.42);
        root.add(rail);
      });

      // 車尾外掛備胎
      const spareTire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.24, 20), trimM);
      spareTire.rotation.x = Math.PI / 2;
      spareTire.position.set(0, 0.96, 1.58);
      const spareRim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.26, 14), secM);
      spareRim.rotation.x = Math.PI / 2;
      spareRim.position.set(0, 0.96, 1.58);
      root.add(spareTire, spareRim);

      cfg.faceZ = -1.54;
      cfg.faceY = 0.86;
      cfg.roofY = 1.66;
      cfg.roofZ = 0.38;
      cfg.rearZ = 1.38;
      cfg.rearY = 1.54;
      cfg.wheelScale = 1.12;
      cfg.wheelPositions = [
        [-1.02, 0.47, -0.94],
        [1.02, 0.47, -0.94],
        [-1.02, 0.47, 0.94],
        [1.02, 0.47, 0.94]
      ];
    } else if (bodyType === 'rocket') {
      // 流線星際火箭機身
      const fuselage = addShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.72, 2.35, 24), bodyM));
      fuselage.rotation.x = Math.PI / 2;
      fuselage.position.set(0, 0.78, 0.15);
      const nose = addShadow(new THREE.Mesh(new THREE.ConeGeometry(0.64, 1.15, 24), secM));
      nose.rotation.x = -Math.PI / 2;
      nose.position.set(0, 0.78, -1.58);
      root.add(fuselage, nose);

      // 氣泡座艙蓋
      const bubble = new THREE.Mesh(new THREE.SphereGeometry(0.56, 20, 16), gM);
      bubble.scale.set(0.95, 0.72, 1.55);
      bubble.position.set(0, 1.14, -0.15);
      root.add(bubble);

      // 雙側三角翼 + 發光翼尖
      const wingShape = new THREE.Shape();
      wingShape.moveTo(0, 0);
      wingShape.lineTo(1.05, 0.9);
      wingShape.lineTo(1.05, 1.28);
      wingShape.lineTo(0, 0.96);
      wingShape.closePath();
      [-1, 1].forEach(dir => {
        const wg = new THREE.ExtrudeGeometry(wingShape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 });
        wg.rotateX(Math.PI / 2);
        const wm = addShadow(new THREE.Mesh(wg, bodyM));
        wm.scale.x = dir;
        wm.position.set(dir * 0.56, 0.68, -0.1);
        root.add(wm);

        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.65, 12), glowMat(secondaryHex, 0.7));
        pod.rotation.x = Math.PI / 2;
        pod.position.set(dir * 1.62, 0.66, 0.96);
        root.add(pod);
      });

      // 車尾三管噴射引擎
      [[0, 0.86, 1.42], [-0.38, 0.62, 1.4], [0.38, 0.62, 1.4]].forEach(([px, py, pz]) => {
        const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.34, 16), cM);
        bell.rotation.x = Math.PI / 2;
        bell.position.set(px, py, pz);
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), glowMat(0x38bdf8, 1.0));
        core.position.set(px, py, pz + 0.14);
        root.add(bell, core);
      });

      cfg.faceZ = -1.55;
      cfg.faceY = 0.8;
      cfg.roofY = 1.48;
      cfg.roofZ = -0.1;
      cfg.rearZ = 1.22;
      cfg.rearY = 1.1;
    } else if (bodyType === 'monster') {
      // 怪獸大腳貨卡 (高底盤 + 外露彈簧懸吊 + 機械增壓器)
      const s = new THREE.Shape();
      s.moveTo(-1.48, 0.74);
      s.lineTo(1.42, 0.74);
      s.lineTo(1.48, 1.24);
      s.lineTo(0.65, 1.28);
      s.lineTo(0.45, 1.76);
      s.lineTo(-0.48, 1.76);
      s.lineTo(-0.62, 1.28);
      s.lineTo(-1.48, 1.28);
      s.closePath();
      const shell = addShadow(new THREE.Mesh(extrudeProfile(s, 1.68, 0.07), bodyM));
      root.add(shell);

      // 座艙玻璃
      const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.4, 0.92), gM);
      cabGlass.position.set(0, 1.5, -0.02);
      root.add(cabGlass);

      // 引擎蓋鍍鉻機械增壓器
      const blower = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.48), cM);
      blower.position.set(0, 1.38, -1.04);
      const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.16), glowMat(0xff4757, 0.7));
      scoop.position.set(0, 1.46, -1.26);
      root.add(blower, scoop);

      // 高底盤大樑 + 4 支彩色避震彈簧
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 2.2), trimM);
      frame.position.set(0, 0.62, 0);
      root.add(frame);
      [[-0.65, -0.96], [0.65, -0.96], [-0.65, 0.96], [0.65, 0.96]].forEach(([sx, sz]) => {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.45, 10), secM);
        strut.position.set(sx, 0.66, sz);
        root.add(strut);
      });

      cfg.faceZ = -1.52;
      cfg.faceY = 1.04;
      cfg.roofY = 1.82;
      cfg.roofZ = 0.0;
      cfg.rearZ = 1.38;
      cfg.rearY = 1.28;
      cfg.wheelScale = 1.35;
      cfg.wheelPositions = [
        [-1.12, 0.56, -0.98],
        [1.12, 0.56, -0.98],
        [-1.12, 0.56, 0.98],
        [1.12, 0.56, 0.98]
      ];
    }

    return cfg;
  }

  // ===== 5 種彩繪塗裝 =====
  function addDecals(root, decalType, secondaryHex, bodyType, cfg) {
    if (!decalType || decalType === 'none') return;
    const decM = paintMat(secondaryHex, 0.22, 0.3);
    const yBase = bodyType === 'monster' ? 1.3 : bodyType === 'jeep' ? 1.09 : bodyType === 'rocket' ? 1.1 : 0.87;

    if (decalType === 'stripes') {
      [-0.22, 0.22].forEach(x => {
        const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 1.05), decM);
        hoodStripe.position.set(x, yBase, -0.95);
        root.add(hoodStripe);
        const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.8), decM);
        roofStripe.position.set(x, cfg.roofY + 0.01, cfg.roofZ);
        root.add(roofStripe);
      });
    } else if (decalType === 'lightning') {
      [-0.9, 0.9].forEach(sx => {
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.58), glowMat(secondaryHex, 0.45));
        b1.rotation.x = 0.28;
        b1.position.set(sx, cfg.faceY + 0.04, -0.15);
        const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.58), glowMat(secondaryHex, 0.45));
        b2.rotation.x = -0.28;
        b2.position.set(sx, cfg.faceY - 0.04, 0.22);
        root.add(b1, b2);
      });
    } else if (decalType === 'stars') {
      const starGeo = new THREE.OctahedronGeometry(0.12, 0);
      [
        [0, yBase + 0.02, -1.05],
        [-0.9, cfg.faceY + 0.06, -0.2],
        [0.9, cfg.faceY + 0.06, -0.2],
        [-0.9, cfg.faceY + 0.06, 0.45],
        [0.9, cfg.faceY + 0.06, 0.45]
      ].forEach(([x, y, z]) => {
        const st = new THREE.Mesh(starGeo, glowMat(secondaryHex, 0.5));
        st.scale.set(0.8, 0.8, 0.8);
        st.position.set(x, y, z);
        root.add(st);
      });
    } else if (decalType === 'flames') {
      const flameM = glowMat(0xff5500, 0.65);
      const flameCore = glowMat(secondaryHex, 0.65);
      [-0.9, 0.9].forEach(sx => {
        for (let i = 0; i < 3; i++) {
          const streak = new THREE.Mesh(new THREE.ConeGeometry(0.11 - i * 0.02, 0.55, 6), i === 1 ? flameCore : flameM);
          streak.rotation.x = Math.PI / 2;
          streak.position.set(sx, cfg.faceY + (i - 1) * 0.12, -0.3 + i * 0.22);
          root.add(streak);
        }
      });
    }
  }

  // ===== 4 種車頭造型 =====
  function addCarFace(root, faceType, cfg) {
    const zFront = cfg.faceZ;
    const yHeight = cfg.faceY;

    if (faceType === 'cool-led') {
      const ledMat = glowMat(0xe0f7ff, 1.0);
      [-0.56, 0.56].forEach((lx, idx) => {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.1, 0.1), ledMat);
        bar.rotation.z = idx === 0 ? -0.14 : 0.14;
        bar.position.set(lx, yHeight, zFront);
        root.add(bar);
      });
      return;
    }

    if (faceType === 'sunglasses') {
      const frameM = darkTrimMat();
      const lensM = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.05, metalness: 0.9 });
      const shineM = glowMat(0xffffff, 0.9);
      [-0.42, 0.42].forEach(lx => {
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.28, 0.1), lensM);
        lens.position.set(lx, yHeight + 0.06, zFront);
        const shine = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.11), shineM);
        shine.rotation.z = 0.45;
        shine.position.set(lx - 0.12, yHeight + 0.06, zFront - 0.01);
        root.add(lens, shine);
      });
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.07, 0.09), frameM);
      bridge.position.set(0, yHeight + 0.1, zFront);
      root.add(bridge);
      return;
    }

    const eyeMat = toonMat(0x2b2d42);
    const whiteMat = glowMat(0xffffff, 0.7);
    const cheekMat = glowMat(0xff8fab, 0.35);

    [-0.42, 0.42].forEach(x => {
      if (faceType === 'star-eyes') {
        const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), glowMat(0xfde047, 0.9));
        star.scale.set(1, 1.1, 0.45);
        star.position.set(x, yHeight + 0.06, zFront);
        root.add(star);
      } else {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 16), eyeMat);
        eye.scale.set(0.95, 1.12, 0.5);
        eye.position.set(x, yHeight + 0.06, zFront);
        const bigShine = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), whiteMat);
        bigShine.position.set(x - 0.04, yHeight + 0.12, zFront - 0.07);
        root.add(eye, bigShine);
      }
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 12), cheekMat);
      cheek.scale.set(1.3, 0.7, 0.35);
      cheek.position.set(x * 1.48, yHeight - 0.08, zFront + 0.04);
      root.add(cheek);
    });
  }

  // ===== 9 種車頂 / 車尾配件 =====
  function addTopper(root, topperType, primaryHex, secondaryHex, cfg) {
    if (!topperType || topperType === 'none') return;
    const pM = paintMat(primaryHex);
    const sM = paintMat(secondaryHex);
    const ry = cfg.roofY;
    const rz = cfg.roofZ;

    if (topperType === 'gt-wing') {
      const blade = addShadow(new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.08, 0.42), darkTrimMat()));
      blade.rotation.x = -0.14;
      blade.position.set(0, cfg.rearY + 0.42, cfg.rearZ);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.04, 0.1), sM);
      trim.position.set(0, cfg.rearY + 0.44, cfg.rearZ + 0.18);
      [-0.58, 0.58].forEach(px => {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.22), darkTrimMat());
        pylon.position.set(px, cfg.rearY + 0.22, cfg.rearZ);
        root.add(pylon);
      });
      [-0.94, 0.94].forEach(ex => {
        const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.28, 0.48), sM);
        endplate.position.set(ex, cfg.rearY + 0.4, cfg.rearZ);
        root.add(endplate);
      });
      root.add(blade, trim);
    } else if (topperType === 'rabbit') {
      [-0.36, 0.36].forEach((ex, i) => {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 14), pM);
        ear.scale.set(0.75, 2.2, 0.55);
        ear.rotation.z = i === 0 ? 0.22 : -0.22;
        ear.position.set(ex, ry + 0.36, rz);
        const inner = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), paintMat(0xfff0f6));
        inner.scale.set(0.65, 1.8, 0.4);
        inner.rotation.z = i === 0 ? 0.22 : -0.22;
        inner.position.set(ex, ry + 0.34, rz - 0.08);
        root.add(ear, inner);
      });
      const bowL = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), paintMat(0xfb7185));
      bowL.scale.set(1.2, 0.8, 0.6);
      bowL.position.set(-0.22, ry + 0.08, rz - 0.25);
      const bowR = bowL.clone();
      bowR.position.x = 0.22;
      const bowC = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), paintMat(0xfde047));
      bowC.position.set(0, ry + 0.08, rz - 0.25);
      root.add(bowL, bowR, bowC);
    } else if (topperType === 'cat') {
      [-0.4, 0.4].forEach((ex, i) => {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.44, 4), pM);
        ear.rotation.y = Math.PI / 4;
        ear.rotation.z = i === 0 ? 0.25 : -0.25;
        ear.position.set(ex, ry + 0.2, rz);
        const inner = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.28, 4), paintMat(0xff8fab));
        inner.rotation.y = Math.PI / 4;
        inner.rotation.z = i === 0 ? 0.25 : -0.25;
        inner.position.set(ex, ry + 0.18, rz - 0.06);
        root.add(ear, inner);
      });
    } else if (topperType === 'crown') {
      const crownM = paintMat(0xfde047, 0.2, 0.75);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.26, 12), crownM);
      base.position.set(0, ry + 0.14, rz);
      root.add(base);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 6), crownM);
        sp.position.set(Math.cos(a) * 0.32, ry + 0.36, rz + Math.sin(a) * 0.32);
        const gem = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), glowMat(0xf43f5e, 0.8));
        gem.position.set(Math.cos(a) * 0.32, ry + 0.48, rz + Math.sin(a) * 0.32);
        root.add(sp, gem);
      }
    } else if (topperType === 'unicorn') {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.72, 16), glowMat(0xfde047, 0.45));
      horn.rotation.x = -0.35;
      horn.position.set(0, ry + 0.34, rz - 0.22);
      root.add(horn);
      const maneColors = [0xff6b6b, 0xffd93d, 0x6bcb77, 0x4d96ff, 0xb983ff];
      maneColors.forEach((mc, i) => {
        const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), paintMat(mc));
        tuft.position.set(0, ry + 0.16 - i * 0.04, rz + i * 0.18);
        root.add(tuft);
      });
    } else if (topperType === 'devil') {
      const hornM = glowMat(0xff4757, 0.4);
      [-0.36, 0.36].forEach((hx, i) => {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.5, 12), hornM);
        horn.rotation.z = i === 0 ? 0.42 : -0.42;
        horn.rotation.x = -0.2;
        horn.position.set(hx, ry + 0.22, rz - 0.08);
        root.add(horn);
      });
    } else if (topperType === 'rocket-pack') {
      [-0.36, 0.36].forEach(rx => {
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.76, 16), chromeMat());
        pod.rotation.x = Math.PI / 2;
        pod.position.set(rx, ry + 0.18, rz + 0.15);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.04, 8, 16), glowMat(0x38bdf8, 0.95));
        ring.position.set(rx, ry + 0.18, rz + 0.54);
        root.add(pod, ring);
      });
    } else if (topperType === 'helmet') {
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 16), toonMat(0xffe0bd));
      head.position.set(0, ry + 0.18, rz);
      const helm = new THREE.Mesh(
        new THREE.SphereGeometry(0.36, 16, 16, 0, Math.PI * 2, 0, Math.PI * 0.58),
        sM
      );
      helm.position.set(0, ry + 0.22, rz);
      root.add(head, helm);
      [-0.28, 0.28].forEach(bx => {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), sM);
        ear.position.set(bx, ry + 0.52, rz);
        root.add(ear);
      });
    }
  }

  // ===== 4 種立體輪框 =====
  function buildWheel(wheelStyle, secondaryHex, scaleFactor, isLeft) {
    const wGroup = new THREE.Group();
    const tireM = darkTrimMat();
    const rimM = paintMat(secondaryHex, 0.2, 0.65);

    const tireGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.34, 24);
    tireGeo.rotateZ(Math.PI / 2);
    const tire = addShadow(new THREE.Mesh(tireGeo, tireM));
    wGroup.add(tire);

    const sideSign = isLeft ? -1 : 1;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.36, 16), chromeMat());
    hub.rotation.z = Math.PI / 2;
    wGroup.add(hub);

    if (wheelStyle === 'sport') {
      for (let i = 0; i < 5; i++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.4, 0.06), rimM);
        spoke.rotation.x = (i / 5) * Math.PI * 2;
        spoke.position.x = sideSign * 0.17;
        wGroup.add(spoke);
      }
    } else if (wheelStyle === 'star') {
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), rimM);
      star.scale.set(0.35, 1, 1);
      star.position.x = sideSign * 0.18;
      wGroup.add(star);
    } else if (wheelStyle === 'neon') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.04, 8, 20), glowMat(secondaryHex, 1.0));
      ring.rotation.y = Math.PI / 2;
      ring.position.x = sideSign * 0.18;
      wGroup.add(ring);
    } else if (wheelStyle === 'offroad') {
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const lug = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.12), tireM);
        lug.position.set(0, Math.cos(ang) * 0.42, Math.sin(ang) * 0.42);
        lug.rotation.x = -ang;
        wGroup.add(lug);
      }
    }

    wGroup.scale.setScalar(scaleFactor);
    return wGroup;
  }

  function buildBlocksCar(spec, root) {
    const carWheels = [];
    const blocks = Array.isArray(spec.blocks) && spec.blocks.length > 0 ? spec.blocks : [
      { shape: 'box', x: 0, y: 0.68, w: 2.6, h: 0.5, depth: 1.6, sym: 'center', rot: 0, color: spec.primary || '#ff6b2b' },
      { shape: 'wedge', x: 0.1, y: 1.15, w: 1.4, h: 0.48, depth: 1.35, sym: 'center', rot: 0, color: spec.secondary || '#ffd166' }
    ];
    const wScale = Number(spec.wheelScale) || 1.0;
    const wheelStyle = spec.wheelStyle || 'sport';
    const secondary = spec.secondary || '#ffd166';

    blocks.forEach(b => {
      const w = Math.max(0.18, Number(b.w) || 0.8);
      const h = Math.max(0.18, Number(b.h) || 0.5);
      const d = Math.max(0.16, Number(b.depth) || 1.5);
      const bx = Number(b.x) || 0;
      const by = Number(b.y) || 0.7;
      const rot = Number(b.rot) || 0;
      const col = b.color || '#ff6b2b';
      const mat = b.shape === 'window' ? glassMat() : b.shape === 'thruster' ? chromeMat() : paintMat(col);

      const makeMesh = () => {
        if (b.shape === 'circle') {
          const r = Math.min(w, h) / 2;
          const geo = new THREE.CylinderGeometry(r, r, d, 24);
          geo.rotateZ(Math.PI / 2);
          geo.scale(1, h / (r * 2), w / (r * 2));
          return addShadow(new THREE.Mesh(geo, mat));
        }
        if (b.shape === 'triangle') {
          const s = new THREE.Shape();
          s.moveTo(-w / 2, -h / 2);
          s.lineTo(w / 2, -h / 2);
          s.lineTo(0, h / 2);
          s.closePath();
          return addShadow(new THREE.Mesh(extrudeProfile(s, d, 0.04), mat));
        }
        if (b.shape === 'wedge') {
          const s = new THREE.Shape();
          s.moveTo(-w / 2, -h / 2);
          s.lineTo(w / 2, -h / 2);
          s.lineTo(-w / 2, h / 2);
          s.closePath();
          return addShadow(new THREE.Mesh(extrudeProfile(s, d, 0.04), mat));
        }
        if (b.shape === 'capsule') {
          const hw = w / 2, hh = h / 2;
          const rad = Math.min(hw, hh) * 0.85;
          const s = new THREE.Shape();
          s.moveTo(-hw + rad, -hh);
          s.lineTo(hw - rad, -hh);
          s.quadraticCurveTo(hw, -hh, hw, -hh + rad);
          s.lineTo(hw, hh - rad);
          s.quadraticCurveTo(hw, hh, hw - rad, hh);
          s.lineTo(-hw + rad, hh);
          s.quadraticCurveTo(-hw, hh, -hw, hh - rad);
          s.lineTo(-hw, -hh + rad);
          s.quadraticCurveTo(-hw, -hh, -hw + rad, -hh);
          return addShadow(new THREE.Mesh(extrudeProfile(s, d, 0.04), mat));
        }
        if (b.shape === 'star') {
          const outer = Math.min(w, h) / 2;
          const inner = outer * 0.44;
          const s = new THREE.Shape();
          for (let i = 0; i < 10; i++) {
            const ang = (i / 10) * Math.PI * 2 - Math.PI / 2;
            const rad = i % 2 === 0 ? outer : inner;
            const px = Math.cos(ang) * rad * (w / (outer * 2));
            const py = Math.sin(ang) * rad * (h / (outer * 2));
            if (i === 0) s.moveTo(px, py); else s.lineTo(px, py);
          }
          s.closePath();
          return addShadow(new THREE.Mesh(extrudeProfile(s, d, 0.03), mat));
        }
        if (b.shape === 'thruster') {
          const grp = new THREE.Group();
          const r = Math.min(h, d) * 0.45;
          const body = addShadow(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.78, r, w, 16), mat));
          body.rotation.x = Math.PI / 2;
          const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.85, 0.045, 8, 16), glowMat(col, 0.95));
          ring.position.z = w / 2;
          grp.add(body, ring);
          return grp;
        }
        if (b.shape === 'wing') {
          return addShadow(new THREE.Mesh(new THREE.BoxGeometry(d, Math.max(0.08, h * 0.35), w), mat));
        }
        return addShadow(new THREE.Mesh(new THREE.BoxGeometry(d, h, w), mat));
      };

      const offsets = b.sym === 'both' ? [-0.74, 0.74] : [0];
      offsets.forEach(ox => {
        const mesh = makeMesh();
        mesh.position.set(ox, by, -bx);
        mesh.rotation.x = rot;
        root.add(mesh);
      });
    });

    // 底盤輪軸連桿
    const axleY = 0.42 * wScale;
    [-0.96, 0.96].forEach(az => {
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.0, 10), darkTrimMat());
      axle.rotation.z = Math.PI / 2;
      axle.position.set(0, axleY, az);
      root.add(axle);
    });

    const wxOff = wScale > 1.15 ? 1.08 : 0.98;
    [[-wxOff, axleY, -0.96], [wxOff, axleY, -0.96], [-wxOff, axleY, 0.96], [wxOff, axleY, 0.96]].forEach(([wx, wy, wz]) => {
      const wGroup = buildWheel(wheelStyle, secondary, wScale, wx < 0);
      wGroup.position.set(wx, wy, wz);
      root.add(wGroup);
      carWheels.push(wGroup);
    });

    root.userData.wheels = carWheels;
    return root;
  }

  function buildDrawnCar(spec, root) {
    const carWheels = [];
    const pts = Array.isArray(spec.outlinePoints) ? spec.outlinePoints : [];
    const bodyWidth = Number(spec.bodyWidth) || 1.65;
    const primary = spec.primary || '#ff6b2b';
    const secondary = spec.secondary || '#ffd166';
    const wScale = Number(spec.wheelScale) || 1.0;
    const wheelStyle = spec.wheelStyle || 'sport';

    if (pts.length >= 3) {
      const shape = new THREE.Shape();
      shape.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        shape.lineTo(pts[i].x, pts[i].y);
      }
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: bodyWidth,
        bevelEnabled: true,
        bevelThickness: 0.06,
        bevelSize: 0.05,
        bevelSegments: 2,
        curveSegments: 12
      });

      // 依固定畫布範圍 [-1.7..1.7] × [0.25..2.15] 重新對應 UV，讓手繪塗鴉精準貼在車身兩側
      const posAttr = geo.attributes.position;
      const uvAttr = geo.attributes.uv;
      if (posAttr && uvAttr) {
        for (let i = 0; i < posAttr.count; i++) {
          const px = posAttr.getX(i);
          const py = posAttr.getY(i);
          uvAttr.setXY(i, (px + 1.7) / 3.4, (py - 0.25) / 1.9);
        }
        uvAttr.needsUpdate = true;
      }

      geo.translate(0, 0, -bodyWidth / 2);
      geo.rotateY(Math.PI / 2);
      geo.computeVertexNormals();

      const edgeMat = paintMat(primary);
      let sideMat = edgeMat;
      if (spec.paintDataUrl) {
        const img = new Image();
        const tex = new THREE.Texture(img);
        img.onload = () => { tex.needsUpdate = true; };
        img.src = spec.paintDataUrl;
        if (img.complete) tex.needsUpdate = true;
        sideMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.28, metalness: 0.18 });
      }

      const bodyMesh = addShadow(new THREE.Mesh(geo, [sideMat, edgeMat]));
      root.add(bodyMesh);
    }

    const axleY = 0.42 * wScale;
    if (pts.length < 3) {
      [-0.94, 0.94].forEach(az => {
        const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.9, 10), darkTrimMat());
        axle.rotation.z = Math.PI / 2;
        axle.position.set(0, axleY, az);
        root.add(axle);
      });
    }
    const wxOff = Math.max(0.88, bodyWidth / 2 + 0.14);
    [[-wxOff, axleY, -0.94], [wxOff, axleY, -0.94], [-wxOff, axleY, 0.94], [wxOff, axleY, 0.94]].forEach(([wx, wy, wz]) => {
      const wGroup = buildWheel(wheelStyle, secondary, wScale, wx < 0);
      wGroup.position.set(wx, wy, wz);
      root.add(wGroup);
      carWheels.push(wGroup);
    });

    root.userData.wheels = carWheels;
    return root;
  }

  function buildCarFromSpec(spec) {
    const root = new THREE.Group();
    const carWheels = [];
    const s = spec || CARS[0];
    if (s.mode === 'blocks') return buildBlocksCar(s, root);
    if (s.mode === 'draw') return buildDrawnCar(s, root);

    const bodyType = s.body || 'supercar';
    const primary = s.primary || '#ff6b2b';
    const secondary = s.secondary || '#ffd166';
    const decal = s.decal || 'none';
    const face = s.face || 'cool-led';
    const topper = s.topper || 'none';
    const wheelStyle = s.wheelStyle || 'sport';

    const cfg = buildBodyGeometry(bodyType, primary, secondary, root);
    addDecals(root, decal, secondary, bodyType, cfg);
    addCarFace(root, face, cfg);
    addTopper(root, topper, primary, secondary, cfg);

    cfg.wheelPositions.forEach(([wx, wy, wz]) => {
      const wGroup = buildWheel(wheelStyle, secondary, cfg.wheelScale, wx < 0);
      wGroup.position.set(wx, wy, wz);
      root.add(wGroup);
      carWheels.push(wGroup);
    });

    root.userData.wheels = carWheels;
    return root;
  }

  function buildEnvironment() {
    const t = getThemeMeta(state.theme);
    scene.background = new THREE.Color(t.sky);
    scene.fog = new THREE.Fog(t.sky, 24, 72);

    groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), toonMat(t.ground));
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.set(0, 0, -TRACK_LENGTH / 2);
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);

    skyStarsGroup = new THREE.Group();
    const starMat = toonMat(0xfde047, 0xfde047);
    for (let i = 0; i < 45; i++) {
      const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), starMat);
      s.position.set((Math.random() - 0.5) * 60, 8 + Math.random() * 14, -Math.random() * (TRACK_LENGTH + 25) + 10);
      skyStarsGroup.add(s);
    }
    skyStarsGroup.visible = t.stars;
    scene.add(skyStarsGroup);

    const road = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.14, TRACK_LENGTH + 18), toonMat(0x525866));
    road.position.set(0, 0.05, -TRACK_LENGTH / 2);
    road.receiveShadow = true;
    scene.add(road);

    [-4.35, 4.35].forEach(x => {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, TRACK_LENGTH + 18), toonMat(0xfffdf5));
      curb.position.set(x, 0.11, -TRACK_LENGTH / 2);
      scene.add(curb);
    });

    for (let z = 4; z >= -TRACK_LENGTH - 4; z -= 4) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 1.8), toonMat(0xfffdf5));
      dash.position.set(0, 0.13, z);
      scene.add(dash);
    }

    // 黑白格終點拱門
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0, -TRACK_LENGTH);
    const poleMat = toonMat(0xf2a43b);
    [-4.5, 4.5].forEach(x => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 5.2, 12), poleMat);
      pole.position.set(x, 2.6, 0);
      pole.castShadow = true;
      archGroup.add(pole);
    });
    const banner = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.1, 0.45), toonMat(0x5c4033));
    banner.position.set(0, 4.9, 0);
    archGroup.add(banner);
    for (let i = -4; i <= 4; i++) {
      const sq = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.72, 0.52),
        toonMat(i % 2 === 0 ? 0xfffdf5 : 0xf2a43b)
      );
      sq.position.set(i * 0.96, 4.9, 0);
      archGroup.add(sq);
    }
    scene.add(archGroup);

    // 彩色棒棒糖樹
    const trunkMat = toonMat(0x8d5b3e);
    const leafColors = [0x52b079, 0x6fd479, 0xffd166, 0xf9a8d4];
    for (let z = 4; z >= -TRACK_LENGTH - 6; z -= 8) {
      [-7.8, 7.8].forEach((x, sideIdx) => {
        const tree = new THREE.Group();
        tree.position.set(x + (sideIdx === 0 ? -Math.random() * 2.2 : Math.random() * 2.2), 0, z);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.6, 8), trunkMat);
        trunk.position.y = 0.8;
        const crown = new THREE.Mesh(
          new THREE.SphereGeometry(1.15, 14, 14),
          toonMat(leafColors[(Math.abs(z) + sideIdx) % leafColors.length])
        );
        crown.position.y = 2.15;
        crown.castShadow = true;
        tree.add(trunk, crown);
        scene.add(tree);
      });
    }

    // 漂浮雲朵
    clouds = [];
    const cloudMat = toonMat(0xffffff);
    for (let i = 0; i < 10; i++) {
      const c = new THREE.Group();
      const s1 = new THREE.Mesh(new THREE.SphereGeometry(1.2, 12, 12), cloudMat);
      const s2 = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 12), cloudMat);
      s2.position.set(1.1, -0.2, 0);
      const s3 = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 12), cloudMat);
      s3.position.set(-1.05, -0.25, 0);
      c.add(s1, s2, s3);
      c.position.set((Math.random() - 0.5) * 34, 9 + Math.random() * 4, -Math.random() * (TRACK_LENGTH + 15));
      scene.add(c);
      clouds.push(c);
    }
  }

  function spawnNitroBurst() {
    if (!playerCar || !scene) return;
    const palettes = {
      fire:     [0xff8a3d, 0xfde047, 0xf07470],
      rainbow:  [0xff6b6b, 0xffd93d, 0x6bcb77, 0x4d96ff, 0xb983ff],
      stardust: [0xffd43b, 0xfff3bf, 0x74c0fc],
      ice:      [0x4dabf7, 0xa5d8ff, 0xffffff]
    };
    const colors = palettes[state.nitroStyle] || palettes.fire;
    for (let i = 0; i < 14; i++) {
      const p = new THREE.Mesh(
        new THREE.SphereGeometry(0.22 + Math.random() * 0.16, 10, 10),
        toonMat(colors[i % colors.length], colors[i % colors.length])
      );
      p.position.set(
        playerCar.position.x + (Math.random() - 0.5) * 0.9,
        0.55 + Math.random() * 0.4,
        playerCar.position.z + 1.45 + Math.random() * 0.4
      );
      p.userData = { vz: 0.16 + Math.random() * 0.12, vy: 0.03 + Math.random() * 0.05, life: 1.0 };
      scene.add(p);
      nitroParticles.push(p);
    }
  }

  function rebuildCars() {
    if (!scene) return;
    if (playerCar) scene.remove(playerCar);
    if (rivalCar) scene.remove(rivalCar);
    playerCar = buildCarFromSpec(getCarMeta(state.carId));
    rivalCar = buildCarFromSpec(RIVAL_SPEC);
    playerCar.position.set(-2.0, 0.12, state.playerZ);
    rivalCar.position.set(2.0, 0.12, state.rivalZ);
    scene.add(playerCar, rivalCar);
    wheels = [...(playerCar.userData.wheels || []), ...(rivalCar.userData.wheels || [])];
  }

  function init(el) {
    container = el;
    if (!container) return;
    if (rafId) cancelAnimationFrame(rafId);

    if (typeof THREE === 'undefined') {
      state.fallback2D = true;
      state.ready = true;
      return;
    }

    try {
      const w = container.clientWidth || 760;
      const h = container.clientHeight || 300;
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(46, w / h, 0.1, 150);
      camera.position.set(-1.2, 4.6, 8.6);

      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
      renderer.setSize(w, h);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = true;

      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const hemi = new THREE.HemisphereLight(0xfffdf5, 0x88dc96, 0.9);
      scene.add(hemi);
      const sun = new THREE.DirectionalLight(0xfff8e7, 0.95);
      sun.position.set(12, 22, 14);
      sun.castShadow = true;
      scene.add(sun);
      const rim = new THREE.DirectionalLight(0xc7d2fe, 0.45);
      rim.position.set(-10, 8, -16);
      scene.add(rim);

      buildEnvironment();
      rebuildCars();

      const dom = renderer.domElement;
      dom.style.cursor = 'grab';
      dom.addEventListener('pointerdown', e => {
        state.dragging = true;
        state.lastX = e.clientX;
        state.lastY = e.clientY;
        dom.style.cursor = 'grabbing';
      });
      window.addEventListener('pointermove', e => {
        if (!state.dragging) return;
        state.orbitYaw -= (e.clientX - state.lastX) * 0.008;
        state.orbitPitch = Math.max(-2.4, Math.min(6.0, state.orbitPitch + (e.clientY - state.lastY) * 0.025));
        state.lastX = e.clientX;
        state.lastY = e.clientY;
      });
      window.addEventListener('pointerup', () => {
        state.dragging = false;
        dom.style.cursor = 'grab';
      });

      window.addEventListener('resize', () => {
        if (!container || !renderer || !camera) return;
        const nw = container.clientWidth;
        const nh = container.clientHeight;
        if (nw > 0 && nh > 0) {
          camera.aspect = nw / nh;
          camera.updateProjectionMatrix();
          renderer.setSize(nw, nh);
        }
      });

      state.fallback2D = false;
      state.ready = true;
      animate();
    } catch (err) {
      console.warn('WebGL fallback to 2D:', err);
      state.fallback2D = true;
      state.ready = true;
    }
  }

  function animate() {
    rafId = requestAnimationFrame(animate);
    state.clockTime += 0.016;

    const targetPZ = -state.playerProgress * TRACK_LENGTH;
    const targetRZ = -state.rivalProgress * TRACK_LENGTH;
    const prevPZ = state.playerZ;
    state.playerZ += (targetPZ - state.playerZ) * 0.085;
    state.rivalZ += (targetRZ - state.rivalZ) * 0.07;
    const movingSpeed = Math.abs(prevPZ - state.playerZ);

    if (playerCar) {
      playerCar.position.z = state.playerZ;
      let bounceY = 0.12 + Math.sin(state.clockTime * 7) * 0.02;
      let rotZ = 0, rotX = 0;
      if (state.boostTimer > 0) {
        state.boostTimer -= 0.016;
        rotX = 0.12;
        bounceY += 0.07;
      }
      if (state.wobbleTimer > 0) {
        state.wobbleTimer -= 0.016;
        rotZ = Math.sin(state.clockTime * 28) * 0.22;
      }
      if (state.victoryMode) {
        bounceY += Math.abs(Math.sin(state.clockTime * 6)) * 0.6;
        playerCar.rotation.y += 0.04;
      } else {
        playerCar.rotation.y = 0;
      }
      playerCar.position.y = bounceY;
      playerCar.rotation.x = rotX;
      playerCar.rotation.z = rotZ;
      const squish = Math.sin(state.clockTime * 7) * 0.015;
      playerCar.scale.set(1 + squish, 1 - squish, 1 + squish * 0.5);
    }

    if (rivalCar) {
      rivalCar.position.z = state.rivalZ;
      rivalCar.position.y = 0.12 + Math.sin(state.clockTime * 6.5 + 1) * 0.02;
      const rSquish = Math.sin(state.clockTime * 6.5 + 1) * 0.015;
      rivalCar.scale.set(1 + rSquish, 1 - rSquish, 1 + rSquish * 0.5);
    }

    const spin = 0.09 + movingSpeed * 1.4;
    wheels.forEach(w => { w.rotation.x -= spin; });

    clouds.forEach((c, idx) => {
      c.position.x += 0.008 * (idx % 2 === 0 ? 1 : -1);
      if (c.position.x > 22) c.position.x = -22;
      if (c.position.x < -22) c.position.x = 22;
    });

    for (let i = nitroParticles.length - 1; i >= 0; i--) {
      const p = nitroParticles[i];
      p.position.z += p.userData.vz;
      p.position.y += p.userData.vy;
      p.userData.life -= 0.045;
      p.scale.setScalar(Math.max(0.01, p.userData.life));
      if (p.userData.life <= 0) {
        scene.remove(p);
        nitroParticles.splice(i, 1);
      }
    }

    const focusZ = state.playerZ;
    let baseRadius = 8.4, baseYaw = -0.14, baseHeight = 4.2;
    let lookX = 0, lookY = 1.05, lookZ = focusZ - 3.0;

    if (state.victoryMode) {
      baseRadius = 6.8; baseYaw = state.clockTime * 0.9; baseHeight = 3.6;
      lookX = -2.0; lookZ = focusZ;
    } else if (state.camMode === 1) {
      baseRadius = 11.0; baseYaw = 0; baseHeight = 12.8; lookZ = focusZ - 5.0;
    } else if (state.camMode === 2) {
      baseRadius = 8.0; baseYaw = -1.25; baseHeight = 3.2; lookZ = focusZ - 1.2;
    }

    const totalYaw = baseYaw + state.orbitYaw;
    const totalHeight = Math.max(1.8, Math.min(16, baseHeight + state.orbitPitch));
    camera.position.x += (Math.sin(totalYaw) * baseRadius - camera.position.x) * 0.1;
    camera.position.y += (totalHeight - camera.position.y) * 0.1;
    camera.position.z += (focusZ + Math.cos(totalYaw) * baseRadius - camera.position.z) * 0.1;
    camera.lookAt(lookX, lookY, lookZ);

    renderer.render(scene, camera);
  }

  // ===== 造車工坊 3D 旋轉展示台 =====
  function unmountPreview() {
    if (preview.rafId) {
      cancelAnimationFrame(preview.rafId);
      preview.rafId = null;
    }
    if (preview.renderer) {
      preview.renderer.dispose();
      preview.renderer = null;
    }
    if (preview.el) preview.el.innerHTML = '';
    preview.scene = null;
    preview.camera = null;
    preview.carGroup = null;
    preview.turntable = null;
  }

  function updatePreview(spec) {
    if (!preview.scene || typeof THREE === 'undefined') return;
    if (preview.carGroup) preview.scene.remove(preview.carGroup);
    preview.carGroup = buildCarFromSpec(spec);
    preview.carGroup.position.set(0, 0.12, 0);
    preview.scene.add(preview.carGroup);
  }

  function mountPreview(el, spec) {
    unmountPreview();
    preview.el = el;
    if (!el || typeof THREE === 'undefined') {
      if (el) el.innerHTML = '<div style="padding:40px;color:#64748b;font-weight:700;">3D 預覽需要 WebGL 支援</div>';
      return;
    }
    try {
      const w = el.clientWidth || 340;
      const h = el.clientHeight || 260;
      preview.scene = new THREE.Scene();
      preview.scene.background = new THREE.Color(0xf0f7ff);

      preview.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 60);
      preview.yaw = 0.62;
      preview.pitch = 0.28;

      preview.renderer = new THREE.WebGLRenderer({ antialias: true });
      preview.renderer.setSize(w, h);
      preview.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      preview.renderer.shadowMap.enabled = true;
      el.innerHTML = '';
      el.appendChild(preview.renderer.domElement);

      preview.scene.add(new THREE.HemisphereLight(0xffffff, 0x94a3b8, 0.95));
      const key = new THREE.DirectionalLight(0xfffaf0, 1.0);
      key.position.set(5, 8, 6);
      key.castShadow = true;
      preview.scene.add(key);
      const rim = new THREE.DirectionalLight(0x93c5fd, 0.55);
      rim.position.set(-6, 4, -5);
      preview.scene.add(rim);

      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(2.35, 2.55, 0.24, 36),
        paintMat(0xe2e8f0, 0.35, 0.25)
      );
      base.position.y = -0.02;
      base.receiveShadow = true;
      const neonRing = new THREE.Mesh(
        new THREE.TorusGeometry(2.36, 0.05, 8, 40),
        glowMat(0x38bdf8, 0.75)
      );
      neonRing.rotation.x = Math.PI / 2;
      neonRing.position.y = 0.1;
      preview.turntable = new THREE.Group();
      preview.turntable.add(base, neonRing);
      preview.scene.add(preview.turntable);

      updatePreview(spec);

      const dom = preview.renderer.domElement;
      dom.style.cursor = 'grab';
      dom.addEventListener('pointerdown', e => {
        preview.dragging = true;
        preview.lastX = e.clientX;
        preview.lastY = e.clientY;
        dom.style.cursor = 'grabbing';
      });
      dom.addEventListener('pointermove', e => {
        if (!preview.dragging) return;
        preview.yaw -= (e.clientX - preview.lastX) * 0.012;
        preview.pitch = Math.max(0.05, Math.min(0.85, preview.pitch + (e.clientY - preview.lastY) * 0.008));
        preview.lastX = e.clientX;
        preview.lastY = e.clientY;
      });
      window.addEventListener('pointerup', () => {
        preview.dragging = false;
        if (dom) dom.style.cursor = 'grab';
      });

      const loop = () => {
        if (!preview.renderer || !preview.scene || !preview.camera) return;
        preview.rafId = requestAnimationFrame(loop);
        if (!preview.dragging) preview.yaw += 0.008;
        const dist = 5.4;
        preview.camera.position.set(
          Math.sin(preview.yaw) * Math.cos(preview.pitch) * dist,
          1.15 + Math.sin(preview.pitch) * dist,
          Math.cos(preview.yaw) * Math.cos(preview.pitch) * dist
        );
        preview.camera.lookAt(0, 0.82, 0);
        if (preview.carGroup && preview.carGroup.userData.wheels) {
          preview.carGroup.userData.wheels.forEach(wMesh => { wMesh.rotation.x -= 0.04; });
        }
        preview.renderer.render(preview.scene, preview.camera);
      };
      loop();
    } catch (err) {
      console.warn('Preview WebGL error:', err);
    }
  }

  return {
    CARS,
    THEMES,
    NITROS,
    CUSTOM_OPTIONS,
    getCarMeta,
    getThemeMeta,
    getNitroMeta,
    init,
    setProgress: (p, r) => {
      state.playerProgress = Math.max(0, Math.min(1, p));
      state.rivalProgress = Math.max(0, Math.min(1, r));
    },
    triggerBoost: () => { state.boostTimer = 0.7; spawnNitroBurst(); },
    triggerWobble: () => { state.wobbleTimer = 0.65; },
    setVictory: v => { state.victoryMode = !!v; if (v) spawnNitroBurst(); },
    cycleCam: () => {
      state.camMode = (state.camMode + 1) % 3;
      state.orbitYaw = 0;
      state.orbitPitch = 0;
      return ['跟車視角', '鳥瞰全景', '側面特寫'][state.camMode];
    },
    setCustomCars: list => {
      customCars = Array.isArray(list) ? list : [];
    },
    setCar: carId => { state.carId = carId; rebuildCars(); },
    setTheme: themeId => {
      state.theme = themeId;
      if (!scene || !groundMesh) return;
      const t = getThemeMeta(themeId);
      scene.background = new THREE.Color(t.sky);
      scene.fog = new THREE.Fog(t.sky, 24, 72);
      groundMesh.material.color.setHex(t.ground);
      if (skyStarsGroup) skyStarsGroup.visible = t.stars;
    },
    setNitro: nitroId => { state.nitroStyle = nitroId; },
    resetRace: () => {
      state.playerProgress = 0; state.rivalProgress = 0;
      state.playerZ = 0; state.rivalZ = 0;
      state.victoryMode = false; state.boostTimer = 0; state.wobbleTimer = 0;
    },
    isFallback2D: () => state.fallback2D,
    mountPreview,
    updatePreview,
    unmountPreview
  };
})();
