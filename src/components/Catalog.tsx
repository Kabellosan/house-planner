import { useState } from 'react'
import { backend } from '../backend'
import { CATEGORY_CLEARANCE, guessCategory, parseMeasureText, PRESETS, presetToItem, type NewItem } from '../furniture'
import { useStore } from '../store'
import type { Category, IkeaDetails, IkeaResult } from '../types'

const CATEGORIES: Category[] = ['bed', 'sofa', 'chair', 'table', 'desk', 'storage', 'wardrobe', 'shelf', 'tv', 'rug', 'appliance', 'plant', 'lamp', 'other']

export default function Catalog({ onAdd }: { onAdd: (it: NewItem) => void }) {
  const [tab, setTab] = useState<'ikea' | 'basics' | 'custom'>('ikea')
  return (
    <>
      <div className="catalog-tabs">
        <button className={tab === 'ikea' ? 'active' : ''} onClick={() => setTab('ikea')}>IKEA</button>
        <button className={tab === 'basics' ? 'active' : ''} onClick={() => setTab('basics')}>Basics</button>
        <button className={tab === 'custom' ? 'active' : ''} onClick={() => setTab('custom')}>Custom</button>
      </div>
      <div className="catalog-body">
        {tab === 'ikea' && <IkeaSearch onAdd={onAdd} />}
        {tab === 'basics' && <Basics onAdd={onAdd} />}
        {tab === 'custom' && <Custom onAdd={onAdd} />}
      </div>
    </>
  )
}

function Basics({ onAdd }: { onAdd: (it: NewItem) => void }) {
  return (
    <>
      <p className="muted small" style={{ margin: 0 }}>Typical sizes to sketch with. You can change the size after adding.</p>
      {PRESETS.map((g) => (
        <div key={g.group} className="preset-group">
          <h3>{g.group}</h3>
          {g.items.map((p) => (
            <button key={p.name} className="preset" onClick={() => onAdd(presetToItem(p))}>
              <span className="row"><span className="swatch" style={{ background: p.color }} />{p.name}</span>
              <span className="muted small">{p.w}×{p.d}</span>
            </button>
          ))}
        </div>
      ))}
    </>
  )
}

function Custom({ onAdd }: { onAdd: (it: NewItem) => void }) {
  const [f, setF] = useState({ name: '', w: 100, d: 50, h: 75, category: 'other' as Category, color: '#9a8f80', round: false, elevation: 0 })
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        onAdd({ ...f, name: f.name || 'Item', clearance: CATEGORY_CLEARANCE[f.category] })
      }}
    >
      <p className="muted small" style={{ margin: 0 }}>Things you already own, or anything not from IKEA.</p>
      <label className="field"><span>Name</span><input type="text" value={f.name} placeholder="Grandma's armchair" onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <div className="row">
        <label className="field grow"><span>Width cm</span><input type="number" min={1} value={f.w} onChange={(e) => setF({ ...f, w: +e.target.value })} /></label>
        <label className="field grow"><span>Depth cm</span><input type="number" min={1} value={f.d} onChange={(e) => setF({ ...f, d: +e.target.value })} /></label>
        <label className="field grow"><span>Height cm</span><input type="number" min={1} value={f.h} onChange={(e) => setF({ ...f, h: +e.target.value })} /></label>
      </div>
      <div className="row">
        <label className="field grow"><span>Type</span>
          <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as Category })}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="field"><span>Colour</span><input type="color" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></label>
      </div>
      <div className="row">
        <label className="field grow"><span>Off the floor cm</span><input type="number" min={0} value={f.elevation} onChange={(e) => setF({ ...f, elevation: +e.target.value })} /></label>
        <label className="toggle" style={{ marginTop: 18 }}><input type="checkbox" checked={f.round} onChange={(e) => setF({ ...f, round: e.target.checked })} /> Round</label>
      </div>
      <button className="btn primary" type="submit">Add to plan</button>
    </form>
  )
}

