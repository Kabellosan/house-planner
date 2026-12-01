import type { Item, Opening, RoomData, Vec, Wall } from './types'

export const DEG = Math.PI / 180

export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y })
export const mul = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k })
export const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y
export const cross = (a: Vec, b: Vec) => a.x * b.y - a.y * b.x
export const len = (a: Vec) => Math.hypot(a.x, a.y)
export const rotate = (v: Vec, deg: number): Vec => {
  const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG)
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c }
}

/**
 * Walk the walls starting at (0,0) heading east (+x). Screen coordinates: y grows downwards,
 * so turning right (+90) heads south. Returns the corner points (one per wall start) and
 * the closing gap (how far the walk ends from where it started).
 */
export function wallPoints(walls: Wall[]): { points: Vec[]; gap: number; end: Vec } {
  let p: Vec = { x: 0, y: 0 }
  let heading = 0
  const points: Vec[] = []
  for (const w of walls) {
    points.push(p)
    p = add(p, mul({ x: Math.cos(heading * DEG), y: Math.sin(heading * DEG) }, w.length))
    heading += w.turn
  }
  return { points, gap: len(p), end: p }
}

export function signedArea(poly: Vec[]) {
  let a = 0
  for (let i = 0; i < poly.length; i++) a += cross(poly[i], poly[(i + 1) % poly.length])
  return a / 2
}

export function area(poly: Vec[]) {
  return Math.abs(signedArea(poly))
}

export interface WallSeg {
  index: number
  a: Vec
  b: Vec
  dir: Vec // unit direction a->b
  normal: Vec // unit normal pointing into the room
  length: number
  angle: number // degrees of dir
}

/** Wall segments of the room polygon, with inward normals. */
export function wallSegments(room: RoomData): WallSeg[] {
  const { points } = wallPoints(room.walls)
  if (points.length < 3) return []
  const cw = signedArea(points) > 0 // in y-down coords, positive area == clockwise on screen
  return points.map((a, i) => {
    const b = points[(i + 1) % points.length]
    const v = sub(b, a)
    const l = len(v) || 1
    const dir = mul(v, 1 / l)
    // right-hand normal in y-down coords is (-dy, dx)
    const right = { x: -dir.y, y: dir.x }
    const normal = cw ? right : mul(right, -1)
    return { index: i, a, b, dir, normal, length: l, angle: Math.atan2(dir.y, dir.x) / DEG }
  })
}

export function bounds(points: Vec[]) {
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y)
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) }
}

export function pointInPolygon(p: Vec, poly: Vec[]) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

function segmentsIntersect(p1: Vec, p2: Vec, p3: Vec, p4: Vec) {
  const d1 = cross(sub(p4, p3), sub(p1, p3))
  const d2 = cross(sub(p4, p3), sub(p2, p3))
  const d3 = cross(sub(p2, p1), sub(p3, p1))
  const d4 = cross(sub(p2, p1), sub(p4, p1))
  return d1 * d2 < 0 && d3 * d4 < 0
}

/** Corners of an item's footprint (clockwise on screen), optionally grown by `pad` cm. */
export function itemCorners(it: Pick<Item, 'x' | 'y' | 'w' | 'd' | 'rot'>, pad = 0): Vec[] {
  const hw = it.w / 2 + pad, hd = it.d / 2 + pad
  return [
    { x: -hw, y: -hd }, { x: hw, y: -hd }, { x: hw, y: hd }, { x: -hw, y: hd },
  ].map((c) => add(rotate(c, it.rot), { x: it.x, y: it.y }))
}

/** The free-space zone in front of an item (local +y side). */
export function clearanceZone(it: Item): Vec[] | null {
  if (!it.clearance) return null
  const hw = it.w / 2, hd = it.d / 2
  return [
    { x: -hw, y: hd }, { x: hw, y: hd }, { x: hw, y: hd + it.clearance }, { x: -hw, y: hd + it.clearance },
  ].map((c) => add(rotate(c, it.rot), { x: it.x, y: it.y }))
}

/** Separating axis test for two convex polygons. Touching edges do not count as overlap. */
export function convexOverlap(a: Vec[], b: Vec[], eps = 0.5) {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const e = sub(poly[(i + 1) % poly.length], poly[i])
      const axis = { x: -e.y, y: e.x }
      const l = len(axis)
      if (l < 1e-9) continue
      const n = mul(axis, 1 / l)
      let aMin = Infinity, aMax = -Infinity, bMin = Infinity, bMax = -Infinity
      for (const p of a) { const v = dot(p, n); aMin = Math.min(aMin, v); aMax = Math.max(aMax, v) }
      for (const p of b) { const v = dot(p, n); bMin = Math.min(bMin, v); bMax = Math.max(bMax, v) }
      if (aMax <= bMin + eps || bMax <= aMin + eps) return false
    }
  }
  return true
}

