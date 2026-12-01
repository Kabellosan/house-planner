import { useEffect, useState } from 'react'
import { backend, setMode } from './backend'
import Planner from './components/Planner'
import RoomEditor from './components/RoomEditor'
import { useStore } from './store'
import type { Household } from './types'

const inviteFromUrl = () => new URLSearchParams(location.search).get('join') ?? ''

export default function App() {
  const user = useStore((s) => s.user)
  const authReady = useStore((s) => s.authReady)
  const household = useStore((s) => s.household)
  const setUser = useStore((s) => s.setUser)

  useEffect(() => {
    const b = backend()
    b.getUser().then(setUser).catch(() => setUser(null))
    return b.onAuthChange((u) => setUser(u))
  }, [setUser])

  if (!authReady) return <div className="center-page muted">Loading…</div>
  if (!user) return <Auth />
  if (!household) return <HouseholdGate />
  return <Shell />
}

function Brand() {
  return (
    <div className="brand">
      <img src="./favicon.svg" alt="" />
      <span className="brand-text">House Planner</span>
    </div>
  )
}

function Auth() {
  const [mode, setM] = useState<'in' | 'up'>(inviteFromUrl() ? 'up' : 'in')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      if (mode === 'in') await backend().signIn(email, pw)
      else {
        const r = await backend().signUp(email, pw)
        if (r.needsConfirmation) setMsg('Check your email for a confirmation link, then sign in.')
      }
    } catch (err) {
      setMsg((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="center-page">
      <div className="card auth-card stack">
        <Brand />
        <p className="muted" style={{ margin: 0 }}>
          Measure your rooms, try out furniture in 2D and 3D, and plan the new place together.
        </p>
        {inviteFromUrl() && <div className="badge vegan" style={{ alignSelf: 'flex-start' }}>You've been invited. Create an account to join.</div>}
        <form className="stack" onSubmit={submit}>
          <label className="field"><span>Email</span><input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="field"><span>Password</span><input type="password" required minLength={6} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={pw} onChange={(e) => setPw(e.target.value)} /></label>
          <button className="btn primary" disabled={busy}>{mode === 'in' ? 'Sign in' : 'Create account'}</button>
        </form>
        {msg && <div className="small" style={{ color: 'var(--warn)' }}>{msg}</div>}
        <div className="row small">
          <button className="btn ghost small" onClick={() => setM(mode === 'in' ? 'up' : 'in')}>{mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}</button>
          <span className="grow" />
          {mode === 'in' && (
            <button className="btn ghost small" onClick={async () => {
              if (!email) return setMsg('Type your email first.')
              try { await backend().resetPassword(email); setMsg('Password reset email sent.') } catch (e) { setMsg((e as Error).message) }
            }}>Forgot password?</button>
          )}
        </div>
        <hr style={{ border: 'none', borderTop: '1px solid var(--line)', width: '100%' }} />
        <button className="btn ghost small" onClick={() => { setMode('demo'); location.reload() }}>Try it without an account (saved in this browser only)</button>
      </div>
    </div>
  )
}

function HouseholdGate() {
  const openHousehold = useStore((s) => s.openHousehold)
  const [list, setList] = useState<Household[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [name, setName] = useState('Our new home')
  const [me, setMe] = useState('')
  const [code, setCode] = useState(inviteFromUrl())

  useEffect(() => {
    backend().myHouseholds().then(async (hs) => {
      const last = localStorage.getItem('hp-household')
      const pick = hs.find((h) => h.id === last) ?? hs[0]
      if (pick && !inviteFromUrl()) await openHousehold(pick)
      else setList(hs)
    }).catch((e) => { setErr(e.message); setList([]) })
  }, [openHousehold])

  const run = async (fn: () => Promise<Household>) => {
    setErr(null)
    try {
      const h = await fn()
      history.replaceState(null, '', location.pathname)
      await openHousehold(h)
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  if (!list) return <div className="center-page muted">Loading your home…</div>
  return (
    <div className="center-page">
      <div className="card auth-card stack">
        <Brand />
        {list.length > 0 && (
          <div className="stack" style={{ gap: 6 }}>
            <h3>Your homes</h3>
            {list.map((h) => <button key={h.id} className="btn" onClick={() => openHousehold(h)}>{h.name}</button>)}
          </div>
        )}
        <label className="field"><span>Your name (so the other person sees who changed what)</span><input type="text" value={me} onChange={(e) => setMe(e.target.value)} placeholder="Captain" /></label>
        <div className="stack" style={{ gap: 6 }}>
          <h3>Join with an invite code</h3>
          <div className="row">
            <input type="text" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABCD1234" aria-label="Invite code" />
            <button className="btn primary" disabled={!code} onClick={() => run(() => backend().joinHousehold(code, me))}>Join</button>
          </div>
        </div>
        <div className="stack" style={{ gap: 6 }}>
          <h3>Or start a new home</h3>
          <div className="row">
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} aria-label="Home name" />
            <button className="btn" onClick={() => run(() => backend().createHousehold(name, me))}>Create</button>
          </div>
        </div>
        {err && <div className="small" style={{ color: 'var(--danger)' }}>{err}</div>}
        <button className="btn ghost small" onClick={() => backend().signOut()}>Sign out</button>
      </div>
    </div>
  )
}

function Shell() {
  const s = useStore()
  const [menu, setMenu] = useState(false)
  const [newRoom, setNewRoom] = useState('')
  const [shareOpen, setShareOpen] = useState(false)
  const room = s.rooms.find((r) => r.id === s.roomId) ?? null
  const plan = s.plans.find((p) => p.id === s.planId && p.room_id === s.roomId) ?? null
  const b = backend()

  useEffect(() => {
    if (!s.household) return
    return b.subscribe(s.household.id, s.applyRemote)
  }, [s.household, b, s.applyRemote])

  // refresh signed photo URLs every few hours
  useEffect(() => {
    const t = setInterval(() => useStore.getState().refreshPhotoUrls(), 1000 * 60 * 60 * 5)
    return () => clearInterval(t)
  }, [])

  const inviteLink = `${location.origin}${location.pathname}?join=${s.household!.invite_code}`

  return (
    <div className="shell">
      <header className="topbar">
        <button className="btn ghost menu-btn" onClick={() => setMenu(!menu)} aria-label="Rooms">☰</button>
        <Brand />
        <span className="muted hide-sm">· {s.household!.name}</span>
        <span className="grow" />
        <span className="saving">{s.saving > 0 ? 'Saving…' : b.mode === 'demo' ? 'Demo: saved in this browser' : 'All changes saved'}</span>
        {b.mode === 'cloud' && <button className="btn small" onClick={() => setShareOpen(!shareOpen)}>Invite</button>}
        <button className="btn small ghost" onClick={async () => {
          if (b.mode === 'demo') { setMode('cloud'); location.reload(); return }
          await b.signOut(); s.openHousehold(null)
        }}>{b.mode === 'demo' ? 'Exit demo' : 'Sign out'}</button>
      </header>
      {shareOpen && (
        <div className="card" style={{ position: 'fixed', right: 12, top: 60, zIndex: 30, maxWidth: 340 }}>
          <div className="stack" style={{ gap: 8 }}>
            <strong>Invite someone to this home</strong>
            <div className="small muted">Send them this link. They create an account and join with code <b>{s.household!.invite_code}</b>.</div>
            <input type="text" readOnly value={inviteLink} onFocus={(e) => e.target.select()} />
            <div className="row">
              <button className="btn small primary" onClick={() => navigator.clipboard?.writeText(inviteLink)}>Copy link</button>
              <button className="btn small" onClick={() => setShareOpen(false)}>Close</button>
            </div>
          </div>
        </div>
      )}
      <nav className={`sidebar ${menu ? 'open' : ''}`}>
        <h3>Rooms</h3>
        {s.rooms.map((r) => (
          <button key={r.id} className={`room-link ${r.id === s.roomId ? 'active' : ''}`} onClick={() => { s.selectRoom(r.id); setMenu(false) }}>
            <span>{r.name}</span>
            <span className="muted small">{s.plans.filter((p) => p.room_id === r.id).reduce((n, p) => Math.max(n, p.items.length), 0) || ''}</span>
          </button>
        ))}
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (newRoom.trim()) { s.addRoom(newRoom.trim()); setNewRoom(''); setMenu(false) } }}>
          <input type="text" value={newRoom} onChange={(e) => setNewRoom(e.target.value)} placeholder="Add a room…" aria-label="New room name" />
          <button className="btn" aria-label="Add room">+</button>
        </form>
        <span className="grow" />
        <div className="muted small">
          Tip: measure along the floor, wall to wall, and round to the nearest centimetre. Photos help you remember sockets and radiators.
        </div>
      </nav>
      <main className="main">
        {room ? (
          <>
            <div className="tabs">
              <button className={`tab ${s.tab === 'room' ? 'active' : ''}`} onClick={() => s.setTab('room')}>1. Room & photos</button>
              <button className={`tab ${s.tab === 'plan' ? 'active' : ''}`} onClick={() => s.setTab('plan')}>2. Furniture plan</button>
              <span className="grow" />
              <strong>{room.name}</strong>
            </div>
            <div style={{ flex: 1, minHeight: 0 }}>
              {s.tab === 'room' ? <RoomEditor key={room.id} room={room} /> : <Planner key={room.id} room={room} plan={plan} />}
            </div>
          </>
        ) : (
          <div className="empty">
            <h2>Welcome to {s.household!.name}</h2>
            <p>Start by adding a room. You'll enter its walls, doors and windows, then plan furniture.</p>
            <form className="row" style={{ justifyContent: 'center' }} onSubmit={(e) => { e.preventDefault(); s.addRoom(newRoom.trim() || 'Living room'); setNewRoom('') }}>
              <input type="text" style={{ maxWidth: 240 }} value={newRoom} onChange={(e) => setNewRoom(e.target.value)} placeholder="Living room" />
              <button className="btn primary">Add room</button>
            </form>
          </div>
        )}
      </main>
      {s.error && (
        <div className="toast">
          <span>{s.error}</span>
          <button className="btn small" onClick={() => s.setError(null)}>OK</button>
        </div>
      )}
    </div>
  )
}
