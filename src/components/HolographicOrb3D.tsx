import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type OrbAssistantState = 'idle' | 'thinking' | 'speaking' | 'listening';

interface HolographicOrb3DProps {
  state?: OrbAssistantState;
  interactive?: boolean;
  compact?: boolean;
  className?: string;
  label?: string;
}

// Pre-allocated scratch vectors/colors to ensure zero per-frame allocations inside the RAF loop
const _targetScale = new THREE.Vector3(1, 1, 1);
const _auraScale = new THREE.Vector3(1, 1, 1);
const _targetGlowColor = new THREE.Color('#10B981');
const _emeraldGlow = new THREE.Color('#10B981');
const _listeningGlow = new THREE.Color('#34D399');
const _thinkingGlow = new THREE.Color('#38BDF8');
const _speakingGlow = new THREE.Color('#A855F7');

function createGlowSpriteTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.28, 'rgba(255, 255, 255, 0.78)');
  grad.addColorStop(0.62, 'rgba(255, 255, 255, 0.2)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      const unmasked = String(
        gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || ''
      ).toLowerCase();
      if (
        unmasked.includes('swiftshader') ||
        unmasked.includes('llvmpipe') ||
        unmasked.includes('softpipe') ||
        unmasked.includes('software')
      ) {
        return true;
      }
    }
  } catch {
    // Ignore probe errors
  }
  return false;
}

