import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { uid } from '../backend'
import { bounds, convexOverlap, itemCorners, layoutHints, outsideRoom, wallPoints } from '../geometry'
import type { NewItem } from '../furniture'
import { useShallow } from 'zustand/react/shallow'
import { useStore } from '../store'
import type { Item, Plan, Room } from '../types'
import Catalog from './Catalog'
import Plan2D from './Plan2D'

const Plan3D = lazy(() => import('./Plan3D'))

type ViewMode = '2d' | '3d' | 'split'

function findSpot(room: Room, items: Item[], it: Omit<Item, 'x' | 'y'>): { x: number; y: number } {
  const poly = wallPoints(room.data.walls).points
  const b = bounds(poly)
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2
  const candidates: { x: number; y: number; dist: number }[] = []
  for (let x = b.minX; x <= b.maxX; x += 10) for (let y = b.minY; y <= b.maxY; y += 10) candidates.push({ x, y, dist: Math.hypot(x - cx, y - cy) })
  candidates.sort((a, c) => a.dist - c.dist)
  const solid = items.filter((o) => o.category !== 'rug')
  for (const { x, y } of candidates) {
    const corners = itemCorners({ ...it, x, y })
    if (outsideRoom(corners, poly)) continue
    if (it.category !== 'rug' && solid.some((o) => convexOverlap(corners, itemCorners(o)))) continue
    return { x, y }
  }
  return { x: cx, y: cy }
}

