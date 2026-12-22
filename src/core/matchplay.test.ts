import { describe, expect, it } from 'vitest'
import {
  bracketPairs,
  bracketRounds,
  nineDifference,
  nineHoles,
  playMatch,
  playNine,
  semiPairing,
  seriesResult,
  type MatchSide,
} from './matchplay'
import { defaultHoles } from './externalCourse'
import type { CourseCard } from './scoring'

const card: CourseCard = { par: 72, courseRating: 71.4, slopeRating: 128, holes: defaultHoles() }

function side(name: string, playingHandicap: number, strokes: Record<number, number | null>): MatchSide {
  return { userId: name.toLowerCase(), name, playingHandicap, strokes }
}

/** Alle achtzehn Löcher mit derselben Schlagzahl über Par. */
function flat(over: number): Record<number, number> {
  const out: Record<number, number> = {}
  for (const hole of card.holes) out[hole.number] = hole.par + over
  return out
}

describe('Matchplay', () => {
  it('teilt ein Match, in dem beide gleich spielen', () => {
    const result = playMatch(card, side('A', 10, flat(1)), side('B', 10, flat(1)))
    expect(result.standing).toBe(0)
    expect(result.allSquare).toBe(true)
    expect(result.winner).toBeNull()
    expect(result.label).toBe('geteilt')
  })

  it('gibt dem höheren Handicap die Differenz nach Stroke-Index', () => {
    const result = playMatch(card, side('A', 10, flat(1)), side('B', 13, flat(1)))
    // B bekommt drei Schläge, auf den Löchern mit Stroke-Index 1 bis 3.
    const given = result.holes.filter((h) => h.given !== null)
    expect(given).toHaveLength(3)
    expect(given.map((h) => h.strokeIndex).sort((x, y) => x - y)).toEqual([1, 2, 3])
    expect(given.every((h) => h.given?.userId === 'b')).toBe(true)
    // Und gewinnt damit genau diese drei Löcher.
    expect(result.standing).toBe(-3)
  })

  it('schreibt ein entschiedenes Match als «3&2»', () => {
    const a = flat(1)
    const b = flat(1)
    // A gewinnt die Löcher 1, 2 und 3.
    b[1] = card.holes[0].par + 2
    b[2] = card.holes[1].par + 2
    b[3] = card.holes[2].par + 2
    // Danach teilen sie alles bis Loch 16.
    const result = playMatch(card, side('A', 10, a), side('B', 10, b))
    expect(result.decidedOnHole).toBe(16)
    expect(result.winner).toBe('home')
    expect(result.label).toBe('3&2')
  })

  it('schreibt einen Sieg auf dem letzten Loch als «1 auf»', () => {
    const a = flat(1)
    const b = flat(1)
    b[18] = card.holes[17].par + 2
    const result = playMatch(card, side('A', 10, a), side('B', 10, b))
    expect(result.decidedOnHole).toBe(18)
    expect(result.label).toBe('1 auf')
    expect(result.winner).toBe('home')
  })

  it('gibt ein Loch ohne Ergebnis an den, der eine Zahl hat', () => {
    const a = flat(1)
    const b: Record<number, number | null> = { ...flat(1) }
    b[7] = null
    const result = playMatch(card, side('A', 10, a), side('B', 10, b))
    expect(result.holes[6].winner).toBe('home')
    expect(result.standing).toBe(1)
  })

  it('zeigt den Zwischenstand, solange noch nicht alles gespielt ist', () => {
    const a: Record<number, number | null> = {}
    const b: Record<number, number | null> = {}
    for (let i = 1; i <= 5; i++) {
      a[i] = card.holes[i - 1].par
      b[i] = card.holes[i - 1].par + 1
    }
    const result = playMatch(card, side('A', 10, a), side('B', 10, b))
    expect(result.played).toBe(5)
    expect(result.standing).toBe(5)
    expect(result.winner).toBeNull() // 5 vorne, aber 13 noch zu spielen
    expect(result.label).toBe('5 auf')
  })

  it('beendet das Match, sobald der Vorsprung grösser ist als die Restlöcher', () => {
    const a = flat(0)
    const b = flat(2)
    const result = playMatch(card, side('A', 10, a), side('B', 10, b))
    // A gewinnt jedes Loch: nach Loch 10 steht es 10 zu 0 bei 8 Restlöchern.
    expect(result.decidedOnHole).toBe(10)
    expect(result.label).toBe('10&8')
  })
})

