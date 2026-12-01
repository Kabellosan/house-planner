import { describe, expect, it } from 'vitest'
import { area, layoutHints, lShapeWalls, openingGeometry, rectangleWalls, snapToWall, wallPoints, wallSegments } from './geometry'
import type { Item, RoomData } from './types'

const room = (extra: Partial<RoomData> = {}): RoomData => ({
  walls: rectangleWalls(400, 300), height: 250, openings: [], floorColor: '#ccc', wallColor: '#fff', notes: '', ...extra,
})
const item = (p: Partial<Item>): Item => ({
  id: Math.random().toString(), name: 'Thing', category: 'other', w: 100, d: 50, h: 80, x: 200, y: 150, rot: 0,
  elevation: 0, clearance: 0, color: '#999', ...p,
})

describe('room geometry', () => {
  it('closes a rectangle', () => {
    const { points, gap } = wallPoints(rectangleWalls(400, 300))
    expect(gap).toBeLessThan(1e-6)
    expect(area(points)).toBeCloseTo(120000)
  })
  it('closes an L shape', () => {
    const { points, gap } = wallPoints(lShapeWalls(500, 300, 200, 150))
    expect(gap).toBeLessThan(1e-6)
    expect(area(points)).toBeCloseTo(500 * 300 + 300 * 150)
  })
  it('inward normals point into the room', () => {
    const segs = wallSegments(room())
    expect(segs[0].normal.y).toBeCloseTo(1) // top wall -> down
    expect(segs[1].normal.x).toBeCloseTo(-1) // right wall -> left
  })
  it('inward normals work for counter-clockwise walks too', () => {
    const segs = wallSegments(room({ walls: rectangleWalls(400, 300).map((w) => ({ ...w, turn: -90 })) }))
    expect(segs[0].normal.y).toBeCloseTo(-1)
  })
})

describe('hints', () => {
  it('detects overlap and ignores rugs', () => {
    const a = item({ name: 'Sofa' }), b = item({ name: 'Table', x: 250 }), r = item({ name: 'Rug', category: 'rug', w: 300, d: 200 })
    const hints = layoutHints(room(), [a, b, r])
    expect(hints.filter((h) => h.text.includes('overlap'))).toHaveLength(1)
  })
  it('wall shelf above a desk does not overlap', () => {
    const desk = item({ name: 'Desk', h: 75 }), shelf = item({ name: 'Shelf', elevation: 150, h: 30 })
    expect(layoutHints(room(), [desk, shelf])).toHaveLength(0)
  })
  it('detects items through walls, but flush is fine', () => {
    expect(layoutHints(room(), [item({ x: 20 })])[0].text).toContain('wall')
    expect(layoutHints(room(), [item({ x: 50, y: 25 })])).toHaveLength(0)
  })
  it('flags door swing', () => {
    const r = room({ openings: [{ id: 'd', type: 'door', wall: 0, offset: 50, width: 80, height: 205, sill: 0, hinge: 'start', swing: 'in' }] })
    const og = openingGeometry(r)[0]
    expect(og.swingPoly!.every((p) => p.y >= -1e-6)).toBe(true)
    const hints = layoutHints(r, [item({ x: 100, y: 50, w: 60, d: 40 })])
    expect(hints[0].text).toContain('door swing')
  })
  it('flags clearance', () => {
    const bed = item({ name: 'Bed', w: 160, d: 200, x: 200, y: 150, clearance: 60 })
    const hints = layoutHints(room(), [bed])
    expect(hints[0].text).toContain('wall is closer')
  })
})

describe('snap', () => {
  it('snaps an item back-to-wall', () => {
    const s = snapToWall(room(), item({ x: 200, y: 40, d: 50, rot: 10 }))
    expect(s.y).toBeCloseTo(25)
    expect(s.rot).toBe(0)
    const r = snapToWall(room(), item({ x: 360, y: 150, d: 50, rot: 80 }))
    expect(r.x).toBeCloseTo(375)
    expect(r.rot).toBe(90)
  })
  it('keeps a sideways bed sideways and snaps into a corner', () => {
    const s = snapToWall(room(), item({ x: 110, y: 90, w: 160, d: 200, rot: 90 }))
    expect(s.rot).toBe(90)
    expect(s.x).toBeCloseTo(100) // 200 deep, rotated -> 100 half extent in x
    expect(s.y).toBeCloseTo(80)
  })
})
