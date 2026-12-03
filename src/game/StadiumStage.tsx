import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import {
  BATS,
  BATTING_LINEUP,
  BOWLERS,
  BatSpec,
  CameraAngle,
  GameMode,
  JERSEYS,
  JerseyKit,
  MatchHudState,
  OPPONENT_TEAMS,
  OpponentTeam,
  PLAYERS,
  PlayerProfile,
  ShotType,
  WagonShotRecord,
} from './types';
import type { OnlineDeliveryEvent, OnlineOutcomeEvent, OnlineRoomSnapshot } from './onlineTypes';
import { buildRealisticHumanCricketer, HumanRigRefs } from './humanBuilder';
import { createAdBoardTexture, createGrassTexture, createPitchTexture } from './textures';
import {
  _dummy,
  _vec3A,
  _vec3B,
  _vec3C,
  afterDraw,
  createStudioRenderer,
  detectSoftwareWebGL,
  setupStudioEnvironment,
} from './threeHelpers';
import { soundEngine } from './audio';
import { JoystickVector } from '../components/VirtualJoystick';

export interface InningsResultPayload {
  mode: GameMode;
  innings: number;
  declared: boolean;
  runs: number;
  wickets: number;
  balls: number;
  maxOvers: number;
  target: number | null;
  p1Score: number;
  p1Wickets: number;
  opponent: OpponentTeam;
  wagonShots: WagonShotRecord[];
  onlineRoom?: OnlineRoomSnapshot;
}

export interface StadiumHandle {
  startMatch: (mode: GameMode, overs?: number) => void;
  startNextInnings: () => void;
  playShot: (shot: ShotType) => void;
  declareInnings: () => void;
  stopMatch: () => void;
  setJoystick: (vec: JoystickVector) => void;
  setCameraAngle: (angle: CameraAngle) => void;
  startOnlineMatch: (room: OnlineRoomSnapshot, yourSlot: 1 | 2) => void;
  syncOnlineRoom: (room: OnlineRoomSnapshot, yourSlot: 1 | 2) => void;
  receiveOnlineDelivery: (delivery: OnlineDeliveryEvent) => void;
  receiveOnlineOutcome: (outcome: OnlineOutcomeEvent) => void;
  getBowlerAim: () => { aimX: number; aimZ: number };
}

interface StadiumStageProps {
  player: PlayerProfile;
  jersey: JerseyKit;
  bat: BatSpec;
  active: boolean;
  onHudUpdate: (hud: MatchHudState) => void;
  onBanner: (title: string, sub: string) => void;
  onInningsEnd: (result: InningsResultPayload) => void;
  onOnlineShot?: (payload: {
    deliveryId: string;
    shot: ShotType;
    timingScore: number;
    joyX: number;
    joyY: number;
  }) => void;
}

interface DeliveryData {
  bowler: (typeof BOWLERS)[number];
  speedKmh: number;
  lengthType: 'yorker' | 'bouncer' | 'good' | 'full';
  bounceZ: number;
  bounceX: number;
  swingX: number;
  spinX: number;
  isWide: boolean;
  isNoBall: boolean;
  travelTime: number;
}