/** True if a convex shape sticks out of the (possibly concave) room polygon. */
export function outsideRoom(shape: Vec[], room: Vec[], tolerance = 1) {
  // shrink the shape slightly so items flush against a wall are fine
  const c = mul(shape.reduce((s, p) => add(s, p), { x: 0, y: 0 }), 1 / shape.length)
  const shrunk = shape.map((p) => {
    const v = sub(p, c)
    const l = len(v)
    return l < tolerance ? p : sub(p, mul(v, tolerance / l))
  })
  if (shrunk.some((p) => !pointInPolygon(p, room))) return true
  for (let i = 0; i < shrunk.length; i++) {
    for (let j = 0; j < room.length; j++) {
      if (segmentsIntersect(shrunk[i], shrunk[(i + 1) % shrunk.length], room[j], room[(j + 1) % room.length])) return true
    }
  }
  return false
}

export interface OpeningGeom {
  opening: Opening
  wall: WallSeg
  a: Vec // near edge on wall line
  b: Vec // far edge
  hingePt: Vec
  swingPoly: Vec[] | null // door swing area inside this room (quarter circle, approximated)
  frontZone: Vec[] // walkway zone in front of the opening, inside the room
}

export function openingGeometry(room: RoomData): OpeningGeom[] {
  const segs = wallSegments(room)
  const out: OpeningGeom[] = []
  for (const o of room.openings) {
    const wall = segs[o.wall]
    if (!wall) continue
    const a = add(wall.a, mul(wall.dir, o.offset))
    const b = add(wall.a, mul(wall.dir, o.offset + o.width))
    const hingePt = o.hinge === 'start' ? a : b
    const freeEnd = o.hinge === 'start' ? b : a
    let swingPoly: Vec[] | null = null
    if (o.type === 'door' && o.swing === 'in') {
      const r = o.width
      const start = sub(freeEnd, hingePt)
      const startAng = Math.atan2(start.y, start.x)
      const inward = Math.atan2(wall.normal.y, wall.normal.x)
      // sweep from the closed position (along the wall) to fully open (along the normal)
      let delta = inward - startAng
      while (delta > Math.PI) delta -= 2 * Math.PI
      while (delta < -Math.PI) delta += 2 * Math.PI
      swingPoly = [hingePt]
      const steps = 12
      for (let i = 0; i <= steps; i++) {
        const t = startAng + (delta * i) / steps
        swingPoly.push({ x: hingePt.x + Math.cos(t) * r, y: hingePt.y + Math.sin(t) * r })
      }
    }
    const depth = o.type === 'window' ? 0 : 60
    const frontZone = [a, b, add(b, mul(wall.normal, depth)), add(a, mul(wall.normal, depth))]
    out.push({ opening: o, wall, a, b, hingePt, swingPoly, frontZone })
  }
  return out
}

export type HintLevel = 'error' | 'warn' | 'info'
export interface Hint {
  level: HintLevel
  itemIds: string[]
  text: string
}

const floorItem = (it: Item) => it.category === 'rug'
const vRange = (it: Item) => [it.elevation, it.elevation + it.h] as const
const vOverlap = (a: Item, b: Item) => {
  const [a0, a1] = vRange(a), [b0, b1] = vRange(b)
  return a0 < b1 - 0.5 && b0 < a1 - 0.5
}

