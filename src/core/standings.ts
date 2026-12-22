/**
 * Tabelle, Streichresultate und Power Rankings.
 *
 * Eine Regel steht über allem: gewertet werden die besten Wochen, nicht alle.
 * Bei zehn Wochen und zwei Streichresultaten zählen am Ende die besten acht —
 * und solange weniger Wochen gespielt sind, zählen eben alle, die es gibt. Sonst
 * stünde in Woche 2 eine Tabelle, in der die halbe Liga bei null liegt.
 *
 * Reine Rechnung, keine Datenbank: was hier herauskommt, lässt sich Zeile für
 * Zeile nachrechnen, und genau das erwartet man von einer Tabelle, an der eine
 * Saison hängt.
 */

export interface PlayerResult {
  weekNumber: number
  points: number
  /** Unbestätigte Karten zählen vorläufig mit, werden aber ausgewiesen. */
  confirmed: boolean
}

export interface PlayerInput {
  userId: string
  name: string
  avatarUrl: string | null
  indoorHandicap: number | null
  joinedWeek: number
  status: 'active' | 'withdrawn'
  results: PlayerResult[]
}

export interface StandingRow {
  rank: number
  userId: string
  name: string
  avatarUrl: string | null
  indoorHandicap: number | null
  status: 'active' | 'withdrawn'
  /** Punkte je Woche, null wenn (noch) kein Ergebnis vorliegt. */
  byWeek: Record<number, number | null>
  /** Wochen, deren Punkte in die Wertung zählen. */
  countedWeeks: number[]
  /** Wochen, die als Streichresultat aus der Wertung fallen. */
  droppedWeeks: number[]
  total: number
  played: number
  best: number
  average: number
  weekWins: number
  unconfirmed: number
}

export interface StandingsOptions {
  /** Spielwochen der Saison insgesamt. */
  weeks: number
  /** Wie viele der schlechtesten Wochen gestrichen werden. */
  droppedWeeks: number
  /** Wochen, deren Deadline vorbei ist — dort zählt eine fehlende Karte als 0. */
  closedWeeks: number[]
  /**
   * Wie viele Wochen schon angefangen haben. Fehlt der Wert, gilt die ganze
   * Saison — so verhalten sich ältere Aufrufe wie bisher.
   */
  startedWeeks?: number
}

/**
 * Wie viele Wochen gerade zählen.
 *
 * Das Streichresultat wächst mit: In Woche 3 zählen die besten zwei, in Woche 4
 * die besten drei. Vorher stand hier die volle Saisonlänge, und damit griff die
 * Streichung erst am Schluss — mitten in der Saison schleppte eine verpasste
 * Woche ihre null Punkte wochenlang mit, obwohl sie am Ende weggefallen wäre.
 * Die Tabelle zeigte also eine Reihenfolge, die so nie zustande kommen würde.
 */
export function countingWeeks(options: StandingsOptions): number {
  const bisher = Math.min(options.startedWeeks ?? options.weeks, options.weeks)
  return Math.max(1, bisher - options.droppedWeeks)
}