export default function Planner({ room, plan }: { room: Room; plan: Plan | null }) {
  const plans = useStore(useShallow((s) => s.plans.filter((p) => p.room_id === room.id)))
  const selected = useStore((s) => s.selected)
  const select = useStore((s) => s.select)
  const setItems = useStore((s) => s.setItems)
  const pushHistory = useStore((s) => s.pushHistory)
  const addPlan = useStore((s) => s.addPlan)
  const selectPlan = useStore((s) => s.selectPlan)
  const renamePlan = useStore((s) => s.renamePlan)
  const deletePlan = useStore((s) => s.deletePlan)
  const undoPlan = useStore((s) => s.undoPlan)
  const redoPlan = useStore((s) => s.redoPlan)
  const canUndo = useStore((s) => (plan ? (s.undo[plan.id]?.length ?? 0) > 0 : false))
  const canRedo = useStore((s) => (plan ? (s.redo[plan.id]?.length ?? 0) > 0 : false))
  const photos = useStore(useShallow((s) => s.photos.filter((p) => p.room_id === room.id)))
  const photoUrls = useStore((s) => s.photoUrls)
  const [mode, setMode] = useState<ViewMode>(() => (window.innerWidth < 760 ? '2d' : 'split'))
  const [showClearance, setShowClearance] = useState(true)
  const [snap, setSnap] = useState(true)
  const [photoOpen, setPhotoOpen] = useState<string | null>(null)

  const items = useMemo(() => plan?.items ?? [], [plan])
  const hints = useMemo(() => layoutHints(room.data, items), [room.data, items])
  const flagged = useMemo(() => {
    const m = new Map<string, 'error' | 'warn' | 'info'>()
    const rank = { error: 3, warn: 2, info: 1 }
    for (const h of hints) for (const id of h.itemIds) if (!m.has(id) || rank[h.level] > rank[m.get(id)!]) m.set(id, h.level)
    return m
  }, [hints])
  const sel = items.find((i) => i.id === selected) ?? null

  const update = (it: Item, history = false) => plan && setItems(plan.id, (list) => list.map((x) => (x.id === it.id ? it : x)), { history })
  const remove = (id: string) => {
    if (!plan) return
    setItems(plan.id, (list) => list.filter((x) => x.id !== id))
    select(null)
  }
  const add = (n: NewItem) => {
    if (!plan) return
    const base = { ...n, id: uid(), rot: 0 }
    const spot = findSpot(room, items, base)
    const it: Item = { ...base, ...spot }
    setItems(plan.id, (list) => [...list, it])
    select(it.id)
  }
  const duplicate = (it: Item) => {
    if (!plan) return
    const copy = { ...it, id: uid(), name: it.name }
    const spot = findSpot(room, items, copy)
    setItems(plan.id, (list) => [...list, { ...copy, ...spot }])
    select(copy.id)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !plan) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redoPlan(plan.id)
        else undoPlan(plan.id)
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        redoPlan(plan.id)
        return
      }
      if (!sel) return
      const step = e.shiftKey ? 10 : 1
      if (e.key === 'Delete' || e.key === 'Backspace') remove(sel.id)
      else if (e.key === 'r' || e.key === 'R') update({ ...sel, rot: (sel.rot + (e.shiftKey ? -90 : 90) + 360) % 360 }, true)
      else if (e.key === 'ArrowLeft') update({ ...sel, x: sel.x - step }, true)
      else if (e.key === 'ArrowRight') update({ ...sel, x: sel.x + step }, true)
      else if (e.key === 'ArrowUp') update({ ...sel, y: sel.y - step }, true)
      else if (e.key === 'ArrowDown') update({ ...sel, y: sel.y + step }, true)
      else if (e.key === 'Escape') select(null)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!plan) {
    return (
      <div className="empty">
        <p>No layout for this room yet.</p>
        <button className="btn primary" onClick={() => addPlan(room.id, 'Layout A')}>Start a layout</button>
      </div>
    )
  }

  const total = items.reduce((s, i) => s + (i.ikea?.price ?? 0), 0)
  const nonVegan = items.filter((i) => i.ikea?.vegan === false || (i.ikea?.flags?.length ?? 0) > 0)
  const nextName = () => `Layout ${String.fromCharCode(65 + plans.length)}`

  return (
    <div className="planner">
      <aside className="left">
        <Catalog onAdd={add} />
      </aside>

      <div className="viewport">
        <div className="view-toolbar">
          <select value={plan.id} onChange={(e) => selectPlan(e.target.value)} style={{ width: 'auto' }} aria-label="Layout">
            {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button className="btn small" onClick={() => { const n = prompt('Rename layout', plan.name); if (n) renamePlan(plan.id, n) }}>Rename</button>
          <button className="btn small" onClick={() => addPlan(room.id, nextName(), items)} title="Copy this layout to try an alternative">Duplicate</button>
          <button className="btn small" onClick={() => addPlan(room.id, nextName())}>New</button>
          {plans.length > 1 && <button className="btn small danger" onClick={() => confirm(`Delete ${plan.name}?`) && deletePlan(plan.id)}>Delete</button>}
          <span className="grow" />
          <button className="btn small" disabled={!canUndo} onClick={() => undoPlan(plan.id)} title="Undo (Ctrl+Z)">↶</button>
          <button className="btn small" disabled={!canRedo} onClick={() => redoPlan(plan.id)} title="Redo (Ctrl+Shift+Z)">↷</button>
          <label className="toggle"><input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} />Snap</label>
          <label className="toggle"><input type="checkbox" checked={showClearance} onChange={(e) => setShowClearance(e.target.checked)} />Space</label>
          <div className="row" style={{ gap: 2 }}>
            {(['2d', 'split', '3d'] as ViewMode[]).map((m) => (
              <button key={m} className={`btn small ${mode === m ? 'active' : ''}`} onClick={() => setMode(m)}>{m === 'split' ? '2D+3D' : m.toUpperCase()}</button>
            ))}
          </div>
        </div>
        <div className={`views ${mode === 'split' ? 'split' : ''}`}>
          {mode !== '3d' && (
            <div>
              <Plan2D
                room={room.data}
                items={items}
                selected={selected}
                flagged={flagged}
                showClearance={showClearance}
                snap={snap}
                onSelect={select}
                onDragStart={() => pushHistory(plan.id)}
                onChange={(it) => update(it)}
              />
              {items.length === 0 && (
                <div className="floating tl" style={{ maxWidth: 260 }}>
                  <div className="card small">Add furniture from the left. Drag to move, use the round handle to rotate, and press R to turn 90°. Shift turns off snapping.</div>
                </div>
              )}
            </div>
          )}
          {mode !== '2d' && (
            <div>
              <Suspense fallback={<div className="empty">Loading 3D…</div>}>
                <Plan3D room={room.data} items={items} selected={selected} flagged={flagged} onSelect={select} />
              </Suspense>
            </div>
          )}
        </div>
      </div>

      <aside className="right">
        {sel ? (
          <Inspector it={sel} onChange={(it) => update(it, true)} onDelete={() => remove(sel.id)} onDuplicate={() => duplicate(sel)} />
        ) : (
          <div className="stack" style={{ gap: 6 }}>
            <h3>In this layout</h3>
            {items.length === 0 && <div className="muted small">Nothing yet.</div>}
            <div className="item-list">
              {items.map((i) => (
                <button key={i.id} onClick={() => select(i.id)}>
                  <span className="swatch" style={{ background: i.color }} />
                  <span className="grow">{i.name}</span>
                  {flagged.get(i.id) && <span className={`badge ${flagged.get(i.id) === 'error' ? 'nonvegan' : ''}`}>!</span>}
                </button>
              ))}
            </div>
            {total > 0 && <div className="totals"><span>IKEA total</span><strong>{total.toLocaleString('da-DK')} kr.</strong></div>}
            {nonVegan.length > 0 && <div className="small" style={{ color: 'var(--danger)' }}>Contains animal materials: {nonVegan.map((i) => i.name).join(', ')}</div>}
          </div>
        )}

        <div className="stack" style={{ gap: 6 }}>
          <h3>Checks {hints.length ? `(${hints.length})` : ''}</h3>
          {hints.length === 0 ? (
            <div className="muted small">{items.length ? 'Everything fits, and doors and walkways are clear.' : 'Checks for overlaps, door swings and walking space show up here.'}</div>
          ) : (
            <div className="hints">
              {hints.slice(0, 30).map((h, i) => (
                <button key={i} className={`hint ${h.level}`} onClick={() => select(h.itemIds[0])}>
                  <span className="dot" />
                  <span>{h.text}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {photos.length > 0 && (
          <div className="stack" style={{ gap: 6 }}>
            <h3>Room photos</h3>
            <div className="photos" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
              {photos.map((p) => (
                <div key={p.id} className="photo" onClick={() => setPhotoOpen(photoUrls[p.path] ?? null)}>
                  {photoUrls[p.path] && <img src={photoUrls[p.path]} alt={p.caption ?? ''} loading="lazy" />}
                </div>
              ))}
            </div>
          </div>
        )}
      </aside>
      {photoOpen && <div className="lightbox" onClick={() => setPhotoOpen(null)}><img src={photoOpen} alt="" /></div>}
    </div>
  )
}

function Num({ label, value, onChange, step = 1, min }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type="number" value={Math.round(value * 10) / 10} step={step} min={min} onChange={(e) => e.target.value !== '' && onChange(+e.target.value)} />
    </label>
  )
}

function Inspector({ it, onChange, onDelete, onDuplicate }: { it: Item; onChange: (it: Item) => void; onDelete: () => void; onDuplicate: () => void }) {
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row">
        <h3 className="grow">Selected</h3>
        <button className="btn small" onClick={onDuplicate}>Copy</button>
        <button className="btn small danger" onClick={onDelete}>Remove</button>
      </div>
      {it.ikea?.image && (
        <div className="row">
          <img src={it.ikea.image} alt="" style={{ width: 56, height: 56, objectFit: 'contain', background: '#f5f5f5', borderRadius: 6 }} />
          <div className="small">
            <a href={it.ikea.url} target="_blank" rel="noreferrer">Open on IKEA.dk</a>
            {it.ikea.price != null && <div>{it.ikea.price.toLocaleString('da-DK')} kr.</div>}
            {it.ikea.vegan === true && <span className="badge vegan">vegan materials</span>}
            {it.ikea.vegan === false && <span className="badge nonvegan">{it.ikea.flags?.join(', ')}</span>}
          </div>
        </div>
      )}
      <div className="inspector">
        <label className="field full"><span>Name</span><input type="text" value={it.name} onChange={(e) => onChange({ ...it, name: e.target.value })} /></label>
        <Num label="Width cm" value={it.w} min={1} onChange={(w) => onChange({ ...it, w })} />
        <Num label="Depth cm" value={it.d} min={1} onChange={(d) => onChange({ ...it, d })} />
        <Num label="Height cm" value={it.h} min={0} onChange={(h) => onChange({ ...it, h })} />
        <Num label="Off floor cm" value={it.elevation} min={0} onChange={(elevation) => onChange({ ...it, elevation })} />
        <Num label="Rotation °" value={it.rot} step={15} onChange={(rot) => onChange({ ...it, rot: ((rot % 360) + 360) % 360 })} />
        <Num label="Space in front cm" value={it.clearance} min={0} step={5} onChange={(clearance) => onChange({ ...it, clearance })} />
        <label className="field"><span>Colour</span><input type="color" value={it.color} onChange={(e) => onChange({ ...it, color: e.target.value })} /></label>
        <label className="toggle" style={{ marginTop: 18 }}><input type="checkbox" checked={!!it.round} onChange={(e) => onChange({ ...it, round: e.target.checked })} /> Round</label>
        <label className="field full"><span>Note</span><input type="text" value={it.note ?? ''} placeholder="e.g. need to measure the stairs" onChange={(e) => onChange({ ...it, note: e.target.value })} /></label>
      </div>
      {it.ikea?.materials && <details className="small"><summary>Materials</summary><p className="muted">{it.ikea.materials}</p></details>}
      <div className="muted small">Arrow keys nudge 1 cm (Shift: 10 cm). R rotates 90°. Delete removes.</div>
    </div>
  )
}
