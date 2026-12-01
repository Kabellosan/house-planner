import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, RoundedBox } from '@react-three/drei'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { bounds, DEG, wallPoints, wallSegments, type WallSeg } from '../geometry'
import type { Item, Opening, RoomData } from '../types'

const S = 0.01 // cm -> m
const T = 10 // wall thickness cm

interface Props {
  room: RoomData
  items: Item[]
  selected: string | null
  flagged?: Map<string, 'error' | 'warn' | 'info'>
  onSelect: (id: string | null) => void
}

type Piece = { u0: number; u1: number; v0: number; v1: number; glass?: boolean }

function wallPieces(seg: WallSeg, openings: Opening[], H: number): Piece[] {
  const holes = openings
    .filter((o) => o.wall === seg.index)
    .map((o) => ({ u0: Math.max(0, o.offset), u1: Math.min(seg.length, o.offset + o.width), v0: o.type === 'window' ? o.sill : 0, v1: Math.min(H, (o.type === 'window' ? o.sill : 0) + o.height), win: o.type === 'window' }))
    .filter((h) => h.u1 > h.u0)
    .sort((a, b) => a.u0 - b.u0)
  const cuts = [...new Set([0, seg.length, ...holes.flatMap((h) => [h.u0, h.u1])])].sort((a, b) => a - b)
  const pieces: Piece[] = []
  for (let i = 0; i < cuts.length - 1; i++) {
    const u0 = cuts[i], u1 = cuts[i + 1]
    if (u1 - u0 < 0.1) continue
    const mid = (u0 + u1) / 2
    const h = holes.find((x) => mid > x.u0 && mid < x.u1)
    if (!h) pieces.push({ u0, u1, v0: 0, v1: H })
    else {
      if (h.v0 > 0) pieces.push({ u0, u1, v0: 0, v1: h.v0 })
      if (h.v1 < H) pieces.push({ u0, u1, v0: h.v1, v1: H })
      if (h.win) pieces.push({ u0, u1, v0: h.v0, v1: h.v1, glass: true })
    }
  }
  return pieces
}

function Walls({ room }: { room: RoomData }) {
  const segs = useMemo(() => wallSegments(room), [room])
  const groups = useRef<(THREE.Group | null)[]>([])
  const { camera } = useThree()
  const tmp = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    // fade walls that are between the camera and the room
    segs.forEach((s, i) => {
      const g = groups.current[i]
      if (!g) return
      const midX = ((s.a.x + s.b.x) / 2) * S, midZ = ((s.a.y + s.b.y) / 2) * S
      tmp.set(camera.position.x - midX, 0, camera.position.z - midZ)
      const facing = tmp.x * s.normal.x + tmp.z * s.normal.y
      const hide = facing < -0.05 && camera.position.y < room.height * S * 3.5
      g.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
        if (m && m.userData.wall) {
          m.opacity = hide ? 0.12 : 1
          m.transparent = hide
          m.depthWrite = !hide
        }
      })
    })
  })
  const H = room.height
  return (
    <>
      {segs.map((s, i) => (
        <group key={i} ref={(g) => (groups.current[i] = g)} position={[s.a.x * S, 0, s.a.y * S]} rotation={[0, -s.angle * DEG, 0]}>
          {wallPieces(s, room.openings, H).map((p, j) => (
            <mesh key={j} position={[((p.u0 + p.u1) / 2) * S, ((p.v0 + p.v1) / 2) * S, (-T / 2) * S * (s.normal.y * Math.cos(s.angle * DEG) - s.normal.x * Math.sin(s.angle * DEG) > 0 ? 1 : -1)]} castShadow receiveShadow>
              <boxGeometry args={[(p.u1 - p.u0) * S, (p.v1 - p.v0) * S, (p.glass ? 1 : T) * S]} />
              {p.glass ? (
                <meshStandardMaterial color="#bcd7ee" transparent opacity={0.3} roughness={0.1} />
              ) : (
                <meshStandardMaterial color={room.wallColor} roughness={0.9} userData={{ wall: true }} />
              )}
            </mesh>
          ))}
        </group>
      ))}
    </>
  )
}

function Floor({ room }: { room: RoomData }) {
  const geom = useMemo(() => {
    const { points } = wallPoints(room.walls)
    const shape = new THREE.Shape(points.map((p) => new THREE.Vector2(p.x * S, -p.y * S)))
    return new THREE.ShapeGeometry(shape)
  }, [room.walls])
  return (
    <mesh geometry={geom} rotation={[-Math.PI / 2, 0, 0]} receiveShadow onPointerDown={(e) => e.stopPropagation()}>
      <meshStandardMaterial color={room.floorColor} roughness={0.85} />
    </mesh>
  )
}

