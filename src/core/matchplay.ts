import { strokesOnHole, type CourseCard } from './scoring.js'

/**
 * Matchplay.
 *
 * Im Playoff zählt nicht die Summe, sondern das einzelne Loch: wer es netto
 * gewinnt, geht ein Loch in Führung, und wer weiter vorne liegt, als noch Löcher
 * übrig sind, hat gewonnen. Daher «3&2» — drei Löcher vorne, zwei noch zu
 * spielen, Ende.
 *
 * Die Schläge werden nach dem **vollen Unterschied** vergeben: der Spieler mit
 * dem tieferen Handicap spielt ohne Vorgabe, der andere bekommt die Differenz
 * nach Stroke-Index. So steht es in der Abmachung und so macht es der Rest der
 * Golfwelt auch.
 *
 * Gerechnet wird aus den beiden Karten, die ohnehin eingetragen werden — niemand
 * muss «wer hat gewonnen» von Hand eintippen, und der Beleg liegt daneben.
 */

export interface MatchSide {
  userId: string
  name: string
  /** Playing Handicap aus der eigenen Karte. */
  playingHandicap: number
  strokes: Record<number, number | null>
}

export interface MatchHole {
  number: number
  par: number
  strokeIndex: number
  /** Schläge, die auf diesem Loch vergeben werden, und an wen. */
  given: { userId: string; strokes: number } | null
  grossHome: number | null
  grossAway: number | null
  netHome: number | null
  netAway: number | null
  /** 'home', 'away' oder null für geteilt. */
  winner: 'home' | 'away' | null
  /** Stand aus Sicht von home, nach diesem Loch. */
  standing: number
}

export interface MatchResult {
  holes: MatchHole[]
  /** Positiv heisst: home liegt vorne. */
  standing: number
  /** Gespielte Löcher mit Ergebnis auf mindestens einer Karte. */
  played: number
  /** Nach welchem Loch das Match entschieden war, null wenn offen oder geteilt. */
  decidedOnHole: number | null
  /** 'home', 'away', null = noch offen oder geteilt. */
  winner: 'home' | 'away' | null
  /** 'geteilt', wenn nach allen Löchern Gleichstand herrscht. */
  allSquare: boolean
  /** Wie man es aufschreibt: «3&2», «1 auf», «geteilt». */
  label: string
}

/**
 * Ein Match aus zwei Karten.
 *
 * `home` ist der höher gesetzte Spieler — nur für die Vorzeichen, auf das
 * Ergebnis hat das keinen Einfluss.
 */
export function playMatch(
  course: CourseCard,
  home: MatchSide,
  away: MatchSide,
  options: { difference?: number } = {},
): MatchResult {
  /* Über neun Löcher wird nur die halbe Differenz gegeben — sonst bekäme der
     Schwächere auf der halben Runde die ganzen Schläge. Wer sie selbst setzt,
     übergibt sie hier; sonst gilt der volle Unterschied wie über achtzehn. */
  const difference =
    options.difference ?? Math.abs(home.playingHandicap - away.playingHandicap)
  const receiver = home.playingHandicap > away.playingHandicap ? home : away
  const count = course.holes.length

  const holes: MatchHole[] = []
  let standing = 0
  let decidedOnHole: number | null = null
  let standingAtDecision = 0
  let played = 0

  course.holes.forEach((hole, index) => {
    const given = difference > 0 ? strokesOnHole(difference, hole.strokeIndex, count) : 0
    const homeGiven = receiver === home ? given : 0
    const awayGiven = receiver === away ? given : 0

    const grossHome = home.strokes[hole.number] ?? null
    const grossAway = away.strokes[hole.number] ?? null
    const netHome = grossHome === null ? null : grossHome - homeGiven
    const netAway = grossAway === null ? null : grossAway - awayGiven

    /* Ein Loch ohne Ergebnis auf einer Karte ist ein aufgenommenes Loch: wer
       eine Zahl hat, gewinnt es. Steht auf beiden Karten nichts, wurde es noch
       gar nicht gespielt — so ein Loch bewegt weder den Stand noch entscheidet
       es das Match. */
    let winner: 'home' | 'away' | null = null
    const touched = netHome !== null || netAway !== null

    if (touched) {
      played++
      if (netHome === null) winner = 'away'
      else if (netAway === null) winner = 'home'
      else if (netHome < netAway) winner = 'home'
      else if (netAway < netHome) winner = 'away'

      if (winner === 'home') standing++
      if (winner === 'away') standing--

      const remaining = count - (index + 1)
      if (decidedOnHole === null && Math.abs(standing) > remaining && Math.abs(standing) > 0) {
        decidedOnHole = hole.number
        standingAtDecision = standing
      }
    }

    holes.push({
      number: hole.number,
      par: hole.par,
      strokeIndex: hole.strokeIndex,
      given: given > 0 ? { userId: receiver.userId, strokes: given } : null,
      grossHome,
      grossAway,
      netHome,
      netAway,
      winner,
      standing,
    })
  })

  const complete = played === count
  const winner = decidedOnHole !== null ? (standingAtDecision > 0 ? 'home' : 'away') : null
  const allSquare = complete && standing === 0

  return {
    holes,
    standing,
    played,
    decidedOnHole,
    winner,
    allSquare,
    /* Nach der Entscheidung zählt der Stand von damals: ein Match endet auf dem
       Loch, auf dem es entschieden ist, auch wenn beide die Runde zu Ende
       spielen, weil sie ohnehin am Simulator stehen. */
    label: label(decidedOnHole !== null ? standingAtDecision : standing, decidedOnHole, count, complete),
  }
}