/** Die Tabelle. */
export function standings(players: PlayerInput[], options: StandingsOptions): StandingRow[] {
  const closed = new Set(options.closedWeeks)

  const rows = players.map((player) => {
    const byWeek: Record<number, number | null> = {}
    const values: { weekNumber: number; points: number }[] = []

    for (let week = 1; week <= options.weeks; week++) {
      const result = player.results.find((r) => r.weekNumber === week)
      if (result) {
        byWeek[week] = result.points
        values.push({ weekNumber: week, points: result.points })
      } else if (closed.has(week) && week >= player.joinedWeek) {
        // Vorbei und nichts abgegeben: null Punkte, und die zählen als Ergebnis.
        byWeek[week] = 0
        values.push({ weekNumber: week, points: 0 })
      } else {
        byWeek[week] = null
      }
    }

    /*
     * So viele Wochen zählen, wie es Ergebnisse gibt — höchstens aber die
     * bisher gespielten abzüglich der Streichresultate. Wer weniger Ergebnisse
     * hat als die Grenze, behält alle: ein spät Dazugekommener verliert nichts,
     * er hat ja ohnehin weniger Wochen hinter sich.
     */
    const counting = Math.min(values.length, countingWeeks(options))
    const ranked = [...values].sort((a, b) => b.points - a.points)
    const counted = ranked.slice(0, counting)
    const dropped = ranked.slice(counting)

    /* Gerundet, weil die Platzpunkte Zehntel sind: 11.6 + 15 + 10.2 ergibt in
       Fliesskomma sonst 36.800000000000004, und das stuende dann so da. Bei
       ganzen Stableford-Punkten aendert das Runden nichts. */
    const total = round1(counted.reduce((sum, v) => sum + v.points, 0))
    const played = player.results.length

    return {
      rank: 0,
      userId: player.userId,
      name: player.name,
      avatarUrl: player.avatarUrl,
      indoorHandicap: player.indoorHandicap,
      status: player.status,
      byWeek,
      countedWeeks: counted.map((v) => v.weekNumber).sort((a, b) => a - b),
      droppedWeeks: dropped.map((v) => v.weekNumber).sort((a, b) => a - b),
      total,
      played,
      best: player.results.length ? Math.max(...player.results.map((r) => r.points)) : 0,
      average: player.results.length
        ? Math.round((player.results.reduce((s, r) => s + r.points, 0) / player.results.length) * 10) / 10
        : 0,
      weekWins: 0,
      unconfirmed: player.results.filter((r) => !r.confirmed).length,
    } satisfies StandingRow
  })

  /* Wochensiege: wer in einer Woche die meisten Punkte hat. Gleichstand zählt
     für beide — ein geteilter Wochensieg ist ein Wochensieg. */
  for (let week = 1; week <= options.weeks; week++) {
    const scores = rows
      .map((row) => ({ row, points: row.byWeek[week] }))
      .filter((s): s is { row: StandingRow; points: number } => s.points !== null)
    if (!scores.length) continue
    const top = Math.max(...scores.map((s) => s.points))
    if (top === 0) continue
    for (const score of scores) if (score.points === top) score.row.weekWins++
  }

  /* Reihenfolge: Punkte, dann bessere Einzelrunde, dann Wochensiege, dann
     tieferes Indoor-Handicap. Ausgeschiedene stehen am Ende. */
  rows.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1
    if (b.total !== a.total) return b.total - a.total
    if (b.best !== a.best) return b.best - a.best
    if (b.weekWins !== a.weekWins) return b.weekWins - a.weekWins
    const ha = a.indoorHandicap ?? 99
    const hb = b.indoorHandicap ?? 99
    if (ha !== hb) return ha - hb
    return a.name.localeCompare(b.name, 'de-CH')
  })

  // Gleiche Punktzahl und gleiche Entscheidungskriterien heisst gleicher Rang.
  rows.forEach((row, i) => {
    const previous = rows[i - 1]
    row.rank =
      previous &&
      previous.total === row.total &&
      previous.best === row.best &&
      previous.weekWins === row.weekWins
        ? previous.rank
        : i + 1
  })

  return rows
}

export interface PowerRow {
  userId: string
  name: string
  avatarUrl: string | null
  /** Schnitt der letzten drei Runden. */
  form: number
  /** Schnitt der drei davor — die Grundlage für den Trend. */
  previousForm: number | null
  /** form minus previousForm. */
  trend: number | null
  average: number
  /** Standardabweichung der Punkte: je kleiner, desto verlässlicher. */
  spread: number
  /** Form und Saisonschnitt gewichtet — die Reihenfolge der Power Rankings. */
  score: number
  rank: number
}

/**
 * Power Rankings: wer gerade in Form ist, nicht wer die meisten Punkte
 * gesammelt hat.
 *
 * Drei Viertel Form, ein Viertel Saisonschnitt — reine Form wäre Rauschen, der
 * reine Schnitt wäre schon die Tabelle.
 */
export function powerRankings(players: PlayerInput[], formRounds = 3): PowerRow[] {
  const rows = players
    .filter((p) => p.status === 'active' && p.results.length > 0)
    .map((player) => {
      const points = [...player.results]
        .sort((a, b) => a.weekNumber - b.weekNumber)
        .map((r) => r.points)

      const last = points.slice(-formRounds)
      const previous = points.slice(-formRounds * 2, -formRounds)
      const form = mean(last)
      const previousForm = previous.length ? mean(previous) : null
      const average = mean(points)

      return {
        userId: player.userId,
        name: player.name,
        avatarUrl: player.avatarUrl,
        form,
        previousForm,
        trend: previousForm === null ? null : round1(form - previousForm),
        average,
        spread: standardDeviation(points),
        score: round1(form * 0.75 + average * 0.25),
        rank: 0,
      } satisfies PowerRow
    })

  rows.sort((a, b) => b.score - a.score || b.average - a.average)
  rows.forEach((row, i) => {
    row.rank = i + 1
  })
  return rows
}