export const StadiumStage = forwardRef<StadiumHandle, StadiumStageProps>(function StadiumStage(
  { player, jersey, bat, active, onHudUpdate, onBanner, onInningsEnd, onOnlineShot },
  ref,
) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;

  const propsRef = useRef({ player, jersey, bat, onHudUpdate, onBanner, onInningsEnd, onOnlineShot });
  propsRef.current = { player, jersey, bat, onHudUpdate, onBanner, onInningsEnd, onOnlineShot };

  const joystickRef = useRef<JoystickVector>({ x: 0, y: 0 });
  const cameraAngleRef = useRef<CameraAngle>('broadcast');

  const engineRef = useRef<{
    startMatch: (mode: GameMode, overs?: number) => void;
    startNextInnings: () => void;
    playShot: (shot: ShotType) => void;
    declareInnings: () => void;
    stopMatch: () => void;
    startOnlineMatch: (room: OnlineRoomSnapshot, yourSlot: 1 | 2) => void;
    syncOnlineRoom: (room: OnlineRoomSnapshot, yourSlot: 1 | 2) => void;
    receiveOnlineDelivery: (delivery: OnlineDeliveryEvent) => void;
    receiveOnlineOutcome: (outcome: OnlineOutcomeEvent) => void;
    getBowlerAim: () => { aimX: number; aimZ: number };
  } | null>(null);

  useImperativeHandle(ref, () => ({
    startMatch: (mode, overs = Infinity) => engineRef.current?.startMatch(mode, overs),
    startNextInnings: () => engineRef.current?.startNextInnings(),
    playShot: (shot) => engineRef.current?.playShot(shot),
    declareInnings: () => engineRef.current?.declareInnings(),
    stopMatch: () => engineRef.current?.stopMatch(),
    setJoystick: (vec) => {
      joystickRef.current = vec;
    },
    setCameraAngle: (angle) => {
      cameraAngleRef.current = angle;
    },
    startOnlineMatch: (room, yourSlot) => engineRef.current?.startOnlineMatch(room, yourSlot),
    syncOnlineRoom: (room, yourSlot) => engineRef.current?.syncOnlineRoom(room, yourSlot),
    receiveOnlineDelivery: (delivery) => engineRef.current?.receiveOnlineDelivery(delivery),
    receiveOnlineOutcome: (outcome) => engineRef.current?.receiveOnlineOutcome(outcome),
    getBowlerAim: () => engineRef.current?.getBowlerAim() || { aimX: 0, aimZ: 4.4 },
  }));

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = createStudioRenderer(isSoftwareGl);
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';

    const scene = new THREE.Scene();
    const envTex = setupStudioEnvironment(renderer, scene);
    const camera = new THREE.PerspectiveCamera(
      48,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.1,
      400,
    );

    // 3-Point Stadium Lighting
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x14532d, 0.9);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.3);
    sun.position.set(28, 52, 22);
    sun.castShadow = !isSoftwareGl;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 140;
    sun.shadow.camera.left = -45;
    sun.shadow.camera.right = 45;
    sun.shadow.camera.top = 45;
    sun.shadow.camera.bottom = -45;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.45);
    rimLight.position.set(-25, 22, -30);
    scene.add(rimLight);

    // Extended Horizon Terrain (prevents floating box void)
    const outerGround = new THREE.Mesh(
      new THREE.CircleGeometry(210, 48),
      new THREE.MeshStandardMaterial({ color: '#0f291a', roughness: 0.96 }),
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.04;
    scene.add(outerGround);

    // Lush Mowed Cricket Outfield
    const outfield = new THREE.Mesh(
      new THREE.CircleGeometry(72, 64),
      new THREE.MeshStandardMaterial({ map: createGrassTexture(renderer), roughness: 0.88 }),
    );
    outfield.rotation.x = -Math.PI / 2;
    outfield.receiveShadow = true;
    scene.add(outfield);

    // 30-yard Inner Circle Ring (polygonOffset prevents z-fighting)
    const innerRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const innerRing = new THREE.Mesh(new THREE.RingGeometry(27.2, 27.5, 72), innerRingMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.025;
    scene.add(innerRing);

    // Boundary Cushions Rope
    const boundaryRope = new THREE.Mesh(
      new THREE.TorusGeometry(65, 0.28, 10, 96),
      new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.48 }),
    );
    boundaryRope.rotation.x = Math.PI / 2;
    boundaryRope.position.y = 0.24;
    scene.add(boundaryRope);

    // LED Perimeter Advertising Boards
    const adBoard = new THREE.Mesh(
      new THREE.CylinderGeometry(67.5, 67.5, 1.35, 64, 1, true),
      new THREE.MeshStandardMaterial({
        map: createAdBoardTexture(renderer),
        side: THREE.DoubleSide,
        roughness: 0.5,
      }),
    );
    adBoard.position.y = 0.68;
    scene.add(adBoard);

    // 22-Yard Pitch
    const pitch = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 23.0),
      new THREE.MeshStandardMaterial({ map: createPitchTexture(renderer), roughness: 0.95 }),
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.y = 0.02;
    pitch.receiveShadow = true;
    scene.add(pitch);

    // Tiered Stadium Bowl
    const lowerBowl = new THREE.Mesh(
      new THREE.CylinderGeometry(86, 68, 10.5, 48, 1, true),
      new THREE.MeshStandardMaterial({ color: '#1e293b', side: THREE.DoubleSide, roughness: 0.85 }),
    );
    lowerBowl.position.y = 6.2;
    scene.add(lowerBowl);

    const upperRoof = new THREE.Mesh(
      new THREE.RingGeometry(74, 92, 48),
      new THREE.MeshStandardMaterial({ color: '#0f172a', side: THREE.DoubleSide, roughness: 0.7 }),
    );
    upperRoof.rotation.x = Math.PI / 2;
    upperRoof.position.y = 14.2;
    scene.add(upperRoof);

    // InstancedMesh Crowd Spectators (1600 animated spectators!)
    const crowdCount = 1600;
    const crowdGeo = new THREE.CapsuleGeometry(0.24, 0.36, 4, 6);
    const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    const crowdInst = new THREE.InstancedMesh(crowdGeo, crowdMat, crowdCount);
    crowdInst.frustumCulled = false;

    const crowdBasePos: { x: number; y: number; z: number; phase: number; scale: number }[] = [];
    const palette = [
      new THREE.Color('#38bdf8'),
      new THREE.Color('#f59e0b'),
      new THREE.Color('#ef4444'),
      new THREE.Color('#f8fafc'),
      new THREE.Color('#22c55e'),
    ];
    for (let i = 0; i < crowdCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 70.5 + Math.random() * 14.5;
      const h = 2.0 + ((rad - 70.5) / 14.5) * 9.0;
      const scale = 0.88 + Math.random() * 0.24;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      crowdBasePos.push({ x, y: h, z, phase: Math.random() * Math.PI * 2, scale });
      _dummy.position.set(x, h, z);
      _dummy.scale.setScalar(scale);
      _dummy.updateMatrix();
      crowdInst.setMatrixAt(i, _dummy.matrix);
      crowdInst.setColorAt(i, palette[Math.floor(Math.random() * palette.length)]);
    }
    crowdInst.instanceMatrix.needsUpdate = true;
    if (crowdInst.instanceColor) crowdInst.instanceColor.needsUpdate = true;
    crowdInst.computeBoundingSphere();
    scene.add(crowdInst);

    // 4 Floodlight Towers
    [45, 135, 225, 315].forEach((deg) => {
      const rad = (deg * Math.PI) / 180;
      const tx = Math.cos(rad) * 89;
      const tz = Math.sin(rad) * 89;
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.65, 1.15, 38, 10),
        new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.5, roughness: 0.5 }),
      );
      pole.position.set(tx, 19, tz);
      scene.add(pole);

      const head = new THREE.Mesh(
        new THREE.BoxGeometry(8, 3.8, 1.2),
        new THREE.MeshBasicMaterial({ color: '#fef9c3' }),
      );
      head.position.set(tx, 38, tz);
      head.lookAt(0, 0, 0);
      scene.add(head);
    });

    // Stumps & Bails
    const stumpMat = new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.4 });
    const stumpsBatting: THREE.Mesh[] = [];
    const bailsBatting: THREE.Mesh[] = [];
    [-0.115, 0, 0.115].forEach((x) => {
      const sb = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.71, 10), stumpMat);
      sb.position.set(x, 0.355, 10);
      sb.castShadow = true;
      sb.userData.homeX = x;
      scene.add(sb);
      stumpsBatting.push(sb);

      const sk = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.71, 10), stumpMat);
      sk.position.set(x, 0.355, -10);
      sk.castShadow = true;
      scene.add(sk);
    });

    [-0.058, 0.058].forEach((x) => {
      const bail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.105, 8), stumpMat);
      bail.rotation.z = Math.PI / 2;
      bail.position.set(x, 0.72, 10);
      bail.userData.homeX = x;
      scene.add(bail);
      bailsBatting.push(bail);
    });

    // Pitch Bounce Target Marker (Bowling Length Aid)
    const bounceMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.14, 0.23, 24),
      new THREE.MeshBasicMaterial({ color: '#fbbf24', side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    );
    bounceMarker.rotation.x = -Math.PI / 2;
    bounceMarker.position.y = 0.032;
    bounceMarker.visible = false;
    scene.add(bounceMarker);

    // Live 3D Joystick Aiming Arrow
    const arrowGeo = new THREE.ConeGeometry(0.18, 0.56, 10);
    arrowGeo.rotateX(-Math.PI / 2);
    const aimArrow = new THREE.Mesh(
      arrowGeo,
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.8 }),
    );
    aimArrow.position.set(0, 0.06, 7.6);
    scene.add(aimArrow);

    // Cricket Ball & Contact Shadow
    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.046, 18, 18),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.32, metalness: 0.05 }),
    );
    ballMesh.castShadow = true;
    scene.add(ballMesh);

    const ballShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.075, 14),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false }),
    );
    ballShadow.rotation.x = -Math.PI / 2;
    ballShadow.position.y = 0.028;
    scene.add(ballShadow);

    // Pooled Ball Trail Spheres (Zero GC)
    const trailPool: THREE.Mesh[] = [];
    const trailGeo = new THREE.SphereGeometry(0.032, 8, 8);
    for (let i = 0; i < 14; i++) {
      const tm = new THREE.Mesh(
        trailGeo,
        new THREE.MeshBasicMaterial({
          color: '#38bdf8',
          transparent: true,
          opacity: (1 - i / 14) * 0.45,
          depthWrite: false,
        }),
      );
      tm.visible = false;
      scene.add(tm);
      trailPool.push(tm);
    }
    const trailPositions: THREE.Vector3[] = Array.from({ length: 14 }, () => new THREE.Vector3());

    // Dynamic Actors Refs
    let batterMesh: THREE.Group | null = null;
    let nonStrikerMesh: THREE.Group | null = null;
    let bowlerMesh: THREE.Group | null = null;
    let umpireMesh: THREE.Group | null = null;
    let keeperMesh: THREE.Group | null = null;
    let fielders: THREE.Group[] = [];

    // Match Mutable State
    const M = {
      running: false,
      mode: 'practice' as GameMode,
      maxOvers: Infinity,
      powerplayOvers: 0,
      innings: 1,
      p1Score: 0,
      p1Wickets: 0,
      target: null as number | null,
      opponent: { short: 'AUS', name: 'Australia', color: '#eab308' } as OpponentTeam,
      runs: 0,
      wickets: 0,
      balls: 0,
      freeHit: false,
      recentBalls: [] as string[],
      batterIndex: 0,
      batterRuns: 0,
      batterBalls: 0,
      batterFours: 0,
      batterSixes: 0,
      currentBowlerIdx: 0,
      wagonShots: [] as WagonShotRecord[],
      phase: 'IDLE' as 'IDLE' | 'RUNUP' | 'DELIVERY' | 'HIT' | 'POST',
      phaseTime: 0,
      delivery: null as DeliveryData | null,
      ballPos: new THREE.Vector3(),
      ballVel: new THREE.Vector3(),
      ballBounceCount: 0,
      shotChoice: null as ShotType | null,
      shotSwingTime: 0,
      timingScore: 0,
      shotAzimDeg: 0,
      shotOutcomeResolved: false,
      stumpsBroken: false,
      batterCreaseX: -0.36,
      hitstopTimer: 0,
      cameraShake: 0,
      crowdCelebrateTime: 0,
      umpireSignal: 'none' as 'none' | 'six' | 'wide' | 'out',
      umpireSignalTimer: 0,
      commentary: 'Bowler ready at the mark...',
      deliveryLabel: 'FAST',
      bowlerStatus: 'Aim Joystick & Tap Shot!',
      needlePct: 0,
      timers: [] as number[],
      isOnline: false,
      onlineRole: 'batter' as 'batter' | 'bowler',
      onlineRoom: null as OnlineRoomSnapshot | null,
      onlineYourSlot: 1 as 1 | 2,
      onlineDeliveryId: null as string | null,
      pendingOutcome: null as OnlineOutcomeEvent | null,
      bowlerAimX: 0,
      bowlerAimZ: 4.4,
    };

    const clearTimers = () => {
      M.timers.forEach((id) => clearTimeout(id));
      M.timers = [];
    };

    const emitHud = () => {
      const { player: p, jersey: j, bat: b, onHudUpdate: cb } = propsRef.current;

      if (M.isOnline && M.onlineRoom) {
        const batPlayer = M.onlineRoom.players.find((pl) => pl.slot === M.onlineRoom!.battingSlot);
        const bowlPlayer = M.onlineRoom.players.find((pl) => pl.slot === M.onlineRoom!.bowlingSlot);
        const batProfile = PLAYERS.find((x) => x.id === batPlayer?.playerId) || p;
        const batSpec = BATS.find((x) => x.id === batPlayer?.batId) || b;

        cb({
          mode: 'multiplayer',
          teamShort: `P${M.onlineRoom.battingSlot}`,
          opponentName: bowlPlayer?.name || 'Friend',
          opponentShort: `P${M.onlineRoom.bowlingSlot}`,
          runs: M.runs,
          wickets: M.wickets,
          balls: M.balls,
          maxOvers: M.maxOvers,
          powerplayOvers: M.powerplayOvers,
          target: M.target,
          innings: M.innings,
          p1Score: M.p1Score,
          p1Wickets: M.p1Wickets,
          freeHit: M.freeHit,
          recentBalls: [...M.recentBalls],
          batsmanLabel: `${batPlayer?.name || batProfile.name} #${batProfile.jerseyNo}*`,
          batBrandShort: batSpec.short,
          batterRuns: M.batterRuns,
          batterBalls: M.batterBalls,
          batterFours: M.batterFours,
          batterSixes: M.batterSixes,
          commentary: M.commentary,
          deliveryLabel: M.deliveryLabel,
          bowlerStatus: M.bowlerStatus,
          timingNeedlePct: M.needlePct,
          wagonShots: [...M.wagonShots],
        });
        return;
      }

      const activeBatter =
        M.batterIndex === 0
          ? { name: p.name.split(' ').slice(-1)[0], no: p.jerseyNo }
          : BATTING_LINEUP[M.batterIndex];

      cb({
        mode: M.mode,
        teamShort: M.mode === 'multiplayer' ? (M.innings === 1 ? 'P1' : 'P2') : j.short,
        opponentName: M.opponent.name,
        opponentShort: M.opponent.short,
        runs: M.runs,
        wickets: M.wickets,
        balls: M.balls,
        maxOvers: M.maxOvers,
        powerplayOvers: M.powerplayOvers,
        target: M.target,
        innings: M.innings,
        p1Score: M.p1Score,
        p1Wickets: M.p1Wickets,
        freeHit: M.freeHit,
        recentBalls: [...M.recentBalls],
        batsmanLabel: `${activeBatter.name} #${activeBatter.no}*`,
        batBrandShort: b.short,
        batterRuns: M.batterRuns,
        batterBalls: M.batterBalls,
        batterFours: M.batterFours,
        batterSixes: M.batterSixes,
        commentary: M.commentary,
        deliveryLabel: M.deliveryLabel,
        bowlerStatus: M.bowlerStatus,
        timingNeedlePct: M.needlePct,
        wagonShots: [...M.wagonShots],
      });
    };

    const resetStumps = () => {
      M.stumpsBroken = false;
      stumpsBatting.forEach((s) => {
        s.position.set(s.userData.homeX as number, 0.355, 10);
        s.rotation.set(0, 0, 0);
      });
      bailsBatting.forEach((b) => {
        b.position.set(b.userData.homeX as number, 0.72, 10);
        b.rotation.set(0, 0, Math.PI / 2);
      });
    };

    const breakStumps = () => {
      if (M.stumpsBroken) return;
      M.stumpsBroken = true;
      soundEngine.play('stumps');
      M.cameraShake = 0.25;
      stumpsBatting.forEach((s, i) => {
        s.position.z += 0.42 + Math.random() * 0.65;
        s.position.x += (i - 1) * 0.26;
        s.position.y = 0.08;
        s.rotation.x = 1.2 + Math.random() * 0.5;
        s.rotation.z = (Math.random() - 0.5) * 1.4;
      });
      bailsBatting.forEach((b, i) => {
        b.position.z += 0.95 + Math.random() * 0.85;
        b.position.x += i === 0 ? -0.52 : 0.52;
        b.position.y = 0.04;
        b.rotation.y = Math.random() * 2;
      });
    };

    const spawnActors = () => {
      if (batterMesh) scene.remove(batterMesh);
      if (nonStrikerMesh) scene.remove(nonStrikerMesh);
      if (bowlerMesh) scene.remove(bowlerMesh);
      if (umpireMesh) scene.remove(umpireMesh);
      if (keeperMesh) scene.remove(keeperMesh);
      fielders.forEach((f) => scene.remove(f));
      fielders = [];

      const { player: rawPlayer, jersey: rawJersey, bat: rawBat } = propsRef.current;
      let p = rawPlayer;
      let j = M.mode === 'test' ? (rawJersey.id === 'test' ? rawJersey : { ...rawJersey, primary: '#f1f5f9', secondary: '#1e3a8a', pants: '#e2e8f0', helmet: '#0f172a' }) : rawJersey;
      let b = rawBat;

      let oppJersey: JerseyKit = {
        id: 'opp',
        name: M.opponent.name,
        short: M.opponent.short,
        primary: M.opponent.color,
        secondary: '#ffffff',
        pants: M.mode === 'test' ? '#f1f5f9' : M.opponent.color,
        helmet: '#0f172a',
      };
      let onlineBowlerProfile: PlayerProfile = {
        ...PLAYERS[1],
        jerseyNo: 56,
        beardStyle: 'stubble',
        hairStyle: 'short',
        tattoo: false,
      };

      if (M.isOnline && M.onlineRoom) {
        const batPlayer = M.onlineRoom.players.find((pl) => pl.slot === M.onlineRoom!.battingSlot);
        const bowlPlayer = M.onlineRoom.players.find((pl) => pl.slot === M.onlineRoom!.bowlingSlot);
        p = PLAYERS.find((x) => x.id === batPlayer?.playerId) || rawPlayer;
        j = JERSEYS.find((x) => x.id === batPlayer?.jerseyId) || rawJersey;
        b = BATS.find((x) => x.id === batPlayer?.batId) || rawBat;

        const bowlProf = PLAYERS.find((x) => x.id === bowlPlayer?.playerId) || PLAYERS[1];
        const bowlJers = JERSEYS.find((x) => x.id === bowlPlayer?.jerseyId) || JERSEYS[4];
        onlineBowlerProfile = bowlProf;
        oppJersey =
          bowlJers.id === j.id
            ? {
                ...bowlJers,
                id: 'opp-contrast',
                primary: bowlJers.id === 'rcb' ? '#facc15' : '#b91c1c',
                secondary: '#ffffff',
                pants: '#111827',
              }
            : bowlJers;
      }

      // Striker Batter (with helmet + pads + bat)
      batterMesh = buildRealisticHumanCricketer(p, j, b, { withHelmet: true, withPads: true, renderer });
      batterMesh.position.set(-0.36, 0, 8.9);
      batterMesh.rotation.y = Math.PI * 0.55;
      scene.add(batterMesh);

      // Non-Striker Partner at bowling end
      const partnerProfile = PLAYERS.find((x) => x.id !== p.id) || PLAYERS[1];
      nonStrikerMesh = buildRealisticHumanCricketer(partnerProfile, j, b, { withHelmet: true, withPads: true, renderer });
      nonStrikerMesh.position.set(-0.85, 0, -8.8);
      nonStrikerMesh.rotation.y = 0;
      scene.add(nonStrikerMesh);

      // Bowler
      bowlerMesh = buildRealisticHumanCricketer(onlineBowlerProfile, oppJersey, null, { withHelmet: false, withPads: false, renderer });
      bowlerMesh.position.set(0.35, 0, -18);
      scene.add(bowlerMesh);

      // 3D Umpire (Classic White Coat + Navy Pants + Hat look)
      const umpireKit: JerseyKit = {
        id: 'ump',
        name: 'Umpire',
        short: 'UMP',
        primary: '#f8fafc',
        secondary: '#0f172a',
        pants: '#0f172a',
        helmet: '#f8fafc',
      };
      umpireMesh = buildRealisticHumanCricketer(
        { ...PLAYERS[4], jerseyNo: 1, locked: false, beardStyle: 'stubble', hairStyle: 'short', tattoo: false },
        umpireKit,
        null,
        { withHelmet: false, withPads: false, renderer },
      );
      umpireMesh.position.set(0, 0, -11.4);
      scene.add(umpireMesh);

      // Wicketkeeper (crouching behind stumps at z = 12.2)
      keeperMesh = buildRealisticHumanCricketer(
        { ...PLAYERS[2], jerseyNo: 9, beardStyle: 'light', hairStyle: 'short', tattoo: false },
        oppJersey,
        null,
        { withHelmet: true, withPads: true, renderer },
      );
      keeperMesh.position.set(0, 0, 12.2);
      keeperMesh.rotation.y = Math.PI;
      scene.add(keeperMesh);

      // 9 Fielders around the ground
      const fielderCoords: [number, number][] = [
        [-13, 14],
        [-22, 4],
        [-18, -12],
        [18, -12],
        [24, 5],
        [16, 19],
        [-45, -18],
        [44, 14],
        [0, -48],
      ];
      fielderCoords.forEach(([fx, fz], idx) => {
        const fm = buildRealisticHumanCricketer(
          { ...PLAYERS[idx % PLAYERS.length], jerseyNo: idx + 11, locked: false, tattoo: false },
          oppJersey,
          null,
          { withHelmet: false, withPads: false, renderer },
        );
        fm.position.set(fx, 0, fz);
        fm.lookAt(0, 0, 8.9);
        fm.userData.homePos = new THREE.Vector3(fx, 0, fz);
        scene.add(fm);
        fielders.push(fm);
      });

      const isNight = M.mode === 'ipl' || M.mode === 'multiplayer';
      const skyCol = isNight ? '#061124' : '#38bdf8';
      scene.background = new THREE.Color(skyCol);
      scene.fog = new THREE.FogExp2(skyCol, 0.0022);
      hemi.intensity = isNight ? 0.72 : 1.05;
      sun.intensity = isNight ? 1.05 : 1.38;
      (ballMesh.material as THREE.MeshStandardMaterial).color.set(M.mode === 'test' ? '#991b1b' : '#f8fafc');
    };

    const finishInnings = (declared: boolean) => {
      M.running = false;
      clearTimers();
      propsRef.current.onInningsEnd({
        mode: M.mode,
        innings: M.innings,
        declared,
        runs: M.runs,
        wickets: M.wickets,
        balls: M.balls,
        maxOvers: M.maxOvers,
        target: M.target,
        p1Score: M.p1Score,
        p1Wickets: M.p1Wickets,
        opponent: M.opponent,
        wagonShots: [...M.wagonShots],
        onlineRoom: M.onlineRoom || undefined,
      });
    };

    const resetPitchActorsForBall = () => {
      resetStumps();
      trailPool.forEach((tm) => {
        tm.visible = false;
      });
      fielders.forEach((f) => {
        f.position.copy(f.userData.homePos as THREE.Vector3);
        f.lookAt(0, 0, 8.9);
      });
      if (batterMesh) {
        batterMesh.position.set(M.batterCreaseX, 0, 8.9);
        batterMesh.rotation.y = Math.PI * 0.55;
        const arms = (batterMesh.userData as HumanRigRefs).armsPivot;
        arms.rotation.set(0, 0, 0);
      }
      if (nonStrikerMesh) {
        nonStrikerMesh.position.set(-0.85, 0, -8.8);
        nonStrikerMesh.rotation.y = 0;
      }
      if (keeperMesh) {
        keeperMesh.position.set(0, 0, 12.2);
      }
      if (umpireMesh) {
        const uRefs = umpireMesh.userData as HumanRigRefs;
        uRefs.armL.rotation.set(-0.08, 0, -0.08);
        uRefs.armR.rotation.set(-0.08, 0, 0.08);
      }
      if (bowlerMesh) {
        bowlerMesh.position.set(0.35, 0, -18);
        const bRefs = bowlerMesh.userData as HumanRigRefs;
        bRefs.legGroupL.rotation.set(0, 0, 0);
        bRefs.legGroupR.rotation.set(0, 0, 0);
        bRefs.armL.rotation.set(0, 0, 0);
        bRefs.armR.rotation.set(0, 0, 0);
      }
      ballMesh.visible = true;
      ballMesh.position.set(0.25, 1.5, -18);
      ballShadow.visible = true;
      ballShadow.position.set(0.25, 0.028, -18);
    };

    const applyOnlineOutcome = (outcome: OnlineOutcomeEvent) => {
      if (M.shotOutcomeResolved) return;
      M.shotOutcomeResolved = true;
      M.pendingOutcome = null;
      bounceMarker.visible = false;

      const room = outcome.room;
      M.onlineRoom = room;
      M.runs = room.runs;
      M.wickets = room.wickets;
      M.balls = room.balls;
      M.freeHit = room.freeHit;
      M.recentBalls = [...room.recentBalls];
      M.target = room.target;
      M.innings = room.innings;
      M.p1Score = room.p1Score;
      M.p1Wickets = room.p1Wickets;

      if (!M.shotChoice && outcome.shot) {
        M.shotChoice = outcome.shot;
        M.shotSwingTime = 0;
      }

      if (outcome.isWicket && outcome.wicketType === 'BOWLED') {
        breakStumps();
      } else if (outcome.isWicket && outcome.wicketType === 'LBW') {
        soundEngine.play('pad_thud');
      }

      if (outcome.hitBall && outcome.launchVel) {
        soundEngine.play(outcome.isSweetSpot ? 'bat_sweet' : 'bat_edge');
        if (outcome.isSweetSpot && outcome.shot === 'loft') {
          M.hitstopTimer = 0.048;
        }
        M.shotAzimDeg = outcome.azimDeg;
        M.ballVel.set(outcome.launchVel.x, outcome.launchVel.y, outcome.launchVel.z);
        M.ballPos.copy(ballMesh.position);
        M.ballBounceCount = 0;
        M.phase = 'HIT';
        M.phaseTime = 0;

        if (outcome.runsAwarded > 0 && !outcome.isWicket) {
          M.wagonShots.push({
            angleDeg: outcome.azimDeg,
            distanceRatio: outcome.isSix ? 1 : outcome.isFour ? 0.94 : 0.56,
            runs: outcome.runsAwarded,
            isSix: outcome.isSix,
            isFour: outcome.isFour,
          });
          M.batterRuns += outcome.runsAwarded;
        }
        M.batterBalls += 1;
        if (outcome.isFour) M.batterFours += 1;
        if (outcome.isSix) M.batterSixes += 1;

        if (outcome.isSix) {
          M.crowdCelebrateTime = 2.4;
          M.cameraShake = 0.22;
          M.umpireSignal = 'six';
          M.umpireSignalTimer = 1.6;
          soundEngine.play('crowd_roar');
        } else if (outcome.isFour) {
          M.crowdCelebrateTime = 1.8;
          M.cameraShake = 0.12;
          soundEngine.play('crowd_roar');
        } else if (outcome.isWicket) {
          M.crowdCelebrateTime = 2.2;
          M.umpireSignal = 'out';
          M.umpireSignalTimer = 1.6;
          soundEngine.play('crowd_roar');
          soundEngine.play('umpire');
        } else if (outcome.runsAwarded > 0) {
          soundEngine.play('crowd_cheer');
        }
      } else {
        M.phase = 'POST';
        if (!outcome.isExtra) M.batterBalls += 1;
        if (outcome.isWicket) {
          M.crowdCelebrateTime = 2.2;
          M.umpireSignal = 'out';
          M.umpireSignalTimer = 1.6;
          soundEngine.play('crowd_roar');
          soundEngine.play('umpire');
        } else if (outcome.isExtra) {
          if (outcome.extraType === 'WD') {
            M.umpireSignal = 'wide';
            M.umpireSignalTimer = 1.4;
          }
          soundEngine.play('umpire');
        }
      }

      if (outcome.isWicket) {
        M.batterRuns = 0;
        M.batterBalls = 0;
        M.batterFours = 0;
        M.batterSixes = 0;
      }

      M.commentary = outcome.commentary;
      M.bowlerStatus = outcome.bannerTitle || (outcome.runsAwarded > 0 ? `${outcome.runsAwarded} Run(s)!` : 'Dot Ball');
      if (outcome.bannerTitle) {
        propsRef.current.onBanner(outcome.bannerTitle, outcome.bannerSub || '');
      }
      emitHud();

      if (room.status === 'innings_break' || room.status === 'finished') {
        const id = window.setTimeout(() => {
          propsRef.current.onInningsEnd({
            mode: 'multiplayer',
            innings: room.innings,
            declared: false,
            runs: room.runs,
            wickets: room.wickets,
            balls: room.balls,
            maxOvers: room.overs,
            target: room.target,
            p1Score: room.p1Score,
            p1Wickets: room.p1Wickets,
            opponent: M.opponent,
            wagonShots: [...M.wagonShots],
            onlineRoom: room,
          });
        }, 1650);
        M.timers.push(id);
      }
    };

    const scheduleNextBall = (delay = 1400) => {
      if (!M.running || M.isOnline) return;
      const id = window.setTimeout(() => startNextDelivery(), delay);
      M.timers.push(id);
    };

    const startNextDelivery = () => {
      if (!M.running) return;
      resetStumps();
      trailPool.forEach((tm) => {
        tm.visible = false;
      });
      fielders.forEach((f) => {
        f.position.copy(f.userData.homePos as THREE.Vector3);
        f.lookAt(0, 0, 8.9);
      });
      if (batterMesh) {
        batterMesh.position.set(M.batterCreaseX, 0, 8.9);
        batterMesh.rotation.y = Math.PI * 0.55;
        const arms = (batterMesh.userData as HumanRigRefs).armsPivot;
        arms.rotation.set(0, 0, 0);
      }
      if (nonStrikerMesh) {
        nonStrikerMesh.position.set(-0.85, 0, -8.8);
        nonStrikerMesh.rotation.y = 0;
      }
      if (umpireMesh) {
        const uRefs = umpireMesh.userData as HumanRigRefs;
        uRefs.armL.rotation.set(-0.08, 0, -0.08);
        uRefs.armR.rotation.set(-0.08, 0, 0.08);
      }

      const bowler = BOWLERS[M.currentBowlerIdx % BOWLERS.length];
      const speedKmh = bowler.speedRange[0] + Math.random() * (bowler.speedRange[1] - bowler.speedRange[0]);

      let lengthType: DeliveryData['lengthType'];
      let bounceZ: number;
      let bounceX: number;
      let swingX: number;
      let spinX: number;
      let label: string;
      const r = Math.random();

      if (bowler.spin) {
        lengthType = r < 0.25 ? 'full' : r < 0.78 ? 'good' : 'bouncer';
        bounceZ = lengthType === 'full' ? 6.4 : lengthType === 'good' ? 4.4 : 2.0;
        bounceX = (Math.random() - 0.5) * 0.45;
        swingX = 0;
        spinX = bowler.type.includes('Leg') ? 0.54 : -0.54;
        label = bowler.type.toUpperCase();
      } else {
        if (r < 0.16) {
          lengthType = 'yorker';
          bounceZ = 8.0;
          label = 'YORKER ' + Math.round(speedKmh);
        } else if (r < 0.36) {
          lengthType = 'bouncer';
          bounceZ = 0.9;
          label = 'BOUNCER ' + Math.round(speedKmh);
        } else if (r < 0.7) {
          lengthType = 'good';
          bounceZ = 4.2;
          label = 'FAST ' + Math.round(speedKmh);
        } else {
          lengthType = 'full';
          bounceZ = 6.5;
          label = 'SWING ' + Math.round(speedKmh);
        }
        bounceX = (Math.random() - 0.5) * 0.54;
        swingX = (Math.random() - 0.5) * 0.45;
        spinX = (Math.random() - 0.5) * 0.18;
      }

      const isWide = Math.random() < 0.055;
      const isNoBall = !isWide && Math.random() < 0.03;
      if (isWide) {
        bounceX = Math.random() < 0.5 ? -0.94 : 0.92;
        label = 'WIDE LINE';
      } else if (isNoBall) {
        label = 'NO BALL!';
      }

      const travelTime = bowler.spin ? 0.92 : 0.70 - (speedKmh - 130) * 0.005;
      M.delivery = {
        bowler,
        speedKmh,
        lengthType,
        bounceZ,
        bounceX,
        swingX,
        spinX,
        isWide,
        isNoBall,
        travelTime,
      };
      M.shotChoice = null;
      M.shotOutcomeResolved = false;
      M.ballBounceCount = 0;
      M.phase = 'RUNUP';
      M.phaseTime = 0;

      // Show glowing pitch bounce target marker
      const markerCol =
        lengthType === 'yorker'
          ? '#ef4444'
          : lengthType === 'bouncer'
            ? '#38bdf8'
            : lengthType === 'full'
              ? '#22c55e'
              : '#fbbf24';
      (bounceMarker.material as THREE.MeshBasicMaterial).color.set(markerCol);
      bounceMarker.position.set(bounceX, 0.032, bounceZ);
      bounceMarker.visible = true;

      if (bowlerMesh) bowlerMesh.position.set(0.35, 0, -18);
      ballMesh.visible = true;
      ballMesh.position.set(0.25, 1.5, -18);
      ballShadow.visible = true;

      M.deliveryLabel = label;
      M.bowlerStatus = `${bowler.name} running in...`;
      M.commentary = `${bowler.name} starts the run-up...`;
      M.needlePct = 0;
      emitHud();
    };

    const completeBall = (runsScored: number, ballTag: string, overrideBanner?: string) => {
      const prevBatterRuns = M.batterRuns;
      M.runs += runsScored;
      M.batterRuns += runsScored;
      M.batterBalls += 1;
      M.balls += 1;
      M.freeHit = !!M.delivery?.isNoBall;

      M.recentBalls.push(ballTag);
      if (M.recentBalls.length > 8) M.recentBalls.shift();

      if (overrideBanner) {
        propsRef.current.onBanner(overrideBanner, `${runsScored} run(s)`);
      } else if (prevBatterRuns < 50 && M.batterRuns >= 50) {
        propsRef.current.onBanner('FIFTY! 👏', 'Brilliant half-century!');
      } else if (prevBatterRuns < 100 && M.batterRuns >= 100) {
        propsRef.current.onBanner('CENTURY! 💯', 'Unbelievable 100!');
      }

      if (M.balls % 6 === 0 && M.balls > 0) {
        M.currentBowlerIdx += 1;
        M.commentary = `End of Over ${M.balls / 6}. Score: ${M.runs}/${M.wickets}`;
      }

      emitHud();
      M.phase = 'POST';

      if (M.target && M.runs >= M.target) {
        const id = window.setTimeout(() => finishInnings(false), 1400);
        M.timers.push(id);
        return;
      }

      if (M.mode !== 'practice' && M.mode !== 'test' && M.balls >= M.maxOvers * 6) {
        const id = window.setTimeout(() => finishInnings(false), 1500);
        M.timers.push(id);
        return;
      }

      scheduleNextBall(1500);
    };

    const triggerWicket = (title: string, sub: string) => {
      M.wickets += 1;
      M.balls += 1;
      M.batterBalls += 1;
      M.freeHit = false;
      M.recentBalls.push('W');
      if (M.recentBalls.length > 8) M.recentBalls.shift();
      M.crowdCelebrateTime = 2.2;
      M.umpireSignal = 'out';
      M.umpireSignalTimer = 1.6;
      soundEngine.play('crowd_roar');
      soundEngine.play('umpire');
      propsRef.current.onBanner(title, sub);
      M.commentary = `WICKET! ${title} ${sub}`;

      if (M.mode === 'practice') {
        M.batterRuns = 0;
        M.batterBalls = 0;
        M.batterFours = 0;
        M.batterSixes = 0;
        emitHud();
        M.phase = 'POST';
        scheduleNextBall(1900);
        return;
      }

      if (M.wickets >= 10) {
        emitHud();
        M.phase = 'POST';
        const id = window.setTimeout(() => finishInnings(false), 1800);
        M.timers.push(id);
        return;
      }

      M.batterIndex = (M.batterIndex + 1) % BATTING_LINEUP.length;
      M.batterRuns = 0;
      M.batterBalls = 0;
      M.batterFours = 0;
      M.batterSixes = 0;
      if (M.balls % 6 === 0) M.currentBowlerIdx += 1;

      emitHud();
      M.phase = 'POST';

      if (M.balls >= M.maxOvers * 6) {
        const id = window.setTimeout(() => finishInnings(false), 1800);
        M.timers.push(id);
      } else {
        scheduleNextBall(2000);
      }
    };

    const awardExtra = (tag: string, title: string, sub: string) => {
      M.runs += 1;
      if (tag === 'NB') M.freeHit = true;
      if (tag === 'WD') {
        M.umpireSignal = 'wide';
        M.umpireSignalTimer = 1.4;
      }
      M.recentBalls.push(tag);
      if (M.recentBalls.length > 8) M.recentBalls.shift();
      soundEngine.play('umpire');
      propsRef.current.onBanner(title, sub);
      M.commentary = sub;
      emitHud();
      M.phase = 'POST';
      scheduleNextBall(1600);
    };

    const resolveHitBallOutcome = (runsAwarded: number, isFour: boolean, isSix: boolean, isCaught: boolean) => {
      const d = M.delivery;
      if (!d) return;
      if (isCaught) {
        if (M.freeHit || d.isNoBall) {
          soundEngine.play('crowd_cheer');
          M.commentary = 'Caught in the deep, but it was a FREE HIT!';
          completeBall(1 + (d.isNoBall ? 1 : 0), d.isNoBall ? 'NB+1' : '1', 'FREE HIT SAVED!');
        } else {
          triggerWicket('CAUGHT!', 'Straight into the safe hands of the fielder!');
        }
        return;
      }

      const distRatio = Math.min(1, Math.hypot(M.ballPos.x, M.ballPos.z) / 65);
      if (runsAwarded > 0) {
        M.wagonShots.push({
          angleDeg: M.shotAzimDeg,
          distanceRatio: isSix ? 1 : isFour ? 0.94 : distRatio,
          runs: runsAwarded,
          isSix,
          isFour,
        });
      }

      let totalRuns = runsAwarded;
      let label = String(runsAwarded);

      if (isSix) {
        M.batterSixes += 1;
        M.crowdCelebrateTime = 2.4;
        M.cameraShake = 0.22;
        M.umpireSignal = 'six';
        M.umpireSignalTimer = 1.6;
        soundEngine.play('crowd_roar');
        propsRef.current.onBanner('SIX!', 'Maximum! Out of the stadium!');
        M.commentary = 'WHAT A SHOT! Launches into the stands for 6!';
        label = '6';
      } else if (isFour) {
        M.batterFours += 1;
        M.crowdCelebrateTime = 1.8;
        M.cameraShake = 0.12;
        soundEngine.play('crowd_roar');
        propsRef.current.onBanner('FOUR!', 'Races across the turf to the ropes!');
        M.commentary = 'Glorious timing! Beats the fielder for FOUR!';
        label = '4';
      } else if (runsAwarded > 0) {
        soundEngine.play('crowd_cheer');
        M.commentary = `Sharp running between the wickets for ${runsAwarded}!`;
      } else {
        M.commentary = 'Fielded cleanly inside the circle. No run.';
      }

      if (d.isNoBall) {
        totalRuns += 1;
        label = `NB+${runsAwarded}`;
      }

      completeBall(totalRuns, label);
    };

    const evaluateShotImpact = () => {
      if (M.shotOutcomeResolved || !M.delivery) return;
      M.shotOutcomeResolved = true;
      bounceMarker.visible = false;

      const d = M.delivery;
      const { player: p, bat: b } = propsRef.current;
      const sweetRadius = 0.11 + (p.stats.timing / 100) * 0.05 + b.timingBonus;
      const diff = Math.abs(M.timingScore - 0.5);
      const shot = M.shotChoice;

      if (!shot) {
        if (d.isWide) {
          awardExtra('WD', 'WIDE BALL!', 'Strayed down the tramlines (+1)');
          return;
        }
        const finalX = ballMesh.position.x;
        const finalY = ballMesh.position.y;
        if (Math.abs(finalX) < 0.145 && finalY < 0.73) {
          if (M.freeHit || d.isNoBall) {
            M.commentary = 'Hit the stumps on a FREE HIT! Not out!';
            completeBall(0, d.isNoBall ? 'NB' : '0', 'FREE HIT SAVED!');
          } else {
            breakStumps();
            triggerWicket('BOWLED!', `${d.bowler.name} cleans up the stumps!`);
          }
          return;
        }
        if (Math.abs(finalX - M.batterCreaseX) < 0.25 && finalY < 0.85 && Math.abs(finalX + d.spinX * 0.2) < 0.15) {
          if (!M.freeHit && !d.isNoBall && Math.random() < 0.58) {
            soundEngine.play('pad_thud');
            triggerWicket('LBW!', 'Plumb in front! Up goes the finger!');
            return;
          }
        }
        if (d.isNoBall) {
          awardExtra('NB', 'NO BALL!', 'Overstepped! Free Hit coming up!');
        } else {
          M.commentary = 'Left alone safely to the keeper.';
          M.bowlerStatus = 'Dot ball!';
          emitHud();
          completeBall(0, '0');
        }
        return;
      }

      if (diff > 0.36 && shot !== 'defense') {
        if (Math.abs(ballMesh.position.x) < 0.15 && ballMesh.position.y < 0.72 && !M.freeHit && !d.isNoBall) {
          breakStumps();
          triggerWicket('BOWLED!', 'Swung across the line and missed!');
          return;
        }
        if (d.isNoBall) awardExtra('NB', 'NO BALL!', 'Missed, but Free Hit next!');
        else if (d.isWide) awardExtra('WD', 'WIDE BALL!', 'Out of reach!');
        else {
          M.commentary = 'Beaten all ends up! Swing and a miss.';
          M.bowlerStatus = 'Missed!';
          emitHud();
          completeBall(0, '0');
        }
        return;
      }

      const isPerfect = diff <= sweetRadius;
      const isGood = diff <= sweetRadius * 1.65;
      const powerFactor = (0.78 + (p.stats.power / 100) * 0.34) * b.powerBonus;
      const isPowerplay = M.balls < M.powerplayOvers * 6;

      let compat = 1.0;
      if (shot === 'pull' && d.lengthType === 'bouncer') compat = 1.15;
      if (shot === 'pull' && d.lengthType === 'yorker') compat = 0.62;
      if (shot === 'loft' && d.lengthType === 'yorker') compat = 0.72;
      if (shot === 'drive' && (d.lengthType === 'full' || d.lengthType === 'good')) compat = 1.12;

      const joy = joystickRef.current;
      const joyMag = Math.hypot(joy.x, joy.y);
      let azimDeg: number;
      if (joyMag > 0.18) {
        azimDeg = (Math.atan2(joy.x, -joy.y) * 180) / Math.PI;
        azimDeg = Math.max(-135, Math.min(135, azimDeg));
      } else if (shot === 'drive') {
        azimDeg = -25 - Math.random() * 35;
      } else if (shot === 'pull') {
        azimDeg = 40 + Math.random() * 45;
      } else {
        azimDeg = (Math.random() - 0.4) * 60;
      }
      M.shotAzimDeg = azimDeg;

      let speed = 15;
      let elevDeg = 12;

      if (shot === 'defense') {
        soundEngine.play('bat_edge');
        speed = isPerfect ? 7.5 : 4.2;
        elevDeg = 3;
        M.bowlerStatus = 'Solid defense!';
      } else if (shot === 'drive') {
        soundEngine.play(isPerfect ? 'bat_sweet' : 'bat_edge');
        speed = (isPerfect ? 34.5 : isGood ? 23.5 : 13) * powerFactor * compat;
        elevDeg = isPerfect ? 4 + Math.random() * 5 : isGood ? 7 : 26;
        M.bowlerStatus = isPerfect ? 'CRACKING DRIVE!' : 'Driven!';
      } else if (shot === 'pull') {
        soundEngine.play(isPerfect ? 'bat_sweet' : 'bat_edge');
        speed = (isPerfect ? 37 : isGood ? 25 : 15) * powerFactor * compat;
        elevDeg = isPerfect ? 24 + Math.random() * 14 : isGood ? 14 : 48;
        M.bowlerStatus = isPerfect ? 'MASSIVE PULL!' : 'Pulled!';
      } else {
        soundEngine.play(isPerfect ? 'bat_sweet' : 'bat_edge');
        speed = (isPerfect ? 39.5 : isGood ? 26 : 16) * powerFactor * compat;
        elevDeg = isPerfect ? 30 + Math.random() * 12 : isGood ? 22 : 55;
        M.bowlerStatus = isPerfect ? 'PURE SWEET SPOT!' : 'In the air!';
        if (isPerfect) {
          M.hitstopTimer = 0.048; // Crisp 48ms impact hitstop!
        }
      }

      if (!isGood && shot !== 'defense' && !M.freeHit && !d.isNoBall && Math.random() < 0.45) {
        elevDeg = 46;
        speed = 15;
      }
      if (isPowerplay && shot !== 'defense') speed *= 1.05;

      const elevRad = (elevDeg * Math.PI) / 180;
      const azimRad = (azimDeg * Math.PI) / 180;
      const horizSpeed = speed * Math.cos(elevRad);

      M.ballVel.set(Math.sin(azimRad) * horizSpeed, speed * Math.sin(elevRad), -Math.cos(azimRad) * horizSpeed);
      M.ballPos.copy(ballMesh.position);
      M.ballBounceCount = 0;
      M.phase = 'HIT';
      M.phaseTime = 0;
      emitHud();
    };

    engineRef.current = {
      startMatch: (mode, overs = Infinity) => {
        clearTimers();
        M.isOnline = false;
        M.onlineRoom = null;
        M.pendingOutcome = null;
        M.running = true;
        M.mode = mode;
        M.maxOvers = overs;
        M.innings = 1;
        M.p1Score = 0;
        M.p1Wickets = 0;
        M.target = null;
        M.wagonShots = [];

        if (mode === 'ipl') {
          M.powerplayOvers = overs === 5 ? 2 : 6;
          M.opponent = OPPONENT_TEAMS.ipl[Math.floor(Math.random() * OPPONENT_TEAMS.ipl.length)];
          const baseRate = overs === 5 ? 9.8 : 8.8;
          M.target = Math.round(overs * baseRate + (Math.random() * 14 - 4));
        } else if (mode === 'worldcup') {
          M.powerplayOvers = overs === 10 ? 3 : 10;
          M.opponent = OPPONENT_TEAMS.worldcup[Math.floor(Math.random() * OPPONENT_TEAMS.worldcup.length)];
          const baseRate = overs === 10 ? 7.6 : 5.8;
          M.target = Math.round(overs * baseRate + (Math.random() * 18 - 6));
        } else if (mode === 'test') {
          M.powerplayOvers = 0;
          M.opponent = OPPONENT_TEAMS.test[Math.floor(Math.random() * OPPONENT_TEAMS.test.length)];
          M.target = null;
        } else if (mode === 'multiplayer') {
          M.powerplayOvers = Math.max(1, Math.floor(overs / 3));
          M.opponent = { short: 'P2', name: 'Player 2 XI', color: '#a855f7' };
        } else {
          M.powerplayOvers = 0;
          M.opponent = { short: 'NET', name: 'Net Bowlers', color: '#0ea5e9' };
        }

        M.runs = 0;
        M.wickets = 0;
        M.balls = 0;
        M.freeHit = false;
        M.recentBalls = [];
        M.batterIndex = 0;
        M.batterRuns = 0;
        M.batterBalls = 0;
        M.batterFours = 0;
        M.batterSixes = 0;
        M.currentBowlerIdx = 0;
        M.phase = 'IDLE';

        spawnActors();
        emitHud();

        if (M.target) {
          propsRef.current.onBanner(`CHASE ${M.target}`, `${M.opponent.short} scored ${M.target - 1} in ${overs} overs!`);
        } else if (mode === 'multiplayer') {
          propsRef.current.onBanner('PLAYER 1 BATTING', `Set a big target in ${overs} overs!`);
        } else if (mode === 'test') {
          propsRef.current.onBanner('TEST MATCH', 'Play with patience • Declare anytime');
        } else {
          propsRef.current.onBanner('PRACTICE NETS', 'Use Joystick to aim & tap shot!');
        }

        scheduleNextBall(1200);
      },
      startNextInnings: () => {
        clearTimers();
        M.p1Score = M.runs;
        M.p1Wickets = M.wickets;
        M.target = M.p1Score + 1;
        M.innings = 2;
        M.runs = 0;
        M.wickets = 0;
        M.balls = 0;
        M.freeHit = false;
        M.recentBalls = [];
        M.batterIndex = 0;
        M.batterRuns = 0;
        M.batterBalls = 0;
        M.batterFours = 0;
        M.batterSixes = 0;
        M.currentBowlerIdx = 0;
        M.wagonShots = [];
        M.phase = 'IDLE';
        M.running = true;
        emitHud();
        propsRef.current.onBanner('PLAYER 2 CHASE', `Target: ${M.target} in ${M.maxOvers} overs`);
        scheduleNextBall(1200);
      },
      playShot: (choice) => {
        if (!M.running || M.shotChoice) return;
        if (M.isOnline && M.onlineRole !== 'batter') return;
        if (M.phase !== 'DELIVERY' && M.phase !== 'RUNUP') return;

        if (M.phase === 'RUNUP' && M.phaseTime < 0.72) {
          M.bowlerStatus = 'Wait for the ball release!';
          emitHud();
          return;
        }

        M.shotChoice = choice;
        M.shotSwingTime = 0;

        if (M.phase === 'DELIVERY' && M.delivery) {
          const optimalProgress = 0.9;
          const progress = Math.min(1.2, M.phaseTime / M.delivery.travelTime);
          M.timingScore = 0.5 + (progress - optimalProgress) * 1.45;
        } else {
          M.timingScore = 0.1;
        }

        if (M.isOnline && M.onlineDeliveryId) {
          propsRef.current.onOnlineShot?.({
            deliveryId: M.onlineDeliveryId,
            shot: choice,
            timingScore: M.timingScore,
            joyX: joystickRef.current.x,
            joyY: joystickRef.current.y,
          });
        }
      },
      declareInnings: () => {
        if (M.mode !== 'test' || !M.running || M.isOnline) return;
        soundEngine.play('click');
        finishInnings(true);
      },
      stopMatch: () => {
        M.running = false;
        M.isOnline = false;
        M.onlineRoom = null;
        M.pendingOutcome = null;
        clearTimers();
      },
      startOnlineMatch: (room, yourSlot) => {
        clearTimers();
        M.isOnline = true;
        M.running = true;
        M.mode = 'multiplayer';
        M.onlineRoom = room;
        M.onlineYourSlot = yourSlot;
        M.onlineRole = room.battingSlot === yourSlot ? 'batter' : 'bowler';
        M.maxOvers = room.overs;
        M.powerplayOvers = Math.max(1, Math.floor(room.overs / 3));
        M.innings = room.innings;
        M.p1Score = room.p1Score;
        M.p1Wickets = room.p1Wickets;
        M.target = room.target;
        M.runs = room.runs;
        M.wickets = room.wickets;
        M.balls = room.balls;
        M.freeHit = room.freeHit;
        M.recentBalls = [...room.recentBalls];
        M.batterIndex = 0;
        M.batterRuns = 0;
        M.batterBalls = 0;
        M.batterFours = 0;
        M.batterSixes = 0;
        M.wagonShots = [];
        M.pendingOutcome = null;
        M.shotChoice = null;
        M.shotOutcomeResolved = false;
        M.bowlerAimX = 0;
        M.bowlerAimZ = 4.4;
        M.phase = 'IDLE';

        const bowlP = room.players.find((pl) => pl.slot === room.bowlingSlot);
        M.opponent = {
          short: `P${room.bowlingSlot}`,
          name: bowlP?.name || 'Friend',
          color: '#a855f7',
        };

        spawnActors();
        resetPitchActorsForBall();
        M.deliveryLabel = 'ONLINE PVP';
        M.bowlerStatus = M.onlineRole === 'bowler' ? 'Aim Pitch & Tap BOWL NOW!' : 'Wait for Friend to Bowl...';
        M.commentary = M.onlineRole === 'bowler' ? 'You are bowling! Set line & length.' : 'You are batting! Watch the bowler!';
        emitHud();

        propsRef.current.onBanner(
          M.onlineRole === 'batter' ? 'YOU ARE BATTING' : 'YOU ARE BOWLING',
          room.target ? `Chase Target: ${room.target}` : `${room.overs} Overs Live Friend Match`,
        );
      },
      syncOnlineRoom: (room, yourSlot) => {
        const prevInnings = M.onlineRoom?.innings;
        const prevBatSlot = M.onlineRoom?.battingSlot;
        M.isOnline = true;
        M.running = room.status === 'playing' || room.status === 'innings_break';
        M.onlineRoom = room;
        M.onlineYourSlot = yourSlot;
        M.onlineRole = room.battingSlot === yourSlot ? 'batter' : 'bowler';
        M.innings = room.innings;
        M.runs = room.runs;
        M.wickets = room.wickets;
        M.balls = room.balls;
        M.freeHit = room.freeHit;
        M.recentBalls = [...room.recentBalls];
        M.target = room.target;
        M.p1Score = room.p1Score;
        M.p1Wickets = room.p1Wickets;

        const inningsSwitched = prevInnings !== room.innings || prevBatSlot !== room.battingSlot;
        if (inningsSwitched) {
          M.wagonShots = [];
          M.batterRuns = 0;
          M.batterBalls = 0;
          M.batterFours = 0;
          M.batterSixes = 0;
          spawnActors();
          propsRef.current.onBanner(
            M.onlineRole === 'batter' ? 'YOUR INNINGS TO BAT' : 'YOUR TURN TO BOWL',
            room.target ? `Target: ${room.target} in ${room.overs} ov` : `Innings ${room.innings}`,
          );
        }

        if (room.status === 'playing' && room.phase === 'AWAITING_BOWL') {
          clearTimers();
          M.phase = 'IDLE';
          M.pendingOutcome = null;
          M.shotChoice = null;
          M.shotOutcomeResolved = false;
          M.bowlerAimX = 0;
          M.bowlerAimZ = 4.4;
          M.needlePct = 0;
          resetPitchActorsForBall();
          M.bowlerStatus = M.onlineRole === 'bowler' ? 'Aim Pitch & Tap BOWL NOW!' : 'Opponent preparing next ball...';
          M.commentary = M.onlineRole === 'bowler' ? 'Pick delivery style & aim with joystick.' : 'Get ready in your crease!';
        }
        emitHud();
      },
      receiveOnlineDelivery: (delivery) => {
        if (!M.isOnline) return;
        clearTimers();
        resetPitchActorsForBall();

        M.onlineDeliveryId = delivery.deliveryId;
        M.pendingOutcome = null;
        M.shotChoice = null;
        M.shotOutcomeResolved = false;
        M.ballBounceCount = 0;
        M.delivery = {
          bowler: { name: delivery.bowlerName, type: delivery.style, speedRange: [130, 150], spin: delivery.style.includes('spin') },
          speedKmh: delivery.speedKmh,
          lengthType: delivery.lengthType,
          bounceZ: delivery.bounceZ,
          bounceX: delivery.bounceX,
          swingX: delivery.swingX,
          spinX: delivery.spinX,
          isWide: delivery.isWide,
          isNoBall: delivery.isNoBall,
          travelTime: delivery.travelTime,
        };
        M.phase = 'RUNUP';
        M.phaseTime = 0;

        const markerCol =
          delivery.lengthType === 'yorker'
            ? '#ef4444'
            : delivery.lengthType === 'bouncer'
              ? '#38bdf8'
              : delivery.lengthType === 'full'
                ? '#22c55e'
                : '#fbbf24';
        (bounceMarker.material as THREE.MeshBasicMaterial).color.set(markerCol);
        bounceMarker.position.set(delivery.bounceX, 0.032, delivery.bounceZ);
        bounceMarker.visible = true;

        M.deliveryLabel = delivery.label;
        M.bowlerStatus = `${delivery.bowlerName} running in...`;
        M.commentary = `${delivery.bowlerName} bowls ${delivery.label}...`;
        M.needlePct = 0;
        emitHud();
      },
      receiveOnlineOutcome: (outcome) => {
        if (!M.isOnline) return;
        if ((M.phase === 'DELIVERY' || M.phase === 'RUNUP') && ballMesh.position.z < 8.75) {
          M.pendingOutcome = outcome;
          if (outcome.shot && !M.shotChoice) {
            M.shotChoice = outcome.shot;
            M.shotSwingTime = 0;
          }
        } else {
          applyOnlineOutcome(outcome);
        }
      },
      getBowlerAim: () => ({ aimX: M.bowlerAimX, aimZ: M.bowlerAimZ }),
    };

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    let frameHandle = 0;
    let disposed = false;

    const tick = () => {
      if (disposed) return;
      const rawDt = clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      const elapsed = clock.elapsedTime;

      if (activeRef.current && M.running) {
        // Hitstop freeze for heavy sweet-spot sixes
        if (M.hitstopTimer > 0) {
          M.hitstopTimer -= dt;
        } else {
          // 1. Crowd Celebration Animation
          if (M.crowdCelebrateTime > 0) {
            M.crowdCelebrateTime = Math.max(0, M.crowdCelebrateTime - dt);
            for (let i = 0; i < crowdCount; i++) {
              const b = crowdBasePos[i];
              const jump = Math.abs(Math.sin(elapsed * 9 + b.phase)) * 0.45;
              _dummy.position.set(b.x, b.y + jump, b.z);
              _dummy.scale.setScalar(b.scale);
              _dummy.updateMatrix();
              crowdInst.setMatrixAt(i, _dummy.matrix);
            }
            crowdInst.instanceMatrix.needsUpdate = true;
          }

          // 2. Umpire Signal Animation
          if (M.umpireSignalTimer > 0 && umpireMesh) {
            M.umpireSignalTimer = Math.max(0, M.umpireSignalTimer - dt);
            const uRefs = umpireMesh.userData as HumanRigRefs;
            if (M.umpireSignal === 'six') {
              uRefs.armL.rotation.z = 2.75;
              uRefs.armR.rotation.z = -2.75;
            } else if (M.umpireSignal === 'wide') {
              uRefs.armL.rotation.z = 1.5;
              uRefs.armR.rotation.z = -1.5;
            } else if (M.umpireSignal === 'out') {
              uRefs.armR.rotation.z = -2.8;
              uRefs.armL.rotation.z = -0.1;
            }
          }

          // 3. Joystick Crease Footwork + 3D Aiming Arrow (or Bowler Pitch Aiming in Online Mode)
          const joy = joystickRef.current;
          if (M.isOnline && M.onlineRole === 'bowler' && M.phase === 'IDLE') {
            aimArrow.visible = false;
            M.bowlerAimX = THREE.MathUtils.clamp(joy.x * 0.92, -0.95, 0.95);
            M.bowlerAimZ = THREE.MathUtils.clamp(4.4 - joy.y * 3.5, 0.8, 8.2);
            const aimCol =
              M.bowlerAimZ >= 7.2
                ? '#ef4444'
                : M.bowlerAimZ <= 2.3
                  ? '#38bdf8'
                  : M.bowlerAimZ >= 5.6
                    ? '#22c55e'
                    : '#fbbf24';
            (bounceMarker.material as THREE.MeshBasicMaterial).color.set(aimCol);
            bounceMarker.position.set(M.bowlerAimX, 0.032, M.bowlerAimZ);
            bounceMarker.visible = true;
          } else if (
            batterMesh &&
            (!M.isOnline || M.onlineRole === 'batter') &&
            (M.phase === 'RUNUP' || M.phase === 'DELIVERY' || M.phase === 'IDLE')
          ) {
            const targetX = -0.36 + joy.x * 0.36;
            M.batterCreaseX = THREE.MathUtils.damp(M.batterCreaseX, targetX, 14, dt);
            batterMesh.position.x = M.batterCreaseX;

            const joyMag = Math.hypot(joy.x, joy.y);
            const aimRad = joyMag > 0.15 ? Math.atan2(joy.x, -joy.y) : 0;
            aimArrow.visible = true;
            aimArrow.position.set(
              M.batterCreaseX + Math.sin(aimRad) * 1.15,
              0.06,
              8.9 - Math.cos(aimRad) * 1.15,
            );
            aimArrow.rotation.y = -aimRad;
          } else {
            aimArrow.visible = false;
          }

          // 4. Batter Swing Animation
          if (batterMesh) {
            const arms = (batterMesh.userData as HumanRigRefs).armsPivot;
            if (M.shotChoice) {
              M.shotSwingTime += dt;
              const swingProg = Math.min(1, M.shotSwingTime / 0.25);
              const curve = Math.sin(swingProg * Math.PI);
              if (M.shotChoice === 'loft') {
                arms.rotation.x = -1.65 * curve;
                arms.rotation.z = 0.4 * curve;
              } else if (M.shotChoice === 'pull') {
                arms.rotation.y = 1.35 * curve;
                arms.rotation.x = -0.72 * curve;
              } else if (M.shotChoice === 'drive') {
                arms.rotation.x = -1.15 * curve;
                arms.rotation.z = -0.36 * curve;
              } else {
                arms.rotation.x = -0.36 * curve;
              }
            } else {
              arms.rotation.x = Math.sin(elapsed * 3.5) * 0.04;
            }
          }

          // 5. Phase State Machine
          if (M.phase === 'IDLE' || M.phase === 'POST') {
            if (M.isOnline && M.onlineRole === 'bowler' && M.phase === 'IDLE') {
              _vec3A.set(0.55, 2.75, -14.8);
              camera.position.lerp(_vec3A, 1 - Math.exp(-8 * dt));
              _vec3B.set(0, 0.85, 8.9);
              camera.lookAt(_vec3B);
            } else {
              if (cameraAngleRef.current === 'pro') {
                _vec3A.set(M.batterCreaseX + 0.45, 1.85, 11.4);
              } else if (cameraAngleRef.current === 'side') {
                _vec3A.set(-7.5, 3.2, 6.0);
              } else {
                _vec3A.set(0.45, 2.38, 14.5);
              }
              camera.position.lerp(_vec3A, 1 - Math.exp(-6 * dt));
              _vec3B.set(0, 0.9, -4);
              camera.lookAt(_vec3B);
            }
          } else if (M.phase === 'RUNUP' && bowlerMesh) {
            M.phaseTime += dt;
            const runDur = 1.05;
            const p = Math.min(1, M.phaseTime / runDur);
            const z = -18 + p * 7.8;
            bowlerMesh.position.set(0.35, Math.abs(Math.sin(p * Math.PI * 6)) * 0.08, z);

            const bRefs = bowlerMesh.userData as HumanRigRefs;
            bRefs.legGroupL.rotation.x = Math.sin(p * Math.PI * 8) * 0.62;
            bRefs.legGroupR.rotation.x = -Math.sin(p * Math.PI * 8) * 0.62;
            bRefs.armR.rotation.x = p > 0.72 ? -(p - 0.72) * 19 : Math.sin(p * Math.PI * 8) * 0.5;
            bRefs.armL.rotation.x = -Math.sin(p * Math.PI * 8) * 0.5;

            if (nonStrikerMesh) {
              nonStrikerMesh.position.z = -8.8 + p * 1.2; // Backing up!
            }

            ballMesh.position.set(0.35, 1.48 + (p > 0.84 ? (p - 0.84) * 4 : 0), z + 0.25);
            ballShadow.position.set(ballMesh.position.x, 0.028, ballMesh.position.z);

            // Camera Positioning by Angle
            if (cameraAngleRef.current === 'pro') {
              _vec3A.set(M.batterCreaseX + 0.45, 1.85, 11.4);
            } else if (cameraAngleRef.current === 'side') {
              _vec3A.set(-7.5, 3.2, 6.0);
            } else {
              _vec3A.set(0.45, 2.38, 14.5);
            }
            camera.position.lerp(_vec3A, 1 - Math.exp(-8 * dt));
            _vec3B.set(0, 0.9, -4);
            camera.lookAt(_vec3B);

            if (p >= 1) {
              M.phase = 'DELIVERY';
              M.phaseTime = 0;
              soundEngine.play('bowl');
              M.bowlerStatus = 'TIME YOUR SHOT!';
              emitHud();
            }
          } else if (M.phase === 'DELIVERY' && M.delivery) {
            M.phaseTime += dt;
            const d = M.delivery;
            const prog = M.phaseTime / d.travelTime;
            M.needlePct = Math.max(0, Math.min(100, (prog / 0.9) * 50));

            const z = -10 + prog * 19.0;
            const bounceProg = (d.bounceZ + 10) / 19.0;

            let x: number;
            let y: number;
            if (prog < bounceProg) {
              const u = prog / bounceProg;
              y = 2.08 * (1 - u * u) + 0.046 + Math.sin(u * Math.PI) * 0.24;
              x = 0.35 + (d.bounceX - 0.35) * u + d.swingX * Math.sin(u * Math.PI);
            } else {
              const u = (prog - bounceProg) / (1 - bounceProg);
              const apex = d.lengthType === 'bouncer' ? 1.55 : d.lengthType === 'yorker' ? 0.28 : 0.92;
              y = 0.046 + Math.sin(u * Math.PI * 0.82) * apex;
              x = d.bounceX + d.spinX * u;
            }

            ballMesh.position.set(x, y, z);
            ballShadow.position.set(x, 0.028, z);

            // Wicketkeeper tracks lateral ball
            if (keeperMesh) {
              keeperMesh.position.x = THREE.MathUtils.damp(keeperMesh.position.x, x * 0.75, 10, dt);
            }

            // Update ball trail
            for (let i = trailPool.length - 1; i > 0; i--) {
              trailPositions[i].copy(trailPositions[i - 1]);
              trailPool[i].position.copy(trailPositions[i]);
              trailPool[i].visible = M.phaseTime > 0.06;
            }
            trailPositions[0].set(x, y, z);
            trailPool[0].position.copy(trailPositions[0]);
            trailPool[0].visible = true;

            if (cameraAngleRef.current === 'pro') {
              _vec3A.set(M.batterCreaseX + 0.45, 1.8, 11.2);
            } else if (cameraAngleRef.current === 'side') {
              _vec3A.set(-7.5, 3.0, 6.2);
            } else {
              _vec3A.set(0.35, 2.15, 14.0);
            }
            camera.position.lerp(_vec3A, 1 - Math.exp(-10 * dt));
            _vec3B.set(x * 0.3, 0.85, 2);
            camera.lookAt(_vec3B);

            // Update timing needle smoothly in DOM via callback at ~30fps or via ref
            const needleEl = document.getElementById('hud-timing-needle');
            if (needleEl) {
              needleEl.style.left = `calc(${M.needlePct}% - 3px)`;
            }

            if (z >= 8.75 && !M.shotOutcomeResolved) {
              if (M.isOnline) {
                if (M.pendingOutcome) {
                  applyOnlineOutcome(M.pendingOutcome);
                }
              } else {
                evaluateShotImpact();
              }
            }
            if (z > 10.6 && M.phase === 'DELIVERY') {
              if (M.isOnline && M.pendingOutcome && !M.shotOutcomeResolved) {
                applyOnlineOutcome(M.pendingOutcome);
              } else {
                M.phase = 'POST';
              }
            }
          } else if (M.phase === 'HIT') {
            M.phaseTime += dt;
            const g = -15.5;
            M.ballVel.y += g * dt;
            M.ballPos.addScaledVector(M.ballVel, dt);

            if (M.ballPos.y <= 0.046) {
              M.ballPos.y = 0.046;
              if (Math.abs(M.ballVel.y) > 1.8) {
                M.ballVel.y = -M.ballVel.y * 0.52;
                M.ballVel.x *= 0.82;
                M.ballVel.z *= 0.82;
              } else {
                M.ballVel.y = 0;
                M.ballVel.x *= Math.pow(0.45, dt);
                M.ballVel.z *= Math.pow(0.45, dt);
              }
              M.ballBounceCount += 1;
            }

            ballMesh.position.copy(M.ballPos);
            ballShadow.position.set(M.ballPos.x, 0.028, M.ballPos.z);

            for (let i = trailPool.length - 1; i > 0; i--) {
              trailPositions[i].copy(trailPositions[i - 1]);
              trailPool[i].position.copy(trailPositions[i]);
              trailPool[i].visible = true;
            }
            trailPositions[0].copy(M.ballPos);
            trailPool[0].position.copy(M.ballPos);

            // Non-striker sprints!
            if (nonStrikerMesh && M.ballPos.length() > 10) {
              nonStrikerMesh.position.z = Math.min(8.2, nonStrikerMesh.position.z + 6.5 * dt);
            }

            // Nearest Fielder chases ball
            let closestFielder: THREE.Group | null = null;
            let minFDist = Infinity;
            _vec3C.set(M.ballPos.x, 0, M.ballPos.z);
            for (let i = 0; i < fielders.length; i++) {
              const f = fielders[i];
              const d = f.position.distanceTo(_vec3C);
              if (d < minFDist) {
                minFDist = d;
                closestFielder = f;
              }
            }
            if (closestFielder && minFDist > 0.6) {
              _vec3A
                .set(M.ballPos.x - closestFielder.position.x, 0, M.ballPos.z - closestFielder.position.z)
                .normalize();
              closestFielder.position.addScaledVector(_vec3A, 7.6 * dt);
              closestFielder.lookAt(M.ballPos.x, 0, M.ballPos.z);
              const fRefs = closestFielder.userData as HumanRigRefs;
              fRefs.legGroupL.rotation.x = Math.sin(elapsed * 16) * 0.55;
              fRefs.legGroupR.rotation.x = -Math.sin(elapsed * 16) * 0.55;
            }

            // Follow-cam
            _vec3A.set(M.ballPos.x * 0.45 + 2.2, Math.max(3.8, M.ballPos.y + 3.5), M.ballPos.z + 12.2);
            camera.position.lerp(_vec3A, 1 - Math.exp(-6 * dt));
            _vec3B.set(M.ballPos.x, Math.max(0.5, M.ballPos.y), M.ballPos.z);
            camera.lookAt(_vec3B);

            const distFromCenter = Math.hypot(M.ballPos.x, M.ballPos.z);
            if (M.isOnline) {
              const horizSpeed = Math.hypot(M.ballVel.x, M.ballVel.z);
              if (distFromCenter >= 68 || horizSpeed < 0.7 || M.phaseTime > 2.6) {
                M.phase = 'POST';
              }
            } else if (distFromCenter >= 65) {
              const isSix = M.ballBounceCount === 0;
              resolveHitBallOutcome(isSix ? 6 : 4, !isSix, isSix, false);
            } else if (M.ballBounceCount === 0 && M.phaseTime > 0.25 && minFDist < 2.2 && M.ballPos.y < 2.3) {
              resolveHitBallOutcome(0, false, false, true);
            } else {
              const horizSpeed = Math.hypot(M.ballVel.x, M.ballVel.z);
              if (
                (M.ballBounceCount > 0 && minFDist < 1.7 && M.phaseTime > 0.45) ||
                horizSpeed < 0.7 ||
                M.phaseTime > 4.2
              ) {
                let runs = 0;
                if (distFromCenter > 42) runs = 3;
                else if (distFromCenter > 26) runs = 2;
                else if (distFromCenter > 11) runs = 1;
                resolveHitBallOutcome(runs, false, false, false);
              }
            }
          }
        }

        // Decaying Camera Shake
        if (M.cameraShake > 0.002) {
          camera.position.x += (Math.random() - 0.5) * M.cameraShake;
          camera.position.y += (Math.random() - 0.5) * M.cameraShake;
          M.cameraShake *= Math.exp(-8 * dt);
        }

        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(renderer, tick, (id) => {
          frameHandle = id;
        });
      } else {
        frameHandle = requestAnimationFrame(tick);
      }
    };

    frameHandle = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      clearTimers();
      cancelAnimationFrame(frameHandle);
      clearTimeout(frameHandle);
      window.removeEventListener('resize', onResize);
      envTex.dispose();
      renderer.dispose();
    };
  }, []);

  return <div ref={mountRef} className="absolute inset-0 w-full h-full z-0" />;
});