/** «3&2», «1 auf», «geteilt» — oder der Zwischenstand, solange es läuft. */
function label(
  standing: number,
  decidedOnHole: number | null,
  count: number,
  complete: boolean,
): string {
  const lead = Math.abs(standing)

  if (decidedOnHole !== null) {
    const remaining = count - decidedOnHole
    return remaining > 0 ? `${lead}&${remaining}` : `${lead} auf`
  }
  if (complete) return standing === 0 ? 'geteilt' : `${lead} auf`
  if (lead === 0) return 'alles gleich'
  return `${lead} auf`
}

/** Wer nach dem Stechen gewonnen hat, wird eingetragen, nicht gerechnet. */
export const SUDDEN_DEATH_LABEL = 'im Stechen'

/**
 * Das Bracket einer Playoff-Runde.
 *
 * Gesetzt wird so, dass sich 1 und 2 frühestens im Final treffen: 1 gegen den
 * Letzten, 2 gegen den Zweitletzten, und die Paare liegen in den Hälften über
 * Kreuz. Bei sechs haben die ersten zwei ein Freilos — dann steht hier nur
 * die erste Runde, und wer im Halbfinal auf wen trifft, entscheidet sich
 * erst danach (siehe `semiPairing`).
 */
export function bracketPairs(size: number): [number, number][] {
  if (size === 2) return [[1, 2]]
  /* Sechs: die ersten zwei haben ein Freilos und steigen im Halbfinal ein,
     drei bis sechs spielen über Kreuz um die zwei freien Plätze. Das belohnt
     eine gute Grundsaison, ohne die Playoffs auf vier zu verkleinern. */
  if (size === 6) {
    return [
      [3, 6],
      [4, 5],
    ]
  }
  if (size === 4) {
    return [
      [1, 4],
      [2, 3],
    ]
  }
  // Acht: 1–8 und 4–5 in der oberen Hälfte, 2–7 und 3–6 in der unteren.
  return [
    [1, 8],
    [4, 5],
    [3, 6],
    [2, 7],
  ]
}

/** Die Runden einer Playoff-Serie, von der ersten bis zum Final. */
export function bracketRounds(size: number): { name: string; matches: number }[] {
  const rounds: { name: string; matches: number }[] = []
  /* Bei sechs sind es zwei Viertelfinals statt vier — die Gesetzten eins und
     zwei warten im Halbfinal. */
  if (size === 6) rounds.push({ name: 'quarter', matches: 2 })
  else if (size >= 8) rounds.push({ name: 'quarter', matches: 4 })
  if (size >= 4) rounds.push({ name: 'semi', matches: 2 })
  rounds.push({ name: 'final', matches: 1 })
  return rounds
}

/* ------------------------------------------------- Drei mal neun Löcher */

/**
 * Welche Neun gespielt wird.
 *
 * Ein Playoff-Match läuft über drei Neuner: Front und Back eines Kurses, und
 * wenn es dann 1:1 steht, eine dritte Neun auf einem anderen Kurs. So steht in
 * jedem Match ein zweiter Platz, und ein einzelner Kurs, der einem liegt,
 * entscheidet die Saison nicht.
 */
export type Nine = 'front' | 'back'

export const NINE_LABELS: Record<Nine, string> = { front: 'Front 9', back: 'Back 9' }

/**
 * Neun Löcher eines Kurses als eigene Karte.
 *
 * Die Stroke-Indizes werden auf 1 bis 9 umgerechnet: Auf der Front 9 liegen
 * normalerweise die ungeraden (1, 3, 5 …), und wer die unverändert liesse,
 * verteilte die Schläge auf einer Neun nach einer Leiter, die für achtzehn
 * gemacht ist — die halbe Vorgabe landete dann auf viel zu wenigen Löchern.
 */
