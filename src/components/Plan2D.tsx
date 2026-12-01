import { useEffect, useMemo, useRef, useState } from 'react'
import {
  add, bounds, clearanceZone, DEG, itemCorners, mul, openingGeometry, snapToWall, sub, wallPoints, wallSegments, type WallSeg,
} from '../geometry'
import type { Item, RoomData, Vec } from '../types'

interface Props {
  room: RoomData
  items?: Item[]
  selected?: string | null
  flagged?: Map<string, 'error' | 'warn' | 'info'>
  showClearance?: boolean
  snap?: boolean
  readOnly?: boolean
  showWallNumbers?: boolean
  onSelect?: (id: string | null) => void
  onDragStart?: () => void
  onChange?: (item: Item) => void
}

const WALL = 10

function offsetPolygon(segs: WallSeg[], dist: number): Vec[] {
  // offset each wall line outward and intersect neighbours
  return segs.map((s, i) => {
    const prev = segs[(i - 1 + segs.length) % segs.length]
    const p1 = add(prev.a, mul(prev.normal, -dist)), d1 = prev.dir
    const p2 = add(s.a, mul(s.normal, -dist)), d2 = s.dir
    const den = d1.x * d2.y - d1.y * d2.x
    if (Math.abs(den) < 1e-6) return p2
    const t = ((p2.x - p1.x) * d2.y - (p2.y - p1.y) * d2.x) / den
    return add(p1, mul(d1, t))
  })
}

const path = (pts: Vec[]) => (pts.length ? `M${pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('L')}Z` : '')
const fmt = (cm: number) => (cm >= 100 ? `${(cm / 100).toFixed(2)} m` : `${Math.round(cm)} cm`)