function IkeaSearch({ onAdd }: { onAdd: (it: NewItem) => void }) {
  const veganOnly = useStore((s) => s.veganOnly)
  const setVeganOnly = useStore((s) => s.setVeganOnly)
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [results, setResults] = useState<IkeaResult[]>([])
  const [details, setDetails] = useState<Record<string, IkeaDetails>>({})
  const [adding, setAdding] = useState<string | null>(null)

  const loadDetails = async (rs: IkeaResult[]) => {
    for (let i = 0; i < rs.length; i += 6) {
      const batch = rs.slice(i, i + 6)
      try {
        const ds = await backend().ikeaDetails(batch.map((r) => r.url))
        setDetails((prev) => ({ ...prev, ...Object.fromEntries(ds.map((d) => [d.url, d])) }))
      } catch {
        /* details are best effort */
      }
    }
  }

  const search = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!q.trim()) return
    setBusy(true)
    setErr(null)
    try {
      const rs = await backend().ikeaSearch(q.trim())
      setResults(rs)
      if (!rs.length) setErr('No products found. Try a Danish word, like "sofa", "seng", "reol" or "spisebord".')
      loadDetails(rs)
    } catch (e2) {
      setErr((e2 as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const add = async (r: IkeaResult) => {
    setAdding(r.itemNo)
    try {
      let d = details[r.url]
      if (!d || d.error) {
        const [fresh] = await backend().ikeaDetails([r.url])
        d = fresh
        setDetails((p) => ({ ...p, [r.url]: fresh }))
      }
      const parsed = parseMeasureText(r.measureText)
      let w = d?.width ?? parsed?.w ?? null
      let dep = d?.depth ?? parsed?.d ?? null
      if (w == null || dep == null) {
        const answer = prompt(`IKEA didn't list the size of ${r.name}. Enter width × depth in cm:`, '100x50')
        const m = answer?.match(/([\d.]+)\s*[x×*]\s*([\d.]+)/)
        if (!m) return
        w = +m[1]
        dep = +m[2]
      }
      const category = guessCategory(r.typeName)
      onAdd({
        name: `${r.name} ${r.typeName.toLowerCase()}`,
        category,
        w, d: dep, h: d?.height ?? 75,
        elevation: 0,
        clearance: CATEGORY_CLEARANCE[category],
        color: r.color ? `#${r.color}` : '#b8ad9e',
        round: d?.round ?? parsed?.round,
        ikea: { itemNo: r.itemNo, url: r.url, image: r.image, price: r.price, typeName: r.typeName, materials: d?.materials ?? null, vegan: d?.vegan ?? null, flags: d?.flags ?? [] },
      })
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setAdding(null)
    }
  }

  const status = (r: IkeaResult): 'vegan' | 'nonvegan' | 'unknown' => {
    const d = details[r.url]
    if (r.nameFlags.length || d?.vegan === false) return 'nonvegan'
    if (d?.vegan === true) return 'vegan'
    return 'unknown'
  }
  const shown = veganOnly ? results.filter((r) => status(r) !== 'nonvegan') : results
  const hidden = results.length - shown.length

  return (
    <>
      <form onSubmit={search} className="row">
        <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search IKEA Denmark, e.g. sofa, seng, billy" aria-label="Search IKEA" />
        <button className="btn primary" disabled={busy}>{busy ? '…' : 'Search'}</button>
      </form>
      <label className="toggle">
        <input type="checkbox" checked={veganOnly} onChange={(e) => setVeganOnly(e.target.checked)} />
        Vegan only (hide leather, wool, down, silk…)
      </label>
      {err && <div className="muted small">{err}</div>}
      {hidden > 0 && <div className="muted small">{hidden} result{hidden > 1 ? 's' : ''} hidden for animal materials.</div>}
      {shown.map((r) => {
        const d = details[r.url]
        const st = status(r)
        const parsed = parseMeasureText(r.measureText)
        const w = d?.width ?? parsed?.w, dep = d?.depth ?? parsed?.d
        return (
          <div key={r.itemNo} className="ikea-result">
            <img src={r.image} alt="" loading="lazy" />
            <div className="stack" style={{ gap: 4, minWidth: 0 }}>
              <div>
                <span className="name">{r.name}</span> <span className="muted small">{r.typeName}</span>
              </div>
              <div className="row wrap small" style={{ gap: 4 }}>
                {r.price != null && <span>{r.price.toLocaleString('da-DK')} kr.</span>}
                {w && dep ? <span className="badge">{Math.round(w)}×{Math.round(dep)}{d?.height ? `×${Math.round(d.height)}` : ''} cm</span> : !d ? <span className="badge">size…</span> : null}
                {st === 'vegan' && <span className="badge vegan" title={d?.materials ?? ''}>vegan materials</span>}
                {st === 'nonvegan' && <span className="badge nonvegan" title={d?.materials ?? ''}>{[...(d?.flags ?? []), ...r.nameFlags].join(', ') || 'animal material'}</span>}
                {st === 'unknown' && d && <span className="badge" title="IKEA didn't list materials">materials unknown</span>}
              </div>
              <div className="row" style={{ gap: 4 }}>
                <button className="btn small primary" onClick={() => add(r)} disabled={adding === r.itemNo}>{adding === r.itemNo ? 'Adding…' : 'Add to plan'}</button>
                <a className="btn small ghost" href={r.url} target="_blank" rel="noreferrer">View</a>
              </div>
            </div>
          </div>
        )
      })}
      {!results.length && !err && (
        <p className="muted small" style={{ margin: 0 }}>
          Searches the IKEA Denmark website. Sizes and materials are read from each product page, so they show up a moment after the results. IKEA has no official API, so if search stops working you can still add furniture by size under Custom.
        </p>
      )}
    </>
  )
}