describe('Bracket', () => {
  it('setzt zu zweit nur den Final', () => {
    expect(bracketPairs(2)).toEqual([[1, 2]])
    expect(bracketRounds(2).map((r) => r.name)).toEqual(['final'])
  })

  it('setzt zu viert 1–4 und 2–3', () => {
    expect(bracketPairs(4)).toEqual([
      [1, 4],
      [2, 3],
    ])
    expect(bracketRounds(4).map((r) => r.name)).toEqual(['semi', 'final'])
  })

  it('setzt zu acht so, dass 1 und 2 sich erst im Final treffen', () => {
    const pairs = bracketPairs(8)
    expect(pairs).toEqual([
      [1, 8],
      [4, 5],
      [3, 6],
      [2, 7],
    ])
    // Erste zwei Paare bilden die obere Hälfte, die anderen die untere.
    const upper = pairs.slice(0, 2).flat()
    const lower = pairs.slice(2).flat()
    expect(upper).toContain(1)
    expect(lower).toContain(2)
    expect(bracketRounds(8).map((r) => r.name)).toEqual(['quarter', 'semi', 'final'])
  })
})

describe('Drei mal neun', () => {
  it('teilt den Kurs in zwei Neuner mit eigenen Stroke-Indizes', () => {
    const front = nineHoles(card, 'front')
    const back = nineHoles(card, 'back')

    expect(front.holes.map((h) => h.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(back.holes.map((h) => h.number)).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18])
    // Jede Neun trägt die Indizes 1 bis 9, jeden genau einmal.
    for (const neun of [front, back]) {
      expect([...neun.holes.map((h) => h.strokeIndex)].sort((a, b) => a - b)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9,
      ])
    }
    // Und das Par der Neun, nicht das des ganzen Platzes.
    expect(front.par).toBe(front.holes.reduce((s, h) => s + h.par, 0))
    expect(front.par).toBeLessThan(card.par)
  })

  it('behält auf der Neun die Rangfolge der achtzehn Löcher', () => {
    const front = nineHoles(card, 'front')
    const schwerstes = card.holes
      .filter((h) => h.number <= 9)
      .sort((a, b) => a.strokeIndex - b.strokeIndex)[0]
    expect(front.holes.find((h) => h.number === schwerstes.number)?.strokeIndex).toBe(1)
  })

  it('gibt über neun Löcher nur die halbe Differenz', () => {
    expect(nineDifference(side('A', 10, {}), side('B', 16, {}))).toBe(3)
    // Ungerade Differenzen werden aufgerundet.
    expect(nineDifference(side('A', 10, {}), side('B', 15, {}))).toBe(3)
    expect(nineDifference(side('A', 10, {}), side('B', 10, {}))).toBe(0)

    const result = playNine(card, 'front', side('A', 10, flat(1)), side('B', 16, flat(1)))
    const given = result.holes.filter((h) => h.given !== null)
    expect(given).toHaveLength(3)
    expect(given.every((h) => h.given?.userId === 'b')).toBe(true)
  })

  it('entscheidet eine Neun nach neun Löchern, nicht nach achtzehn', () => {
    const a = flat(1)
    const b = flat(1)
    b[1] = card.holes[0].par + 2 // A gewinnt Loch 1
    const result = playNine(card, 'front', side('A', 10, a), side('B', 10, b))
    expect(result.played).toBe(9)
    expect(result.winner).toBe('home')
    expect(result.label).toBe('1 auf')
  })

  it('gewinnt die Serie mit zwei Neunern, ohne die dritte zu spielen', () => {
    const serie = seriesResult([
      { key: 'a-front', label: 'A · Front 9', result: won('home') },
      { key: 'a-back', label: 'A · Back 9', result: won('home') },
      { key: 'b', label: 'Entscheidungsneun', result: null },
    ])
    expect(serie.winner).toBe('home')
    expect(serie.needsDecider).toBe(false)
    expect(serie.label).toBe('2:0')
  })

  it('verlangt die dritte Neun bei 1:1', () => {
    const serie = seriesResult([
      { key: 'a-front', label: 'A · Front 9', result: won('home') },
      { key: 'a-back', label: 'A · Back 9', result: won('away') },
      { key: 'b', label: 'Entscheidungsneun', result: null },
    ])
    expect(serie.winner).toBeNull()
    expect(serie.needsDecider).toBe(true)
    expect(serie.allSquare).toBe(false)
    expect(serie.label).toBe('1:1')
  })

  it('entscheidet die Serie auf der dritten Neun', () => {
    const serie = seriesResult([
      { key: 'a-front', label: 'A · Front 9', result: won('home') },
      { key: 'a-back', label: 'A · Back 9', result: won('away') },
      { key: 'b', label: 'B · Front 9', result: won('away') },
    ])
    expect(serie.winner).toBe('away')
    expect(serie.label).toBe('1:2')
  })

  it('zählt eine geteilte Neun für niemanden', () => {
    const serie = seriesResult([
      { key: 'a-front', label: 'A · Front 9', result: halved() },
      { key: 'a-back', label: 'A · Back 9', result: won('home') },
      { key: 'b', label: 'B · Front 9', result: halved() },
    ])
    // Eine gewonnene Neun reicht, wenn die anderen zwei geteilt sind.
    expect(serie.winner).toBe('home')
    expect(serie.halvedNines).toBe(2)
    expect(serie.label).toBe('1:0 (2 geteilt)')
  })

  it('schickt eine durchwegs geteilte Serie ins Stechen', () => {
    const serie = seriesResult([
      { key: 'a-front', label: 'A · Front 9', result: halved() },
      { key: 'a-back', label: 'A · Back 9', result: halved() },
      { key: 'b', label: 'B · Front 9', result: halved() },
    ])
    expect(serie.winner).toBeNull()
    expect(serie.allSquare).toBe(true)
    expect(serie.needsDecider).toBe(false)
  })

  it('wartet, solange auf einer Neun noch gespielt wird', () => {
    const serie = seriesResult([
      { key: 'a-front', label: 'A · Front 9', result: won('home') },
      { key: 'a-back', label: 'A · Back 9', result: null },
      { key: 'b', label: 'Entscheidungsneun', result: null },
    ])
    expect(serie.winner).toBeNull()
    expect(serie.needsDecider).toBe(true)
  })
})

