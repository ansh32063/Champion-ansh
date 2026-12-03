import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { BatSpec, JerseyKit, PlayerProfile } from './types';
import { buildRealisticHumanCricketer } from './humanBuilder';
import {
  afterDraw,
  createStudioRenderer,
  detectSoftwareWebGL,
  setupStudioEnvironment,
} from './threeHelpers';

interface LobbyStageProps {
  player: PlayerProfile;
  jersey: JerseyKit;
  bat: BatSpec;
  screenMode: 'start' | 'menu';
  active: boolean;
}

export function LobbyStage({ player, jersey, bat, screenMode, active }: LobbyStageProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const screenModeRef = useRef<'start' | 'menu'>(screenMode);
  const activeRef = useRef<boolean>(active);

  screenModeRef.current = screenMode;
  activeRef.current = active;

  const sceneRefs = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    camera: THREE.PerspectiveCamera;
    pedestalGroup: THREE.Group;
    characterMesh: THREE.Group | null;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = createStudioRenderer(isSoftwareGl, { alpha: true });
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const envTex = setupStudioEnvironment(renderer, scene);

    const camera = new THREE.PerspectiveCamera(
      36,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.1,
      40,
    );
    camera.position.set(0, 1.38, 3.85);
    camera.lookAt(0, 1.05, 0);

    // 3-Point Warm/Cool Studio Rig
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x102a1a, 0.9);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.45);
    keyLight.position.set(2.8, 4.8, 4.5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimBlue = new THREE.PointLight(0x38bdf8, 1.8, 12);
    rimBlue.position.set(-2.6, 2.6, -2.4);
    scene.add(rimBlue);

    const rimGold = new THREE.PointLight(0xf59e0b, 1.3, 10);
    rimGold.position.set(2.4, 1.8, -2.0);
    scene.add(rimGold);

    // Pedestal Group (moves smoothly between center on Start and left on Menu)
    const pedestalGroup = new THREE.Group();
    scene.add(pedestalGroup);

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.92, 1.08, 0.16, 48),
      new THREE.MeshStandardMaterial({ color: '#0b1324', metalness: 0.7, roughness: 0.25 }),
    );
    pedestal.position.y = -0.08;
    pedestal.receiveShadow = true;
    pedestalGroup.add(pedestal);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.93, 0.022, 12, 64),
      new THREE.MeshBasicMaterial({ color: '#38bdf8' }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.005;
    pedestalGroup.add(ring);

    // Soft radial contact shadow plane
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const sg = shadowCanvas.getContext('2d')!;
    const sGrad = sg.createRadialGradient(64, 64, 6, 64, 64, 60);
    sGrad.addColorStop(0, 'rgba(0,0,0,0.55)');
    sGrad.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = sGrad;
    sg.fillRect(0, 0, 128, 128);
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 1.1),
      new THREE.MeshBasicMaterial({
        map: new THREE.CanvasTexture(shadowCanvas),
        transparent: true,
        depthWrite: false,
      }),
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.012;
    pedestalGroup.add(contactShadow);

    sceneRefs.current = {
      scene,
      renderer,
      camera,
      pedestalGroup,
      characterMesh: null,
    };

    // Drag to rotate 360°
    let rotY = 0.22;
    let dragging = false;
    let prevX = 0;

    const canvasEl = renderer.domElement;
    canvasEl.style.width = '100%';
    canvasEl.style.height = '100%';
    canvasEl.style.display = 'block';

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      prevX = e.clientX;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      rotY += (e.clientX - prevX) * 0.012;
      prevX = e.clientX;
    };
    const onPointerUp = () => {
      dragging = false;
    };

    canvasEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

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
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;

      if (activeRef.current) {
        const targetX = screenModeRef.current === 'menu' ? -0.92 : 0;
        pedestalGroup.position.x = THREE.MathUtils.damp(pedestalGroup.position.x, targetX, 6, dt);

        const charMesh = sceneRefs.current?.characterMesh;
        if (charMesh) {
          if (!dragging) rotY += dt * 0.42;
          charMesh.rotation.y = rotY;
          // Subtle realistic breathing
          const arms = charMesh.userData.armsPivot as THREE.Group | undefined;
          if (arms) {
            arms.rotation.x = 0.22 + Math.sin(elapsed * 2.1) * 0.025;
          }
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
      cancelAnimationFrame(frameHandle);
      clearTimeout(frameHandle);
      canvasEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', onResize);
      envTex.dispose();
      renderer.dispose();
    };
  }, []);

  // Rebuild hero character whenever player, jersey, or bat changes
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;
    if (refs.characterMesh) {
      refs.pedestalGroup.remove(refs.characterMesh);
    }
    const mesh = buildRealisticHumanCricketer(player, jersey, bat, {
      withHelmet: false,
      withPads: true,
      renderer: refs.renderer,
    });
    if (mesh.userData.armsPivot) {
      (mesh.userData.armsPivot as THREE.Group).rotation.x = 0.22;
    }
    refs.pedestalGroup.add(mesh);
    refs.characterMesh = mesh;
  }, [player, jersey, bat]);

  return <div ref={mountRef} className="absolute inset-0 w-full h-full z-0 cursor-grab active:cursor-grabbing" />;
}
