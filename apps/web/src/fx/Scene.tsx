import { useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Sparkles } from "@react-three/drei";
import * as THREE from "three";
import { fx } from "./store";

const CYAN = new THREE.Color("#22d3ee");
const VIOLET = new THREE.Color("#a855f7");
const ROSE = new THREE.Color("#fb7185");
const LIME = new THREE.Color("#a3e635");

/** Shared per-frame state derived from the fx bus. */
const frame = {
  travel: 0,
  energy: 0,
  colorA: CYAN.clone(),
  colorB: VIOLET.clone(),
};

function Director() {
  const { camera } = useThree();
  const lookAt = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const motion = fx.reducedMotion ? 0.15 : 1;

    // Decay transient signals.
    fx.pulse = Math.max(0, fx.pulse - delta * 1.6);
    fx.warp = Math.max(0, fx.warp - delta * 1.3);
    fx.focus += (fx.focusTarget - fx.focus) * Math.min(1, delta * 5);
    if (fx.mood !== "idle" && performance.now() > fx.moodUntil) fx.mood = "idle";

    frame.energy = fx.pulse + fx.focus * 0.35 + fx.warp * 0.8;
    frame.travel += delta * motion * (1.2 + fx.focus * 1.5 + fx.warp * 28 + fx.pulse * 3);

    const [a, b] = fx.mood === "error" ? [ROSE, ROSE] : fx.mood === "success" ? [LIME, CYAN] : [CYAN, VIOLET];
    frame.colorA.lerp(a, delta * 4);
    frame.colorB.lerp(b, delta * 4);

    // Pointer parallax + subtle forward lunge on warp.
    const k = Math.min(1, delta * 2.5);
    camera.position.x += (fx.pointer.x * 0.7 * motion - camera.position.x) * k;
    camera.position.y += (fx.pointer.y * 0.45 * motion - camera.position.y) * k;
    camera.position.z += (8 - fx.warp * 1.4 - camera.position.z) * k;
    lookAt.set(0, 0, 0);
    camera.lookAt(lookAt);
    const cam = camera as THREE.PerspectiveCamera;
    const fov = 55 + fx.warp * 14;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov += (fov - cam.fov) * k;
      cam.updateProjectionMatrix();
    }
  });

  return null;
}

/* ---------------------------------------------------------------- Starfield */

const starVertex = /* glsl */ `
  uniform float uTravel;
  uniform float uEnergy;
  uniform float uPixelRatio;
  attribute float aSeed;
  varying float vSeed;
  varying float vFade;
  void main() {
    vec3 p = position;
    float depth = 80.0;
    p.z = mod(p.z + uTravel * (0.6 + aSeed), depth) - depth + 10.0;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float size = (0.6 + aSeed * 1.6) * (1.0 + uEnergy * 1.2);
    gl_PointSize = size * uPixelRatio * (90.0 / -mv.z);
    vSeed = aSeed;
    vFade = smoothstep(-70.0, -40.0, p.z) * smoothstep(10.0, 4.0, p.z);
  }
`;

const starFragment = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uEnergy;
  varying float vSeed;
  varying float vFade;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float core = smoothstep(0.5, 0.0, d);
    vec3 col = mix(uColorA, uColorB, vSeed);
    col = mix(col, vec3(1.0), 0.35 * core);
    gl_FragColor = vec4(col, core * core * vFade * (0.55 + uEnergy * 0.5));
  }
`;

function Starfield({ count = 2600 }: { count?: number }) {
  const { gl } = useThree();
  const [geometry, uniforms] = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      // Hollow tunnel: keep stars away from the centre line so the core stays clear.
      const r = 3 + Math.pow(Math.random(), 0.7) * 26;
      const t = Math.random() * Math.PI * 2;
      pos[i * 3] = Math.cos(t) * r;
      pos[i * 3 + 1] = Math.sin(t) * r * 0.65;
      pos[i * 3 + 2] = Math.random() * 80;
      seed[i] = Math.random();
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    const u = {
      uTravel: { value: 0 },
      uEnergy: { value: 0 },
      uPixelRatio: { value: Math.min(gl.getPixelRatio(), 2) },
      uColorA: { value: frame.colorA },
      uColorB: { value: frame.colorB },
    };
    return [g, u] as const;
  }, [count, gl]);

  useFrame(() => {
    uniforms.uTravel.value = frame.travel * 6;
    uniforms.uEnergy.value = frame.energy;
  });

  return (
    <points geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        vertexShader={starVertex}
        fragmentShader={starFragment}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

/* ------------------------------------------------------------------- Grid */

const gridFragment = /* glsl */ `
  uniform float uTravel;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uEnergy;
  varying vec2 vUv;
  float line(float x, float w) { float f = abs(fract(x) - 0.5); return smoothstep(w, 0.0, 0.5 - f); }
  void main() {
    vec2 uv = vUv * vec2(40.0, 60.0);
    uv.y += uTravel;
    float g = max(line(uv.x, 0.04), line(uv.y, 0.04));
    float fade = smoothstep(0.0, 0.55, vUv.y) * smoothstep(1.0, 0.7, vUv.y);
    float side = smoothstep(0.0, 0.35, abs(vUv.x - 0.5));
    vec3 col = mix(uColorB, uColorA, vUv.y);
    gl_FragColor = vec4(col, g * fade * (0.18 + side * 0.35 + uEnergy * 0.25));
  }
