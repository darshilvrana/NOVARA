"use client";

import { Suspense, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Float, Sparkles, RoundedBox } from "@react-three/drei";
import * as THREE from "three";

const BOOK_PALETTE = [
  { cover: "#4c1d95", accent: "#a78bfa" },
  { cover: "#0e7490", accent: "#22d3ee" },
  { cover: "#312e81", accent: "#818cf8" },
  { cover: "#155e75", accent: "#67e8f9" },
  { cover: "#581c87", accent: "#c084fc" },
  { cover: "#1e3a5f", accent: "#38bdf8" },
  { cover: "#3b0764", accent: "#e879f9" },
];

function ArchiveBook({
  radius,
  speed,
  offset,
  height,
  tilt,
  cover,
  accent,
}: {
  radius: number;
  speed: number;
  offset: number;
  height: number;
  tilt: number;
  cover: string;
  accent: string;
}) {
  const ref = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() * speed + offset;
    if (!ref.current) return;
    const s = hovered ? 1.18 : 1;
    ref.current.scale.lerp(new THREE.Vector3(s, s, s), 0.1);
    ref.current.position.x = Math.cos(t) * radius;
    ref.current.position.z = Math.sin(t) * radius * 0.72;
    ref.current.position.y = height + Math.sin(t * 1.4) * 0.28;
    ref.current.rotation.y = -t + Math.PI * 0.35;
    ref.current.rotation.z = tilt + Math.sin(t * 0.7) * 0.06;
  });

  return (
    <group
      ref={ref}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
    >
      <Float speed={1.6} floatIntensity={0.35} rotationIntensity={0.18}>
        <RoundedBox args={[0.72, 1.0, 0.14]} radius={0.025} smoothness={3}>
          <meshStandardMaterial
            color={cover}
            emissive={accent}
            emissiveIntensity={hovered ? 0.55 : 0.18}
            roughness={0.35}
            metalness={0.45}
          />
        </RoundedBox>
        {/* Glowing spine trim */}
        <mesh position={[-0.35, 0, 0]}>
          <boxGeometry args={[0.035, 0.98, 0.145]} />
          <meshStandardMaterial
            color={accent}
            emissive={accent}
            emissiveIntensity={hovered ? 1.4 : 0.7}
            roughness={0.2}
          />
        </mesh>
        {/* Page block */}
        <mesh position={[0.33, 0, 0]}>
          <boxGeometry args={[0.045, 0.92, 0.1]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.85} />
        </mesh>
        {/* Cover foil emblem */}
        <mesh position={[0.02, 0.08, 0.075]}>
          <ringGeometry args={[0.11, 0.135, 32]} />
          <meshBasicMaterial color={accent} transparent opacity={0.85} />
        </mesh>
      </Float>
    </group>
  );
}

function CentralCore() {
  const outer = useRef<THREE.Mesh>(null);
  const inner = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (outer.current) {
      outer.current.rotation.y = t * 0.25;
      outer.current.rotation.x = t * 0.12;
    }
    if (inner.current) {
      inner.current.rotation.y = -t * 0.4;
      inner.current.rotation.z = t * 0.18;
    }
  });

  return (
    <Float speed={1.2} floatIntensity={0.22}>
      <group position={[0, 0, -0.2]}>
        <mesh ref={outer}>
          <icosahedronGeometry args={[0.62, 1]} />
          <meshStandardMaterial
            color="#22d3ee"
            emissive="#8b5cf6"
            emissiveIntensity={0.45}
            wireframe
            transparent
            opacity={0.45}
          />
        </mesh>
        <mesh ref={inner}>
          <octahedronGeometry args={[0.32, 0]} />
          <meshStandardMaterial
            color="#a78bfa"
            emissive="#22d3ee"
            emissiveIntensity={0.85}
            roughness={0.2}
            metalness={0.8}
          />
        </mesh>
      </group>
    </Float>
  );
}

function OrbitalRings() {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.rotation.z = clock.getElapsedTime() * 0.06;
  });

  return (
    <group ref={ref} rotation={[Math.PI / 2.45, -0.18, 0]}>
      {[1.55, 2.15, 2.75].map((r, i) => (
        <mesh key={r}>
          <torusGeometry args={[r, 0.008, 16, 128]} />
          <meshBasicMaterial
            color={i === 0 ? "#22d3ee" : i === 1 ? "#8b5cf6" : "#38bdf8"}
            transparent
            opacity={0.34 - i * 0.07}
          />
        </mesh>
      ))}
    </group>
  );
}

function ParallaxRig({ children }: { children: React.ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const { viewport } = useThree();

  useFrame(({ pointer }) => {
    if (!group.current) return;
    const targetY = (pointer.x * viewport.width) / 28;
    const targetX = (-pointer.y * viewport.height) / 30;
    group.current.rotation.y += (targetY - group.current.rotation.y) * 0.05;
    group.current.rotation.x += (targetX - group.current.rotation.x) * 0.05;
  });

  return <group ref={group}>{children}</group>;
}

function Scene() {
  const books = useMemo(
    () =>
      Array.from({ length: 7 }).map((_, i) => {
        const pal = BOOK_PALETTE[i % BOOK_PALETTE.length];
        return {
          radius: 1.85 + (i % 2) * 0.55,
          speed: 0.11 + (i % 3) * 0.025,
          offset: (i / 7) * Math.PI * 2,
          height: -0.35 + (i % 3) * 0.38,
          tilt: 0.16 * (i % 2 === 0 ? 1 : -1),
          cover: pal.cover,
          accent: pal.accent,
        };
      }),
    []
  );

  return (
    <>
      <ambientLight intensity={0.7} />
      <pointLight position={[5, 5, 6]} intensity={55} color="#8b5cf6" />
      <pointLight position={[-5, -2, 3]} intensity={40} color="#22d3ee" />
      <pointLight position={[0, 3, -3]} intensity={25} color="#38bdf8" />
      <ParallaxRig>
        <CentralCore />
        <OrbitalRings />
        {books.map((b, i) => (
          <ArchiveBook key={i} {...b} />
        ))}
        <Sparkles count={70} scale={6.5} size={2} speed={0.22} color="#a78bfa" opacity={0.65} />
        <Sparkles count={40} scale={5.5} size={1.6} speed={0.32} color="#22d3ee" opacity={0.55} />
      </ParallaxRig>
    </>
  );
}

function StaticFallback() {
  return (
    <div className="relative h-full w-full flex items-center justify-center">
      <div className="relative h-56 w-56 rounded-full border border-cyan/25 bg-[radial-gradient(circle,rgba(139,92,246,0.22),transparent_68%)] flex items-center justify-center">
        <div className="h-36 w-28 rounded-xl border border-cyan/40 bg-gradient-to-br from-arcane/40 to-cyan/20 shadow-[var(--shadow-glow-arcane)] rotate-[-8deg]" />
        <div className="absolute h-36 w-28 rounded-xl border border-arcane-soft/40 bg-gradient-to-br from-surface-2 to-arcane/30 shadow-[var(--shadow-depth)] rotate-[8deg] translate-x-6 -translate-y-2" />
      </div>
    </div>
  );
}

function subscribeReducedMotion(callback: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getReducedMotionSnapshot() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getReducedMotionServerSnapshot() {
  return false;
}

export function Hero3D() {
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );

  if (reducedMotion) {
    return <StaticFallback />;
  }

  return (
    <div className="relative h-full w-full" aria-hidden>
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: [0, 0.35, 6.2], fov: 40 }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      >
        <Suspense fallback={null}>
          <Scene />
        </Suspense>
      </Canvas>
    </div>
  );
}