function Furniture({ it, selected, flag, onSelect }: { it: Item; selected: boolean; flag?: string; onSelect: (id: string) => void }) {
  const h = Math.max(it.h, 1) * S
  const color = flag === 'error' ? '#d66a5f' : it.color
  const emissive = selected ? '#2f5d50' : '#000000'
  const mat = <meshStandardMaterial color={color} roughness={0.75} emissive={emissive} emissiveIntensity={selected ? 0.35 : 0} transparent={it.category === 'rug'} opacity={it.category === 'rug' ? 0.85 : 1} />
  return (
    <group
      position={[it.x * S, it.elevation * S, it.y * S]}
      rotation={[0, -it.rot * DEG, 0]}
      onClick={(e) => {
        e.stopPropagation()
        onSelect(it.id)
      }}
    >
      {it.round ? (
        <mesh position={[0, h / 2, 0]} scale={[1, 1, it.d / it.w]} castShadow receiveShadow>
          <cylinderGeometry args={[(it.w / 2) * S, (it.w / 2) * S, h, 32]} />
          {mat}
        </mesh>
      ) : it.h < 4 ? (
        <mesh position={[0, h / 2, 0]} receiveShadow>
          <boxGeometry args={[it.w * S, h, it.d * S]} />
          {mat}
        </mesh>
      ) : (
        <RoundedBox args={[it.w * S, h, it.d * S]} radius={Math.min(0.03, (Math.min(it.w, it.d, it.h) * S) / 4)} smoothness={3} position={[0, h / 2, 0]} castShadow receiveShadow>
          {mat}
        </RoundedBox>
      )}
    </group>
  )
}

type CamPreset = 'orbit' | 'top' | 'eye'

function CameraRig({ room, preset, n }: { room: RoomData; preset: CamPreset; n: number }) {
  const camera = useThree((s) => s.camera)
  const c = useThree((s) => s.controls) as OrbitControlsImpl | null
  useEffect(() => {
    const { points } = wallPoints(room.walls)
    if (points.length < 3) return
    const b = bounds(points)
    const cx = ((b.minX + b.maxX) / 2) * S, cz = ((b.minY + b.maxY) / 2) * S
    const size = Math.max(b.maxX - b.minX, b.maxY - b.minY) * S
    if (preset === 'top') camera.position.set(cx, size * 1.6 + 2, cz + 0.01)
    else if (preset === 'eye') camera.position.set(b.minX * S + 0.4, 1.6, b.maxY * S - 0.4)
    else camera.position.set(cx + size * 0.7, size * 0.9 + 1, cz + size * 0.95)
    if (c) {
      c.target.set(cx, preset === 'eye' ? 1.2 : 0, cz)
      c.update()
    } else camera.lookAt(cx, 0, cz)
  }, [preset, n, room.walls, camera, c])
  return null
}

export default function Plan3D({ room, items, selected, flagged, onSelect }: Props) {
  const [cam, setCam] = useState<{ preset: CamPreset; n: number }>({ preset: 'orbit', n: 0 })
  const preset = cam.preset
  const setPreset = (p: CamPreset) => setCam((c) => ({ preset: p, n: c.n + 1 }))
  return (
    <>
      <Canvas shadows dpr={[1, 2]} camera={{ fov: 50, near: 0.05, far: 200, position: [6, 6, 8] }} onPointerMissed={() => onSelect(null)} style={{ background: '#e9e4da' }}>
        <hemisphereLight args={['#ffffff', '#b9a98f', 0.9]} />
        <directionalLight position={[8, 12, 6]} intensity={1.1} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-10} shadow-camera-right={10} shadow-camera-top={10} shadow-camera-bottom={-10} />
        <Floor room={room} />
        <Walls room={room} />
        {items.map((it) => (
          <Furniture key={it.id} it={it} selected={it.id === selected} flag={flagged?.get(it.id)} onSelect={onSelect} />
        ))}
        <OrbitControls makeDefault maxPolarAngle={Math.PI / 2 - 0.02} enableDamping />
        <CameraRig room={room} preset={preset} n={cam.n} />
      </Canvas>
      <div className="floating br">
        <button className={`btn small ${preset === 'orbit' ? 'active' : ''}`} onClick={() => setPreset('orbit')}>Overview</button>
        <button className={`btn small ${preset === 'top' ? 'active' : ''}`} onClick={() => setPreset('top')}>Top</button>
        <button className={`btn small ${preset === 'eye' ? 'active' : ''}`} onClick={() => setPreset('eye')}>Eye level</button>
      </div>
    </>
  )
}
