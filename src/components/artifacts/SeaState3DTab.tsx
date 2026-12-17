import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, HelpCircle, Pause, Play } from 'lucide-react';
import { ArtifactBundle, ThemeMode, VesselClass } from '../../data/types';

interface SeaState3DTabProps {
  artifact: ArtifactBundle;
  theme: ThemeMode;
  active: boolean;
}

const _tmpVec = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Multi-part procedural Indian fishing vessel (composite THREE.Group with 9 distinct parts):
 * beveled warm-coral hull, timber deck, gunwale coaming, wheelhouse cabin,
 * tinted bridge windows, cabin roof, mast with radar dome, exhaust stack, and stern net roll.
 */
function buildCompositeFishingVessel(vessel: VesselClass): THREE.Group {
  const group = new THREE.Group();

  // Scale relative to 14m reference motorized boat
  const scaleFactor = vessel.lengthM / 14;
  const L = 4.6 * scaleFactor;
  const B = 1.45 * scaleFactor;
  const H = 0.65 * scaleFactor;

  // 1. Extruded beveled boat hull silhouette (plan-view pointed bow, tapered stern)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, L * 0.54); // sharp bow
  hullShape.quadraticCurveTo(B * 0.56, L * 0.18, B * 0.48, -L * 0.45);
  hullShape.lineTo(-B * 0.48, -L * 0.45);
  hullShape.quadraticCurveTo(-B * 0.56, L * 0.18, 0, L * 0.54);

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: H,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.08 * scaleFactor,
    bevelThickness: 0.08 * scaleFactor,
  });
  hullGeo.rotateX(Math.PI / 2);
  hullGeo.translate(0, H * 0.55, 0);

  const hullMat = new THREE.MeshStandardMaterial({
    color: vessel.hullColorHex,
    roughness: 0.42,
    metalness: 0.08,
  });
  const hullMesh = new THREE.Mesh(hullGeo, hullMat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  group.add(hullMesh);

  // 2. Dark deep-keel lower waterline band
  const keelGeo = new THREE.BoxGeometry(B * 0.68, H * 0.36, L * 0.72);
  const keelMat = new THREE.MeshStandardMaterial({
    color: 0x162a4c,
    roughness: 0.68,
    metalness: 0.1,
  });
  const keelMesh = new THREE.Mesh(keelGeo, keelMat);
  keelMesh.position.set(0, -H * 0.1, -L * 0.02);
  group.add(keelMesh);

  // 3. Teak timber deck planking inset
  const deckGeo = new THREE.BoxGeometry(B * 0.78, 0.07 * scaleFactor, L * 0.68);
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0xc99c6b,
    roughness: 0.78,
    metalness: 0.02,
  });
  const deckMesh = new THREE.Mesh(deckGeo, deckMat);
  deckMesh.position.set(0, H * 0.62, -L * 0.04);
  deckMesh.receiveShadow = true;
  group.add(deckMesh);

  // 4. White/cream gunwale trim rails (port & starboard)
  const railMat = new THREE.MeshStandardMaterial({
    color: vessel.trimColorHex,
    roughness: 0.35,
    metalness: 0.15,
  });
  const railGeo = new THREE.BoxGeometry(0.08 * scaleFactor, 0.16 * scaleFactor, L * 0.66);
  const portRail = new THREE.Mesh(railGeo, railMat);
  portRail.position.set(B * 0.44, H * 0.72, -L * 0.04);
  const stbdRail = portRail.clone();
  stbdRail.position.x = -B * 0.44;
  group.add(portRail, stbdRail);

  // 5. Wheelhouse cabin (only full cabin for 14m/20m; open shelter canopy for 8m country craft)
  const cabinW = B * 0.62;
  const cabinH = vessel.id === 'country_craft_8m' ? H * 0.75 : H * 1.15;
  const cabinL = L * (vessel.id === 'trawler_20m' ? 0.32 : 0.24);
  const cabinMat = new THREE.MeshStandardMaterial({
    color: 0xf4f1ea,
    roughness: 0.36,
    metalness: 0.06,
  });
  const cabinMesh = new THREE.Mesh(new THREE.BoxGeometry(cabinW, cabinH, cabinL), cabinMat);
  cabinMesh.position.set(0, H * 0.62 + cabinH * 0.5, L * 0.06);
  cabinMesh.castShadow = true;
  group.add(cabinMesh);

  // 6. Tinted dark-glass bridge visor band
  const windowMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f2544,
    roughness: 0.1,
    metalness: 0.25,
    clearcoat: 0.9,
  });
  const winMesh = new THREE.Mesh(
    new THREE.BoxGeometry(cabinW * 1.03, cabinH * 0.32, cabinL * 0.72),
    windowMat,
  );
  winMesh.position.set(0, H * 0.62 + cabinH * 0.66, L * 0.08);
  group.add(winMesh);

  // 7. Cabin roof overhang in cerulean accent
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x1982c4,
    roughness: 0.45,
    metalness: 0.12,
  });
  const roofMesh = new THREE.Mesh(
    new THREE.BoxGeometry(cabinW * 1.14, 0.08 * scaleFactor, cabinL * 1.14),
    roofMat,
  );
  roofMesh.position.set(0, H * 0.62 + cabinH + 0.04 * scaleFactor, L * 0.06);
  group.add(roofMesh);

  // 8. Brushed-steel mast & marine radar / ISRO NavIC beacon
  const mastMat = new THREE.MeshStandardMaterial({
    color: 0xdbe5f0,
    roughness: 0.22,
    metalness: 0.85,
  });
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03 * scaleFactor, 0.045 * scaleFactor, H * 1.65, 10),
    mastMat,
  );
  mast.position.set(0, H * 0.62 + cabinH + H * 0.82, L * 0.04);
  group.add(mast);

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.085 * scaleFactor, 12, 12),
    new THREE.MeshStandardMaterial({
      color: 0xf08a6c,
      emissive: 0xe87a5d,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    }),
  );
  beacon.position.set(0, H * 0.62 + cabinH + H * 1.68, L * 0.04);
  group.add(beacon);

  // 9. Stern fishing net drum / catch basket
  const netMat = new THREE.MeshStandardMaterial({
    color: 0x2c6e63,
    roughness: 0.88,
    metalness: 0.02,
  });
  const netRoll = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18 * scaleFactor, 0.18 * scaleFactor, B * 0.56, 12),
    netMat,
  );
  netRoll.rotation.z = Math.PI / 2;
  netRoll.position.set(0, H * 0.82, -L * 0.28);
  group.add(netRoll);

  return group;
}