describe('Bracket mit Freilos', () => {
  it('lässt bei sechs die ersten zwei aussetzen', () => {
    expect(bracketPairs(6)).toEqual([
      [3, 6],
      [4, 5],
    ])
    expect(bracketRounds(6)).toEqual([
      { name: 'quarter', matches: 2 },
      { name: 'semi', matches: 2 },
      { name: 'final', matches: 1 },
    ])
  })

  it('lässt die Brackets ohne Freilos, wie sie waren', () => {
    expect(bracketPairs(4)).toEqual([
      [1, 4],
      [2, 3],
    ])
    expect(bracketRounds(8)[0]).toEqual({ name: 'quarter', matches: 4 })
  })

  it('schickt den schwächeren Aufsteiger zur Nummer eins', () => {
    const paarung = semiPairing(
      [
        { userId: 'eins', seed: 1, handicapIndex: 4 },
        { userId: 'zwei', seed: 2, handicapIndex: 8 },
      ],
      [
        { userId: 'stark', seed: 4, handicapIndex: 9 },
        { userId: 'schwach', seed: 6, handicapIndex: 21 },
      ],
    )
    expect(paarung[0].home.userId).toBe('eins')
    expect(paarung[0].away.userId).toBe('schwach')
    expect(paarung[1].home.userId).toBe('zwei')
    expect(paarung[1].away.userId).toBe('stark')
  })

  it('richtet sich nach dem Handicap, nicht nach der Setznummer', () => {
    // Der besser Gesetzte hat das schlechtere Handicap — er geht zur Eins.
    const paarung = semiPairing(
      [
        { userId: 'eins', seed: 1, handicapIndex: 4 },
        { userId: 'zwei', seed: 2, handicapIndex: 8 },
      ],
      [
        { userId: 'dritter', seed: 3, handicapIndex: 19 },
        { userId: 'sechster', seed: 6, handicapIndex: 11 },
      ],
    )
    expect(paarung[0].away.userId).toBe('dritter')
    expect(paarung[1].away.userId).toBe('sechster')
  })

  it('nimmt bei gleichem Handicap die schlechtere Setznummer', () => {
    const paarung = semiPairing(
      [
        { userId: 'eins', seed: 1, handicapIndex: 4 },
        { userId: 'zwei', seed: 2, handicapIndex: 8 },
      ],
      [
        { userId: 'vierter', seed: 4, handicapIndex: 12 },
        { userId: 'fuenfter', seed: 5, handicapIndex: 12 },
      ],
    )
    expect(paarung[0].away.userId).toBe('fuenfter')
  })

  it('gilt ohne Handicap als der Schwächere', () => {
    const paarung = semiPairing(
      [
        { userId: 'eins', seed: 1, handicapIndex: 4 },
        { userId: 'zwei', seed: 2, handicapIndex: 8 },
      ],
      [
        { userId: 'ohne', seed: 3, handicapIndex: null },
        { userId: 'mit', seed: 6, handicapIndex: 24 },
      ],
    )
    expect(paarung[0].away.userId).toBe('ohne')
  })
})

/** Eine fertige Neun, auf der die gewünschte Seite ein Loch vorne liegt. */
function won(seite: 'home' | 'away') {
  const a = flat(1)
  const b = flat(1)
  if (seite === 'home') b[1] = card.holes[0].par + 2
  else a[1] = card.holes[0].par + 2
  return playNine(card, 'front', side('A', 10, a), side('B', 10, b))
}

/** Eine fertige Neun ohne Sieger. */
function halved() {
  return playNine(card, 'front', side('A', 10, flat(1)), side('B', 10, flat(1)))
}