`;

function Grid() {
  const uniforms = useMemo(
    () => ({
      uTravel: { value: 0 },
      uEnergy: { value: 0 },
      uColorA: { value: frame.colorA },
      uColorB: { value: frame.colorB },
    }),
    [],
  );
  useFrame(() => {
    uniforms.uTravel.value = frame.travel * 0.9;
    uniforms.uEnergy.value = frame.energy;
  });
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, -3.2, -20]}>
      <planeGeometry args={[80, 60]} />
      <shaderMaterial
        vertexShader="varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }"
        fragmentShader={gridFragment}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </mesh>
  );
}

/* ------------------------------------------------------------------- Core */

const coreVertex = /* glsl */ `
  uniform float uTime;
  uniform float uEnergy;
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vDisp;
  void main() {
    vec3 p = position;
    float n = sin(p.x * 3.1 + uTime * 1.3) * sin(p.y * 2.7 + uTime * 1.1) * sin(p.z * 3.3 + uTime * 0.9);
    float d = n * (0.12 + uEnergy * 0.22);
    p += normal * d;
    vDisp = d;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const coreFragment = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uEnergy;
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vDisp;
  void main() {
    float fres = pow(1.0 - max(dot(vNormal, vView), 0.0), 2.2);
    vec3 col = mix(uColorB, uColorA, clamp(fres + vDisp * 2.0, 0.0, 1.0));
    float a = fres * (0.85 + uEnergy * 0.6) + 0.06;
    gl_FragColor = vec4(col * (1.0 + uEnergy), a);
  }
`;

function Core() {
  const group = useRef<THREE.Group>(null!);
  const shell = useRef<THREE.LineSegments>(null!);
  const ringA = useRef<THREE.Mesh>(null!);
  const ringB = useRef<THREE.Mesh>(null!);
  const { viewport } = useThree();

  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.55, 1)), []);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uEnergy: { value: 0 },
      uColorA: { value: frame.colorA },
      uColorB: { value: frame.colorB },
    }),
    [],
  );
  const target = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const motion = fx.reducedMotion ? 0.2 : 1;
    const t = state.clock.elapsedTime;
    uniforms.uTime.value = t * motion;
    uniforms.uEnergy.value = frame.energy;

    // Placement: beside the form on auth pages, drifting deep behind the content in-app.
    const narrow = viewport.aspect < 1;
    let scale: number;
    if (fx.mode === "auth") {
      target.set(narrow ? 0 : Math.min(viewport.width * 0.22, 3.2), narrow ? 2.6 : 0.1, 0);
      scale = narrow ? 0.7 : 1;
    } else {
      target.set(narrow ? 0 : viewport.width * 0.3, narrow ? -1.5 : -0.4, -5);
      scale = 1.15;
    }
    const k = Math.min(1, delta * 2);
    group.current.position.lerp(target, k);
    const s = scale * (1 + fx.pulse * 0.12 + fx.focus * 0.04);
    group.current.scale.setScalar(THREE.MathUtils.lerp(group.current.scale.x, s, Math.min(1, delta * 8)));

    const spin = delta * motion * (0.25 + frame.energy * 1.4);
    group.current.rotation.y += spin;
    group.current.rotation.x = Math.sin(t * 0.3) * 0.2 + fx.pointer.y * 0.25;
    shell.current.rotation.x -= spin * 0.8;
    shell.current.rotation.z += spin * 0.4;
    ringA.current.rotation.z += spin * 1.6;
    ringB.current.rotation.x += spin * 1.2;

    const lineMat = shell.current.material as THREE.LineBasicMaterial;
    lineMat.color.copy(frame.colorA);
    lineMat.opacity = 0.25 + frame.energy * 0.4;
    (ringA.current.material as THREE.MeshBasicMaterial).color.copy(frame.colorA);
    (ringB.current.material as THREE.MeshBasicMaterial).color.copy(frame.colorB);
  });

  return (
    <group ref={group}>
      <mesh>
        <icosahedronGeometry args={[1, 24]} />
        <shaderMaterial
          vertexShader={coreVertex}
          fragmentShader={coreFragment}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <lineSegments ref={shell} geometry={edges}>
        <lineBasicMaterial transparent opacity={0.3} blending={THREE.AdditiveBlending} depthWrite={false} />
      </lineSegments>
      <mesh ref={ringA} rotation-x={Math.PI / 2.4}>
        <torusGeometry args={[2.2, 0.008, 8, 160]} />
        <meshBasicMaterial transparent opacity={0.7} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <mesh ref={ringB} rotation-y={Math.PI / 3}>
        <torusGeometry args={[2.6, 0.005, 8, 160]} />
        <meshBasicMaterial transparent opacity={0.45} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <Sparkles count={50} scale={5} size={2.2} speed={0.35} opacity={0.8} color="#67e8f9" />
    </group>
  );
}

export default function Scene() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10">
      <Canvas
        dpr={[1, 1.75]}
        camera={{ position: [0, 0, 8], fov: 55, near: 0.1, far: 120 }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      >
        <color attach="background" args={["#05060a"]} />
        <fog attach="fog" args={["#05060a", 20, 70]} />
        <Director />
        <Starfield />
        <Grid />
        <Core />
      </Canvas>
      {/* Vignette + scanlines over the canvas for depth and a subtle CRT feel. */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_40%,rgb(5_6_10/0.85)_100%)]" />
      <div className="scanlines absolute inset-0 opacity-60" />
    </div>
  );
}