/** Evaluates multi-directional ocean surface elevation at (x, z, t) */
function waveElevation(
  x: number,
  z: number,
  t: number,
  waveHeightM: number,
  wavePeriodS: number,
  windSpeedKmh: number,
): number {
  const amp = Math.max(0.12, waveHeightM * 0.42);
  const freq = (2 * Math.PI) / Math.max(4.5, wavePeriodS * 0.9);
  const chop = Math.min(0.32, (windSpeedKmh / 65) * 0.25);

  const primary = Math.sin(x * 0.34 + z * 0.22 + t * freq) * amp;
  const swell = Math.cos(x * 0.18 - z * 0.29 + t * freq * 0.72) * (amp * 0.52);
  const windRipple = Math.sin(x * 0.95 - z * 0.78 + t * freq * 1.85) * chop;
  return primary + swell + windRipple;
}

export const SeaState3DTab: React.FC<SeaState3DTabProps> = ({ artifact, theme, active }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hourIndex, setHourIndex] = useState(0);
  const [playing24h, setPlaying24h] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  const stateRef = useRef({
    waveHeightM: artifact.marine.current.waveHeightM,
    wavePeriodS: artifact.marine.current.wavePeriodS,
    windSpeedKmh: artifact.marine.current.windSpeedKmh,
    theme,
    active,
    vessel: artifact.vessel,
  });

  const selectedPt =
    artifact.marine.hourly24h[Math.min(hourIndex, artifact.marine.hourly24h.length - 1)] ??
    artifact.marine.current;

  stateRef.current.waveHeightM = selectedPt.waveHeightM;
  stateRef.current.wavePeriodS = selectedPt.wavePeriodS;
  stateRef.current.windSpeedKmh = selectedPt.windSpeedKmh;
  stateRef.current.theme = theme;
  stateRef.current.active = active;
  stateRef.current.vessel = artifact.vessel;

  const sceneHandlesRef = useRef<{
    scene: THREE.Scene;
    waterMat: THREE.MeshPhysicalMaterial;
    keyLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    vesselRoot: THREE.Group;
    currentVesselId: string;
  } | null>(null);

  // Auto-advance 24h scrubber when playing
  useEffect(() => {
    if (!playing24h) return;
    const id = window.setInterval(() => {
      setHourIndex((prev) => (prev + 1) % Math.max(1, artifact.marine.hourly24h.length));
    }, 850);
    return () => window.clearInterval(id);
  }, [playing24h, artifact.marine.hourly24h.length]);

  // Reset hour scrubber when artifact changes
  useEffect(() => {
    setHourIndex(0);
  }, [artifact.id]);

  // Mount ONE persistent Three.js WebGL renderer
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      44,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      180,
    );
    camera.position.set(7.8, 4.4, 8.8);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 500, container.clientHeight || 400);
    container.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 4.5;
    controls.maxDistance = 24;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.target.set(0, 0.5, 0);

    // Warm/Cool 3-point maritime lighting
    const hemiLight = new THREE.HemisphereLight(0xcbe8f8, 0x102a48, 1.05);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.2);
    keyLight.position.set(14, 18, 10);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -10;
    keyLight.shadow.camera.right = 10;
    keyLight.shadow.camera.top = 10;
    keyLight.shadow.camera.bottom = -10;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.75);
    rimLight.position.set(-12, 6, -10);
    scene.add(rimLight);

    // Animated Ocean Surface Mesh
    const oceanGeo = new THREE.PlaneGeometry(56, 56, 52, 52);
    oceanGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x1674ad,
      roughness: 0.22,
      metalness: 0.08,
      clearcoat: 0.85,
      clearcoatRoughness: 0.16,
      flatShading: false,
    });
    const oceanMesh = new THREE.Mesh(oceanGeo, waterMat);
    oceanMesh.receiveShadow = true;
    scene.add(oceanMesh);

    // Reference wave-height scale buoy beside the boat
    const buoyGroup = new THREE.Group();
    const buoyFloat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.35, 16),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35 }),
    );
    const buoyPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, 2.1, 10),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.5 }),
    );
    buoyPole.position.y = 1.05;
    buoyGroup.add(buoyFloat, buoyPole);
    buoyGroup.position.set(-4.2, 0, -1.8);
    scene.add(buoyGroup);

    // Vessel Root Container
    const vesselRoot = new THREE.Group();
    vesselRoot.add(buildCompositeFishingVessel(stateRef.current.vessel));
    scene.add(vesselRoot);

    sceneHandlesRef.current = {
      scene,
      waterMat,
      keyLight,
      hemiLight,
      vesselRoot,
      currentVesselId: stateRef.current.vessel.id,
    };

    const applyTheme = (mode: ThemeMode) => {
      const dark = mode === 'dark';
      const skyHex = dark ? 0x071224 : 0xdceef7;
      scene.background = new THREE.Color(skyHex);
      scene.fog = new THREE.FogExp2(skyHex, dark ? 0.028 : 0.022);
      waterMat.color.setHex(dark ? 0x0b3c61 : 0x177ab5);
      keyLight.color.setHex(dark ? 0x93c5fd : 0xfff1dc);
      keyLight.intensity = dark ? 1.55 : 2.25;
      hemiLight.color.setHex(dark ? 0x1e3a5f : 0xd8effa);
      hemiLight.groundColor.setHex(dark ? 0x040b16 : 0x12385c);
    };
    applyTheme(stateRef.current.theme);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const posAttr = oceanGeo.attributes.position as THREE.BufferAttribute;
    const baseXZ = new Float32Array(posAttr.count * 2);
    for (let i = 0; i < posAttr.count; i++) {
      baseXZ[i * 2] = posAttr.getX(i);
      baseXZ[i * 2 + 1] = posAttr.getZ(i);
    }

    const clock = new THREE.Clock();
    let elapsed = 0;
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(0.08, clock.getDelta());

      if (!stateRef.current.active) {
        frameId = window.setTimeout(tick, 180);
        return;
      }

      elapsed += dt;
      const { waveHeightM, wavePeriodS, windSpeedKmh } = stateRef.current;

      // Update ocean surface vertices
      for (let i = 0; i < posAttr.count; i++) {
        const x = baseXZ[i * 2];
        const z = baseXZ[i * 2 + 1];
        const y = waveElevation(x, z, elapsed, waveHeightM, wavePeriodS, windSpeedKmh);
        posAttr.setY(i, y);
      }
      posAttr.needsUpdate = true;
      oceanGeo.computeVertexNormals();

      // Buoyant heave, pitch, and roll physics for the fishing vessel
      const hCenter = waveElevation(0, 0, elapsed, waveHeightM, wavePeriodS, windSpeedKmh);
      const hBow = waveElevation(0, 1.8, elapsed, waveHeightM, wavePeriodS, windSpeedKmh);
      const hStern = waveElevation(0, -1.8, elapsed, waveHeightM, wavePeriodS, windSpeedKmh);
      const hPort = waveElevation(0.9, 0, elapsed, waveHeightM, wavePeriodS, windSpeedKmh);
      const hStbd = waveElevation(-0.9, 0, elapsed, waveHeightM, wavePeriodS, windSpeedKmh);

      const targetPitch = Math.atan2(hStern - hBow, 3.6) * 0.88;
      const targetRoll = Math.atan2(hStbd - hPort, 1.8) * 0.92;

      vesselRoot.position.y = THREE.MathUtils.damp(vesselRoot.position.y, hCenter + 0.06, 6, dt);
      vesselRoot.rotation.x = THREE.MathUtils.damp(vesselRoot.rotation.x, targetPitch, 5.5, dt);
      vesselRoot.rotation.z = THREE.MathUtils.damp(vesselRoot.rotation.z, targetRoll, 5.5, dt);

      // Update reference buoy
      const buoyY = waveElevation(-4.2, -1.8, elapsed, waveHeightM, wavePeriodS, windSpeedKmh);
      buoyGroup.position.y = THREE.MathUtils.damp(buoyGroup.position.y, buoyY, 6, dt);
      _tmpVec.set(0, 0, 0);

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      ro.disconnect();
      controls.dispose();
      oceanGeo.dispose();
      waterMat.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneHandlesRef.current = null;
    };
  }, []);

  // Sync theme lighting & sky/fog without remounting WebGL
  useEffect(() => {
    const h = sceneHandlesRef.current;
    if (!h) return;
    const dark = theme === 'dark';
    const skyHex = dark ? 0x071224 : 0xdceef7;
    h.scene.background = new THREE.Color(skyHex);
    h.scene.fog = new THREE.FogExp2(skyHex, dark ? 0.028 : 0.022);
    h.waterMat.color.setHex(dark ? 0x0b3c61 : 0x177ab5);
    h.keyLight.color.setHex(dark ? 0x93c5fd : 0xfff1dc);
    h.keyLight.intensity = dark ? 1.55 : 2.25;
    h.hemiLight.color.setHex(dark ? 0x1e3a5f : 0xd8effa);
    h.hemiLight.groundColor.setHex(dark ? 0x040b16 : 0x12385c);
  }, [theme]);

  // Swap vessel mesh cleanly when user changes Vessel Class
  useEffect(() => {
    const h = sceneHandlesRef.current;
    if (!h || h.currentVesselId === artifact.vessel.id) return;
    while (h.vesselRoot.children.length > 0) {
      h.vesselRoot.remove(h.vesselRoot.children[0]);
    }
    h.vesselRoot.add(buildCompositeFishingVessel(artifact.vessel));
    h.currentVesselId = artifact.vessel.id;
  }, [artifact.vessel]);

  const exceedsLimit = selectedPt.waveHeightM > artifact.vessel.maxSafeWaveM;

  return (
    <div className="relative w-full h-full overflow-hidden">
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Minimal Top-Left Spec Readout */}
      <div className="orca-webgl-hud absolute top-3 left-3 w-[276px] rounded-xl px-3.5 py-2.5 text-[11px] text-[var(--orca-ink)]">
        <div className="flex items-center justify-between gap-2 font-semibold">
          <span className="truncate">
            {artifact.vessel.name} · {artifact.harbor.name}
          </span>
          <button
            type="button"
            onClick={() => setShowHelp((s) => !s)}
            aria-label="Explain 3D wave simulation"
            className="p-0.5 rounded text-[var(--orca-muted)] hover:text-[var(--orca-cerulean)] transition cursor-pointer shrink-0"
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="mt-2 pt-2 border-t border-[var(--orca-glass-border)] grid grid-cols-3 gap-2">
          <div>
            <div className="text-[10px] font-medium text-[var(--orca-muted)]">Waves</div>
            <div className="mt-0.5 flex items-baseline">
              <span
                className={`font-telemetry text-sm font-semibold leading-none ${
                  exceedsLimit ? 'text-rose-500' : 'text-[var(--orca-ink)]'
                }`}
              >
                {selectedPt.waveHeightM.toFixed(2)}
              </span>
              <span className="text-[10.5px] font-mono-data font-medium text-[var(--orca-muted)] ml-0.5">m</span>
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium text-[var(--orca-muted)]">Spacing</div>
            <div className="mt-0.5 flex items-baseline">
              <span className="font-telemetry text-sm font-semibold leading-none text-[var(--orca-ink)]">
                {selectedPt.wavePeriodS.toFixed(1)}
              </span>
              <span className="text-[10.5px] font-mono-data font-medium text-[var(--orca-muted)] ml-0.5">s</span>
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium text-[var(--orca-muted)]">Wind</div>
            <div className="mt-0.5 flex items-baseline">
              <span className="font-telemetry text-sm font-semibold leading-none text-[var(--orca-ink)]">
                {selectedPt.windSpeedKmh.toFixed(0)}
              </span>
              <span className="text-[10.5px] font-mono-data font-medium text-[var(--orca-muted)] ml-0.5">km/h</span>
            </div>
          </div>
        </div>

        {showHelp && (
          <div className="mt-2 pt-1.5 border-t border-[var(--orca-glass-border)] text-[10.5px] leading-snug text-[var(--orca-body)]">
            Shows how your {artifact.vessel.lengthM} m boat pitches and rolls in forecast waves. Safe limit for this hull is {artifact.vessel.maxSafeWaveM} m.
          </div>
        )}
      </div>

      {/* Collapsible Unified Bottom Control Dock */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-[92%] max-w-[520px] flex flex-col items-center z-10">
        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          className="orca-webgl-hud rounded-t-xl border-b-0 px-3 py-1 text-[10.5px] font-medium text-[var(--orca-muted)] hover:text-[var(--orca-ink)] flex items-center gap-1 cursor-pointer"
        >
          {dockCollapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          <span>{dockCollapsed ? 'Show 24h Scrubber' : 'Hide Controls'}</span>
        </button>

        {!dockCollapsed && (
          <div className="orca-webgl-hud w-full rounded-2xl px-3.5 py-2.5 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPlaying24h((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--orca-cerulean)] text-white hover:brightness-110 transition cursor-pointer shrink-0 whitespace-nowrap"
            >
              {playing24h ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>24h</span>
            </button>

            <div className="flex-1 flex flex-col gap-1 min-w-0">
              <div className="flex items-center justify-between text-[11px] font-mono-data">
                <span className="text-[var(--orca-ink)] font-medium">
                  {selectedPt.hourLabel} IST (+{hourIndex} hr)
                </span>
                <span className={exceedsLimit ? 'text-rose-500 font-semibold' : 'text-[var(--orca-emerald)] font-medium'}>
                  {exceedsLimit
                    ? `Exceeds ${artifact.vessel.maxSafeWaveM} m limit`
                    : `Within ${artifact.vessel.maxSafeWaveM} m limit`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(0, artifact.marine.hourly24h.length - 1)}
                value={hourIndex}
                onChange={(e) => {
                  setPlaying24h(false);
                  setHourIndex(Number(e.target.value));
                }}
                aria-label="Scrub 24-hour sea-state forecast"
                className="w-full accent-[var(--orca-cerulean)] cursor-pointer"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
