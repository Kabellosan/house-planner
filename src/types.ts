export type Vec = { x: number; y: number }

/** One wall, walked around the room. Lengths in cm. `turn` is the angle at the END of this wall (90 = right turn). */
export interface Wall {
  length: number
  turn: number
}

export type OpeningType = 'door' | 'window' | 'opening'

export interface Opening {
  id: string
  type: OpeningType
  wall: number // index into walls
  offset: number // cm from the wall's start corner to the near edge of the opening
  width: number
  height: number
  sill: number // cm from floor (windows)
  hinge: 'start' | 'end' // doors: which side the hinge is on (relative to wall direction)
  swing: 'in' | 'out' // doors: swings into this room or away from it
}

export interface RoomData {
  walls: Wall[]
  height: number
  openings: Opening[]
  floorColor: string
  wallColor: string
  notes: string
}

export interface Room {
  id: string
  household_id: string
  name: string
  data: RoomData
  sort: number
  updated_at?: string
}

export interface IkeaInfo {
  itemNo: string
  url: string
  image?: string
  price?: number | null
  typeName?: string
  materials?: string | null
  vegan?: boolean | null
  flags?: string[]
}

export type Category =
  | 'bed' | 'sofa' | 'chair' | 'table' | 'desk' | 'storage' | 'wardrobe' | 'shelf' | 'tv' | 'rug' | 'appliance' | 'plant' | 'lamp' | 'other'

export interface Item {
  id: string
  name: string
  category: Category
  w: number // width cm (local x)
  d: number // depth cm (local y; back is -y, front is +y)
  h: number // height cm
  x: number // center cm
  y: number
  rot: number // degrees
  elevation: number // cm from floor (wall shelves etc.)
  clearance: number // cm of free space wanted in front
  color: string
  round?: boolean
  ikea?: IkeaInfo
  note?: string
}

export interface Plan {
  id: string
  household_id: string
  room_id: string
  name: string
  items: Item[]
  updated_at?: string
}

export interface Photo {
  id: string
  household_id: string
  room_id: string
  path: string
  caption: string | null
  created_at?: string
  url?: string
}

export interface Household {
  id: string
  name: string
  invite_code: string
}

export interface Member {
  user_id: string
  display_name: string | null
}

export interface IkeaResult {
  itemNo: string
  name: string
  typeName: string
  price: number | null
  currency: string
  image: string
  url: string
  measureText: string | null
  color: string | null
  nameFlags: string[]
}

export interface IkeaDetails {
  url: string
  itemNo?: string
  width?: number | null
  depth?: number | null
  height?: number | null
  round?: boolean
  measurements?: { name: string; measure: string }[]
  materials?: string | null
  vegan?: boolean | null
  flags?: string[]
  error?: string
}