export default function Plan2D({
  room, items = [], selected, flagged, showClearance = true, snap = true, readOnly, showWallNumbers, onSelect, onDragStart, onChange,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const { points } = useMemo(() => wallPoints(room.walls), [room.walls])
  const segs = useMemo(() => wallSegments(room), [room])
  const outer = useMemo(() => (segs.length >= 3 ? offsetPolygon(segs, WALL) : []), [segs])
  const opens = useMemo(() => openingGeometry(room), [room])
  const b = useMemo(() => (points.length ? bounds(outer.length ? outer : points) : { minX: 0, minY: 0, maxX: 400, maxY: 300 }), [points, outer])
  const pad = 70
  const fit = useMemo(() => ({ x: b.minX - pad, y: b.minY - pad, w: b.maxX - b.minX + pad * 2, h: b.maxY - b.minY + pad * 2 }), [b])
  const [view, setView] = useState(fit)
  const fitKey = `${Math.round(fit.x)},${Math.round(fit.y)},${Math.round(fit.w)},${Math.round(fit.h)}`
  useEffect(() => setView(fit), [fitKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const drag = useRef<
    | { kind: 'move'; id: string; offset: Vec; item: Item; moved: boolean }
    | { kind: 'rotate'; id: string; item: Item }
    | { kind: 'pan'; start: Vec; view: typeof view; client: Vec }
    | null
  >(null)
  const pointers = useRef(new Map<number, Vec>())
  const pinch = useRef<{ dist: number; view: typeof view } | null>(null)

  const toSvg = (e: { clientX: number; clientY: number }): Vec => {
    const svg = svgRef.current!
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse())
    return { x: p.x, y: p.y }
  }

  const onItemDown = (e: React.PointerEvent, it: Item, kind: 'move' | 'rotate') => {
    e.stopPropagation()
    onSelect?.(it.id)
    if (readOnly) return
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    const p = toSvg(e)
    onDragStart?.()
    drag.current = kind === 'move' ? { kind, id: it.id, offset: sub({ x: it.x, y: it.y }, p), item: it, moved: false } : { kind, id: it.id, item: it }
  }

  const onBgDown = (e: React.PointerEvent) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    if (pointers.current.size === 2) {
      const [a, c] = [...pointers.current.values()]
      pinch.current = { dist: Math.hypot(a.x - c.x, a.y - c.y), view }
      drag.current = null
      return
    }
    onSelect?.(null)
    drag.current = { kind: 'pan', start: toSvg(e), view, client: { x: e.clientX, y: e.clientY } }
  }

  const onMove = (e: React.PointerEvent) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch.current && pointers.current.size === 2) {
      const [a, c] = [...pointers.current.values()]
      const k = pinch.current.dist / Math.max(10, Math.hypot(a.x - c.x, a.y - c.y))
      const v = pinch.current.view
      const cx = v.x + v.w / 2, cy = v.y + v.h / 2
      setView({ x: cx - (v.w * k) / 2, y: cy - (v.h * k) / 2, w: v.w * k, h: v.h * k })
      return
    }
    const d = drag.current
    if (!d) return
    if (d.kind === 'pan') {
      const svg = svgRef.current!
      const scale = d.view.w / svg.clientWidth
      const sx = Math.max(scale, d.view.h / svg.clientHeight)
      setView({ ...d.view, x: d.view.x - (e.clientX - d.client.x) * sx, y: d.view.y - (e.clientY - d.client.y) * sx })
      return
    }
    const p = toSvg(e)
    if (d.kind === 'move') {
      d.moved = true
      let next: Item = { ...d.item, x: p.x + d.offset.x, y: p.y + d.offset.y }
      if (snap && !e.shiftKey) {
        next = { ...next, x: Math.round(next.x), y: Math.round(next.y) }
        if (next.category !== 'rug') next = snapToWall(room, next)
      }
      onChange?.(next)
    } else {
      const ang = Math.atan2(p.y - d.item.y, p.x - d.item.x) / DEG + 90
      let rot = ((ang % 360) + 360) % 360
      if (!e.shiftKey) rot = Math.round(rot / 15) * 15 % 360
      onChange?.({ ...d.item, rot })
    }
  }

  const onUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId)
    if (pointers.current.size < 2) pinch.current = null
    drag.current = null
  }

  const onWheel = (e: React.WheelEvent) => {
    const p = toSvg(e)
    const k = Math.exp(e.deltaY * 0.0015)
    setView((v) => {
      const w = Math.min(Math.max(v.w * k, 100), 5000)
      const kk = w / v.w
      return { x: p.x - (p.x - v.x) * kk, y: p.y - (p.y - v.y) * kk, w, h: v.h * kk }
    })
  }
  const zoom = (k: number) =>
    setView((v) => ({ x: v.x + (v.w * (1 - k)) / 2, y: v.y + (v.h * (1 - k)) / 2, w: v.w * k, h: v.h * k }))

  const sorted = [...items].sort((a, b2) => (a.category === 'rug' ? -1 : 0) - (b2.category === 'rug' ? -1 : 0) || a.elevation - b2.elevation)
  const fontSize = Math.max(9, Math.min(16, view.w / 60))

  return (
    <>
      <svg
        ref={svgRef}
        className="plan2d"
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={onBgDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onWheel={onWheel}
        role="img"
        aria-label="Floor plan"
      >
        <defs>
          <pattern id="grid" width="50" height="50" patternUnits="userSpaceOnUse">
            <path d="M50 0H0V50" fill="none" stroke="#000" strokeOpacity="0.07" strokeWidth="1" />
          </pattern>
          <pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="8" stroke="#b4443a" strokeOpacity="0.35" strokeWidth="3" />
          </pattern>
        </defs>
        {points.length >= 3 && (
          <>
            <path d={path(points)} fill={room.floorColor} fillOpacity={0.35} />
            <path d={path(points)} fill="url(#grid)" />
            {/* door swings & walkways */}
            {opens.map((og) =>
              og.swingPoly ? (
                <path key={og.opening.id + 's'} d={path(og.swingPoly)} fill="#3b6ea8" fillOpacity={0.07} stroke="#3b6ea8" strokeOpacity={0.5} strokeDasharray="6 4" strokeWidth={1.5} />
              ) : null,
            )}
            {/* walls */}
            <path d={path(outer) + path([...points].reverse())} fill="#4a4f4c" fillRule="evenodd" />
            {opens.map((og) => {
              const o = og.opening
              const n = og.wall.normal
              const gap = [add(og.a, mul(n, 1)), add(og.b, mul(n, 1)), add(og.b, mul(n, -WALL - 1)), add(og.a, mul(n, -WALL - 1))]
              const mid = mul(add(og.a, og.b), 0.5)
              return (
                <g key={o.id}>
                  <path d={path(gap)} fill={o.type === 'window' ? '#dbe9f5' : '#efe9de'} />
                  {o.type === 'window' && (
                    <>
                      <line x1={og.a.x - n.x * 3} y1={og.a.y - n.y * 3} x2={og.b.x - n.x * 3} y2={og.b.y - n.y * 3} stroke="#3b6ea8" strokeWidth={1.5} />
                      <line x1={og.a.x - n.x * 7} y1={og.a.y - n.y * 7} x2={og.b.x - n.x * 7} y2={og.b.y - n.y * 7} stroke="#3b6ea8" strokeWidth={1.5} />
                    </>
                  )}
                  {o.type === 'door' && (() => {
                    const dirIn = o.swing === 'in' ? n : mul(n, -1)
                    const tip = add(og.hingePt, mul(dirIn, o.width))
                    return <line x1={og.hingePt.x} y1={og.hingePt.y} x2={tip.x} y2={tip.y} stroke="#3b6ea8" strokeWidth={3} strokeLinecap="round" />
                  })()}
                  {showWallNumbers && (
                    <text x={mid.x + n.x * 18} y={mid.y + n.y * 18} fontSize={fontSize * 0.8} textAnchor="middle" dominantBaseline="middle" fill="#3b6ea8">
                      {o.type === 'window' ? 'Window' : o.type === 'door' ? 'Door' : 'Opening'} {Math.round(o.width)}
                    </text>
                  )}
                </g>
              )
            })}
            {/* wall lengths */}
            {segs.map((s) => {
              const mid = mul(add(s.a, s.b), 0.5)
              const pos = add(mid, mul(s.normal, -WALL - fontSize * 1.2))
              let ang = s.angle
              if (ang > 90 || ang < -90) ang += 180
              return (
                <text key={s.index} x={pos.x} y={pos.y} fontSize={fontSize} textAnchor="middle" dominantBaseline="middle" fill="#59605c" transform={`rotate(${ang} ${pos.x} ${pos.y})`}>
                  {showWallNumbers ? `${s.index + 1}: ` : ''}
                  {fmt(s.length)}
                </text>
              )
            })}
            {showWallNumbers && points.length > 0 && <circle cx={points[0].x} cy={points[0].y} r={6} fill="#b4443a"><title>Start corner</title></circle>}
          </>
        )}

        {/* clearance zones */}
        {showClearance &&
          items.map((it) => {
            const z = clearanceZone(it)
            return z ? <path key={it.id + 'c'} d={path(z)} fill="#2f5d50" fillOpacity={selected === it.id ? 0.12 : 0.05} stroke="#2f5d50" strokeOpacity={0.35} strokeDasharray="4 4" pointerEvents="none" /> : null
          })}

        {sorted.map((it) => {
          const flag = flagged?.get(it.id)
          const isSel = it.id === selected
          const stroke = flag === 'error' ? '#b4443a' : isSel ? '#2f5d50' : flag === 'warn' ? '#b7791f' : '#333'
          const showLabel = Math.min(it.w, it.d) > view.w / 40
          return (
            <g key={it.id} className="item" transform={`translate(${it.x} ${it.y}) rotate(${it.rot})`} onPointerDown={(e) => onItemDown(e, it, 'move')}>
              {it.round ? (
                <ellipse rx={it.w / 2} ry={it.d / 2} fill={it.color} fillOpacity={it.category === 'rug' ? 0.55 : 0.92} stroke={stroke} strokeWidth={isSel ? 3 : 1.5} strokeDasharray={it.elevation > 0 ? '6 3' : undefined} />
              ) : (
                <rect x={-it.w / 2} y={-it.d / 2} width={it.w} height={it.d} rx={2} fill={it.color} fillOpacity={it.category === 'rug' ? 0.55 : 0.92} stroke={stroke} strokeWidth={isSel ? 3 : 1.5} strokeDasharray={it.elevation > 0 ? '6 3' : undefined} />
              )}
              {flag === 'error' && <rect x={-it.w / 2} y={-it.d / 2} width={it.w} height={it.d} fill="url(#hatch)" pointerEvents="none" />}
              {/* front marker */}
              {it.category !== 'rug' && !it.round && <line x1={-it.w / 2 + 4} y1={it.d / 2 - 3} x2={it.w / 2 - 4} y2={it.d / 2 - 3} stroke="#000" strokeOpacity={0.25} strokeWidth={2} pointerEvents="none" />}
              {showLabel && (
                <g transform={`rotate(${-it.rot})`} pointerEvents="none">
                  <text textAnchor="middle" fontSize={fontSize * 0.85} fill="#1d1d1d" stroke="#fff" strokeWidth={3} paintOrder="stroke" dy={-fontSize * 0.2}>
                    {it.name.length > 22 ? it.name.slice(0, 21) + '…' : it.name}
                  </text>
                  <text textAnchor="middle" fontSize={fontSize * 0.7} fill="#444" stroke="#fff" strokeWidth={3} paintOrder="stroke" dy={fontSize * 0.75}>
                    {Math.round(it.w)}×{Math.round(it.d)}
                  </text>
                </g>
              )}
              {isSel && !readOnly && (
                <g onPointerDown={(e) => onItemDown(e, it, 'rotate')} style={{ cursor: 'alias' }}>
                  <line x1={0} y1={-it.d / 2} x2={0} y2={-it.d / 2 - 28} stroke="#2f5d50" strokeWidth={2} />
                  <circle cx={0} cy={-it.d / 2 - 34} r={Math.max(8, fontSize * 0.7)} fill="#fff" stroke="#2f5d50" strokeWidth={2.5} />
                  <title>Drag to rotate (hold Shift for free rotation)</title>
                </g>
              )}
            </g>
          )
        })}
        {/* selection outline on top */}
        {selected && (() => {
          const it = items.find((i) => i.id === selected)
          return it ? <path d={path(itemCorners(it, 4))} fill="none" stroke="#2f5d50" strokeWidth={1.5} strokeDasharray="5 4" pointerEvents="none" /> : null
        })()}
      </svg>
      <div className="floating br">
        <button className="btn small" onClick={() => zoom(0.8)} aria-label="Zoom in">＋</button>
        <button className="btn small" onClick={() => zoom(1.25)} aria-label="Zoom out">－</button>
        <button className="btn small" onClick={() => setView(fit)}>Fit</button>
      </div>
    </>
  )
}
