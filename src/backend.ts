import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js'
import type { Household, IkeaDetails, IkeaResult, Member, Photo, Plan, Room } from './types'

// Public values: the anon key only allows what the database's row-level security permits.
export const SUPABASE_URL = 'https://wdsfwsyzgpjchbuvgzwg.supabase.co'
export const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indkc2Z3c3l6Z3BqY2hidXZnendnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxMzU4OTQsImV4cCI6MjExMTcxMTg5NH0.AA8BPfbjs446JCuMBLLH1sqnbmJjN4WPVpO3oAHAe6A'

export interface UserInfo {
  id: string
  email: string
}

export interface Backend {
  mode: 'cloud' | 'demo'
  getUser(): Promise<UserInfo | null>
  onAuthChange(cb: (u: UserInfo | null) => void): () => void
  signIn(email: string, password: string): Promise<void>
  signUp(email: string, password: string): Promise<{ needsConfirmation: boolean }>
  signOut(): Promise<void>
  resetPassword(email: string): Promise<void>

  myHouseholds(): Promise<Household[]>
  createHousehold(name: string, displayName: string): Promise<Household>
  joinHousehold(code: string, displayName: string): Promise<Household>
  members(householdId: string): Promise<Member[]>

  listRooms(householdId: string): Promise<Room[]>
  saveRoom(room: Room): Promise<Room>
  deleteRoom(id: string): Promise<void>

  listPlans(householdId: string): Promise<Plan[]>
  savePlan(plan: Plan): Promise<Plan>
  deletePlan(id: string): Promise<void>

  listPhotos(householdId: string): Promise<Photo[]>
  uploadPhoto(householdId: string, roomId: string, file: Blob, caption: string): Promise<Photo>
  deletePhoto(p: Photo): Promise<void>
  photoUrls(paths: string[]): Promise<Record<string, string>>

  ikeaSearch(q: string): Promise<IkeaResult[]>
  ikeaDetails(urls: string[]): Promise<IkeaDetails[]>

  subscribe(householdId: string, onChange: (kind: 'rooms' | 'plans', row: Room | Plan | null, deletedId?: string) => void): () => void
}

export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => ((Math.random() * 16) | 0).toString(16))

// ---------------------------------------------------------------- cloud (Supabase)

