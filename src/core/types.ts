/** Die Formen, die zwischen Server und App hin und her gehen. */

export interface User {
  id: string
  email: string
  name: string
  role: 'admin' | 'member'
  /** Darf Admins ernennen — der einzige Unterschied zum Admin. */
  isSuperadmin: boolean
  outdoorHandicap: number | null
  avatarUrl: string | null
  colorIndex: number
  clubDistances: Record<string, number>
}

export interface SeasonSummary {
  id: string
  name: string
  status: 'draft' | 'active' | 'playoffs' | 'finished' | 'archived'
  joinCode: string | null
  indoorHandicap: number | null
  joinedWeek: number
  /** Ob dieser Mensch darin mitspielt — ein Admin sieht auch fremde Ligen. */
  playing?: boolean
}

export interface MeResponse {
  user: User | null
  /** Die Liga, die ohne eigene Wahl gezeigt wird: die oberste aus `seasons`. */
  season?: SeasonSummary | null
  /** Alle Ligen, die dieser Mensch sehen darf — die Liste für den Umschalter. */
  seasons?: SeasonSummary[]
  needsFirstAccount?: boolean
  awaitingConfirmation?: number
  unreadNotifications?: number
}

/** Die Schläger, für die man eine Distanz hinterlegen kann. */
export const CLUBS = [
  'Driver',
  '3 Holz',
  '5 Holz',
  '4 Eisen',
  '5 Eisen',
  '6 Eisen',
  '7 Eisen',
  '8 Eisen',
  '9 Eisen',
  'Pitching Wedge',
  'Gap Wedge',
  'Sand Wedge',
  'Lob Wedge',
] as const
