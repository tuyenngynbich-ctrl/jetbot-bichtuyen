import * as THREE from 'three';
import { ProceduralTextureSet } from './proceduralTextures';

export interface JetBotModel {
  root: THREE.Group;
  leftWheel: THREE.Group;
  rightWheel: THREE.Group;
  frontCasterFork: THREE.Group;
  rearCasterFork: THREE.Group;
  fanBlades: THREE.Group;
  lidarGroup: THREE.Group;
  lidarTurret: THREE.Group;
  lidarPulley: THREE.Group;
  csiCameraAnchor: THREE.Object3D;
  lidarOriginAnchor: THREE.Object3D;
  raycastTargets: THREE.Object3D[];
  applyExplode: (amount: number) => void;
  setLidarMountOffset: (mountFactor: number) => void;
  setSelectedPart: (partId: string | null) => void;
  dispose: () => void;
}

// Helper to recursively tag meshes with partId for raycasting and layer 1 selection
function tagPart(obj: THREE.Object3D, partId: string, targets: THREE.Object3D[]) {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.userData.partId = partId;
      child.castShadow = true;
      child.receiveShadow = true;
      child.layers.enable(1);
      targets.push(child);
    }
  });
}

// Curved flat FFC ribbon strip between CSI camera and Jetson CAM0 connector
function createRibbonGeometry(curve: THREE.CatmullRomCurve3, width: number, segments = 40): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(segments, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const side = new THREE.Vector3(1, 0, 0);
  const halfW = width / 2;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPointAt(t);
    // Keep ribbon flat across the robot's X axis
    positions.push(p.x - halfW, p.y, p.z);
    positions.push(p.x + halfW, p.y, p.z);
    uvs.push(t, 0);
    uvs.push(t, 1);

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  // Silence unused frames lint check
  void frames;
  void side;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Creates the exact teardrop stadium plate used on the real RPLIDAR A1 mount
function createTeardropPlateShape(rLarge: number, rSmall: number, centerDist: number): THREE.Shape {
  const shape = new THREE.Shape();
  const sinA = (rLarge - rSmall) / centerDist;
  const alpha = Math.asin(THREE.MathUtils.clamp(sinA, -0.99, 0.99));

  // Large circle centered at (0, 0): outer tangent points are at -alpha (right) and PI + alpha (left)
  // Trace CCW around the outer top (+Y) of the large circle
  shape.absarc(0, 0, rLarge, -alpha, Math.PI + alpha, false);
  // Small circle centered at (0, -centerDist): trace CCW around the outer bottom (-Y)
  shape.absarc(0, -centerDist, rSmall, Math.PI + alpha, Math.PI * 2 - alpha, false);
  shape.closePath();
  return shape;
}

export function buildJetBotModel(textures: ProceduralTextureSet): JetBotModel {
  const root = new THREE.Group();
  root.name = 'jetbot_root';

  const raycastTargets: THREE.Object3D[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // --- Shared PBR Material Palette (matching real photos closely) ---
  const matAnodizedGreen = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3ea856,
      map: textures.anodizedGreenMap,
      bumpMap: textures.anodizedGreenBump,
      bumpScale: 0.008,
      metalness: 0.72,
      roughness: 0.34,
    })
  );

  const matBracketGreen = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4dbf5a,
      map: textures.anodizedGreenMap,
      bumpMap: textures.anodizedGreenBump,
      bumpScale: 0.006,
      metalness: 0.66,
      roughness: 0.30,
    })
  );

  const matBlueRim = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b6cd4,
      metalness: 0.92,
      roughness: 0.18,
      clearcoat: 0.75,
      clearcoatRoughness: 0.12,
    })
  );

  const matRubberTire = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x202327,
      map: textures.tireTreadMap,
      bumpMap: textures.tireTreadBump,
      bumpScale: 0.032,
      metalness: 0.04,
      roughness: 0.88,
    })
  );

  const matCasterRubber = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4a4845,
      metalness: 0.02,
      roughness: 0.86,
    })
  );

  const matChrome = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e6ea,
      metalness: 0.96,
      roughness: 0.16,
    })
  );

  const matBrushedMotor = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbac0c6,
      metalness: 0.86,
      roughness: 0.32,
    })
  );

  const matBrass = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc9a349,
      metalness: 0.92,
      roughness: 0.28,
    })
  );

  const matBlackPcb = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16191d,
      metalness: 0.18,
      roughness: 0.64,
    })
  );

  const matExpansionPcbTop = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.expansionPcbMap,
      metalness: 0.16,
      roughness: 0.56,
    })
  );

  const matJetsonPcbTop = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.jetsonPcbMap,
      metalness: 0.16,
      roughness: 0.54,
    })
  );

  const matBlackAcrylic = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x181b1f,
      metalness: 0.15,
      roughness: 0.38,
    })
  );

  const matHeatsink = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x14171a,
      metalness: 0.78,
      roughness: 0.40,
    })
  );

  const matRubberMatte = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x191c20,
      metalness: 0.04,
      roughness: 0.82,
    })
  );

  const matBatteryBlue = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b8ec4,
      metalness: 0.28,
      roughness: 0.36,
    })
  );

  const matUsbBlue = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1963c2,
      metalness: 0.1,
      roughness: 0.42,
    })
  );

  const matWhitePlastic = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6e8ea,
      metalness: 0.04,
      roughness: 0.52,
    })
  );

  const matCsiRibbon = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.csiRibbonMap,
      metalness: 0.12,
      roughness: 0.46,
      side: THREE.DoubleSide,
    })
  );

  const matLensGlass = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x18253d,
      metalness: 0.15,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    })
  );

  const matOledScreen = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.oledTexture,
      emissive: 0x226688,
      emissiveMap: textures.oledTexture,
      emissiveIntensity: 0.9,
      roughness: 0.18,
      metalness: 0.05,
    })
  );

  const matLidarTop = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.lidarTopMap,
      bumpMap: textures.lidarTopBump,
      bumpScale: 0.015,
      metalness: 0.12,
      roughness: 0.62,
    })
  );

  const matLidarGlass = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x3b1e5a,
      metalness: 0.25,
      roughness: 0.08,
      clearcoat: 1.0,
    })
  );

  const matWireRed = trackMat(new THREE.MeshStandardMaterial({ color: 0xcc2c24, roughness: 0.6 }));
  const matWireYellow = trackMat(new THREE.MeshStandardMaterial({ color: 0xe3b622, roughness: 0.6 }));
  const matWireBlack = trackMat(new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.72 }));

  // Key vertical dimensions (SCENE_SCALE = 10 -> 1 m = 10 units)
  const WHEEL_RADIUS = 0.34;
  const WHEEL_WIDTH = 0.26;
  const WHEEL_X = 0.89; // center of each tire from center
  const CHASSIS_R = 0.95;
  const CHASSIS_Y_BOT = 0.51;
  const CHASSIS_THICK = 0.03;
  const CHASSIS_Y_TOP = CHASSIS_Y_BOT + CHASSIS_THICK; // 0.54
  const EXPANSION_Y = 0.78;
  const JETSON_Y = 1.02;
  const LIDAR_DECK_Y = 1.40;

  // =========================================================================
  // 1. CHASSIS PLATE (Green anodized circular plate with dual wheel cutouts)
  // =========================================================================
  const chassisGroup = new THREE.Group();
  chassisGroup.name = 'chassis';

  const notchHalfZ = 0.39;
  const notchInnerX = 0.65;
  const chassisShape = new THREE.Shape();
  // Create circle with left & right rectangular cutouts for wheels (shape Y maps to world Z after rotateX(-PI/2))
  const angleCut = Math.asin(notchHalfZ / CHASSIS_R);
  // Start at top-right of right notch (+X, +notchHalfZ) -> go CCW across front lobe to top-left of left notch
  chassisShape.moveTo(notchInnerX, notchHalfZ);
  chassisShape.lineTo(Math.cos(angleCut) * CHASSIS_R, notchHalfZ);
  chassisShape.absarc(0, 0, CHASSIS_R, angleCut, Math.PI - angleCut, false);
  chassisShape.lineTo(-notchInnerX, notchHalfZ);
  chassisShape.lineTo(-notchInnerX, -notchHalfZ);
  chassisShape.lineTo(-Math.cos(angleCut) * CHASSIS_R, -notchHalfZ);
  chassisShape.absarc(0, 0, CHASSIS_R, Math.PI + angleCut, Math.PI * 2 - angleCut, false);
  chassisShape.lineTo(notchInnerX, -notchHalfZ);
  chassisShape.closePath();

  // Wire routing slots matching bottom photo
  const slot1 = new THREE.Path();
  slot1.moveTo(-0.08, 0.14);
  slot1.lineTo(0.08, 0.14);
  slot1.lineTo(0.08, 0.22);
  slot1.lineTo(-0.08, 0.22);
  slot1.closePath();
  chassisShape.holes.push(slot1);

  const slot2 = new THREE.Path();
  slot2.moveTo(-0.08, -0.22);
  slot2.lineTo(0.08, -0.22);
  slot2.lineTo(0.08, -0.14);
  slot2.lineTo(-0.08, -0.14);
  slot2.closePath();
  chassisShape.holes.push(slot2);

  const chassisGeo = trackGeo(
    new THREE.ExtrudeGeometry(chassisShape, {
      depth: CHASSIS_THICK,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.006,
      bevelSegments: 2,
      curveSegments: 48,
    })
  );
  chassisGeo.rotateX(-Math.PI / 2);
  const chassisMesh = new THREE.Mesh(chassisGeo, matAnodizedGreen);
  chassisMesh.position.y = CHASSIS_Y_BOT;
  chassisGroup.add(chassisMesh);

  // Brass hex standoffs supporting Waveshare lower PCB
  const standoffGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.028, EXPANSION_Y - CHASSIS_Y_TOP, 6));
  const standoffPositions: [number, number][] = [
    [-0.50, -0.48],
    [0.50, -0.48],
    [-0.50, 0.36],
    [0.50, 0.36],
  ];
  standoffPositions.forEach(([sx, sz]) => {
    const s = new THREE.Mesh(standoffGeo, matBrass);
    s.position.set(sx, (CHASSIS_Y_TOP + EXPANSION_Y) / 2, sz);
    chassisGroup.add(s);
  });

  // Instanced silver mounting screws across chassis deck
  const screwGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 12));
  const screwCoords: [number, number, number][] = [
    [-0.50, CHASSIS_Y_TOP + 0.006, -0.48],
    [0.50, CHASSIS_Y_TOP + 0.006, -0.48],
    [-0.36, CHASSIS_Y_TOP + 0.006, -0.68],
    [0.36, CHASSIS_Y_TOP + 0.006, -0.68],
    [-0.18, CHASSIS_Y_TOP + 0.006, -0.78],
    [0.18, CHASSIS_Y_TOP + 0.006, -0.78],
    [-0.14, CHASSIS_Y_TOP + 0.006, 0.62],
    [0.14, CHASSIS_Y_TOP + 0.006, 0.62],
    [-0.42, CHASSIS_Y_TOP + 0.006, 0.42],
    [0.42, CHASSIS_Y_TOP + 0.006, 0.42],
  ];
  const screwInst = new THREE.InstancedMesh(screwGeo, matChrome, screwCoords.length);
  const _m = new THREE.Matrix4();
  screwCoords.forEach(([x, y, z], i) => {
    _m.makeTranslation(x, y, z);
    screwInst.setMatrixAt(i, _m);
  });
  screwInst.instanceMatrix.needsUpdate = true;
  screwInst.computeBoundingSphere();
  chassisGroup.add(screwInst);

  tagPart(chassisGroup, 'chassis', raycastTargets);
  root.add(chassisGroup);

  // =========================================================================
  // 2. WHEELS (Treaded rubber tires + signature metallic BLUE 10-spoke rims)
  // =========================================================================
  const buildWheel = (side: 1 | -1): THREE.Group => {
    const wg = new THREE.Group();
    // Rotate tire cylinder so axle is along X
    const tireGeo = trackGeo(new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, WHEEL_WIDTH, 40, 1, false));
    tireGeo.rotateZ(Math.PI / 2);
    // Remap cylinder side nicely; tread wrap around circumference
    const tireMesh = new THREE.Mesh(tireGeo, matRubberTire);
    wg.add(tireMesh);

    // Slightly recessed inner sidewall torus bevels
    const sidewallGeo = trackGeo(new THREE.TorusGeometry(WHEEL_RADIUS - 0.036, 0.036, 12, 36));
    sidewallGeo.rotateY(Math.PI / 2);
    const swOut = new THREE.Mesh(sidewallGeo, matRubberMatte);
    swOut.position.x = side * (WHEEL_WIDTH * 0.46);
    const swIn = new THREE.Mesh(sidewallGeo, matRubberMatte);
    swIn.position.x = -side * (WHEEL_WIDTH * 0.46);
    wg.add(swOut, swIn);

    // Recessed dark cavity backing inside wheel
    const backingGeo = trackGeo(new THREE.CylinderGeometry(WHEEL_RADIUS * 0.80, WHEEL_RADIUS * 0.80, WHEEL_WIDTH * 0.84, 32));
    backingGeo.rotateZ(Math.PI / 2);
    const backing = new THREE.Mesh(backingGeo, matBlackAcrylic);
    wg.add(backing);

    // Metallic blue outer lip ring (Lathe/Torus)
    const rimLipGeo = trackGeo(new THREE.TorusGeometry(WHEEL_RADIUS * 0.77, 0.025, 14, 36));
    rimLipGeo.rotateY(Math.PI / 2);
    const rimLipOut = new THREE.Mesh(rimLipGeo, matBlueRim);
    rimLipOut.position.x = side * (WHEEL_WIDTH * 0.43);
    const rimLipIn = new THREE.Mesh(rimLipGeo, matBlueRim);
    rimLipIn.position.x = -side * (WHEEL_WIDTH * 0.43);
    wg.add(rimLipOut, rimLipIn);

    // 10 metallic blue alloy spokes (paired split Y-spoke look from photos 3, 7, 13, 17)
    const spokeGeo = trackGeo(new THREE.BoxGeometry(0.032, WHEEL_RADIUS * 0.68, 0.030));
    const spokeFaceX = side * (WHEEL_WIDTH * 0.39);
    for (let i = 0; i < 10; i++) {
      const ang = (i * Math.PI * 2) / 10;
      const spoke = new THREE.Mesh(spokeGeo, matBlueRim);
      spoke.position.set(
        spokeFaceX,
        Math.cos(ang) * (WHEEL_RADIUS * 0.40),
        Math.sin(ang) * (WHEEL_RADIUS * 0.40)
      );
      spoke.rotation.x = ang;
      // Slight sculpted tilt toward hub
      spoke.rotation.z = side * 0.14;
      wg.add(spoke);
    }

    // Center blue hub boss + silver hex bolt
    const hubGeo = trackGeo(new THREE.CylinderGeometry(0.072, 0.088, 0.055, 24));
    hubGeo.rotateZ(Math.PI / 2);
    const hub = new THREE.Mesh(hubGeo, matBlueRim);
    hub.position.x = side * (WHEEL_WIDTH * 0.41);
    wg.add(hub);

    const boltGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.068, 6));
    boltGeo.rotateZ(Math.PI / 2);
    const bolt = new THREE.Mesh(boltGeo, matChrome);
    bolt.position.x = side * (WHEEL_WIDTH * 0.42);
    wg.add(bolt);

    // Brass hex shaft coupler visible on inner side
    const couplerGeo = trackGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.12, 6));
    couplerGeo.rotateZ(Math.PI / 2);
    const coupler = new THREE.Mesh(couplerGeo, matBrass);
    coupler.position.x = -side * (WHEEL_WIDTH * 0.68);
    wg.add(coupler);

    wg.position.set(side * WHEEL_X, WHEEL_RADIUS, 0);
    return wg;
  };

  const leftWheel = buildWheel(1); // +X is robot's left
  const rightWheel = buildWheel(-1); // -X is robot's right
  tagPart(leftWheel, 'wheels', raycastTargets);
  tagPart(rightWheel, 'wheels', raycastTargets);
  root.add(leftWheel, rightWheel);

  // =========================================================================
  // 3. GEARED DC MOTORS (Silver cylindrical motors mounted beneath chassis)
  // =========================================================================
  const motorsGroup = new THREE.Group();
  motorsGroup.name = 'motors';

  const buildMotor = (side: 1 | -1) => {
    const mg = new THREE.Group();
    const gearboxGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.24, 24));
    gearboxGeo.rotateZ(Math.PI / 2);
    const gearbox = new THREE.Mesh(gearboxGeo, matBrushedMotor);
    gearbox.position.x = side * 0.48;

    const motorBodyGeo = trackGeo(new THREE.CylinderGeometry(0.145, 0.145, 0.28, 24));
    motorBodyGeo.rotateZ(Math.PI / 2);
    const motorBody = new THREE.Mesh(motorBodyGeo, matBrushedMotor);
    motorBody.position.x = side * 0.24;

    const encCapGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 20));
    encCapGeo.rotateZ(Math.PI / 2);
    const encCap = new THREE.Mesh(encCapGeo, matBlackAcrylic);
    encCap.position.x = side * 0.09;

    const jstGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.065, 0.09));
    const jst = new THREE.Mesh(jstGeo, matWhitePlastic);
    jst.position.set(side * 0.10, -0.05, 0.12);

    // Green anodized vertical motor mounting bracket
    const mBracketGeo = trackGeo(new THREE.BoxGeometry(0.03, 0.36, 0.32));
    const mBracket = new THREE.Mesh(mBracketGeo, matAnodizedGreen);
    mBracket.position.set(side * 0.62, 0.02, 0);

    // Curved encoder wire entering chassis slot
    const wireCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.10, -0.04, 0.16),
      new THREE.Vector3(side * 0.08, -0.10, 0.28),
      new THREE.Vector3(side * 0.02, 0.12, 0.24),
      new THREE.Vector3(side * 0.02, 0.24, 0.18),
    ]);
    const wireGeo = trackGeo(new THREE.TubeGeometry(wireCurve, 14, 0.012, 6, false));
    const wire = new THREE.Mesh(wireGeo, matWireBlack);

    // Output steel shaft
    const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.26, 12));
    shaftGeo.rotateZ(Math.PI / 2);
    const shaft = new THREE.Mesh(shaftGeo, matChrome);
    shaft.position.x = side * 0.68;

    mg.add(gearbox, motorBody, encCap, jst, mBracket, wire, shaft);
    mg.position.y = WHEEL_RADIUS;
    return mg;
  };

  motorsGroup.add(buildMotor(1), buildMotor(-1));
  tagPart(motorsGroup, 'motors', raycastTargets);
  root.add(motorsGroup);

  // =========================================================================
  // 4. FRONT & REAR SWIVEL CASTER WHEELS (touching y = 0 exactly)
  // =========================================================================
  const castersGroup = new THREE.Group();
  castersGroup.name = 'casters';

  const buildCaster = (zPos: number): { mount: THREE.Group; fork: THREE.Group } => {
    const mount = new THREE.Group();
    mount.position.set(0, 0, zPos);

    // 4 short brass mounting spacers down from chassis bottom (y=0.51 -> plate at y=0.43)
    const spacerGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.08, 6));
    const spacerOffsets: [number, number][] = [
      [-0.12, -0.11],
      [0.12, -0.11],
      [-0.12, 0.11],
      [0.12, 0.11],
    ];
    spacerOffsets.forEach(([ox, oz]) => {
      const sp = new THREE.Mesh(spacerGeo, matBrass);
      sp.position.set(ox, CHASSIS_Y_BOT - 0.04, oz);
      mount.add(sp);
    });

    // Chrome top mounting plate
    const plateGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.024, 0.28));
    const plate = new THREE.Mesh(plateGeo, matChrome);
    plate.position.y = CHASSIS_Y_BOT - 0.09;
    mount.add(plate);

    // Swivel bearing race
    const raceGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.035, 24));
    const race = new THREE.Mesh(raceGeo, matChrome);
    race.position.y = CHASSIS_Y_BOT - 0.115;
    mount.add(race);

    // Rotating fork group pivoting at swivel axis
    const fork = new THREE.Group();
    fork.position.set(0, CHASSIS_Y_BOT - 0.13, 0);

    // Angled left & right fork arms trailing backward slightly by 0.08
    const armGeo = trackGeo(new THREE.BoxGeometry(0.025, 0.26, 0.09));
    const armL = new THREE.Mesh(armGeo, matChrome);
    armL.position.set(0.095, -0.13, -0.045);
    armL.rotation.x = 0.28;
    const armR = new THREE.Mesh(armGeo, matChrome);
    armR.position.set(-0.095, -0.13, -0.045);
    armR.rotation.x = 0.28;

    const topCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.215, 0.028, 0.13)), matChrome);
    topCap.position.set(0, -0.014, 0);

    // Dark grey rubber wheel (radius 0.135 -> axle at local y = -0.245 so world y = 0.38 - 0.245 = 0.135 -> bottom at 0!)
    const casterRadius = 0.135;
    const axleWorldY = casterRadius;
    const axleLocalY = axleWorldY - (CHASSIS_Y_BOT - 0.13);

    const cwGeo = trackGeo(new THREE.CylinderGeometry(casterRadius, casterRadius, 0.12, 24));
    cwGeo.rotateZ(Math.PI / 2);
    const cw = new THREE.Mesh(cwGeo, matCasterRubber);
    cw.position.set(0, axleLocalY, -0.075);

    const axlePinGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.23, 12));
    axlePinGeo.rotateZ(Math.PI / 2);
    const axlePin = new THREE.Mesh(axlePinGeo, matChrome);
    axlePin.position.set(0, axleLocalY, -0.075);

    fork.add(armL, armR, topCap, cw, axlePin);
    mount.add(fork);

    return { mount, fork };
  };

  const frontCaster = buildCaster(0.56);
  const rearCaster = buildCaster(-0.62);
  castersGroup.add(frontCaster.mount, rearCaster.mount);
  tagPart(castersGroup, 'casters', raycastTargets);
  root.add(castersGroup);

  // =========================================================================
  // 5. BATTERY PACK (Blue 18650 Li-ion cells tucked under lower PCB)
  // =========================================================================
  const batteryGroup = new THREE.Group();
  batteryGroup.name = 'battery';

  const holderGeo = trackGeo(new THREE.BoxGeometry(0.76, 0.21, 0.62));
  const holder = new THREE.Mesh(holderGeo, matBlackAcrylic);
  holder.position.set(0, (CHASSIS_Y_TOP + EXPANSION_Y) / 2 - 0.005, -0.06);
  batteryGroup.add(holder);

  const cellGeo = trackGeo(new THREE.CylinderGeometry(0.092, 0.092, 0.66, 20));
  cellGeo.rotateZ(Math.PI / 2);
  [-0.20, 0.0, 0.16].forEach((cz) => {
    const cell = new THREE.Mesh(cellGeo, matBatteryBlue);
    cell.position.set(0, CHASSIS_Y_TOP + 0.105, cz - 0.06);
    batteryGroup.add(cell);
  });

  tagPart(batteryGroup, 'expansion', raycastTargets);
  root.add(batteryGroup);

  // =========================================================================
  // 6. LOWER EXPANSION PCB (Waveshare JetBot motor driver & OLED)
  // =========================================================================
  const expansionGroup = new THREE.Group();
  expansionGroup.name = 'expansion';

  const expW = 1.12;
  const expD = 1.18;
  const expThick = 0.028;
  const expGeo = trackGeo(new THREE.BoxGeometry(expW, expThick, expD));
  const expMats = [matBlackPcb, matBlackPcb, matExpansionPcbTop, matBlackPcb, matBlackPcb, matBlackPcb];
  const expMesh = new THREE.Mesh(expGeo, expMats);
  expMesh.position.set(0, EXPANSION_Y, -0.06);
  expansionGroup.add(expMesh);

  // Rear 0.91" OLED display module (angled slightly up for clean readability)
  const oledFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.028, 0.14)), matBlackAcrylic);
  oledFrame.position.set(0.04, EXPANSION_Y + 0.024, -0.57);
  const oledPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.31, 0.088)), matOledScreen);
  oledPlane.rotation.x = -Math.PI / 2;
  oledPlane.position.set(0.04, EXPANSION_Y + 0.04, -0.57);
  expansionGroup.add(oledFrame, oledPlane);

  // Rear ON/OFF metallic slide switch (right-rear corner as in photo 6)
  const swBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.075, 0.08)), matChrome);
  swBase.position.set(-0.34, EXPANSION_Y + 0.048, -0.58);
  const swToggle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.045, 0.07, 0.06)), matBlackAcrylic);
  swToggle.position.set(-0.37, EXPANSION_Y + 0.055, -0.61);
  expansionGroup.add(swBase, swToggle);

  // Side A1 PWR slide switch (photo 3 & 6)
  const a1Sw = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.055, 0.12)), matChrome);
  a1Sw.position.set(0.51, EXPANSION_Y + 0.04, -0.18);
  const a1Jst = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.045, 0.11)), matWhitePlastic);
  a1Jst.position.set(0.50, EXPANSION_Y + 0.032, 0.0);
  expansionGroup.add(a1Sw, a1Jst);

  // Rear 12.6V DC charging barrel jack + BOOT/RESET buttons
  const dcJack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.095, 0.13)), matBlackAcrylic);
  dcJack.position.set(0.30, EXPANSION_Y + 0.055, -0.56);
  const bootBtn = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.032, 0.045)), matWhitePlastic);
  bootBtn.position.set(-0.52, EXPANSION_Y + 0.025, -0.34);
  const resetBtn = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.032, 0.045)), matWhitePlastic);
  resetBtn.position.set(-0.52, EXPANSION_Y + 0.025, -0.46);
  expansionGroup.add(dcJack, bootBtn, resetBtn);

  // Side notched potentiometer dial (visible in photo 15!)
  const dialGeo = trackGeo(new THREE.CylinderGeometry(0.095, 0.095, 0.035, 24));
  const dial = new THREE.Mesh(dialGeo, matBlackAcrylic);
  dial.position.set(-0.54, EXPANSION_Y + 0.025, 0.34);
  expansionGroup.add(dial);

  // 40-pin GPIO dual-row header pins
  const gpioStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.76, 0.04, 0.075)), matBlackAcrylic);
  gpioStrip.position.set(0.06, EXPANSION_Y + 0.032, -0.39);
  expansionGroup.add(gpioStrip);

  const pinGeo = trackGeo(new THREE.BoxGeometry(0.012, 0.06, 0.012));
  const pinInst = new THREE.InstancedMesh(pinGeo, matGoldOrBrass(matBrass), 24);
  for (let i = 0; i < 24; i++) {
    const col = Math.floor(i / 2);
    const row = i % 2;
    _m.makeTranslation(-0.27 + col * 0.06, EXPANSION_Y + 0.068, -0.405 + row * 0.03);
    pinInst.setMatrixAt(i, _m);
  }
  pinInst.instanceMatrix.needsUpdate = true;
  pinInst.computeBoundingSphere();
  expansionGroup.add(pinInst);

  // 4 brass hex standoffs rising from Waveshare PCB to Jetson Nano
  const upperStandoffGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.026, JETSON_Y - EXPANSION_Y, 6));
  const upperStandCoords: [number, number][] = [
    [-0.46, -0.36],
    [0.44, -0.36],
    [-0.46, 0.36],
    [0.44, 0.36],
  ];
  upperStandCoords.forEach(([ux, uz]) => {
    const us = new THREE.Mesh(upperStandoffGeo, matBrass);
    us.position.set(ux, (EXPANSION_Y + JETSON_Y) / 2, uz);
    expansionGroup.add(us);
  });

  // Side Waveshare USB bridge PCB adapter card (seen clearly in photo 15)
  const bridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.24, 0.22)), matBlackPcb);
  bridge.position.set(-0.56, (EXPANSION_Y + JETSON_Y) / 2 + 0.02, -0.02);
  expansionGroup.add(bridge);

  tagPart(expansionGroup, 'expansion', raycastTargets);
  root.add(expansionGroup);

  // =========================================================================
  // 7. JETSON NANO 4GB + HEATSINK + SPINNING 40mm COOLING FAN
  // =========================================================================
  const jetsonGroup = new THREE.Group();
  jetsonGroup.name = 'jetson';

  const jW = 1.00;
  const jD = 0.80;
  const jGeo = trackGeo(new THREE.BoxGeometry(jW, 0.024, jD));
  const jMesh = new THREE.Mesh(jGeo, [
    matBlackPcb,
    matBlackPcb,
    matJetsonPcbTop,
    matBlackPcb,
    matBlackPcb,
    matBlackPcb,
  ]);
  jMesh.position.set(-0.02, JETSON_Y, 0.02);
  jetsonGroup.add(jMesh);

  // Heatsink base block + 9 individual extruded black aluminum cooling fins
  const hsBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.58, 0.055, 0.48)), matHeatsink);
  hsBase.position.set(0.08, JETSON_Y + 0.04, 0.0);
  jetsonGroup.add(hsBase);

  const finGeo = trackGeo(new THREE.BoxGeometry(0.58, 0.17, 0.022));
  for (let i = 0; i < 9; i++) {
    const fin = new THREE.Mesh(finGeo, matHeatsink);
    fin.position.set(0.08, JETSON_Y + 0.15, -0.21 + i * 0.0525);
    jetsonGroup.add(fin);
  }

  // 40mm Square Cooling Fan mounted above heatsink
  const fanHousingY = JETSON_Y + 0.285;
  const fanFrameGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.095, 0.42));
  const fanFrame = new THREE.Mesh(fanFrameGeo, matBlackAcrylic);
  fanFrame.position.set(0.08, fanHousingY, 0.0);
  jetsonGroup.add(fanFrame);

  // Recessed circular fan shroud illusion + 4 corner silver mounting screws
  const fanWell = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.10, 28)),
    matHeatsink
  );
  fanWell.position.set(0.08, fanHousingY + 0.002, 0.0);
  jetsonGroup.add(fanWell);

  const fanScrewGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.015, 10));
  [
    [-0.16, -0.16],
    [0.16, -0.16],
    [-0.16, 0.16],
    [0.16, 0.16],
  ].forEach(([fx, fz]) => {
    const fs = new THREE.Mesh(fanScrewGeo, matChrome);
    fs.position.set(0.08 + fx, fanHousingY + 0.052, fz);
    jetsonGroup.add(fs);
  });

  // Spinning rotor hub + 7 angled curved fan blades
  const fanBlades = new THREE.Group();
  fanBlades.position.set(0.08, fanHousingY + 0.02, 0.0);
  const fanHub = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.04, 18)), matBlackAcrylic);
  fanBlades.add(fanHub);
  const bladeGeo = trackGeo(new THREE.BoxGeometry(0.038, 0.010, 0.125));
  for (let i = 0; i < 7; i++) {
    const a = (i * Math.PI * 2) / 7;
    const blade = new THREE.Mesh(bladeGeo, matRubberMatte);
    blade.position.set(Math.sin(a) * 0.11, 0, Math.cos(a) * 0.11);
    blade.rotation.y = a;
    blade.rotation.z = 0.42;
    fanBlades.add(blade);
  }
  jetsonGroup.add(fanBlades);

  // Iconic red/yellow/black 3-wire fan cable looping on the side (photo 19)
  const fanWirePaths: [THREE.Vector3[], THREE.Material][] = [
    [
      [
        new THREE.Vector3(0.08, fanHousingY - 0.02, -0.22),
        new THREE.Vector3(-0.22, JETSON_Y + 0.22, -0.26),
        new THREE.Vector3(-0.34, JETSON_Y + 0.14, 0.12),
        new THREE.Vector3(-0.18, JETSON_Y + 0.04, 0.30),
      ],
      matWireRed,
    ],
    [
      [
        new THREE.Vector3(0.10, fanHousingY - 0.02, -0.22),
        new THREE.Vector3(-0.20, JETSON_Y + 0.20, -0.28),
        new THREE.Vector3(-0.32, JETSON_Y + 0.12, 0.10),
        new THREE.Vector3(-0.16, JETSON_Y + 0.04, 0.30),
      ],
      matWireYellow,
    ],
    [
      [
        new THREE.Vector3(0.06, fanHousingY - 0.02, -0.22),
        new THREE.Vector3(-0.24, JETSON_Y + 0.24, -0.24),
        new THREE.Vector3(-0.36, JETSON_Y + 0.16, 0.14),
        new THREE.Vector3(-0.20, JETSON_Y + 0.04, 0.30),
      ],
      matWireBlack,
    ],
  ];
  fanWirePaths.forEach(([pts, mat]) => {
    const fg = trackGeo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.011, 6, false));
    jetsonGroup.add(new THREE.Mesh(fg, mat));
  });

  // Silver shielded I/O ports along Jetson Nano's right side (-X edge) matching photo 15
  const rj45 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.19, 0.14, 0.16)), matChrome);
  rj45.position.set(-0.46, JETSON_Y + 0.082, -0.22);
  jetsonGroup.add(rj45);

  const rj45Hole = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.09, 0.11)), matBlackAcrylic);
  rj45Hole.position.set(-0.545, JETSON_Y + 0.082, -0.22);
  jetsonGroup.add(rj45Hole);

  const usbPositions = [-0.02, 0.15];
  usbPositions.forEach((uz) => {
    const shell = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.15, 0.135)), matChrome);
    shell.position.set(-0.46, JETSON_Y + 0.085, uz);
    const blueInsert1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.02, 0.035, 0.105)), matUsbBlue);
    blueInsert1.position.set(-0.545, JETSON_Y + 0.055, uz);
    const blueInsert2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.02, 0.035, 0.105)), matUsbBlue);
    blueInsert2.position.set(-0.545, JETSON_Y + 0.115, uz);
    jetsonGroup.add(shell, blueInsert1, blueInsert2);
  });

  const hdmi = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.13, 0.16)), matChrome);
  hdmi.position.set(-0.46, JETSON_Y + 0.075, 0.31);
  jetsonGroup.add(hdmi);

  // Brass corner standoffs rising up for the RPLIDAR mount
  const lidarSupportGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, LIDAR_DECK_Y - JETSON_Y, 6));
  [
    [-0.46, -0.36],
    [0.44, -0.36],
    [-0.46, 0.36],
    [0.44, 0.36],
  ].forEach(([lx, lz]) => {
    const ls = new THREE.Mesh(lidarSupportGeo, matBrass);
    ls.position.set(lx, (JETSON_Y + LIDAR_DECK_Y) / 2, lz);
    jetsonGroup.add(ls);
  });

  // White CSI-2 connector socket on front edge of Jetson Nano
  const csiSocket = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.045, 0.06)), matWhitePlastic);
  csiSocket.position.set(0.02, JETSON_Y + 0.03, 0.39);
  jetsonGroup.add(csiSocket);

  tagPart(jetsonGroup, 'jetson', raycastTargets);
  root.add(jetsonGroup);

  // =========================================================================
  // 8. FRONT CAMERA BRACKET, IMX219 CSI MODULE & WHITE RIBBON CABLE
  // =========================================================================
  const cameraGroup = new THREE.Group();
  cameraGroup.name = 'camera';

  // Angled green anodized vertical pedestal (matching photo 8 & 10)
  const bShape = new THREE.Shape();
  bShape.moveTo(-0.22, 0);
  bShape.lineTo(0.22, 0);
  bShape.lineTo(0.14, 0.50);
  bShape.lineTo(-0.14, 0.50);
  bShape.closePath();

  const bGeo = trackGeo(
    new THREE.ExtrudeGeometry(bShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 2,
    })
  );
  const bracketStem = new THREE.Mesh(bGeo, matBracketGreen);
  bracketStem.position.set(0, CHASSIS_Y_TOP, 0.72);
  bracketStem.rotation.x = -0.18; // leans slightly forward like photo 10
  cameraGroup.add(bracketStem);

  // Base flange bolted to chassis
  const baseFlange = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.028, 0.16)), matBracketGreen);
  baseFlange.position.set(0, CHASSIS_Y_TOP + 0.014, 0.68);
  cameraGroup.add(baseFlange);

  // Tiltable camera cradle + IMX219 sensor
  const camHead = new THREE.Group();
  camHead.position.set(0, CHASSIS_Y_TOP + 0.50, 0.64);
  camHead.rotation.x = 0.08; // slight downward tilt for near AprilTags

  const cradleSideGeo = trackGeo(new THREE.BoxGeometry(0.032, 0.11, 0.16));
  const cLeft = new THREE.Mesh(cradleSideGeo, matBracketGreen);
  cLeft.position.set(0.16, 0.02, 0);
  const cRight = new THREE.Mesh(cradleSideGeo, matBracketGreen);
  cRight.position.set(-0.16, 0.02, 0);
  const cBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.09, 0.032)), matBracketGreen);
  cBack.position.set(0, -0.02, -0.06);

  // Silver knurled thumbscrews on both sides (prominent in photo 8)
  const thumbGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.065, 16));
  thumbGeo.rotateZ(Math.PI / 2);
  const tLeft = new THREE.Mesh(thumbGeo, matChrome);
  tLeft.position.set(0.20, 0.02, 0.01);
  const tRight = new THREE.Mesh(thumbGeo, matChrome);
  tRight.position.set(-0.20, 0.02, 0.01);

  // IMX219 black camera PCB
  const camPcb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 0.25, 0.024)), matBlackPcb);
  camPcb.position.set(0, 0.03, 0.06);

  // Stepped lens housing & convex optical glass lens facing +Z
  const lensBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.145, 0.145, 0.08)), matBlackAcrylic);
  lensBase.position.set(0, 0.03, 0.105);

  const lensBarrelGeo = trackGeo(new THREE.CylinderGeometry(0.056, 0.064, 0.09, 24));
  lensBarrelGeo.rotateX(Math.PI / 2);
  const lensBarrel = new THREE.Mesh(lensBarrelGeo, matRubberMatte);
  lensBarrel.position.set(0, 0.03, 0.175);

  const lensGlassGeo = trackGeo(new THREE.SphereGeometry(0.041, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5));
  lensGlassGeo.rotateX(Math.PI / 2);
  const lensGlass = new THREE.Mesh(lensGlassGeo, matLensGlass);
  lensGlass.position.set(0, 0.03, 0.212);

  // Anchor node used by the real simulated IMX219 camera viewport
  const csiCameraAnchor = new THREE.Object3D();
  csiCameraAnchor.position.set(0, 0.03, 0.23);
  camHead.add(csiCameraAnchor);

  camHead.add(cLeft, cRight, cBack, tLeft, tRight, camPcb, lensBase, lensBarrel, lensGlass);
  cameraGroup.add(camHead);

  // Iconic looping white/silver CSI-2 flat ribbon cable
  const ribbonCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, CHASSIS_Y_TOP + 0.62, 0.68),
    new THREE.Vector3(0.0, CHASSIS_Y_TOP + 0.88, 0.72),
    new THREE.Vector3(0.0, CHASSIS_Y_TOP + 1.00, 0.52),
    new THREE.Vector3(0.01, CHASSIS_Y_TOP + 0.78, 0.34),
    new THREE.Vector3(0.02, JETSON_Y + 0.04, 0.39),
  ]);
  const ribbonGeo = trackGeo(createRibbonGeometry(ribbonCurve, 0.18, 42));
  const ribbonMesh = new THREE.Mesh(ribbonGeo, matCsiRibbon);
  cameraGroup.add(ribbonMesh);

  tagPart(cameraGroup, 'camera', raycastTargets);
  root.add(cameraGroup);

  // =========================================================================
  // 9. DUAL BLACK WIFI ANTENNAS (rear-left and rear-right corners)
  // =========================================================================
  const antennasLeft = new THREE.Group();
  const antennasRight = new THREE.Group();
  antennasLeft.name = 'antennas_left';
  antennasRight.name = 'antennas_right';

  const buildAntenna = (side: 1 | -1, targetGroup: THREE.Group) => {
    const ax = side * 0.68;
    const az = -0.58;

    // Brass SMA bulkhead nut passing through chassis plate
    const nutGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.08, 6));
    const nut = new THREE.Mesh(nutGeo, matBrass);
    nut.position.set(ax, CHASSIS_Y_TOP + 0.02, az);

    // Tapered black matte antenna whip (LatheGeometry)
    const whipPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.048, 0.0),
      new THREE.Vector2(0.048, 0.24),
      new THREE.Vector2(0.038, 0.78),
      new THREE.Vector2(0.024, 1.38),
      new THREE.Vector2(0.016, 1.46),
      new THREE.Vector2(0.0, 1.48),
    ];
    const whipGeo = trackGeo(new THREE.LatheGeometry(whipPts, 20));
    const whip = new THREE.Mesh(whipGeo, matRubberMatte);
    whip.position.set(ax, CHASSIS_Y_TOP + 0.06, az);
    // Subtle natural outward splay seen in photos 19 & 20
    whip.rotation.z = -side * 0.06;
    whip.rotation.x = -0.04;

    // Thin black coaxial pigtail cable looping to underside of board
    const coaxCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(ax, CHASSIS_Y_BOT - 0.02, az),
      new THREE.Vector3(ax * 0.85, CHASSIS_Y_BOT - 0.08, az - 0.14),
      new THREE.Vector3(side * 0.28, EXPANSION_Y + 0.02, -0.45),
    ]);
    const coaxGeo = trackGeo(new THREE.TubeGeometry(coaxCurve, 14, 0.008, 6, false));
    const coax = new THREE.Mesh(coaxGeo, matWireBlack);

    targetGroup.add(nut, whip, coax);
  };

  buildAntenna(1, antennasLeft);
  buildAntenna(-1, antennasRight);
  tagPart(antennasLeft, 'antennas', raycastTargets);
  tagPart(antennasRight, 'antennas', raycastTargets);
  root.add(antennasLeft, antennasRight);

  // =========================================================================
  // 10. DETACHABLE RPLIDAR A1 MODULE (top deck, belt drive, turret)
  // =========================================================================
  const lidarGroup = new THREE.Group();
  lidarGroup.name = 'lidar';

  // Lower black acrylic mounting plate sitting atop the 4 brass standoffs
  const lpShape = new THREE.Shape();
  lpShape.moveTo(-0.50, -0.44);
  lpShape.lineTo(0.50, -0.44);
  lpShape.lineTo(0.50, 0.44);
  lpShape.lineTo(-0.50, 0.44);
  lpShape.closePath();

  // Rectangular cooling fan cutout hole in lower plate
  const fanCut = new THREE.Path();
  fanCut.moveTo(-0.18, -0.22);
  fanCut.lineTo(0.32, -0.22);
  fanCut.lineTo(0.32, 0.22);
  fanCut.lineTo(-0.18, 0.22);
  fanCut.closePath();
  lpShape.holes.push(fanCut);

  const lowerPlateGeo = trackGeo(new THREE.ExtrudeGeometry(lpShape, { depth: 0.028, bevelEnabled: false }));
  lowerPlateGeo.rotateX(-Math.PI / 2);
  const lowerPlate = new THREE.Mesh(lowerPlateGeo, matBlackAcrylic);
  lowerPlate.position.set(-0.02, LIDAR_DECK_Y, 0.0);
  lidarGroup.add(lowerPlate);

  // 4 black standoffs supporting the upper teardrop belt-drive bridge
  const BRIDGE_Y = LIDAR_DECK_Y + 0.34;
  const blkStandGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, BRIDGE_Y - LIDAR_DECK_Y, 12));
  [
    [-0.32, -0.32],
    [0.32, -0.32],
    [-0.34, 0.26],
    [0.34, 0.26],
  ].forEach(([bx, bz]) => {
    const bs = new THREE.Mesh(blkStandGeo, matBlackAcrylic);
    bs.position.set(bx, (LIDAR_DECK_Y + BRIDGE_Y) / 2, bz);
    lidarGroup.add(bs);
  });

  // Teardrop upper belt-drive plate (turret forward at +0.10, pulley motor rear at -0.38)
  const TURRET_Z = 0.14;
  const PULLEY_Z = -0.38;
  const tdShape = createTeardropPlateShape(0.39, 0.18, TURRET_Z - PULLEY_Z);
  const tdGeo = trackGeo(
    new THREE.ExtrudeGeometry(tdShape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 2,
      curveSegments: 32,
    })
  );
  tdGeo.rotateX(-Math.PI / 2);
  // rotateX(-PI/2) maps shape (x, y) to world (x, -y) — flip so large circle is at +TURRET_Z
  tdGeo.rotateY(Math.PI);
  const tdPlate = new THREE.Mesh(tdGeo, matBlackAcrylic);
  tdPlate.position.set(0, BRIDGE_Y, TURRET_Z);
  lidarGroup.add(tdPlate);

  // Silver DC drive motor hanging below rear lobe of teardrop plate
  const lidarMotor = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.125, 0.125, 0.21, 24)),
    matBrushedMotor
  );
  lidarMotor.position.set(0, BRIDGE_Y - 0.105, PULLEY_Z);
  lidarGroup.add(lidarMotor);

  // Small spinning drive pulley wheel on top of rear lobe
  const lidarPulley = new THREE.Group();
  lidarPulley.position.set(0, BRIDGE_Y + 0.068, PULLEY_Z);
  const pulleyWheel = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.088, 0.088, 0.055, 24)),
    matRubberMatte
  );
  const pulleyShaft = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.075, 12)),
    matChrome
  );
  lidarPulley.add(pulleyWheel, pulleyShaft);
  lidarGroup.add(lidarPulley);

  // Black rubber O-ring drive belt wrapping around turret base and rear pulley
  const beltShape = createTeardropPlateShape(0.365, 0.095, TURRET_Z - PULLEY_Z);
  const beltHole = createTeardropPlateShape(0.342, 0.072, TURRET_Z - PULLEY_Z);
  beltShape.holes.push(beltHole);
  const beltGeo = trackGeo(new THREE.ExtrudeGeometry(beltShape, { depth: 0.028, bevelEnabled: false, curveSegments: 28 }));
  beltGeo.rotateX(-Math.PI / 2);
  beltGeo.rotateY(Math.PI);
  const beltMesh = new THREE.Mesh(beltGeo, matRubberMatte);
  beltMesh.position.set(0, BRIDGE_Y + 0.052, TURRET_Z);
  lidarGroup.add(beltMesh);

  // Rotating RPLIDAR A1 turret drum
  const lidarTurret = new THREE.Group();
  lidarTurret.position.set(0, BRIDGE_Y + 0.036, TURRET_Z);

  const turretSkirt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.355, 0.36, 0.05, 40)),
    matRubberMatte
  );
  turretSkirt.position.y = 0.025;
  lidarTurret.add(turretSkirt);

  const turretDrum = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.37, 0.37, 0.25, 40)),
    [matBlackAcrylic, matLidarTop, matBlackAcrylic]
  );
  turretDrum.position.y = 0.175;
  lidarTurret.add(turretDrum);

  // Side optical laser window cutout + dark purple-tinted lens (visible in photos 2, 3, 9)
  const winBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.11, 0.06)), matBlackPcb);
  winBox.position.set(0, 0.18, 0.348);
  const lensOptic = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 16)), matLidarGlass);
  lensOptic.rotation.x = Math.PI / 2;
  lensOptic.position.set(0, 0.18, 0.370);
  lidarTurret.add(winBox, lensOptic);

  lidarGroup.add(lidarTurret);

  // Anchor at the exact height of the laser plane for live 360° RPLIDAR ray visualization
  const lidarOriginAnchor = new THREE.Object3D();
  lidarOriginAnchor.position.set(0, BRIDGE_Y + 0.215, TURRET_Z);
  lidarGroup.add(lidarOriginAnchor);

  // Black sleeved 5-pin UART cable running down to A1 connector
  const lidarCableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.16, BRIDGE_Y - 0.12, 0.04),
    new THREE.Vector3(0.46, LIDAR_DECK_Y + 0.06, 0.16),
    new THREE.Vector3(0.56, JETSON_Y + 0.12, 0.10),
    new THREE.Vector3(0.50, EXPANSION_Y + 0.04, 0.0),
  ]);
  const lidarCableGeo = trackGeo(new THREE.TubeGeometry(lidarCableCurve, 22, 0.018, 8, false));
  lidarGroup.add(new THREE.Mesh(lidarCableGeo, matRubberMatte));

  tagPart(lidarGroup, 'lidar', raycastTargets);

  // Spinning red laser rays mounted directly on the rotating RPLIDAR A1 turret axis.
  // Added after tagPart() so rays never cast shadows, block clicks, or get selection-highlighted.
  const turretLaserGroup = new THREE.Group();
  turretLaserGroup.name = 'turret_laser_rays';
  turretLaserGroup.position.set(0, 0.18, 0);

  const matLaserCore = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff1a1a,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    })
  );
  const matLaserOuter = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xdc1414,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    })
  );
  const matLaserRayNear = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf01818,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  const matLaserRayBack = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xd41616,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    })
  );
  const matLaserRing = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xe61919,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    })
  );
  const matLaserFanLead = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf01e1e,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const matLaserFanTrail = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xdc1414,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );

  // Glowing red emitter diode dot inside the optical lens window
  const diodeDot = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.022, 12, 12)),
    matLaserCore
  );
  diodeDot.position.set(0, 0, 0.38);
  const diodeHalo = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.044, 12, 12)),
    matLaserOuter
  );
  diodeHalo.position.set(0, 0, 0.382);
  turretLaserGroup.add(diodeDot, diodeHalo);

  // Thin red optical ring wrapping around the rotating turret drum at lens height
  const waistRingGeo = trackGeo(new THREE.TorusGeometry(0.377, 0.0065, 8, 48));
  waistRingGeo.rotateX(Math.PI / 2);
  turretLaserGroup.add(new THREE.Mesh(waistRingGeo, matLaserRing));

  // Primary bright laser beam projecting straight from the optical window along local +Z
  const primaryLen = 2.65;
  const primaryStart = 0.372;
  const primaryBeamGeo = trackGeo(new THREE.CylinderGeometry(0.004, 0.011, primaryLen, 8));
  primaryBeamGeo.rotateX(Math.PI / 2);
  const primaryBeam = new THREE.Mesh(primaryBeamGeo, matLaserCore);
  primaryBeam.position.set(0, 0, primaryStart + primaryLen * 0.5);

  const primaryHaloGeo = trackGeo(new THREE.CylinderGeometry(0.012, 0.028, primaryLen, 8));
  primaryHaloGeo.rotateX(Math.PI / 2);
  const primaryHalo = new THREE.Mesh(primaryHaloGeo, matLaserOuter);
  primaryHalo.position.set(0, 0, primaryStart + primaryLen * 0.5);

  const primaryTip = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.024, 10, 10)),
    matLaserCore
  );
  primaryTip.position.set(0, 0, primaryStart + primaryLen);
  turretLaserGroup.add(primaryBeam, primaryHalo, primaryTip);

  // Radial red scan rays all around the rotating shaft for clear visibility from every angle
  const radialRayCount = 16;
  const baseRadius = 0.374;
  const unitRayGeo = trackGeo(new THREE.CylinderGeometry(0.003, 0.0065, 1, 6));
  unitRayGeo.rotateX(Math.PI / 2);
  unitRayGeo.translate(0, 0, 0.5);

  for (let i = 1; i < radialRayCount; i++) {
    const angle = (i / radialRayCount) * Math.PI * 2;
    const distFromFront = Math.min(angle, Math.PI * 2 - angle);
    const isFrontFan = distFromFront <= Math.PI * 0.38;
    const rayLen = isFrontFan
      ? 2.15 - (distFromFront / (Math.PI * 0.38)) * 0.7
      : 1.05 + 0.22 * Math.cos(angle * 2);

    const rayMesh = new THREE.Mesh(
      unitRayGeo,
      isFrontFan ? matLaserRayNear : matLaserRayBack
    );
    rayMesh.scale.set(1, 1, rayLen);
    rayMesh.position.set(Math.sin(angle) * baseRadius, 0, Math.cos(angle) * baseRadius);
    rayMesh.rotation.y = angle;
    turretLaserGroup.add(rayMesh);
  }

  // Layered translucent red sweep sector trailing behind the +Z optical window
  const trailSpan = Math.PI * 0.55;
  const leadSpan = Math.PI * 0.18;
  const trailFanGeo = trackGeo(new THREE.RingGeometry(0.372, 2.05, 32, 1, Math.PI * 1.5 - trailSpan, trailSpan));
  trailFanGeo.rotateX(-Math.PI / 2);
  const leadFanGeo = trackGeo(new THREE.RingGeometry(0.372, 2.25, 18, 1, Math.PI * 1.5 - leadSpan, leadSpan));
  leadFanGeo.rotateX(-Math.PI / 2);
  turretLaserGroup.add(
    new THREE.Mesh(trailFanGeo, matLaserFanTrail),
    new THREE.Mesh(leadFanGeo, matLaserFanLead)
  );

  lidarTurret.add(turretLaserGroup);

  root.add(lidarGroup);

  // Store original emissive colors for clean selection highlight without mutating shared base unexpectedly
  const baseEmissives = new Map<THREE.Mesh, THREE.Color>();
  raycastTargets.forEach((obj) => {
    const m = obj as THREE.Mesh;
    const mat = m.material;
    if (!Array.isArray(mat) && (mat as THREE.MeshStandardMaterial).emissive) {
      baseEmissives.set(m, (mat as THREE.MeshStandardMaterial).emissive.clone());
    }
  });

  // Track which materials were cloned for highlight so we can restore & dispose cleanly
  const highlightedMats: THREE.MeshStandardMaterial[] = [];
  let currentSelected: string | null = null;
  const origMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  raycastTargets.forEach((obj) => {
    const m = obj as THREE.Mesh;
    origMaterials.set(m, m.material);
  });

  const setSelectedPart = (partId: string | null) => {
    if (partId === currentSelected) return;
    currentSelected = partId;

    // Restore original materials
    raycastTargets.forEach((obj) => {
      const m = obj as THREE.Mesh;
      const orig = origMaterials.get(m);
      if (orig) m.material = orig;
    });
    highlightedMats.forEach((hm) => hm.dispose());
    highlightedMats.length = 0;

    if (!partId) return;

    const highlightColor = new THREE.Color(0x289948);
    raycastTargets.forEach((obj) => {
      const m = obj as THREE.Mesh;
      if (m.userData.partId !== partId) return;
      const orig = origMaterials.get(m);
      if (orig && !Array.isArray(orig) && (orig as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        const cloned = (orig as THREE.MeshStandardMaterial).clone();
        cloned.emissive.copy(highlightColor);
        cloned.emissiveIntensity = 0.28;
        m.material = cloned;
        highlightedMats.push(cloned);
      }
    });
  };

  let lidarMountOffset = 0;
  let lastExplode = 0;

  const updateOffsets = () => {
    const e = lastExplode;
    castersGroup.position.y = -0.68 * e;
    motorsGroup.position.y = -0.34 * e;
    chassisGroup.position.y = 0;
    leftWheel.position.x = WHEEL_X + 0.48 * e;
    rightWheel.position.x = -WHEEL_X - 0.48 * e;
    batteryGroup.position.y = 0.28 * e;
    expansionGroup.position.y = 0.64 * e;
    jetsonGroup.position.y = 1.15 * e;
    cameraGroup.position.set(0, 0.24 * e, 0.52 * e);
    antennasLeft.position.set(0.28 * e, 0.45 * e, -0.18 * e);
    antennasRight.position.set(-0.28 * e, 0.45 * e, -0.18 * e);
    lidarGroup.position.y = 1.85 * e + lidarMountOffset;
  };

  const applyExplode = (amount: number) => {
    lastExplode = amount;
    updateOffsets();
  };

  const setLidarMountOffset = (mountFactor: number) => {
    // 1 = mounted flush, 0 = smoothly lifted & hidden
    lidarMountOffset = (1 - mountFactor) * 1.65;
    lidarGroup.visible = mountFactor > 0.03;
    updateOffsets();
  };

  const dispose = () => {
    highlightedMats.forEach((m) => m.dispose());
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return {
    root,
    leftWheel,
    rightWheel,
    frontCasterFork: frontCaster.fork,
    rearCasterFork: rearCaster.fork,
    fanBlades,
    lidarGroup,
    lidarTurret,
    lidarPulley,
    csiCameraAnchor,
    lidarOriginAnchor,
    raycastTargets,
    applyExplode,
    setLidarMountOffset,
    setSelectedPart,
    dispose,
  };
}

function matGoldOrBrass(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  return mat;
}