function mean(values: number[]): number {
  if (!values.length) return 0
  return round1(values.reduce((sum, v) => sum + v, 0) / values.length)
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function standardDeviation(values: number[]): number {
  if (values.length < 2) return 0
  const average = values.reduce((sum, v) => sum + v, 0) / values.length
  const variance = values.reduce((sum, v) => sum + (v - average) ** 2, 0) / (values.length - 1)
  return round1(Math.sqrt(variance))
}

/* ------------------------------------------------------- Platzpunkte */

export interface PlacementOptions {
  /** Punkte fürs Antreten, unabhängig vom Rang. */
  base: number
  /** Punkte, die sich über das Feld verteilen. */
  spread: number
}

/**
 * Drei fürs Antreten, zwölf nach Anteil des geschlagenen Feldes.
 *
 * Die drei sind die Stellschraube: Sie entscheiden, was ein Abend wert ist, an
 * dem man Letzter wird. Bei null wäre Antreten so viel wert wie Fernbleiben,
 * bei sechs käme ein dreifacher Letzter auf die halbe Siegerpunktzahl — in der
 * Preseason sind es mit dieser Einstellung knapp ein Viertel.
 */
export const DEFAULT_PLACEMENT: PlacementOptions = { base: 3, spread: 12 }

/**
 * Was ein Platz zahlt.
 *
 * Nicht der wievielte du warst zählt, sondern welchen Anteil des Feldes du
 * geschlagen hast. Dadurch fällt die Teilnehmerzahl aus der Rechnung: Sieger
 * immer base + spread, Letzter immer base, egal ob drei oder elf antreten.
 *
 * Eine feste Leiter (15/12/10/8…) kann das nicht. Dort zahlt der letzte Platz
 * bei sechs Spielern sechs Punkte und bei elf nur einen — ein dünner Abend
 * wird zur Goldgrube, und wer immer dabei ist, sammelt fast von selbst die
 * halbe Siegerpunktzahl ein.
 */
export function placementValue(rank: number, field: number, options = DEFAULT_PLACEMENT): number {
  if (field <= 1) return round1(options.base + options.spread)
  const beaten = field - 1 - rank
  return round1(options.base + (options.spread * beaten) / (field - 1))
}

/**
 * Rechnet die Netto-Stableford-Punkte einer Saison in Platzpunkte um.
 *
 * Danach läuft alles Weitere unverändert: Streichresultate, Wochensiege,
 * Reihenfolge. Nur die Zahl, auf der sie rechnen, ist eine andere.
 *
 * Wer in einer Woche keine Karte hat, bekommt auch keine — ob daraus eine Null
 * wird, entscheidet wie bisher `standings`, je nachdem ob die Woche vorbei ist.
 * Genau darin liegt die Belohmung fürs Antreten: Letzter sein gibt `base`,
 * nicht dabei sein gibt null.
 */
export function placementPoints(
  players: PlayerInput[],
  weeks: number,
  options: PlacementOptions = DEFAULT_PLACEMENT,
): PlayerInput[] {
  const umgerechnet = new Map<string, Map<number, number>>()
  for (const player of players) umgerechnet.set(player.userId, new Map())

  for (let week = 1; week <= weeks; week++) {
    const feld = players
      .map((player) => ({
        userId: player.userId,
        points: player.results.find((r) => r.weekNumber === week)?.points,
      }))
      .filter((e): e is { userId: string; points: number } => e.points !== undefined)
      .sort((a, b) => b.points - a.points)

    /* Gleichstand teilt sich die belegten Plätze — ein geteilter zweiter Platz
       ist weder der zweite noch der dritte, sondern beides halb. */
    let i = 0
    while (i < feld.length) {
      let j = i
      while (j + 1 < feld.length && feld[j + 1].points === feld[i].points) j++
      let summe = 0
      for (let k = i; k <= j; k++) summe += placementValue(k, feld.length, options)
      const geteilt = round1(summe / (j - i + 1))
      for (let k = i; k <= j; k++) umgerechnet.get(feld[k].userId)!.set(week, geteilt)
      i = j + 1
    }
  }

  return players.map((player) => ({
    ...player,
    results: player.results.map((result) => ({
      ...result,
      points: umgerechnet.get(player.userId)!.get(result.weekNumber) ?? result.points,
    })),
  }))
}