export function HolographicOrb3D({
  state = 'idle',
  interactive = true,
  compact = false,
  className = '',
  label = 'ZENVORA AI 3D Neural Orb',
}: HolographicOrb3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<OrbAssistantState>(state);
  const pointerTargetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !compact,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const isSoftwareGl = detectSoftwareWebGL(renderer);
    const width = Math.max(80, container.clientWidth || (compact ? 72 : 340));
    const height = Math.max(80, container.clientHeight || (compact ? 72 : 320));

    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, compact ? 1.5 : 2)
    );
    renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.22;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = interactive && !compact ? 'none' : 'pan-y';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 40);
    camera.position.set(0, 0.16, compact ? 4.45 : 4.35);

    let pmrem: THREE.PMREMGenerator | null = null;
    let envTarget: THREE.WebGLRenderTarget | null = null;
    if (!compact && !isSoftwareGl) {
      pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envTarget = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envTarget.texture;
      roomEnv.dispose();
    }

    // 3-point futuristic obsidian / emerald / electric-blue / purple lighting rig
    const hemiLight = new THREE.HemisphereLight('#38BDF8', '#030607', 0.9);
    scene.add(hemiLight);

    const emeraldKeyLight = new THREE.DirectionalLight('#10B981', 2.5);
    emeraldKeyLight.position.set(3.5, 4.2, 4.0);
    scene.add(emeraldKeyLight);

    const bluePointLight = new THREE.PointLight('#38BDF8', 2.8, 14);
    bluePointLight.position.set(-3.2, 1.6, 2.8);
    scene.add(bluePointLight);

    const purpleRimLight = new THREE.PointLight('#A855F7', 2.6, 14);
    purpleRimLight.position.set(2.8, -2.2, -2.5);
    scene.add(purpleRimLight);

    // Master procedural group
    const orbGroup = new THREE.Group();
    scene.add(orbGroup);

    const seg = isSoftwareGl || compact ? 16 : 32;

    // 1. Inner faceted neural core
    const coreGeo = new THREE.IcosahedronGeometry(0.66, 1);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#0E9F6E'),
      emissive: new THREE.Color('#10B981'),
      emissiveIntensity: 0.72,
      metalness: 0.38,
      roughness: 0.16,
      clearcoat: 1,
      clearcoatRoughness: 0.1,
      flatShading: true,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    orbGroup.add(coreMesh);

    // 2. Inner electric-blue holographic wireframe lattice
    const latticeGeo = new THREE.IcosahedronGeometry(0.9, 1);
    const latticeMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#38BDF8'),
      wireframe: true,
      transparent: true,
      opacity: 0.46,
    });
    const latticeMesh = new THREE.Mesh(latticeGeo, latticeMat);
    orbGroup.add(latticeMesh);

    // 3. Outer refractive holographic glass shell
    const shellGeo = new THREE.SphereGeometry(1.06, seg, seg);
    const shellMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#091A24'),
      emissive: new THREE.Color('#064E3B'),
      emissiveIntensity: 0.25,
      metalness: 0.12,
      roughness: 0.06,
      transparent: true,
      opacity: 0.36,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      depthWrite: false,
    });
    const shellMesh = new THREE.Mesh(shellGeo, shellMat);
    orbGroup.add(shellMesh);

    // 4. Volumetric Fresnel Breathing Halo Shader Shell
    const auraUniforms = {
      uTime: { value: 0 },
      uPulse: { value: 0.55 },
      uColor: { value: new THREE.Color('#10B981') },
    };
    const auraGeo = new THREE.SphereGeometry(1.26, seg, seg);
    const auraMat = new THREE.ShaderMaterial({
      uniforms: auraUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uPulse;
        uniform vec3 uColor;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float rim = 1.0 - max(0.0, dot(normalize(-vNormal), normalize(vViewDir)));
          float glow = pow(clamp(rim, 0.0, 1.0), 2.4) * (0.48 + 0.52 * uPulse);
          float wave = 0.88 + 0.12 * sin(uTime * 2.1 + vNormal.y * 5.0);
          gl_FragColor = vec4(uColor * (glow * wave * 1.45), clamp(glow * 0.85, 0.0, 0.92));
        }
      `,
    });
    const auraMesh = new THREE.Mesh(auraGeo, auraMat);
    orbGroup.add(auraMesh);

    // 5. Primary Emerald Gyroscope Ring
    const ring1Geo = new THREE.TorusGeometry(1.36, 0.025, 12, isSoftwareGl ? 48 : 88);
    const ring1Mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#34D399'),
      emissive: new THREE.Color('#10B981'),
      emissiveIntensity: 0.8,
      metalness: 0.82,
      roughness: 0.18,
    });
    const ring1Mesh = new THREE.Mesh(ring1Geo, ring1Mat);
    ring1Mesh.rotation.set(0.5, 0.2, 0);
    orbGroup.add(ring1Mesh);

    // 6. Secondary Electric Blue Orbital Ring
    const ring2Geo = new THREE.TorusGeometry(1.56, 0.02, 12, isSoftwareGl ? 48 : 88);
    const ring2Mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#38BDF8'),
      emissive: new THREE.Color('#0EA5E9'),
      emissiveIntensity: 0.86,
      metalness: 0.78,
      roughness: 0.2,
    });
    const ring2Mesh = new THREE.Mesh(ring2Geo, ring2Mat);
    ring2Mesh.rotation.set(-0.92, 0.65, 0.3);
    orbGroup.add(ring2Mesh);

    // 7. Tertiary Futuristic Purple Ring
    const ring3Geo = new THREE.TorusGeometry(1.72, 0.017, 12, isSoftwareGl ? 44 : 80);
    const ring3Mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#C084FC'),
      emissive: new THREE.Color('#A855F7'),
      emissiveIntensity: 0.84,
      metalness: 0.74,
      roughness: 0.22,
    });
    const ring3Mesh = new THREE.Mesh(ring3Geo, ring3Mat);
    ring3Mesh.rotation.set(1.15, -0.78, 0.4);
    orbGroup.add(ring3Mesh);

    // 8. Outer Harmonic Arc Segments (4th tilted holographic ring)
    const arcGroup = new THREE.Group();
    const arcGeo = new THREE.TorusGeometry(
      1.86,
      0.012,
      8,
      isSoftwareGl ? 18 : 32,
      Math.PI * 0.34
    );
    const arcMatCyan = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#67E8F9'),
      transparent: true,
      opacity: 0.72,
    });
    const arcMatViolet = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#C084FC'),
      transparent: true,
      opacity: 0.72,
    });
    for (let i = 0; i < 4; i++) {
      const arc = new THREE.Mesh(arcGeo, i % 2 === 0 ? arcMatCyan : arcMatViolet);
      arc.rotation.z = (i * Math.PI) / 2;
      arcGroup.add(arc);
    }
    arcGroup.rotation.set(0.32, -0.45, 0.15);
    orbGroup.add(arcGroup);

    // 9. Orbiting Neural Satellite Nodes (8 micro spheres)
    const satGroup = new THREE.Group();
    const satGeo = new THREE.SphereGeometry(0.052, 10, 10);
    const satColors = ['#10B981', '#38BDF8', '#A855F7', '#34D399'];
    const satMats = satColors.map(
      (hex) =>
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(hex),
        })
    );
    const satCount = compact ? 6 : 8;
    for (let i = 0; i < satCount; i++) {
      const sat = new THREE.Mesh(satGeo, satMats[i % satMats.length]);
      const angle = (i / satCount) * Math.PI * 2;
      const radius = 1.46 + (i % 3) * 0.18;
      sat.position.set(
        Math.cos(angle) * radius,
        Math.sin(angle * 2) * 0.45,
        Math.sin(angle) * radius
      );
      satGroup.add(sat);
    }
    orbGroup.add(satGroup);

    // 10. Soft Radial Glow Quantum Particle Clouds (Inner Belt + Outer Nebula)
    const spriteTex = createGlowSpriteTexture();
    const outerCount = isSoftwareGl || compact ? 44 : 110;
    const outerPositions = new Float32Array(outerCount * 3);
    const outerColors = new Float32Array(outerCount * 3);
    const pColorChoices = [
      new THREE.Color('#34D399'),
      new THREE.Color('#38BDF8'),
      new THREE.Color('#C084FC'),
    ];
    for (let i = 0; i < outerCount; i++) {
      const theta = (i * 2.399963) % (Math.PI * 2);
      const phi = Math.acos(1 - (2 * (i + 0.5)) / outerCount);
      const r = 1.9 + (i % 6) * 0.14;
      outerPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      outerPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      outerPositions[i * 3 + 2] = r * Math.cos(phi);
      const col = pColorChoices[i % pColorChoices.length];
      outerColors[i * 3] = col.r;
      outerColors[i * 3 + 1] = col.g;
      outerColors[i * 3 + 2] = col.b;
    }
    const outerParticleGeo = new THREE.BufferGeometry();
    outerParticleGeo.setAttribute('position', new THREE.BufferAttribute(outerPositions, 3));
    outerParticleGeo.setAttribute('color', new THREE.BufferAttribute(outerColors, 3));
    const outerParticleMat = new THREE.PointsMaterial({
      size: compact ? 0.14 : 0.13,
      map: spriteTex ?? undefined,
      vertexColors: true,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const outerParticleCloud = new THREE.Points(outerParticleGeo, outerParticleMat);
    orbGroup.add(outerParticleCloud);

    // Inner helical orbital dust ring
    const innerCount = isSoftwareGl || compact ? 24 : 56;
    const innerPositions = new Float32Array(innerCount * 3);
    const innerColors = new Float32Array(innerCount * 3);
    for (let i = 0; i < innerCount; i++) {
      const a = (i / innerCount) * Math.PI * 2;
      const radius = 1.42 + (i % 3) * 0.08;
      innerPositions[i * 3] = Math.cos(a) * radius;
      innerPositions[i * 3 + 1] = Math.sin(a * 3) * 0.22;
      innerPositions[i * 3 + 2] = Math.sin(a) * radius;
      const col = pColorChoices[(i + 1) % pColorChoices.length];
      innerColors[i * 3] = col.r;
      innerColors[i * 3 + 1] = col.g;
      innerColors[i * 3 + 2] = col.b;
    }
    const innerParticleGeo = new THREE.BufferGeometry();
    innerParticleGeo.setAttribute('position', new THREE.BufferAttribute(innerPositions, 3));
    innerParticleGeo.setAttribute('color', new THREE.BufferAttribute(innerColors, 3));
    const innerParticleMat = new THREE.PointsMaterial({
      size: compact ? 0.12 : 0.11,
      map: spriteTex ?? undefined,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const innerParticleRing = new THREE.Points(innerParticleGeo, innerParticleMat);
    innerParticleRing.rotation.set(0.45, 0, -0.25);
    orbGroup.add(innerParticleRing);

    // Optional OrbitControls when interactive & non-compact
    let controls: OrbitControls | null = null;
    if (interactive && !compact) {
      controls = new OrbitControls(camera, renderer.domElement);
      controls.enableZoom = false;
      controls.enablePan = false;
      controls.enableDamping = true;
      controls.dampingFactor = 0.06;
      controls.rotateSpeed = 0.75;
    }

    const handlePointerMove = (ev: PointerEvent) => {
      if (!interactive) return;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((ev.clientY - rect.top) / rect.height) * 2 - 1;
      pointerTargetRef.current.x = THREE.MathUtils.clamp(nx, -1, 1);
      pointerTargetRef.current.y = THREE.MathUtils.clamp(ny, -1, 1);
    };

    const handlePointerLeave = () => {
      pointerTargetRef.current.x = 0;
      pointerTargetRef.current.y = 0;
    };

    if (interactive) {
      renderer.domElement.addEventListener('pointermove', handlePointerMove, { passive: true });
      renderer.domElement.addEventListener('pointerleave', handlePointerLeave, { passive: true });
    }

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(64, Math.floor(entry.contentRect.width));
      const h = Math.max(64, Math.floor(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    resizeObserver.observe(container);

    let contextLost = false;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    let rafId = 0;
    let timerId: number | null = null;
    let disposed = false;
    let prevMs = performance.now();
    let elapsed = 0;
    let currentPulse = 1;
    let currentEmissive = 0.72;
    let currentAuraPulse = 0.55;

    const afterDraw = (nextTick: () => void) => {
      if (isSoftwareGl) {
        timerId = window.setTimeout(nextTick, 100);
      } else {
        rafId = requestAnimationFrame(nextTick);
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - prevMs) / 1000));
      prevMs = now;
      elapsed += dt;

      const activeState = stateRef.current;
      const speedMul = prefersReducedMotion
        ? 0.08
        : activeState === 'thinking'
        ? 2.25
        : activeState === 'speaking'
        ? 1.85
        : activeState === 'listening'
        ? 1.45
        : 0.72;

      const breatheWave = prefersReducedMotion
        ? 0.5
        : activeState === 'thinking'
        ? 0.5 + 0.5 * Math.sin(elapsed * 5.0)
        : activeState === 'speaking'
        ? 0.5 + 0.5 * Math.sin(elapsed * 8.2)
        : activeState === 'listening'
        ? 0.5 + 0.5 * Math.sin(elapsed * 4.2)
        : 0.5 + 0.5 * Math.sin(elapsed * 1.85);

      // Smooth reactive pulsing per assistant state
      const targetScaleScalar = prefersReducedMotion
        ? 1
        : activeState === 'thinking'
        ? 1 + Math.sin(elapsed * 5.2) * 0.048
        : activeState === 'speaking'
        ? 1 + Math.sin(elapsed * 8.5) * 0.065
        : activeState === 'listening'
        ? 1 + Math.sin(elapsed * 4.4) * 0.042
        : 1 + Math.sin(elapsed * 1.85) * 0.022;

      currentPulse = THREE.MathUtils.damp(currentPulse, targetScaleScalar, 8, dt);
      _targetScale.set(currentPulse, currentPulse, currentPulse);
      coreMesh.scale.copy(_targetScale);

      const auraScalar = 0.98 + breatheWave * 0.08;
      _auraScale.set(auraScalar, auraScalar, auraScalar);
      auraMesh.scale.copy(_auraScale);

      const targetAuraPulse =
        activeState === 'idle' ? 0.35 + breatheWave * 0.45 : 0.55 + breatheWave * 0.45;
      currentAuraPulse = THREE.MathUtils.damp(currentAuraPulse, targetAuraPulse, 7, dt);
      auraUniforms.uTime.value = elapsed;
      auraUniforms.uPulse.value = currentAuraPulse;

      const targetEmissive =
        activeState === 'thinking'
          ? 1.35
          : activeState === 'speaking'
          ? 1.25
          : activeState === 'listening'
          ? 1.12
          : 0.65 + breatheWave * 0.35;
      currentEmissive = THREE.MathUtils.damp(currentEmissive, targetEmissive, 6, dt);
      coreMat.emissiveIntensity = currentEmissive;

      // Subtle breathing light intensities
      bluePointLight.intensity = 2.4 + breatheWave * 1.05;
      purpleRimLight.intensity = 2.2 + (1 - breatheWave) * 1.05;

      // Smooth state glow color transition (emerald idle/listening, cyan thinking, violet speaking)
      if (activeState === 'thinking') {
        _targetGlowColor.copy(_thinkingGlow);
      } else if (activeState === 'speaking') {
        _targetGlowColor.copy(_speakingGlow);
      } else if (activeState === 'listening') {
        _targetGlowColor.copy(_listeningGlow);
      } else {
        _targetGlowColor.copy(_emeraldGlow);
      }
      coreMat.emissive.lerp(_targetGlowColor, Math.min(1, dt * 6));
      auraUniforms.uColor.value.lerp(_targetGlowColor, Math.min(1, dt * 6));

      // Multi-axis holographic rotation
      coreMesh.rotation.y += dt * 0.58 * speedMul;
      coreMesh.rotation.x += dt * 0.25 * speedMul;
      latticeMesh.rotation.y -= dt * 0.42 * speedMul;
      latticeMesh.rotation.z += dt * 0.22 * speedMul;

      ring1Mesh.rotation.z += dt * 0.72 * speedMul;
      ring1Mesh.rotation.x += dt * 0.16 * speedMul;
      ring2Mesh.rotation.y -= dt * 0.88 * speedMul;
      ring3Mesh.rotation.x += dt * 0.64 * speedMul;
      ring3Mesh.rotation.z -= dt * 0.38 * speedMul;
      arcGroup.rotation.z += dt * 0.52 * speedMul;
      arcGroup.rotation.y += dt * 0.28 * speedMul;

      satGroup.rotation.y += dt * 0.92 * speedMul;
      satGroup.rotation.x = Math.sin(elapsed * 0.6) * 0.18;
      outerParticleCloud.rotation.y -= dt * 0.2 * speedMul;
      innerParticleRing.rotation.y += dt * 0.48 * speedMul;

      // Subtle pointer parallax tilt
      const px = pointerTargetRef.current.x * 0.26;
      const py = pointerTargetRef.current.y * 0.2;
      orbGroup.rotation.y = THREE.MathUtils.damp(orbGroup.rotation.y, px, 5, dt);
      orbGroup.rotation.x = THREE.MathUtils.damp(orbGroup.rotation.x, py, 5, dt);

      controls?.update();

      if (!contextLost && !document.hidden) {
        renderer.render(scene, camera);
      }

      if (!prefersReducedMotion) {
        afterDraw(tick);
      }
    };

    // Draw initial crisp frame immediately, then animate unless reduced motion
    renderer.render(scene, camera);
    if (!prefersReducedMotion) {
      afterDraw(tick);
    }

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (timerId !== null) window.clearTimeout(timerId);
      resizeObserver.disconnect();
      if (interactive) {
        renderer.domElement.removeEventListener('pointermove', handlePointerMove);
        renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);
      }
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls?.dispose();
      coreGeo.dispose();
      coreMat.dispose();
      latticeGeo.dispose();
      latticeMat.dispose();
      shellGeo.dispose();
      shellMat.dispose();
      auraGeo.dispose();
      auraMat.dispose();
      ring1Geo.dispose();
      ring1Mat.dispose();
      ring2Geo.dispose();
      ring2Mat.dispose();
      ring3Geo.dispose();
      ring3Mat.dispose();
      arcGeo.dispose();
      arcMatCyan.dispose();
      arcMatViolet.dispose();
      satGeo.dispose();
      satMats.forEach((m) => m.dispose());
      outerParticleGeo.dispose();
      outerParticleMat.dispose();
      innerParticleGeo.dispose();
      innerParticleMat.dispose();
      spriteTex?.dispose();
      envTarget?.dispose();
      pmrem?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [compact, interactive]);

  if (webglFailed) {
    // Graceful holographic vector fallback if browser lacks WebGL context
    return (
      <div
        role="img"
        aria-label={label}
        className={`relative flex items-center justify-center ${className}`}
      >
        <svg viewBox="0 0 220 220" className="h-full w-full max-h-64 max-w-64" fill="none">
          <defs>
            <radialGradient id="zenvoraOrbFallback" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.9" />
              <stop offset="55%" stopColor="#10B981" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#A855F7" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="110" cy="110" r="90" fill="url(#zenvoraOrbFallback)" />
          <ellipse
            cx="110"
            cy="110"
            rx="84"
            ry="32"
            transform="rotate(-24 110 110)"
            stroke="#10B981"
            strokeWidth="2"
          />
          <ellipse
            cx="110"
            cy="110"
            rx="88"
            ry="34"
            transform="rotate(34 110 110)"
            stroke="#38BDF8"
            strokeWidth="1.6"
          />
          <ellipse
            cx="110"
            cy="110"
            rx="92"
            ry="30"
            transform="rotate(86 110 110)"
            stroke="#A855F7"
            strokeWidth="1.4"
          />
          <polygon
            points="110,62 152,86 152,134 110,158 68,134 68,86"
            stroke="#ECFDF5"
            strokeWidth="1.5"
            fill="#10B981"
            fillOpacity="0.25"
          />
        </svg>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      role="img"
      aria-label={label}
      className={`relative select-none overflow-hidden ${className}`}
    />
  );
}
