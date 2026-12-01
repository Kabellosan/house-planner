import type { Category, Item } from './types'

export interface Preset {
  name: string
  category: Category
  w: number
  d: number
  h: number
  clearance: number
  color: string
  elevation?: number
  round?: boolean
}

// Typical sizes (cm). Clearance = free space you usually want in front.
export const PRESETS: { group: string; items: Preset[] }[] = [
  {
    group: 'Bedroom',
    items: [
      { name: 'Double bed 160', category: 'bed', w: 160, d: 200, h: 45, clearance: 60, color: '#e8e1d5' },
      { name: 'Double bed 180', category: 'bed', w: 180, d: 200, h: 45, clearance: 60, color: '#e8e1d5' },
      { name: 'Single bed 90', category: 'bed', w: 90, d: 200, h: 45, clearance: 60, color: '#e8e1d5' },
      { name: 'Nightstand', category: 'storage', w: 45, d: 40, h: 55, clearance: 0, color: '#a07d5a' },
      { name: 'Wardrobe 100', category: 'wardrobe', w: 100, d: 60, h: 201, clearance: 70, color: '#ffffff' },
      { name: 'Wardrobe 150', category: 'wardrobe', w: 150, d: 60, h: 236, clearance: 70, color: '#ffffff' },
      { name: 'Chest of drawers', category: 'storage', w: 80, d: 48, h: 100, clearance: 60, color: '#ffffff' },
    ],
  },
  {
    group: 'Living',
    items: [
      { name: '3-seat sofa', category: 'sofa', w: 220, d: 92, h: 80, clearance: 45, color: '#7d8a8e' },
      { name: '2-seat sofa', category: 'sofa', w: 170, d: 90, h: 80, clearance: 45, color: '#7d8a8e' },
      { name: 'Corner sofa', category: 'sofa', w: 260, d: 160, h: 80, clearance: 45, color: '#7d8a8e' },
      { name: 'Armchair', category: 'chair', w: 80, d: 85, h: 90, clearance: 40, color: '#b9845a' },
      { name: 'Coffee table', category: 'table', w: 120, d: 60, h: 45, clearance: 0, color: '#8a6a4a' },
      { name: 'Round coffee table', category: 'table', w: 80, d: 80, h: 45, clearance: 0, color: '#8a6a4a', round: true },
      { name: 'TV bench', category: 'tv', w: 180, d: 42, h: 50, clearance: 0, color: '#3b3b3b' },
      { name: 'Bookcase', category: 'shelf', w: 80, d: 28, h: 202, clearance: 50, color: '#ffffff' },
      { name: 'Floor lamp', category: 'lamp', w: 35, d: 35, h: 170, clearance: 0, color: '#d9c38a', round: true },
      { name: 'Rug 200×300', category: 'rug', w: 300, d: 200, h: 1, clearance: 0, color: '#b6a58f' },
      { name: 'Rug 160×230', category: 'rug', w: 230, d: 160, h: 1, clearance: 0, color: '#b6a58f' },
      { name: 'Plant', category: 'plant', w: 45, d: 45, h: 120, clearance: 0, color: '#5f8a5a', round: true },
    ],
  },
  {
    group: 'Dining & work',
    items: [
      { name: 'Dining table 4p', category: 'table', w: 140, d: 80, h: 74, clearance: 0, color: '#a07d5a' },
      { name: 'Dining table 6p', category: 'table', w: 200, d: 90, h: 74, clearance: 0, color: '#a07d5a' },
      { name: 'Round table Ø110', category: 'table', w: 110, d: 110, h: 74, clearance: 0, color: '#a07d5a', round: true },
      { name: 'Dining chair', category: 'chair', w: 45, d: 52, h: 85, clearance: 40, color: '#5b5b5b' },
      { name: 'Desk', category: 'desk', w: 120, d: 60, h: 74, clearance: 80, color: '#ffffff' },
      { name: 'Office chair', category: 'chair', w: 65, d: 65, h: 110, clearance: 0, color: '#333333' },
      { name: 'Wall shelf', category: 'shelf', w: 80, d: 25, h: 30, clearance: 0, color: '#ffffff', elevation: 150 },
    ],
  },
  {
    group: 'Kitchen & bath',
    items: [
      { name: 'Base cabinet 60', category: 'storage', w: 60, d: 60, h: 88, clearance: 100, color: '#f4f4f4' },
      { name: 'Wall cabinet 60', category: 'storage', w: 60, d: 37, h: 80, clearance: 0, color: '#f4f4f4', elevation: 140 },
      { name: 'Fridge', category: 'appliance', w: 60, d: 65, h: 185, clearance: 100, color: '#dcdcdc' },
      { name: 'Dishwasher', category: 'appliance', w: 60, d: 60, h: 85, clearance: 100, color: '#dcdcdc' },
      { name: 'Washing machine', category: 'appliance', w: 60, d: 60, h: 85, clearance: 90, color: '#dcdcdc' },
    ],
  },
]

export const CATEGORY_CLEARANCE: Record<Category, number> = {
  bed: 60, sofa: 45, chair: 40, table: 0, desk: 80, storage: 60, wardrobe: 70, shelf: 50, tv: 0, rug: 0, appliance: 90, plant: 0, lamp: 0, other: 0,
}

/** Guess a category from an IKEA type name (Danish). */
export function guessCategory(typeName: string): Category {
  const t = typeName.toLowerCase()
  if (/tæppe|løber/.test(t)) return 'rug'
  if (/seng(?!e(bord|tøj|tæppe|lampe))|sengestel|madras/.test(t)) return 'bed'
  if (/sofa|chaiselong|daybed/.test(t)) return 'sofa'
  if (/stol|lænestol|taburet|puf|bænk/.test(t)) return 'chair'
  if (/skrivebord|computerbord/.test(t)) return 'desk'
  if (/bord/.test(t)) return 'table'
  if (/garderobe|klædeskab/.test(t)) return 'wardrobe'
  if (/reol|hylde/.test(t)) return 'shelf'
  if (/tv/.test(t)) return 'tv'
  if (/lampe|lamper/.test(t)) return 'lamp'
  if (/plante|potte/.test(t)) return 'plant'
  if (/køleskab|fryser|opvaskemaskine|vaskemaskine|ovn|komfur/.test(t)) return 'appliance'
  if (/skab|kommode|skuffe|opbevaring/.test(t)) return 'storage'
  return 'other'
}

/** Parse IKEA's short measure text like "200x90 cm" or "Ø80 cm". */
export function parseMeasureText(s: string | null | undefined): { w: number; d: number; round?: boolean } | null {
  if (!s) return null
  const t = s.replace(/,/g, '.')
  const round = t.match(/Ø\s*([\d.]+)\s*cm/i)
  if (round) return { w: +round[1], d: +round[1], round: true }
  const m = t.match(/([\d.]+)\s*x\s*([\d.]+)/i)
  if (m) return { w: +m[1], d: +m[2] }
  return null
}

export type NewItem = Omit<Item, 'id' | 'x' | 'y' | 'rot'>
export const presetToItem = (p: Preset): NewItem => ({
  name: p.name, category: p.category, w: p.w, d: p.d, h: p.h, clearance: p.clearance, color: p.color,
  elevation: p.elevation ?? 0, round: p.round,
})
