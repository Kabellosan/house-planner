import { create } from 'zustand'
import { backend, uid, type UserInfo } from './backend'
import { rectangleWalls } from './geometry'
import type { Household, Item, Photo, Plan, Room, RoomData } from './types'

export type Tab = 'room' | 'plan'

interface State {
  user: UserInfo | null
  authReady: boolean
  household: Household | null
  rooms: Room[]
  plans: Plan[]
  photos: Photo[]
  photoUrls: Record<string, string>
  roomId: string | null
  planId: string | null
  selected: string | null
  tab: Tab
  saving: number
  error: string | null
  undo: Record<string, Item[][]>
  redo: Record<string, Item[][]>
  veganOnly: boolean

  setUser(u: UserInfo | null): void
  openHousehold(h: Household | null): Promise<void>
  selectRoom(id: string | null): void
  selectPlan(id: string | null): void
  select(id: string | null): void
  setTab(t: Tab): void
  setError(e: string | null): void
  setVeganOnly(v: boolean): void

  addRoom(name: string): Promise<void>
  updateRoom(id: string, patch: Partial<Omit<Room, 'data'>> & { data?: Partial<RoomData> }): void
  deleteRoom(id: string): Promise<void>

  addPlan(roomId: string, name: string, items?: Item[]): Promise<void>
  renamePlan(id: string, name: string): void
  deletePlan(id: string): Promise<void>
  setItems(planId: string, fn: (items: Item[]) => Item[], opts?: { history?: boolean }): void
  pushHistory(planId: string): void
  undoPlan(planId: string): void
  redoPlan(planId: string): void

  addPhotos(roomId: string, files: File[]): Promise<void>
  deletePhoto(p: Photo): Promise<void>
  refreshPhotoUrls(): Promise<void>
  applyRemote(kind: 'rooms' | 'plans', row: Room | Plan | null, deletedId?: string): void
}

const timers = new Map<string, ReturnType<typeof setTimeout>>()
const lastLocalEdit = new Map<string, number>()

function debounce(key: string, fn: () => Promise<unknown>, ms = 600) {
  const t = timers.get(key)
  if (t) clearTimeout(t)
  lastLocalEdit.set(key, Date.now())
  useStore.setState((s) => ({ saving: s.saving + (t ? 0 : 1) }))
  timers.set(
    key,
    setTimeout(async () => {
      timers.delete(key)
      try {
        await fn()
      } catch (e) {
        useStore.getState().setError(`Could not save: ${(e as Error).message}`)
      } finally {
        useStore.setState((s) => ({ saving: Math.max(0, s.saving - 1) }))
      }
    }, ms),
  )
}

export const defaultRoomData = (): RoomData => ({
  walls: rectangleWalls(400, 350),
  height: 250,
  openings: [],
  floorColor: '#c8ab84',
  wallColor: '#f3efe8',
  notes: '',
})

async function downscale(file: File, max = 2000): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file)
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * k)
    c.height = Math.round(bmp.height * k)
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode failed'))), 'image/jpeg', 0.85))
  } catch {
    return file
  }
}

const readVegan = () => {
  try { return localStorage.getItem('hp-vegan') !== '0' } catch { return true }
}