class CloudBackend implements Backend {
  mode = 'cloud' as const
  sb: SupabaseClient
  constructor() {
    this.sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, detectSessionInUrl: true } })
  }
  private static toUser(u: { id: string; email?: string } | null | undefined): UserInfo | null {
    return u ? { id: u.id, email: u.email ?? '' } : null
  }
  async getUser() {
    const { data } = await this.sb.auth.getSession()
    return CloudBackend.toUser(data.session?.user)
  }
  onAuthChange(cb: (u: UserInfo | null) => void) {
    const { data } = this.sb.auth.onAuthStateChange((_e, s) => cb(CloudBackend.toUser(s?.user)))
    return () => data.subscription.unsubscribe()
  }
  async signIn(email: string, password: string) {
    const { error } = await this.sb.auth.signInWithPassword({ email, password })
    if (error) throw new Error(error.message === 'Email not confirmed' ? 'Please confirm your email first (check your inbox).' : error.message)
  }
  async signUp(email: string, password: string) {
    const { data, error } = await this.sb.auth.signUp({ email, password, options: { emailRedirectTo: location.href.split('#')[0] } })
    if (error) throw error
    return { needsConfirmation: !data.session }
  }
  async signOut() {
    await this.sb.auth.signOut()
  }
  async resetPassword(email: string) {
    const { error } = await this.sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.split('#')[0] })
    if (error) throw error
  }
  async myHouseholds() {
    const { data, error } = await this.sb.from('households').select('id,name,invite_code').order('created_at')
    if (error) throw error
    return data as Household[]
  }
  async createHousehold(name: string, displayName: string) {
    const { data, error } = await this.sb.rpc('create_household', { p_name: name, p_display_name: displayName })
    if (error) throw error
    return data as Household
  }
  async joinHousehold(code: string, displayName: string) {
    const { data, error } = await this.sb.rpc('join_household', { p_code: code, p_display_name: displayName })
    if (error) throw error
    return data as Household
  }
  async members(householdId: string) {
    const { data, error } = await this.sb.from('household_members').select('user_id,display_name').eq('household_id', householdId)
    if (error) throw error
    return data as Member[]
  }
  async listRooms(householdId: string) {
    const { data, error } = await this.sb.from('rooms').select('*').eq('household_id', householdId).order('sort').order('name')
    if (error) throw error
    return data as Room[]
  }
  async saveRoom(room: Room) {
    const { id, household_id, name, data: d, sort } = room
    const { data, error } = await this.sb.from('rooms').upsert({ id, household_id, name, data: d, sort }).select().single()
    if (error) throw error
    return data as Room
  }
  async deleteRoom(id: string) {
    const { error } = await this.sb.from('rooms').delete().eq('id', id)
    if (error) throw error
  }
  async listPlans(householdId: string) {
    const { data, error } = await this.sb.from('plans').select('*').eq('household_id', householdId).order('name')
    if (error) throw error
    return data as Plan[]
  }
  async savePlan(plan: Plan) {
    const { id, household_id, room_id, name, items } = plan
    const { data, error } = await this.sb.from('plans').upsert({ id, household_id, room_id, name, items }).select().single()
    if (error) throw error
    return data as Plan
  }
  async deletePlan(id: string) {
    const { error } = await this.sb.from('plans').delete().eq('id', id)
    if (error) throw error
  }
  async listPhotos(householdId: string) {
    const { data, error } = await this.sb.from('photos').select('*').eq('household_id', householdId).order('created_at')
    if (error) throw error
    return data as Photo[]
  }
  async uploadPhoto(householdId: string, roomId: string, file: Blob, caption: string) {
    const path = `${householdId}/${roomId}/${uid()}.jpg`
    const up = await this.sb.storage.from('photos').upload(path, file, { contentType: file.type || 'image/jpeg' })
    if (up.error) throw up.error
    const { data, error } = await this.sb.from('photos').insert({ household_id: householdId, room_id: roomId, path, caption }).select().single()
    if (error) throw error
    return data as Photo
  }
  async deletePhoto(p: Photo) {
    await this.sb.storage.from('photos').remove([p.path])
    const { error } = await this.sb.from('photos').delete().eq('id', p.id)
    if (error) throw error
  }
  async photoUrls(paths: string[]) {
    if (!paths.length) return {}
    const { data, error } = await this.sb.storage.from('photos').createSignedUrls(paths, 60 * 60 * 6)
    if (error) throw error
    const out: Record<string, string> = {}
    for (const d of data) if (d.path && d.signedUrl) out[d.path] = d.signedUrl
    return out
  }
  private async callIkea<T>(body: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.sb.functions.invoke('ikea-search', { body })
    if (error) {
      let msg = error.message
      try {
        const ctx = (error as { context?: Response }).context
        if (ctx) msg = (await ctx.json()).error ?? msg
      } catch { /* ignore */ }
      throw new Error(msg)
    }
    if (data?.error) throw new Error(data.error)
    return data as T
  }
  async ikeaSearch(q: string) {
    return (await this.callIkea<{ items: IkeaResult[] }>({ q, size: 24 })).items
  }
  async ikeaDetails(urls: string[]) {
    return (await this.callIkea<{ results: IkeaDetails[] }>({ action: 'details', urls })).results
  }
  subscribe(householdId: string, onChange: (kind: 'rooms' | 'plans', row: Room | Plan | null, deletedId?: string) => void) {
    const ch: RealtimeChannel = this.sb.channel(`hh-${householdId}`)
    for (const table of ['rooms', 'plans'] as const) {
      ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `household_id=eq.${householdId}` }, (payload) => {
        if (payload.eventType === 'DELETE') onChange(table, null, (payload.old as { id: string }).id)
        else onChange(table, payload.new as Room | Plan)
      })
    }
    ch.subscribe()
    return () => {
      this.sb.removeChannel(ch)
    }
  }
}