/** Layout hints: overlaps, items outside the room, blocked doors and windows, cramped clearances. */
export function layoutHints(room: RoomData, items: Item[]): Hint[] {
  const hints: Hint[] = []
  const poly = wallPoints(room.walls).points
  if (poly.length < 3) return hints
  const opens = openingGeometry(room)
  const corners = new Map(items.map((it) => [it.id, itemCorners(it)]))

  for (const it of items) {
    if (outsideRoom(corners.get(it.id)!, poly)) hints.push({ level: 'error', itemIds: [it.id], text: `${it.name} sticks through a wall.` })
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j]
      if (floorItem(a) || floorItem(b)) continue
      if (!vOverlap(a, b)) continue
      if (convexOverlap(corners.get(a.id)!, corners.get(b.id)!)) hints.push({ level: 'error', itemIds: [a.id, b.id], text: `${a.name} and ${b.name} overlap.` })
    }
  }
  for (const og of opens) {
    const o = og.opening
    for (const it of items) {
      if (floorItem(it)) continue
      const c = corners.get(it.id)!
      if (og.swingPoly && it.elevation < o.height && convexOverlap(c, og.swingPoly)) {
        hints.push({ level: 'error', itemIds: [it.id], text: `${it.name} is in the way of the door swing on wall ${o.wall + 1}.` })
      } else if (o.type !== 'window' && it.elevation < 200 && convexOverlap(c, og.frontZone)) {
        hints.push({ level: 'warn', itemIds: [it.id], text: `${it.name} is less than 60 cm from the ${o.type === 'door' ? 'door' : 'opening'} on wall ${o.wall + 1}.` })
      } else if (o.type === 'window' && it.elevation < o.sill + o.height && it.elevation + it.h > o.sill + 5) {
        const zone = [og.a, og.b, add(og.b, mul(og.wall.normal, 15)), add(og.a, mul(og.wall.normal, 15))]
        if (convexOverlap(c, zone)) hints.push({ level: 'info', itemIds: [it.id], text: `${it.name} covers part of the window on wall ${o.wall + 1}.` })
      }
    }
  }
  for (const it of items) {
    const z = clearanceZone(it)
    if (!z) continue
    if (outsideRoom(z, poly, 2)) {
      hints.push({ level: 'warn', itemIds: [it.id], text: `${it.name} wants ${it.clearance} cm in front, but a wall is closer.` })
      continue
    }
    for (const other of items) {
      if (other.id === it.id || floorItem(other) || other.elevation > 90) continue
      if (convexOverlap(z, corners.get(other.id)!, 2)) {
        hints.push({ level: 'warn', itemIds: [it.id, other.id], text: `${other.name} is in the ${it.clearance} cm space in front of ${it.name}.` })
      }
    }
  }
  return hints
}

/** Half-extent of an item's footprint along a unit direction. */
function extentAlong(it: Item, n: Vec) {
  const ax = rotate({ x: 1, y: 0 }, it.rot), ay = rotate({ x: 0, y: 1 }, it.rot)
  return Math.abs(dot(ax, n)) * (it.w / 2) + Math.abs(dot(ay, n)) * (it.d / 2)
}

const angleDiff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180)

/**
 * Snap an item flush against nearby walls. If it is roughly facing away from the wall
 * (within 20 degrees), its rotation is squared up too. Also snaps into corners.
 */
export function snapToWall(room: RoomData, it: Item, threshold = 25): Item {
  const segs = wallSegments(room)
  let cur = { ...it }
  const used: number[] = []
  for (let pass = 0; pass < 2; pass++) {
    let best: { s: WallSeg; gap: number } | null = null
    for (const s of segs) {
      if (used.some((u) => Math.abs(dot(segs[u].dir, s.dir)) > 0.9)) continue // skip walls parallel to one we already used
      const rel = sub({ x: cur.x, y: cur.y }, s.a)
      const t = dot(rel, s.dir)
      if (t < -20 || t > s.length + 20) continue
      const gap = dot(rel, s.normal) - extentAlong(cur, s.normal)
      if (Math.abs(gap) > threshold) continue
      if (!best || Math.abs(gap) < Math.abs(best.gap)) best = { s, gap }
    }
    if (!best) break
    const { s } = best
    used.push(s.index)
    const target = (((Math.round(Math.atan2(-s.normal.x, s.normal.y) / DEG)) % 360) + 360) % 360
    if (pass === 0 && angleDiff(cur.rot, target) <= 20) cur = { ...cur, rot: target }
    const rel = sub({ x: cur.x, y: cur.y }, s.a)
    const dist = dot(rel, s.normal)
    const e = extentAlong(cur, s.normal)
    const p = add({ x: cur.x, y: cur.y }, mul(s.normal, e - dist))
    cur = { ...cur, x: p.x, y: p.y }
  }
  return cur
}

export function roomPerimeter(room: RoomData) {
  return room.walls.reduce((s, w) => s + w.length, 0)
}

export function rectangleWalls(w: number, l: number): Wall[] {
  return [
    { length: w, turn: 90 }, { length: l, turn: 90 }, { length: w, turn: 90 }, { length: l, turn: 90 },
  ]
}

export function lShapeWalls(a: number, b: number, c: number, d: number): Wall[] {
  // a = full top, b = full right... simple L: top a, right b, bottom-right step c (in), down... kept simple
  return [
    { length: a, turn: 90 }, { length: b, turn: 90 }, { length: c, turn: -90 }, { length: d, turn: 90 },
    { length: a - c, turn: 90 }, { length: b + d, turn: 90 },
  ]
}
