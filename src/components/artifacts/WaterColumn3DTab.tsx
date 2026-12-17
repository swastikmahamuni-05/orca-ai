import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, HelpCircle } from 'lucide-react';
import { ArtifactBundle, ThemeMode } from '../../data/types';

interface WaterColumn3DTabProps {
  artifact: ArtifactBundle;
  theme: ThemeMode;
  active: boolean;
}

const _dummy = new THREE.Object3D();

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

export const WaterColumn3DTab: React.FC<WaterColumn3DTabProps> = ({
  artifact,
  theme,
  active,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  const primaryPfz = artifact.eo.pfzZones[0];
  const safeSstC = primaryPfz?.sstC ?? artifact.marine.current.sstC ?? artifact.harbor.baselineSstC;
  const safeChl = primaryPfz?.chlorophyllMgM3 ?? 0.35;

  const stateRef = useRef({
    sstC: safeSstC,
    chl: safeChl,
    sstAnomalyC: artifact.eo.causalSummary.meanSstAnomalyC ?? 0,
    shelfDepthM: artifact.harbor.shelfDepthM,
    theme,
    active,
  });

  stateRef.current.sstC = safeSstC;
  stateRef.current.chl = safeChl;
  stateRef.current.sstAnomalyC = artifact.eo.causalSummary.meanSstAnomalyC ?? 0;
  stateRef.current.shelfDepthM = artifact.harbor.shelfDepthM;
  stateRef.current.theme = theme;
  stateRef.current.active = active;

  const handlesRef = useRef<{
    scene: THREE.Scene;
    sstLayerMat: THREE.MeshPhysicalMaterial;
    chlLayerMat: THREE.MeshPhysicalMaterial;
    keyLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(
      42,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      150,
    );
    camera.position.set(10.5, 5.2, 11.2);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth || 500, container.clientHeight || 400);
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 6;
    controls.maxDistance = 24;
    controls.target.set(0, -0.4, 0);

    const hemiLight = new THREE.HemisphereLight(0xdff2fc, 0x0c213d, 1.1);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, 2.0);
    keyLight.position.set(12, 16, 10);
    scene.add(keyLight);

    const colW = 8.4;
    const colD = 5.4;

    // 1. Sloped Continental Shelf Bathymetry Mesh
    const bathyGeo = new THREE.PlaneGeometry(colW, colD, 28, 18);
    bathyGeo.rotateX(-Math.PI / 2);
    const bPos = bathyGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bPos.count; i++) {
      const x = bPos.getX(i); // -4.2 (coast) to +4.2 (offshore shelf break)
      const z = bPos.getZ(i);
      const t = (x + colW / 2) / colW; // 0 coast -> 1 deep slope
      const shelfDrop = -0.9 - Math.pow(t, 1.85) * 3.6 + Math.sin(x * 1.4 + z * 1.1) * 0.14;
      bPos.setY(i, shelfDrop);
    }
    bathyGeo.computeVertexNormals();
    const bathyMat = new THREE.MeshStandardMaterial({
      color: 0x3b4d63,
      roughness: 0.88,
      metalness: 0.05,
    });
    const bathyMesh = new THREE.Mesh(bathyGeo, bathyMat);
    scene.add(bathyMesh);

    // Subtle wireframe bathymetry contours slightly elevated (+0.02)
    const bathyWire = new THREE.Mesh(
      bathyGeo,
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        wireframe: true,
        transparent: true,
        opacity: 0.14,
      }),
    );
    bathyWire.position.y = 0.02;
    scene.add(bathyWire);

    // 2. Surface SST Thermal Layer (wavy top slab)
    const sstGeo = new THREE.BoxGeometry(colW, 0.55, colD, 20, 1, 12);
    const sstLayerMat = new THREE.MeshPhysicalMaterial({
      color: 0xe87a5d,
      roughness: 0.22,
      metalness: 0.05,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const sstSlab = new THREE.Mesh(sstGeo, sstLayerMat);
    sstSlab.position.y = 1.65;
    sstSlab.renderOrder = 3;
    scene.add(sstSlab);

    // 3. Chlorophyll-a Euphotic Bloom Band
    const chlGeo = new THREE.BoxGeometry(colW * 0.96, 0.72, colD * 0.96);
    const chlLayerMat = new THREE.MeshPhysicalMaterial({
      color: 0x10b981,
      roughness: 0.35,
      metalness: 0.04,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const chlSlab = new THREE.Mesh(chlGeo, chlLayerMat);
    chlSlab.position.y = 0.65;
    chlSlab.renderOrder = 2;
    scene.add(chlSlab);

    // 4. Translucent Deep Water Column Glass Bounding Frame
    const frameGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(colW, 6.2, colD));
    const frameLines = new THREE.LineSegments(
      frameGeo,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.32 }),
    );
    frameLines.position.y = -1.1;
    scene.add(frameLines);

    // 5. Animated Pelagic Fish School (42 instanced warm-coral fish inspired by ref art)
    const fishCount = 42;
    const fishShape = new THREE.Shape();
    fishShape.moveTo(0.24, 0);
    fishShape.quadraticCurveTo(0.06, 0.1, -0.14, 0.02);
    fishShape.lineTo(-0.26, 0.09);
    fishShape.lineTo(-0.21, 0);
    fishShape.lineTo(-0.26, -0.09);
    fishShape.lineTo(-0.14, -0.02);
    fishShape.quadraticCurveTo(0.06, -0.1, 0.24, 0);

    const fishGeo = new THREE.ExtrudeGeometry(fishShape, {
      depth: 0.04,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.015,
      bevelThickness: 0.015,
    });
    fishGeo.center();

    const fishMat = new THREE.MeshStandardMaterial({
      color: 0xf08a6c,
      roughness: 0.32,
      metalness: 0.18,
    });
    const fishMesh = new THREE.InstancedMesh(fishGeo, fishMat, fishCount);
    fishMesh.frustumCulled = false;

    const fishMeta = Array.from({ length: fishCount }, (_, i) => ({
      phase: (i / fishCount) * Math.PI * 2,
      radiusX: 1.5 + (i % 7) * 0.32,
      radiusZ: 0.9 + (i % 5) * 0.28,
      depthY: 0.2 + ((i % 6) - 2.5) * 0.26,
      speed: 0.45 + (i % 4) * 0.09,
      scale: 0.8 + (i % 4) * 0.14,
    }));

    const coralPalette = [
      new THREE.Color(0xe87a5d),
      new THREE.Color(0xf49d7d),
      new THREE.Color(0xf7b267),
    ];
    for (let i = 0; i < fishCount; i++) {
      fishMesh.setColorAt(i, coralPalette[i % coralPalette.length]);
    }
    if (fishMesh.instanceColor) fishMesh.instanceColor.needsUpdate = true;
    scene.add(fishMesh);

    handlesRef.current = {
      scene,
      sstLayerMat,
      chlLayerMat,
      keyLight,
      hemiLight,
    };

    const syncVisuals = () => {
      const dark = stateRef.current.theme === 'dark';
      const bgHex = dark ? 0x07101e : 0xf2f7fa;
      scene.background = new THREE.Color(bgHex);
      scene.fog = new THREE.FogExp2(bgHex, 0.022);
      keyLight.intensity = dark ? 1.7 : 2.1;
      hemiLight.color.setHex(dark ? 0x38bdf8 : 0xdff2fc);

      // Tint SST layer warmer when thermal anomaly is elevated
      const warmRatio = Math.min(1, Math.max(0, (stateRef.current.sstC - 27) / 3.2));
      sstLayerMat.color.setHex(warmRatio > 0.5 ? 0xe87a5d : 0x38bdf8);
      chlLayerMat.opacity = Math.min(0.52, Math.max(0.18, stateRef.current.chl * 0.24));
    };
    syncVisuals();

    if (!isSoftwareGl) renderer.compile(scene, camera);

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
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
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

      // Animate schooling pelagic fish along the Chlorophyll-a thermal front
      for (let i = 0; i < fishCount; i++) {
        const m = fishMeta[i];
        const angle = elapsed * m.speed + m.phase;
        const x = Math.cos(angle) * m.radiusX + 0.55;
        const z = Math.sin(angle) * m.radiusZ;
        const y = m.depthY + Math.sin(elapsed * 2.1 + m.phase) * 0.08;

        const dx = -Math.sin(angle) * m.radiusX;
        const dz = Math.cos(angle) * m.radiusZ;
        const yaw = Math.atan2(-dz, dx);

        _dummy.position.set(x, y, z);
        _dummy.rotation.set(0, yaw + Math.sin(elapsed * 7 + m.phase) * 0.08, 0);
        _dummy.scale.setScalar(m.scale);
        _dummy.updateMatrix();
        fishMesh.setMatrixAt(i, _dummy.matrix);
      }
      fishMesh.instanceMatrix.needsUpdate = true;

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
      bathyGeo.dispose();
      bathyMat.dispose();
      sstGeo.dispose();
      sstLayerMat.dispose();
      chlGeo.dispose();
      chlLayerMat.dispose();
      frameGeo.dispose();
      fishGeo.dispose();
      fishMat.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      handlesRef.current = null;
    };
  }, []);

  // Synchronize theme & EO parameters without remounting WebGL
  useEffect(() => {
    const h = handlesRef.current;
    if (!h) return;
    const dark = theme === 'dark';
    const bgHex = dark ? 0x07101e : 0xf2f7fa;
    h.scene.background = new THREE.Color(bgHex);
    h.scene.fog = new THREE.FogExp2(bgHex, 0.022);
    h.keyLight.intensity = dark ? 1.7 : 2.1;
    h.hemiLight.color.setHex(dark ? 0x38bdf8 : 0xdff2fc);

    const warmRatio = Math.min(1, Math.max(0, (safeSstC - 27) / 3.2));
    h.sstLayerMat.color.setHex(warmRatio > 0.5 ? 0xe87a5d : 0x38bdf8);
    h.chlLayerMat.opacity =
      primaryPfz?.chlorophyllMgM3 !== null && primaryPfz?.chlorophyllMgM3 !== undefined
        ? Math.min(0.52, Math.max(0.18, safeChl * 0.24))
        : 0.14;
  }, [theme, safeSstC, safeChl, primaryPfz?.chlorophyllMgM3]);

  const sstVal =
    primaryPfz?.sstC !== null && primaryPfz?.sstC !== undefined
      ? primaryPfz.sstC.toFixed(1)
      : artifact.marine.current.sstC !== null
        ? artifact.marine.current.sstC.toFixed(1)
        : null;

  const chlVal =
    primaryPfz?.chlorophyllMgM3 !== null && primaryPfz?.chlorophyllMgM3 !== undefined
      ? primaryPfz.chlorophyllMgM3.toFixed(2)
      : null;

  const shelfDepthM = primaryPfz?.depthM ?? artifact.harbor.shelfDepthM;

  const anomLabel =
    artifact.eo.causalSummary.meanSstAnomalyC !== null
      ? `${artifact.eo.causalSummary.meanSstAnomalyC >= 0 ? '+' : ''}${artifact.eo.causalSummary.meanSstAnomalyC.toFixed(2)} °C vs avg`
      : 'No baseline diff';

  return (
    <div className="relative w-full h-full overflow-hidden">
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Top-Left Water-Column Telemetry */}
      <div className="orca-webgl-hud absolute top-3 left-3 w-[292px] rounded-xl px-3.5 py-2.5 text-[11px] text-[var(--orca-ink)]">
        <div className="flex items-center justify-between gap-2 font-semibold">
          <span className="truncate">
            {artifact.harbor.name} Sea Cross-Section ({artifact.harbor.basin})
          </span>
          <button
            type="button"
            onClick={() => setShowHelp((s) => !s)}
            aria-label="Explain ocean layers"
            className="p-0.5 rounded text-[var(--orca-muted)] hover:text-[var(--orca-cerulean)] transition cursor-pointer shrink-0"
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="mt-2 pt-2 border-t border-[var(--orca-glass-border)] grid grid-cols-3 gap-2">
          <div>
            <div className="text-[10px] font-medium text-[var(--orca-muted)]">Water Temp</div>
            <div className="mt-0.5 flex items-baseline">
              <span className="font-telemetry text-sm font-semibold leading-none text-[var(--orca-ink)]">
                {sstVal ?? 'N/A'}
              </span>
              {sstVal !== null && (
                <span className="text-[10.5px] font-mono-data font-medium text-[var(--orca-muted)] ml-0.5">°C</span>
              )}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium text-[var(--orca-muted)]">Plankton</div>
            <div className="mt-0.5 flex items-baseline">
              <span className="font-telemetry text-sm font-semibold leading-none text-[var(--orca-ink)]">
                {chlVal ?? 'Blank'}
              </span>
              {chlVal !== null && (
                <span className="text-[10px] font-mono-data font-medium text-[var(--orca-muted)] ml-0.5">mg/m³</span>
              )}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium text-[var(--orca-muted)]">Shelf Depth</div>
            <div className="mt-0.5 flex items-baseline">
              <span className="font-telemetry text-sm font-semibold leading-none text-[var(--orca-ink)]">
                {shelfDepthM}
              </span>
              <span className="text-[10.5px] font-mono-data font-medium text-[var(--orca-muted)] ml-0.5">m</span>
            </div>
          </div>
        </div>

        {showHelp && (
          <div className="mt-2 pt-1.5 border-t border-[var(--orca-glass-border)] text-[10.5px] leading-snug text-[var(--orca-body)]">
            Side view from coast to deeper shelf. Green band marks sunlit plankton (fish food); coral dots show likely coastal fish depth.
          </div>
        )}
      </div>

      {/* Collapsible Bottom Stratification Legend */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-[92%] max-w-[540px] flex flex-col items-center z-10">
        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          className="orca-webgl-hud rounded-t-xl border-b-0 px-3 py-1 text-[10.5px] font-medium text-[var(--orca-muted)] hover:text-[var(--orca-ink)] flex items-center gap-1 cursor-pointer"
        >
          {dockCollapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          <span>{dockCollapsed ? 'Show Ocean Layers' : 'Hide Legend'}</span>
        </button>

        {!dockCollapsed && (
          <div className="orca-webgl-hud w-full rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--orca-ink)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#E87A5D]" />
              Warm Surface ({anomLabel})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981]" />
              {primaryPfz?.chlorophyllMgM3 !== null ? 'Sunlit Plankton Zone' : 'Sunlit Zone (Cloud Masked)'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#F08A6C]" />
              Fish School ({primaryPfz?.targetSpecies[0] ?? artifact.harbor.targetSpecies[0]})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#3B4D63]" />
              Seafloor Slope
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