// ---------------------------------------------------------------- demo (this browser only)

const LS = 'house-planner-demo-v1'
type DemoDB = { rooms: Room[]; plans: Plan[]; photos: (Photo & { dataUrl: string })[] }
const DEMO_HH: Household = { id: 'demo', name: 'Demo home (this browser only)', invite_code: 'DEMO' }

class DemoBackend implements Backend {
  mode = 'demo' as const
  private load(): DemoDB {
    try {
      return JSON.parse(localStorage.getItem(LS) || '') as DemoDB
    } catch {
      return { rooms: [], plans: [], photos: [] }
    }
  }
  private save(db: DemoDB) {
    try {
      localStorage.setItem(LS, JSON.stringify(db))
    } catch {
      throw new Error('Browser storage is full. Remove some photos.')
    }
  }
  async getUser() { return { id: 'demo', email: 'demo' } }
  onAuthChange() { return () => {} }
  async signIn() {}
  async signUp() { return { needsConfirmation: false } }
  async signOut() {}
  async resetPassword() {}
  async myHouseholds() { return [DEMO_HH] }
  async createHousehold() { return DEMO_HH }
  async joinHousehold() { return DEMO_HH }
  async members() { return [{ user_id: 'demo', display_name: 'You' }] }
  async listRooms() { return this.load().rooms }
  async saveRoom(room: Room) {
    const db = this.load()
    db.rooms = [...db.rooms.filter((r) => r.id !== room.id), room]
    this.save(db)
    return room
  }
  async deleteRoom(id: string) {
    const db = this.load()
    db.rooms = db.rooms.filter((r) => r.id !== id)
    db.plans = db.plans.filter((p) => p.room_id !== id)
    db.photos = db.photos.filter((p) => p.room_id !== id)
    this.save(db)
  }
  async listPlans() { return this.load().plans }
  async savePlan(plan: Plan) {
    const db = this.load()
    db.plans = [...db.plans.filter((p) => p.id !== plan.id), plan]
    this.save(db)
    return plan
  }
  async deletePlan(id: string) {
    const db = this.load()
    db.plans = db.plans.filter((p) => p.id !== id)
    this.save(db)
  }
  async listPhotos() {
    return this.load().photos.map((p) => ({ id: p.id, household_id: p.household_id, room_id: p.room_id, path: p.path, caption: p.caption, created_at: p.created_at }))
  }
  async uploadPhoto(householdId: string, roomId: string, file: Blob, caption: string) {
    const dataUrl = await new Promise<string>((res, rej) => {
      const r = new FileReader()
      r.onload = () => res(r.result as string)
      r.onerror = rej
      r.readAsDataURL(file)
    })
    const p = { id: uid(), household_id: householdId, room_id: roomId, path: uid(), caption, created_at: new Date().toISOString() }
    const db = this.load()
    db.photos.push({ ...p, dataUrl })
    this.save(db)
    return p
  }
  async deletePhoto(p: Photo) {
    const db = this.load()
    db.photos = db.photos.filter((x) => x.id !== p.id)
    this.save(db)
  }
  async photoUrls(paths: string[]) {
    const db = this.load()
    return Object.fromEntries(db.photos.filter((p) => paths.includes(p.path)).map((p) => [p.path, p.dataUrl]))
  }
  async ikeaSearch(): Promise<IkeaResult[]> {
    throw new Error('IKEA search needs a signed-in account (it runs through the shared server). Add furniture by size instead.')
  }
  async ikeaDetails(): Promise<IkeaDetails[]> { return [] }
  subscribe() { return () => {} }
}

let current: Backend | null = null
export function backend(): Backend {
  if (!current) current = localStorage.getItem('hp-mode') === 'demo' ? new DemoBackend() : new CloudBackend()
  return current
}
export function setMode(mode: 'cloud' | 'demo') {
  localStorage.setItem('hp-mode', mode)
  current = null
}
export const DEMO_HOUSEHOLD = DEMO_HH
