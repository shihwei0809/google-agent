// 3D Q 版麻糬萌車賽車引擎 (Three.js + MeshStandardMaterial + 陰影 + 6 款立體頭飾)
window.Race3D = (() => {
  'use strict';

  const CARS = [
    { id: 'orange-turbo', name: '橘色渦輪', emoji: '🏎️', cost: 0 },
    { id: 'strawberry-gt', name: '草莓兔兔', emoji: '🍓', cost: 15 },
    { id: 'mint-jeep', name: '薄荷小島', emoji: '🚙', cost: 25 },
    { id: 'star-rocket', name: '星光火箭', emoji: '🚀', cost: 40 },
    { id: 'flash-super', name: '閃電超跑', emoji: '⚡', cost: 60 },
    { id: 'gold-champ', name: '黃金冠軍', emoji: '👑', cost: 90 }
  ];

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

  function getCarMeta(id) { return CARS.find(c => c.id === id) || CARS[0]; }
  function getThemeMeta(id) { return THEMES.find(t => t.id === id) || THEMES[0]; }
  function getNitroMeta(id) { return NITROS.find(n => n.id === id) || NITROS[0]; }

  function toonMat(hex, emissiveHex = 0x000000) {
    return new THREE.MeshStandardMaterial({
      color: hex,
      roughness: 0.42,
      metalness: 0.06,
      emissive: emissiveHex,
      emissiveIntensity: emissiveHex ? 0.35 : 0
    });
  }

  function addKawaiiFace(group, zFront, yHeight, cheekHex = 0xff8fab) {
    const eyeMat = toonMat(0x3e2723);
    const whiteMat = toonMat(0xffffff, 0xffffff);
    const cheekMat = toonMat(cheekHex, cheekHex);
    const mouthMat = toonMat(0x5c4033);

    [-0.46, 0.46].forEach(x => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.19, 18, 18), eyeMat);
      eye.scale.set(0.95, 1.12, 0.55);
      eye.position.set(x, yHeight + 0.04, zFront);
      group.add(eye);

      const bigShine = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 12), whiteMat);
      bigShine.position.set(x - 0.05, yHeight + 0.11, zFront - 0.09);
      group.add(bigShine);

      const smallShine = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 10), whiteMat);
      smallShine.position.set(x + 0.05, yHeight - 0.02, zFront - 0.09);
      group.add(smallShine);

      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 14), cheekMat);
      cheek.scale.set(1.35, 0.72, 0.35);
      cheek.position.set(x * 1.55, yHeight - 0.14, zFront + 0.08);
      group.add(cheek);
    });

    [-0.09, 0.09].forEach(mx => {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.032, 10, 16, Math.PI), mouthMat);
      arc.rotation.z = Math.PI;
      arc.position.set(mx, yHeight - 0.09, zFront - 0.04);
      group.add(arc);
    });
  }

  function buildChibiCar3D(carId, isRival = false) {
    const root = new THREE.Group();
    const carWheels = [];

    const palette = {
      'orange-turbo':  { body: 0xff9248, belly: 0xffe8b6, rim: 0xfffdf5 },
      'strawberry-gt': { body: 0xffa6c9, belly: 0xfff5f8, rim: 0xfff0f5 },
      'mint-jeep':     { body: 0x72db7e, belly: 0xfce6a8, rim: 0xfffdf5 },
      'star-rocket':   { body: 0x9775fa, belly: 0xe5dbff, rim: 0xfffdf5 },
      'flash-super':   { body: 0xffd43b, belly: 0xd0ebff, rim: 0xfffdf5 },
      'gold-champ':    { body: 0xffd84d, belly: 0xfff9db, rim: 0xfffbe6 },
      'rival-abu':     { body: 0xfffdf7, belly: 0xbae6fd, rim: 0xe0f2fe }
    };
    const p = palette[isRival ? 'rival-abu' : carId] || palette['orange-turbo'];

    // 1. 圓滾滾麻糬車身
    const mainEgg = new THREE.Mesh(new THREE.SphereGeometry(1.18, 28, 22), toonMat(p.body));
    mainEgg.scale.set(0.96, 0.74, 1.24);
    mainEgg.position.set(0, 0.92, 0);
    mainEgg.castShadow = true;
    root.add(mainEgg);

    // 奶油色底墊
    const belly = new THREE.Mesh(new THREE.SphereGeometry(1.16, 24, 18), toonMat(p.belly));
    belly.scale.set(1.0, 0.42, 1.26);
    belly.position.set(0, 0.56, 0);
    root.add(belly);

    // 圓形可愛頭燈
    const lightMat = toonMat(0xfffbeb, 0xffe066);
    [-0.78, 0.78].forEach(lx => {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 14), lightMat);
      lamp.scale.set(1, 1, 0.55);
      lamp.position.set(lx, 0.64, -1.26);
      root.add(lamp);
    });

    // 雙圓胖排氣管
    const pipeMat = toonMat(0xfffdf5);
    [-0.42, 0.42].forEach(px => {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.42, 14), pipeMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(px, 0.52, 1.38);
      root.add(pipe);
    });

    // 2. 專屬 Q 版立體頭飾
    if (isRival) {
      const earMat = toonMat(0x38bdf8);
      [-1.12, 1.12].forEach(ex => {
        const phone = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.24, 18), earMat);
        phone.rotation.z = Math.PI / 2;
        phone.position.set(ex, 1.05, 0.05);
        root.add(phone);
      });
      const headband = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.09, 10, 24, Math.PI), earMat);
      headband.position.set(0, 1.05, 0.05);
      root.add(headband);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.48, 8), toonMat(0x5c4033));
      stem.position.set(0, 2.25, 0.05);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 14), toonMat(0x38bdf8, 0x38bdf8));
      bulb.position.set(0, 2.55, 0.05);
      root.add(stem, bulb);
    } else if (carId === 'strawberry-gt') {
      const earMat = toonMat(0xffa6c9);
      const innerEarMat = toonMat(0xfff0f5);
      [-0.42, 0.42].forEach((ex, i) => {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 16), earMat);
        ear.scale.set(0.75, 2.1, 0.55);
        ear.rotation.z = i === 0 ? 0.25 : -0.25;
        ear.position.set(ex, 2.08, 0.15);
        const inner = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), innerEarMat);
        inner.scale.set(0.65, 1.8, 0.4);
        inner.rotation.z = i === 0 ? 0.25 : -0.25;
        inner.position.set(ex, 2.05, 0.04);
        root.add(ear, inner);
      });
      const bowL = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 14), toonMat(0xfb7185));
      bowL.scale.set(1.2, 0.85, 0.65);
      bowL.position.set(-0.28, 1.78, -0.22);
      const bowR = bowL.clone();
      bowR.position.x = 0.28;
      const bowC = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), toonMat(0xfde047));
      bowC.position.set(0, 1.78, -0.22);
      root.add(bowL, bowR, bowC);
      for (let a = 0; a < 10; a++) {
        const ang = (a / 10) * Math.PI * 2;
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), toonMat(0xfffdf5));
        dot.position.set(Math.sin(ang) * 1.12, 0.72, Math.cos(ang) * 1.38);
        root.add(dot);
      }
    } else if (carId === 'mint-jeep') {
      const house = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.52, 0.76), toonMat(0xfffdf5));
      house.position.set(0.14, 1.88, 0.06);
      house.castShadow = true;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.68, 0.48, 4), toonMat(0xf07470));
      roof.rotation.y = Math.PI / 4;
      roof.position.set(0.14, 2.36, 0.06);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.45, 8), toonMat(0x8d5b3e));
      trunk.position.set(-0.56, 1.86, 0.08);
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 16), toonMat(0x52b079));
      leaf.position.set(-0.56, 2.22, 0.08);
      root.add(house, roof, trunk, leaf);
    } else if (carId === 'star-rocket') {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.85, 16), toonMat(0x66d9e8, 0x3bc9db));
      cone.position.set(0, 2.08, 0.05);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.09, 10, 24), toonMat(0xffd43b, 0xf59f00));
      ring.rotation.x = Math.PI / 2.4;
      ring.position.set(0, 1.78, 0.05);
      root.add(cone, ring);
    } else if (carId === 'flash-super') {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.9, 6), toonMat(0x339af0, 0x228be6));
      fin.rotation.x = -0.35;
      fin.position.set(0, 2.02, 0.2);
      const spoiler = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.7, 14), toonMat(0x339af0));
      spoiler.rotation.z = Math.PI / 2;
      spoiler.position.set(0, 1.56, 1.24);
      root.add(fin, spoiler);
    } else if (carId === 'gold-champ') {
      const crownMat = toonMat(0xfde047, 0xd97706);
      const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.46, 0.36, 12), crownMat);
      crownBase.position.set(0, 1.88, 0.05);
      root.add(crownBase);
      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 8), crownMat);
        spike.position.set(Math.cos(angle) * 0.42, 2.2, 0.05 + Math.sin(angle) * 0.42);
        const gem = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), toonMat(0xf472b6, 0xf472b6));
        gem.position.set(Math.cos(angle) * 0.42, 2.38, 0.05 + Math.sin(angle) * 0.42);
        root.add(spike, gem);
      }
      const wingMat = toonMat(0xfffdf5);
      [-1.22, 1.22].forEach((wx, i) => {
        const wing = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 14), wingMat);
        wing.scale.set(0.55, 0.85, 1.45);
        wing.rotation.z = i === 0 ? 0.4 : -0.4;
        wing.position.set(wx, 1.05, 0.35);
        root.add(wing);
      });
    } else {
      // 橘色渦輪：熊耳安全帽小駕駛 + 圓柱尾翼
      const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.72, 18, 16), toonMat(0xfffdf5));
      cockpit.scale.set(1.05, 0.65, 1.05);
      cockpit.position.set(0, 1.56, 0.08);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 18, 18), toonMat(0xffe0bd));
      head.position.set(0, 1.86, 0.05);
      head.castShadow = true;
      const helmet = new THREE.Mesh(
        new THREE.SphereGeometry(0.51, 18, 18, 0, Math.PI * 2, 0, Math.PI * 0.58),
        toonMat(0xffd166)
      );
      helmet.position.set(0, 1.9, 0.05);
      root.add(cockpit, head, helmet);
      [-0.38, 0.38].forEach(bx => {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 12), toonMat(0xffd166));
        ear.position.set(bx, 2.34, 0.05);
        root.add(ear);
      });
      const spoiler = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.65, 14), toonMat(0xffd166));
      spoiler.rotation.z = Math.PI / 2;
      spoiler.position.set(0, 1.55, 1.25);
      root.add(spoiler);
    }

    // 3. 正面超萌大眼與腮紅
    addKawaiiFace(root, -1.42, 0.94);

    // 4. 棉花糖圓潤輪胎
    const tireGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.38, 22);
    tireGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.SphereGeometry(0.24, 14, 14);
    hubGeo.scale(0.85, 1, 1);
    const tireMat = toonMat(0x5c4033);
    const hubMat = toonMat(p.rim);

    [
      [-1.02, 0.44, -0.78],
      [1.02, 0.44, -0.78],
      [-1.02, 0.44, 0.78],
      [1.02, 0.44, 0.78]
    ].forEach(([wx, wy, wz]) => {
      const wGroup = new THREE.Group();
      wGroup.position.set(wx, wy, wz);
      wGroup.add(new THREE.Mesh(tireGeo, tireMat));
      const hub = new THREE.Mesh(hubGeo, hubMat);
      hub.position.x = wx < 0 ? -0.14 : 0.14;
      wGroup.add(hub);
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

    const road = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.14, TRACK_LENGTH + 18), toonMat(0x6c6460));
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
        playerCar.position.z + 1.35 + Math.random() * 0.4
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
    playerCar = buildChibiCar3D(state.carId, false);
    rivalCar = buildChibiCar3D('rival-abu', true);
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

      const hemi = new THREE.HemisphereLight(0xfffdf5, 0x88dc96, 0.95);
      scene.add(hemi);
      const sun = new THREE.DirectionalLight(0xfff4d6, 0.85);
      sun.position.set(12, 22, 14);
      sun.castShadow = true;
      scene.add(sun);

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
      let bounceY = 0.12 + Math.sin(state.clockTime * 7) * 0.04;
      let rotZ = 0, rotX = 0;
      if (state.boostTimer > 0) {
        state.boostTimer -= 0.016;
        rotX = 0.14;
        bounceY += 0.08;
      }
      if (state.wobbleTimer > 0) {
        state.wobbleTimer -= 0.016;
        rotZ = Math.sin(state.clockTime * 28) * 0.25;
      }
      if (state.victoryMode) {
        bounceY += Math.abs(Math.sin(state.clockTime * 6)) * 0.65;
        playerCar.rotation.y += 0.04;
      } else {
        playerCar.rotation.y = 0;
      }
      playerCar.position.y = bounceY;
      playerCar.rotation.x = rotX;
      playerCar.rotation.z = rotZ;
      const squish = Math.sin(state.clockTime * 7) * 0.045;
      playerCar.scale.set(1 + squish, 1 - squish, 1 + squish * 0.5);
    }

    if (rivalCar) {
      rivalCar.position.z = state.rivalZ;
      rivalCar.position.y = 0.12 + Math.sin(state.clockTime * 6.5 + 1) * 0.035;
      const rSquish = Math.sin(state.clockTime * 6.5 + 1) * 0.04;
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

  return {
    CARS,
    THEMES,
    NITROS,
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
    isFallback2D: () => state.fallback2D
  };
})();