export function nineHoles(course: CourseCard, nine: Nine): CourseCard {
  const holes = course.holes
    .filter((hole) => (nine === 'front' ? hole.number <= 9 : hole.number > 9))
    .sort((a, b) => a.number - b.number)
  const nachIndex = [...holes].sort((a, b) => a.strokeIndex - b.strokeIndex)

  return {
    ...course,
    par: holes.reduce((sum, hole) => sum + hole.par, 0),
    /* Course Rating und Slope bleiben die des ganzen Platzes. Im Matchplay
       zählt nur der Unterschied der Vorgaben, und der ist vorher gerechnet. */
    holes: holes.map((hole) => ({ ...hole, strokeIndex: nachIndex.indexOf(hole) + 1 })),
  }
}

/** Die halbe Differenz, kaufmännisch gerundet — die Vorgabe über neun Löcher. */
export function nineDifference(home: MatchSide, away: MatchSide): number {
  return Math.round(Math.abs(home.playingHandicap - away.playingHandicap) / 2)
}

/** Eine Neun im Match: über neun Löcher, mit der halben Vorgabe. */
export function playNine(
  course: CourseCard,
  nine: Nine,
  home: MatchSide,
  away: MatchSide,
): MatchResult {
  return playMatch(nineHoles(course, nine), home, away, {
    difference: nineDifference(home, away),
  })
}

export interface SeriesSegment {
  /** 'a-front', 'a-back', 'b' — fest, damit sich eine Neun wiederfinden lässt. */
  key: string
  label: string
  /** Null, solange auf dieser Neun noch keine Karte liegt. */
  result: MatchResult | null
}

export interface SeriesResult {
  segments: SeriesSegment[]
  homeNines: number
  awayNines: number
  /** Geteilte Neunen zählen für niemanden, aber sie sind gespielt. */
  halvedNines: number
  /** Entschiedene Neunen, geteilte eingeschlossen. */
  finished: number
  winner: 'home' | 'away' | null
  /** Steht es nach zwei Neunen nicht 2:0, braucht es die dritte. */
  needsDecider: boolean
  /** Alle drei gespielt und trotzdem gleich: es muss gestochen werden. */
  allSquare: boolean
  label: string
}

/**
 * Wer die Serie gewonnen hat.
 *
 * Zwei gewonnene Neunen reichen, dann wird die dritte gar nicht mehr gespielt.
 * Geteilte Neunen zählen für niemanden — sind am Schluss alle drei gespielt und
 * steht es gleich, entscheidet das Stechen, und das trägt wie bisher jemand von
 * Hand ein.
 */
export function seriesResult(segments: SeriesSegment[]): SeriesResult {
  let homeNines = 0
  let awayNines = 0
  let halvedNines = 0

  for (const segment of segments) {
    const result = segment.result
    if (!result) continue
    if (result.winner === 'home') homeNines++
    else if (result.winner === 'away') awayNines++
    else if (result.allSquare) halvedNines++
  }

  const finished = homeNines + awayNines + halvedNines
  const alle = finished >= segments.length

  let winner: 'home' | 'away' | null = null
  if (homeNines >= 2) winner = 'home'
  else if (awayNines >= 2) winner = 'away'
  else if (alle && homeNines > awayNines) winner = 'home'
  else if (alle && awayNines > homeNines) winner = 'away'

  const allSquare = alle && winner === null
  const needsDecider = winner === null && !allSquare

  return {
    segments,
    homeNines,
    awayNines,
    halvedNines,
    finished,
    winner,
    needsDecider,
    allSquare,
    label: `${homeNines}:${awayNines}${halvedNines > 0 ? ` (${halvedNines} geteilt)` : ''}`,
  }
}

/* --------------------------------------------- Halbfinal nach Handicap */

export interface SemiCandidate {
  userId: string
  seed: number
  /** Indoor-Handicap im Moment der Setzung. */
  handicapIndex: number | null
}

/**
 * Wer im Halbfinal auf wen trifft, wenn eins und zwei ein Freilos hatten.
 *
 * Die Nummer eins bekommt den **schwächeren** der beiden Aufsteiger — gemessen
 * am Handicap, nicht am Platz in der Tabelle. Das ist der zweite Teil der
 * Belohnung fürs Freilos: ausgeruht und gegen den, der auf dem Papier weiter
 * weg ist.
 *
 * Ohne Handicap gilt man als der Schwächere, und bei Gleichstand entscheidet
 * die schlechtere Setznummer — dieselbe Reihenfolge wie in der Tabelle.
 */
export function semiPairing(
  seeded: [SemiCandidate, SemiCandidate],
  winners: [SemiCandidate, SemiCandidate],
): { home: SemiCandidate; away: SemiCandidate }[] {
  const [erster, zweiter] = [...seeded].sort((a, b) => a.seed - b.seed)
  const nach = [...winners].sort((a, b) => {
    const ha = a.handicapIndex ?? 99
    const hb = b.handicapIndex ?? 99
    if (ha !== hb) return hb - ha // höheres Handicap zuerst
    return b.seed - a.seed // sonst die schlechtere Setznummer
  })

  return [
    { home: erster, away: nach[0] },
    { home: zweiter, away: nach[1] },
  ]
}