export const useStore = create<State>((set, get) => ({
  user: null,
  authReady: false,
  household: null,
  rooms: [],
  plans: [],
  photos: [],
  photoUrls: {},
  roomId: null,
  planId: null,
  selected: null,
  tab: 'room',
  saving: 0,
  error: null,
  undo: {},
  redo: {},
  veganOnly: readVegan(),

  setUser: (u) => set({ user: u, authReady: true }),
  setError: (e) => set({ error: e }),
  setVeganOnly: (v) => {
    try { localStorage.setItem('hp-vegan', v ? '1' : '0') } catch { /* ignore */ }
    set({ veganOnly: v })
  },

  async openHousehold(h) {
    if (!h) {
      set({ household: null, rooms: [], plans: [], photos: [], roomId: null, planId: null })
      return
    }
    const b = backend()
    const [rooms, plans, photos] = await Promise.all([b.listRooms(h.id), b.listPlans(h.id), b.listPhotos(h.id)])
    rooms.sort((a, b2) => a.sort - b2.sort || a.name.localeCompare(b2.name))
    const lastRoom = localStorage.getItem(`hp-room-${h.id}`)
    const roomId = rooms.find((r) => r.id === lastRoom)?.id ?? rooms[0]?.id ?? null
    const planId = plans.find((p) => p.room_id === roomId)?.id ?? null
    set({ household: h, rooms, plans, photos, roomId, planId, tab: roomId && planId ? 'plan' : 'room' })
    localStorage.setItem('hp-household', h.id)
    get().refreshPhotoUrls()
  },

  selectRoom(id) {
    const h = get().household
    if (h && id) localStorage.setItem(`hp-room-${h.id}`, id)
    const planId = get().plans.find((p) => p.room_id === id)?.id ?? null
    set({ roomId: id, planId, selected: null })
  },
  selectPlan: (id) => set({ planId: id, selected: null }),
  select: (id) => set({ selected: id }),
  setTab: (t) => set({ tab: t, selected: null }),

  async addRoom(name) {
    const h = get().household!
    const room: Room = { id: uid(), household_id: h.id, name, data: defaultRoomData(), sort: get().rooms.length }
    set((s) => ({ rooms: [...s.rooms, room], roomId: room.id, planId: null, tab: 'room' }))
    localStorage.setItem(`hp-room-${h.id}`, room.id)
    try {
      await backend().saveRoom(room)
      await get().addPlan(room.id, 'Layout A')
      set({ tab: 'room' })
    } catch (e) {
      set({ error: (e as Error).message })
    }
  },

  updateRoom(id, patch) {
    let updated: Room | undefined
    set((s) => ({
      rooms: s.rooms.map((r) => {
        if (r.id !== id) return r
        updated = { ...r, ...patch, data: { ...r.data, ...(patch.data ?? {}) } }
        return updated
      }),
    }))
    if (updated) {
      const u = updated
      debounce(`room-${id}`, () => backend().saveRoom(u))
    }
  },

  async deleteRoom(id) {
    await backend().deleteRoom(id)
    set((s) => {
      const rooms = s.rooms.filter((r) => r.id !== id)
      const roomId = s.roomId === id ? rooms[0]?.id ?? null : s.roomId
      return {
        rooms,
        plans: s.plans.filter((p) => p.room_id !== id),
        photos: s.photos.filter((p) => p.room_id !== id),
        roomId,
        planId: s.plans.find((p) => p.room_id === roomId)?.id ?? null,
      }
    })
  },

  async addPlan(roomId, name, items = []) {
    const h = get().household!
    const plan: Plan = { id: uid(), household_id: h.id, room_id: roomId, name, items: items.map((i) => ({ ...i, id: uid() })) }
    set((s) => ({ plans: [...s.plans, plan], planId: plan.id, tab: 'plan' }))
    await backend().savePlan(plan)
  },

  renamePlan(id, name) {
    set((s) => ({ plans: s.plans.map((p) => (p.id === id ? { ...p, name } : p)) }))
    debounce(`plan-${id}`, () => backend().savePlan(get().plans.find((x) => x.id === id)!))
  },

  async deletePlan(id) {
    await backend().deletePlan(id)
    set((s) => {
      const plans = s.plans.filter((p) => p.id !== id)
      return { plans, planId: s.planId === id ? plans.find((p) => p.room_id === s.roomId)?.id ?? null : s.planId }
    })
  },

  pushHistory(planId) {
    const p = get().plans.find((x) => x.id === planId)
    if (!p) return
    set((s) => ({ undo: { ...s.undo, [planId]: [...(s.undo[planId] ?? []).slice(-49), p.items] }, redo: { ...s.redo, [planId]: [] } }))
  },

  setItems(planId, fn, opts = {}) {
    if (opts.history !== false) get().pushHistory(planId)
    set((s) => ({ plans: s.plans.map((p) => (p.id === planId ? { ...p, items: fn(p.items) } : p)) }))
    debounce(`plan-${planId}`, () => backend().savePlan(get().plans.find((x) => x.id === planId)!))
  },

  undoPlan(planId) {
    const stack = get().undo[planId] ?? []
    if (!stack.length) return
    const prev = stack[stack.length - 1]
    const cur = get().plans.find((p) => p.id === planId)!.items
    set((s) => ({ undo: { ...s.undo, [planId]: stack.slice(0, -1) }, redo: { ...s.redo, [planId]: [...(s.redo[planId] ?? []), cur] } }))
    get().setItems(planId, () => prev, { history: false })
  },
  redoPlan(planId) {
    const stack = get().redo[planId] ?? []
    if (!stack.length) return
    const next = stack[stack.length - 1]
    const cur = get().plans.find((p) => p.id === planId)!.items
    set((s) => ({ redo: { ...s.redo, [planId]: stack.slice(0, -1) }, undo: { ...s.undo, [planId]: [...(s.undo[planId] ?? []), cur] } }))
    get().setItems(planId, () => next, { history: false })
  },

  async addPhotos(roomId, files) {
    const h = get().household!
    set((s) => ({ saving: s.saving + 1 }))
    try {
      for (const f of files) {
        const blob = await downscale(f)
        const p = await backend().uploadPhoto(h.id, roomId, blob, f.name.replace(/\.[^.]+$/, ''))
        set((s) => ({ photos: [...s.photos, p] }))
      }
      await get().refreshPhotoUrls()
    } catch (e) {
      set({ error: `Upload failed: ${(e as Error).message}` })
    } finally {
      set((s) => ({ saving: s.saving - 1 }))
    }
  },

  async deletePhoto(p) {
    await backend().deletePhoto(p)
    set((s) => ({ photos: s.photos.filter((x) => x.id !== p.id) }))
  },

  async refreshPhotoUrls() {
    const paths = get().photos.map((p) => p.path)
    try {
      const urls = await backend().photoUrls(paths)
      set({ photoUrls: urls })
    } catch {
      /* photos just won't show */
    }
  },

  applyRemote(kind, row, deletedId) {
    if (kind === 'rooms') {
      if (deletedId) return set((s) => ({ rooms: s.rooms.filter((r) => r.id !== deletedId) }))
      const r = row as Room
      // ignore echoes of our own recent edits
      if (Date.now() - (lastLocalEdit.get(`room-${r.id}`) ?? 0) < 4000) return
      set((s) => ({ rooms: s.rooms.some((x) => x.id === r.id) ? s.rooms.map((x) => (x.id === r.id ? r : x)) : [...s.rooms, r] }))
    } else {
      if (deletedId) return set((s) => ({ plans: s.plans.filter((p) => p.id !== deletedId) }))
      const p = row as Plan
      if (Date.now() - (lastLocalEdit.get(`plan-${p.id}`) ?? 0) < 4000) return
      set((s) => ({ plans: s.plans.some((x) => x.id === p.id) ? s.plans.map((x) => (x.id === p.id ? p : x)) : [...s.plans, p] }))
    }
  },
}))
