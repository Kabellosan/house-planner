import { useRef, useState } from 'react'
import { uid } from '../backend'
import { area, lShapeWalls, rectangleWalls, wallPoints, wallSegments } from '../geometry'
import { useShallow } from 'zustand/react/shallow'
import { useStore } from '../store'
import type { Opening, OpeningType, Room, RoomData } from '../types'
import Plan2D from './Plan2D'

export default function RoomEditor({ room }: { room: Room }) {
  const updateRoom = useStore((s) => s.updateRoom)
  const deleteRoom = useStore((s) => s.deleteRoom)
  const setTab = useStore((s) => s.setTab)
  const d = room.data
  const set = (patch: Partial<RoomData>) => updateRoom(room.id, { data: patch })
  const { points, gap } = wallPoints(d.walls)
  const segs = wallSegments(d)
  const [shape, setShape] = useState({ w: 400, l: 350, a: 500, b: 300, c: 200, dd: 150 })

  const setWall = (i: number, patch: Partial<{ length: number; turn: number }>) => set({ walls: d.walls.map((w, j) => (j === i ? { ...w, ...patch } : w)) })
  const addWall = () => set({ walls: [...d.walls, { length: 100, turn: 90 }] })
  const removeWall = (i: number) => set({ walls: d.walls.filter((_, j) => j !== i), openings: d.openings.filter((o) => o.wall !== i).map((o) => (o.wall > i ? { ...o, wall: o.wall - 1 } : o)) })

  const addOpening = (type: OpeningType) => {
    const o: Opening = {
      id: uid(), type, wall: 0, offset: 30,
      width: type === 'window' ? 120 : type === 'door' ? 80 : 90,
      height: type === 'window' ? 120 : 205,
      sill: type === 'window' ? 90 : 0,
      hinge: 'start', swing: 'in',
    }
    set({ openings: [...d.openings, o] })
  }
  const setOpening = (id: string, patch: Partial<Opening>) => set({ openings: d.openings.map((o) => (o.id === id ? { ...o, ...patch } : o)) })

  const fixGap = () => {
    // make the last wall end exactly at the start by adjusting its length and the turn before it
    if (d.walls.length < 3) return
    const withoutLast = wallPoints(d.walls.slice(0, -1))
    const start = withoutLast.end
    const heading = d.walls.slice(0, -1).reduce((h, w) => h + w.turn, 0)
    const need = Math.atan2(-start.y, -start.x) * (180 / Math.PI)
    let delta = need - heading
    while (delta > 180) delta -= 360
    while (delta < -180) delta += 360
    const walls = d.walls.map((w) => ({ ...w }))
    walls[walls.length - 2].turn = Math.round((walls[walls.length - 2].turn + delta) * 10) / 10
    walls[walls.length - 1].length = Math.round(Math.hypot(start.x, start.y))
    set({ walls })
  }

  return (
    <div className="room-editor">
      <div className="stack">
        <div className="card stack">
          <div className="row">
            <label className="field grow"><span>Room name</span><input type="text" value={room.name} onChange={(e) => updateRoom(room.id, { name: e.target.value })} /></label>
            <label className="field" style={{ width: 110 }}><span>Ceiling cm</span><input type="number" value={d.height} onChange={(e) => set({ height: +e.target.value })} /></label>
          </div>
          <div className="row">
            <label className="field"><span>Floor</span><input type="color" value={d.floorColor} onChange={(e) => set({ floorColor: e.target.value })} /></label>
            <label className="field"><span>Walls</span><input type="color" value={d.wallColor} onChange={(e) => set({ wallColor: e.target.value })} /></label>
            <div className="grow muted small" style={{ textAlign: 'right' }}>{points.length >= 3 ? `${(area(points) / 10000).toFixed(1)} m²` : ''}</div>
          </div>
        </div>

        <div className="card stack">
          <h3>Quick shape</h3>
          <div className="row wrap">
            <label className="field" style={{ width: 90 }}><span>Width</span><input type="number" value={shape.w} onChange={(e) => setShape({ ...shape, w: +e.target.value })} /></label>
            <label className="field" style={{ width: 90 }}><span>Length</span><input type="number" value={shape.l} onChange={(e) => setShape({ ...shape, l: +e.target.value })} /></label>
            <button className="btn" style={{ marginTop: 18 }} onClick={() => confirm('Replace the walls with a rectangle? Doors and windows stay.') && set({ walls: rectangleWalls(shape.w, shape.l) })}>Use rectangle</button>
          </div>
          <details>
            <summary className="small">L-shaped room</summary>
            <div className="row wrap" style={{ marginTop: 8 }}>
              {(['a', 'b', 'c', 'dd'] as const).map((k, i) => (
                <label key={k} className="field" style={{ width: 80 }}>
                  <span>{['Top wall', 'Right wall', 'Step in', 'Step down'][i]}</span>
                  <input type="number" value={shape[k]} onChange={(e) => setShape({ ...shape, [k]: +e.target.value })} />
                </label>
              ))}
              <button className="btn" style={{ marginTop: 18 }} onClick={() => set({ walls: lShapeWalls(shape.a, shape.b, shape.c, shape.dd) })}>Use L-shape</button>
            </div>
          </details>
        </div>

        <div className="card stack">
          <h3>Walls</h3>
          <p className="muted small" style={{ margin: 0 }}>
            Start in a corner (the red dot) and walk around the room clockwise, measuring each wall along the floor. At the end of each wall, note which way you turn.
          </p>
          <table className="walls">
            <thead><tr><th>#</th><th>Length cm</th><th>Then turn</th><th /></tr></thead>
            <tbody>
              {d.walls.map((w, i) => (
                <tr key={i}>
                  <td className="muted">{i + 1}</td>
                  <td><input type="number" value={w.length} min={1} onChange={(e) => setWall(i, { length: +e.target.value })} /></td>
                  <td>
                    <select value={[90, -90].includes(w.turn) ? String(w.turn) : 'custom'} onChange={(e) => setWall(i, { turn: e.target.value === 'custom' ? 45 : +e.target.value })}>
                      <option value="90">Right 90°</option>
                      <option value="-90">Left 90°</option>
                      <option value="custom">Other angle…</option>
                    </select>
                    {![90, -90].includes(w.turn) ? <input type="number" value={w.turn} onChange={(e) => setWall(i, { turn: +e.target.value })} title="Degrees, positive = right" /> : null}
                  </td>
                  <td>{d.walls.length > 3 && <button className="btn small ghost" onClick={() => removeWall(i)} aria-label={`Remove wall ${i + 1}`}>✕</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row">
            <button className="btn small" onClick={addWall}>Add wall</button>
            <span className="grow" />
            {gap > 2 ? (
              <span className="gap-warn">Doesn't close by {Math.round(gap)} cm. <button className="btn small" onClick={fixGap}>Close it</button></span>
            ) : (
              <span className="gap-ok">Walls close up ✓</span>
            )}
          </div>
        </div>

        <div className="card stack">
          <div className="row">
            <h3 className="grow">Doors & windows</h3>
            <button className="btn small" onClick={() => addOpening('door')}>+ Door</button>
            <button className="btn small" onClick={() => addOpening('window')}>+ Window</button>
            <button className="btn small" onClick={() => addOpening('opening')}>+ Opening</button>
          </div>
          {d.openings.length === 0 && <p className="muted small" style={{ margin: 0 }}>Add doors and windows so the planner can keep them clear. "Offset" is the distance from the start of the wall (in walking direction) to the edge of the frame.</p>}
          {d.openings.map((o) => (
            <div key={o.id} className="opening">
              <div className="head">
                <span>{o.type === 'door' ? 'Door' : o.type === 'window' ? 'Window' : 'Opening'}</span>
                <button className="btn small ghost danger" onClick={() => set({ openings: d.openings.filter((x) => x.id !== o.id) })}>Remove</button>
              </div>
              <label className="field"><span>Wall</span>
                <select value={o.wall} onChange={(e) => setOpening(o.id, { wall: +e.target.value })}>
                  {d.walls.map((_, i) => <option key={i} value={i}>Wall {i + 1}</option>)}
                </select>
              </label>
              <label className="field"><span>Offset cm</span><input type="number" value={o.offset} min={0} onChange={(e) => setOpening(o.id, { offset: +e.target.value })} /></label>
              <label className="field"><span>Width cm</span><input type="number" value={o.width} min={1} onChange={(e) => setOpening(o.id, { width: +e.target.value })} /></label>
              <label className="field"><span>Height cm</span><input type="number" value={o.height} min={1} onChange={(e) => setOpening(o.id, { height: +e.target.value })} /></label>
              {o.type === 'window' && <label className="field"><span>Sill height cm</span><input type="number" value={o.sill} min={0} onChange={(e) => setOpening(o.id, { sill: +e.target.value })} /></label>}
              {o.type === 'door' && (
                <>
                  <label className="field"><span>Hinge side</span>
                    <select value={o.hinge} onChange={(e) => setOpening(o.id, { hinge: e.target.value as Opening['hinge'] })}>
                      <option value="start">Near start</option>
                      <option value="end">Near end</option>
                    </select>
                  </label>
                  <label className="field"><span>Opens</span>
                    <select value={o.swing} onChange={(e) => setOpening(o.id, { swing: e.target.value as Opening['swing'] })}>
                      <option value="in">Into this room</option>
                      <option value="out">Away from room</option>
                    </select>
                  </label>
                </>
              )}
              {segs[o.wall] && o.offset + o.width > segs[o.wall].length + 1 && <div className="gap-warn" style={{ gridColumn: '1 / -1' }}>Goes past the end of wall {o.wall + 1} ({Math.round(segs[o.wall].length)} cm).</div>}
            </div>
          ))}
        </div>

        <Photos room={room} />

        <div className="card stack">
          <label className="field"><span>Notes</span><textarea rows={3} value={d.notes} placeholder="Radiator under the window, socket positions, ideas…" onChange={(e) => set({ notes: e.target.value })} /></label>
        </div>

        <div className="row">
          <button className="btn primary" onClick={() => setTab('plan')}>Plan furniture →</button>
          <span className="grow" />
          <button className="btn danger" onClick={() => confirm(`Delete ${room.name} and its layouts and photos?`) && deleteRoom(room.id)}>Delete room</button>
        </div>
      </div>

      <div className="preview card" style={{ padding: 0, overflow: 'hidden', position: 'relative' }}>
        <Plan2D room={d} readOnly showWallNumbers />
      </div>
    </div>
  )
}

function Photos({ room }: { room: Room }) {
  const photos = useStore(useShallow((s) => s.photos.filter((p) => p.room_id === room.id)))
  const urls = useStore((s) => s.photoUrls)
  const addPhotos = useStore((s) => s.addPhotos)
  const deletePhoto = useStore((s) => s.deletePhoto)
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const take = (files: FileList | null) => {
    const list = [...(files ?? [])].filter((f) => f.type.startsWith('image/'))
    if (list.length) addPhotos(room.id, list)
  }
  return (
    <div className="card stack">
      <h3>Photos</h3>
      <div
        className={`drop ${over ? 'over' : ''}`}
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files) }}
      >
        Drop photos here or tap to add. Shoot each wall straight on, plus each corner.
        <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { take(e.target.files); e.target.value = '' }} />
      </div>
      {photos.length > 0 && (
        <div className="photos">
          {photos.map((p) => (
            <div key={p.id} className="photo" onClick={() => setOpen(urls[p.path] ?? null)}>
              {urls[p.path] ? <img src={urls[p.path]} alt={p.caption ?? ''} loading="lazy" /> : null}
              <button className="del" onClick={(e) => { e.stopPropagation(); if (confirm('Delete this photo?')) deletePhoto(p) }}>✕</button>
            </div>
          ))}
        </div>
      )}
      {open && <div className="lightbox" onClick={() => setOpen(null)}><img src={open} alt="" /></div>}
    </div>
  )
}
