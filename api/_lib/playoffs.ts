import { sql } from './db.js'
import { HttpError } from './http.js'
import { courseCard } from './rounds.js'
import { settingsOf, type SeasonRow } from './season.js'
import { scoreRound } from '../../src/core/scoring.js'
import {
  bracketPairs,
  bracketRounds,
  NINE_LABELS,
  playNine,
  semiPairing,
  seriesResult,
  type MatchSide,
  type Nine,
  type SemiCandidate,
  type SeriesSegment,
} from '../../src/core/matchplay.js'
import { buildWeeks } from '../../src/core/dates.js'
import { notify } from './notify.js'

/**
 * Die Playoffs.
 *
 * Nach der Grundsaison treten die Besten im K.-o.-System an. Das Bracket wird
 * einmal vollständig angelegt — mit leeren Plätzen für die späteren Runden —
 * damit von Anfang an sichtbar ist, wer auf wen treffen könnte.
 *
 * Wer weiterkommt, rechnet sich aus den Karten: beide Spieler tragen ihre Runde
 * ein wie immer, bestätigen sich gegenseitig, und daraus entsteht «3&2». Nur das
 * Stechen nach einem geteilten Match wird eingetragen, weil es sich nicht aus
 * achtzehn Löchern ergibt.
 */

/** Bringt das Bracket in Gang: Wochen anlegen, Paarungen setzen. */
export async function startPlayoffs(season: SeasonRow, table: { userId: string }[]) {
  const settings = settingsOf(season)
  const size = settings.playoffSize

  const qualified = table.slice(0, size)
  if (qualified.length < size) {
    throw new HttpError(
      400,
      `Für ${size} Playoff-Plätze braucht es ${size} Spieler mit Resultaten.`,
    )
  }

  /**
   * Ein zweiter Anlauf ist erlaubt, solange im Playoff noch nichts passiert ist.
   * Das ist kein Komfort, sondern Notwendigkeit: diese Funktion schreibt viele
   * Zeilen und läuft nicht in einer Transaktion — bricht sie in der Mitte ab,
   * muss man sie wiederholen können, statt mit einem halben Bracket dazustehen.
   */
  const played = (await sql`
    SELECT 1 FROM rounds r JOIN weeks w ON w.id = r.week_id
    WHERE r.season_id = ${season.id} AND w.kind = 'playoff'
    LIMIT 1
  `) as any[]
  if (played.length) throw new HttpError(409, 'Im Playoff wurde schon gespielt.')

  const decided = (await sql`
    SELECT 1 FROM matches WHERE season_id = ${season.id} AND winner_id IS NOT NULL LIMIT 1
  `) as any[]
  if (decided.length) throw new HttpError(409, 'Die Playoffs laufen schon.')

  await sql`DELETE FROM matches WHERE season_id = ${season.id}`
  await sql`DELETE FROM weeks WHERE season_id = ${season.id} AND kind = 'playoff'`

  const last = (await sql`
    SELECT number, ends_at FROM weeks
    WHERE season_id = ${season.id} AND kind = 'regular'
    ORDER BY number DESC LIMIT 1
  `) as any[]
  if (!last[0]) throw new HttpError(400, 'Es gibt noch keine Grundsaison.')

  /* Bei sechs haben die ersten zwei ein Freilos: Sie steigen im Halbfinal
     ein, und drei bis sechs spielen über Kreuz um die zwei freien Plätze. */
  const mitFreilos = size === 6
  const rounds = bracketRounds(size)
  if (settings.thirdPlace && size >= 4) rounds.splice(rounds.length - 1, 0, { name: 'third', matches: 1 })

  /* Eine Woche pro Runde, direkt im Anschluss an die Grundsaison. Das Spiel um
     Platz 3 läuft in derselben Woche wie der Final. */
  const startDate = new Date(new Date(last[0].ends_at).getTime() + 86400_000)
    .toISOString()
    .slice(0, 10)
  const playoffWeeks = rounds.filter((r) => r.name !== 'third').length
  /* Playoff-Runden laufen nacheinander — der Halbfinal kann nicht beginnen,
     solange der Viertelfinal offen ist. Sie bekommen darum dasselbe längere
     Fenster wie die Grundsaison, aber im gleichen Takt statt überlappend. */
  const windows = buildWeeks({
    startDate,
    weeks: playoffWeeks,
    deadlineHour: settings.deadlineHour,
    openWeeks: settings.openWeeks,
    strideWeeks: settings.openWeeks,
  })

  let weekNumber = last[0].number
  let windowIndex = 0
  const weekByRound = new Map<string, string>()

  for (const round of rounds) {
    if (round.name === 'third') {
      // Platz 3 teilt sich die Woche mit dem Final.
      weekByRound.set('third', weekByRound.get('final') ?? '')
      continue
    }
    weekNumber++
    const window = windows[windowIndex++]
    const created = (await sql`
      INSERT INTO weeks (season_id, number, kind, playoff_round, starts_at, ends_at, status)
      VALUES (${season.id}, ${weekNumber}, 'playoff', ${round.name},
              ${window.startsAt.toISOString()}, ${window.endsAt.toISOString()}, 'upcoming')
      RETURNING id
    `) as any[]
    weekByRound.set(round.name, created[0].id)
    if (round.name === 'final' && settings.thirdPlace && size >= 4) {
      weekByRound.set('third', created[0].id)
    }
  }

  // Die erste Runde bekommt die Paarungen, die späteren leere Plätze.
  for (const round of rounds) {
    const weekId = weekByRound.get(round.name)
    if (!weekId) continue

    if (round.name === rounds[0].name) {
      const pairs = bracketPairs(size)
      for (const [slot, [homeSeed, awaySeed]] of pairs.entries()) {
        await sql`
          INSERT INTO matches (season_id, week_id, round_name, slot, home_id, away_id,
                               home_seed, away_seed)
          VALUES (${season.id}, ${weekId}, ${round.name}, ${slot + 1},
                  ${qualified[homeSeed - 1].userId}, ${qualified[awaySeed - 1].userId},
                  ${homeSeed}, ${awaySeed})
        `
      }
    } else if (mitFreilos && round.name === 'semi') {
      /* Die Gesetzten sitzen von Anfang an im Halbfinal, damit im Bracket
         sofort steht, worum die erste Runde spielt. Wer ihnen gegenübersteht,
         entscheidet später das Handicap — siehe `fillSemisByHandicap`. */
      for (const [index, player] of qualified.slice(0, 2).entries()) {
        await sql`
          INSERT INTO matches (season_id, week_id, round_name, slot, home_id, home_seed)
          VALUES (${season.id}, ${weekId}, ${round.name}, ${index + 1},
                  ${player.userId}, ${index + 1})
        `
      }
    } else {
      /* Das kleine Finale läuft in derselben Woche wie der Final, und die
         Plätze einer Woche sind eindeutig — also bekommt es den zweiten. */
      const first = round.name === 'third' ? 2 : 1
      for (let slot = first; slot < first + round.matches; slot++) {
        await sql`
          INSERT INTO matches (season_id, week_id, round_name, slot)
          VALUES (${season.id}, ${weekId}, ${round.name}, ${slot})
        `
      }
    }
  }

  await sql`UPDATE seasons SET status = 'playoffs', updated_at = now() WHERE id = ${season.id}`

  for (const [index, player] of qualified.entries()) {
    await notify({
      userId: player.userId,
      kind: 'playoff-start',
      title: `Die Playoffs stehen — du bist als Nummer ${index + 1} gesetzt`,
      body:
        mitFreilos && index < 2
          ? 'Du hast ein Freilos und bist direkt im Halbfinal. Schau dir das Bracket an.'
          : 'Schau dir das Bracket an. Die Kurse trägt der Admin ein.',
      link: '#/playoffs',
      dedupeKey: `playoff-start:${season.id}:${player.userId}`,
    })
  }

  return { rounds: rounds.map((r) => r.name), qualified: qualified.length }
}

export interface SegmentView {
  /** 'a-front' | 'a-back' | 'b' */
  key: string
  /** 'Front 9' oder 'Back 9'. */
  nine: string
  courseId: string | null
  courseName: string | null
  /** Stand auf dieser Neun, solange sie läuft: «2&1», «alles gleich». */
  label: string | null
  standing: number
  played: number
  winner: 'home' | 'away' | null
  allSquare: boolean
}

export interface MatchView {
  id: string
  roundName: string
  slot: number
  weekId: string
  weekNumber: number
  startsAt: string
  endsAt: string
  home: { id: string; name: string; seed: number | null; avatarUrl: string | null } | null
  away: { id: string; name: string; seed: number | null; avatarUrl: string | null } | null
  /** Der Platz, auf dem Front und Back gespielt werden. */
  courseId: string | null
  courseName: string | null
  /** Der zweite Platz, auf dem die Entscheidungsneun läuft. */
  deciderCourseId: string | null
  deciderCourseName: string | null
  deciderNine: 'front' | 'back' | null
  winnerId: string | null
  result: string | null
  decidedBy: string | null
  /** Stand der Serie aus den Karten, solange das Match läuft. */
  live: {
    label: string
    homeNines: number
    awayNines: number
    /** Entschiedene Neuner, geteilte eingeschlossen. */
    finishedNines: number
    winner: 'home' | 'away' | null
    /** Steht es nicht 2:0, braucht es die dritte Neun. */
    needsDecider: boolean
    /** Alle drei gespielt und trotzdem gleich: Stechen. */
    allSquare: boolean
    segments: SegmentView[]
  } | null
  cards: {
    userId: string
    roundId: string
    status: string
    segment: string
    /** Netto-Stableford der Achtzehn; bei der Entscheidungsneun null. */
    points: number | null
  }[]
}

/**
 * Das Bracket mit allem, was die Ansicht braucht.
 *
 * Ein Playoff-Match sind drei Neuner: Front und Back des ersten Platzes aus der
 * Achtzehner-Karte, die beide ohnehin eintragen, und wenn es dann 1:1 steht,
 * eine dritte Neun auf dem zweiten Platz aus einer eigenen Karte. Zwei
 * gewonnene Neuner entscheiden; die dritte wird dann gar nicht mehr gespielt.
 */
export async function bracketState(season: SeasonRow): Promise<MatchView[]> {
  const rows = (await sql`
    SELECT m.id, m.round_name, m.slot, m.week_id, m.home_id, m.away_id, m.home_seed, m.away_seed,
           m.winner_id, m.result, m.decided_by, m.course_id,
           m.decider_course_id, m.decider_nine,
           h.name AS home_name, h.avatar_url AS home_avatar,
           a.name AS away_name, a.avatar_url AS away_avatar,
           c.name AS course_name, d.name AS decider_course_name,
           w.number AS week_number, w.starts_at, w.ends_at
    FROM matches m
    JOIN weeks w ON w.id = m.week_id
    LEFT JOIN users h ON h.id = m.home_id
    LEFT JOIN users a ON a.id = m.away_id
    LEFT JOIN courses c ON c.id = m.course_id
    LEFT JOIN courses d ON d.id = m.decider_course_id
    WHERE m.season_id = ${season.id}
    ORDER BY w.number, m.round_name, m.slot
  `) as any[]

  const out: MatchView[] = []
  for (const row of rows) {
    if (!row.home_id || !row.away_id) {
      out.push({ ...view(row), live: null, cards: [] })
      continue
    }

    const rounds = (await sql`
      SELECT r.id, r.user_id, r.status, r.handicap_index, r.playing_handicap, r.course_id, r.segment
      FROM rounds r
      WHERE r.week_id = ${row.week_id} AND r.user_id IN (${row.home_id}, ${row.away_id})
    `) as any[]

    const summary: MatchView['cards'] = []
    /* Je Segment die beiden Seiten, sobald beide Karten da sind. */
    const sidesOf = new Map<string, Record<string, MatchSide>>()

    const hauptKarte = row.course_id ? await courseCard(row.course_id) : null

    for (const round of rounds) {
      const holes = (await sql`
        SELECT number, strokes FROM round_holes WHERE round_id = ${round.id}
      `) as any[]
      const strokes: Record<number, number | null> = {}
      for (const hole of holes) strokes[hole.number] = hole.strokes

      const seite: MatchSide = {
        userId: round.user_id,
        name: round.user_id === row.home_id ? row.home_name : row.away_name,
        playingHandicap: round.playing_handicap,
        strokes,
      }
      const bucket = sidesOf.get(round.segment) ?? {}
      bucket[round.user_id] = seite
      sidesOf.set(round.segment, bucket)

      summary.push({
        userId: round.user_id,
        roundId: round.id,
        status: round.status,
        segment: round.segment,
        /* Stableford gibt es nur für die ganze Runde — neun Löcher gegen ein
           Rating für achtzehn ergeben keine Punktzahl, die etwas aussagt. */
        points:
          round.segment === 'main' && hauptKarte
            ? scoreRound(hauptKarte, strokes, Number(round.handicap_index)).points
            : null,
      })
    }

    const segments: SegmentView[] = []
    const seriesInput: SeriesSegment[] = []

    const neuner: { key: string; nine: Nine; segment: string }[] = [
      { key: 'a-front', nine: 'front', segment: 'main' },
      { key: 'a-back', nine: 'back', segment: 'main' },
    ]
    if (row.decider_nine) {
      neuner.push({ key: 'b', nine: row.decider_nine as Nine, segment: 'decider' })
    }

    for (const eintrag of neuner) {
      const istEntscheidung = eintrag.key === 'b'
      const courseId = istEntscheidung ? row.decider_course_id : row.course_id
      const courseName = istEntscheidung ? row.decider_course_name : row.course_name
      const card = istEntscheidung
        ? courseId
          ? await courseCard(courseId)
          : null
        : hauptKarte

      const bucket = sidesOf.get(eintrag.segment) ?? {}
      const home = bucket[row.home_id]
      const away = bucket[row.away_id]

      let result = null as ReturnType<typeof playNine> | null
      if (card && home && away) result = playNine(card, eintrag.nine, home, away)

      segments.push({
        key: eintrag.key,
        nine: NINE_LABELS[eintrag.nine],
        courseId: courseId ?? null,
        courseName: courseName ?? null,
        label: result ? result.label : null,
        standing: result ? result.standing : 0,
        played: result ? result.played : 0,
        winner: result ? result.winner : null,
        allSquare: result ? result.allSquare : false,
      })
      seriesInput.push({
        key: eintrag.key,
        label: `${courseName ?? 'Kurs offen'} · ${NINE_LABELS[eintrag.nine]}`,
        result,
      })
    }

    /* Ohne die dritte Neun hätte die Serie nur zwei Teile, und dann wäre sie
       nach 1:1 «fertig». Darum zählt sie immer drei — die dritte als noch
       nicht gespielt, solange kein zweiter Platz gesetzt ist. Sie steht auch
       in der Ansicht schon da: Sonst sähe niemand, dass es sie gibt, und 1:1
       nach zwei Neunern sähe aus wie ein Match, das nirgends hinführt. */
    while (segments.length < 3) {
      segments.push({
        key: 'b',
        nine: '3. Neun',
        courseId: null,
        courseName: null,
        label: null,
        standing: 0,
        played: 0,
        winner: null,
        allSquare: false,
      })
    }
    while (seriesInput.length < 3) {
      seriesInput.push({ key: 'b', label: 'Entscheidungsneun', result: null })
    }

    const serie = seriesResult(seriesInput)
    const gespielt = segments.some((s) => s.played > 0)

    out.push({
      ...view(row),
      live: gespielt
        ? {
            label: serie.label,
            homeNines: serie.homeNines,
            awayNines: serie.awayNines,
            finishedNines: serie.finished,
            winner: serie.winner,
            needsDecider: serie.needsDecider,
            allSquare: serie.allSquare,
            segments,
          }
        : null,
      cards: summary,
    })
  }
  return out
}

function view(row: any): Omit<MatchView, 'live' | 'cards'> {
  return {
    id: row.id,
    roundName: row.round_name,
    slot: row.slot,
    weekId: row.week_id,
    weekNumber: row.week_number,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    home: row.home_id
      ? { id: row.home_id, name: row.home_name, seed: row.home_seed, avatarUrl: row.home_avatar }
      : null,
    away: row.away_id
      ? { id: row.away_id, name: row.away_name, seed: row.away_seed, avatarUrl: row.away_avatar }
      : null,
    courseId: row.course_id,
    courseName: row.course_name,
    deciderCourseId: row.decider_course_id ?? null,
    deciderCourseName: row.decider_course_name ?? null,
    deciderNine: row.decider_nine ?? null,
    winnerId: row.winner_id,
    result: row.result,
    decidedBy: row.decided_by,
  }
}

/**
 * Entschiedene Matches auswerten und die Sieger weiterschieben.
 *
 * Läuft nach jeder Bestätigung und nach jedem Eingriff des Admins. Wie der
 * Handicap-Motor rechnet sie immer das ganze Bracket durch, statt Schritte
 * fortzuschreiben — zweimal ausgeführt ändert sich nichts.
 */
export async function advanceBracket(season: SeasonRow): Promise<void> {
  const settings = settingsOf(season)
  const matches = await bracketState(season)

  for (const match of matches) {
    if (match.winnerId || !match.home || !match.away || !match.courseId) continue
    if (!match.live || !match.live.winner) continue

    /*
     * Nur bestätigte Karten entscheiden ein Match — aber nur die, auf denen
     * das Ergebnis beruht.
     *
     * Front und Back stehen immer auf der Achtzehner-Karte, die braucht es
     * also in jedem Fall. Die Entscheidungsneun nur dann, wenn die ersten zwei
     * Neuner niemandem schon zwei Siege gegeben haben: steht es nach ihnen
     * 2:0, ist das Match fertig, und eine dritte Karte, die jemand trotzdem
     * anlegt, darf es nicht in der Schwebe halten.
     */
    const [erste, zweite] = match.live.segments
    const ausZweien = (seite: 'home' | 'away') =>
      Number(erste?.winner === seite) + Number(zweite?.winner === seite)
    const schonEntschieden = ausZweien('home') >= 2 || ausZweien('away') >= 2

    const nötigeSegmente = schonEntschieden ? ['main'] : ['main', 'decider']
    const fertig = nötigeSegmente.every((segment) => {
      if (segment === 'decider' && !match.live!.segments.some((s) => s.key === 'b' && s.played > 0)) {
        /* Die dritte Neun ist noch gar nicht gespielt — dann kann die Serie
           auch keinen Sieger haben, und wir kämen hier nicht vorbei. */
        return false
      }
      const beide = [match.home!.id, match.away!.id]
      return beide.every((userId) =>
        match.cards.some(
          (c) => c.segment === segment && c.userId === userId && c.status === 'confirmed',
        ),
      )
    })
    if (!fertig) continue

    const winnerId = match.live.winner === 'home' ? match.home.id : match.away.id
    await sql`
      UPDATE matches SET winner_id = ${winnerId}, result = ${match.live.label},
                         decided_by = 'play'
      WHERE id = ${match.id}
    `
  }

  await fillNextRounds(season.id)

  /**
   * Ist der Final entschieden, steht der Champion — die Saison schliesst
   * deswegen aber nicht. Das macht der Admin von Hand, wenn alles stimmt.
   * Ein Final ist der Moment, in dem am ehesten jemand danebengreift (ein
   * Stechen auf den falschen Namen, eine Karte mit einem Zahlendreher), und
   * eine Saison, die sich selber zumacht, nimmt genau dann das Werkzeug weg,
   * mit dem man es noch richtigstellen könnte.
   */
  const final = (await sql`
    SELECT winner_id FROM matches WHERE season_id = ${season.id} AND round_name = 'final'
  `) as any[]
  if (final[0]?.winner_id) {
    await notify({
      userId: final[0].winner_id,
      kind: 'champion',
      title: '🏆 Du bist Champion',
      body: `${season.name} geht an dich.`,
      link: '#/playoffs',
      dedupeKey: `champion:${season.id}`,
    })
  }

  void settings
}

/**
 * Sieger in die nächste Runde setzen, Verlierer der Halbfinals ins kleine Finale.
 *
 * Die Setznummer reist mit. Sie steht in dem Match, aus dem der Spieler kommt,
 * und wird sonst nirgends mehr nachgeschlagen: ohne sie stünde ab dem
 * Halbfinal niemand mehr mit einer Nummer da — in der Bracket-Ansicht nicht,
 * und beim kampflosen Weiterkommen auch nicht, das ohne Nummern immer den
 * Heim-Platz bevorzugen würde.
 *
 * Bei sechs Spielern sitzen eins und zwei schon im Halbfinal, und die zwei
 * Aufsteiger werden nicht nach Bracket-Position verteilt, sondern nach
 * Handicap: der schwächere geht zur Nummer eins. Das steht in `semiPairing`.
 */
async function fillNextRounds(seasonId: string): Promise<void> {
  const matches = (await sql`
    SELECT id, round_name, slot, home_id, away_id, home_seed, away_seed, winner_id FROM matches
    WHERE season_id = ${seasonId}
    ORDER BY slot
  `) as any[]

  /** Die Setznummer dessen, der dieses Match gewonnen hat. */
  const seedOfWinner = (m: any): number | null =>
    m.winner_id === m.home_id ? m.home_seed : m.winner_id === m.away_id ? m.away_seed : null
  /** Die Setznummer dessen, der es verloren hat. */
  const seedOfLoser = (m: any): number | null =>
    m.winner_id === m.home_id ? m.away_seed : m.winner_id === m.away_id ? m.home_seed : null

  const by = (name: string) => matches.filter((m) => m.round_name === name)
  const order = ['quarter', 'semi', 'final']

  /* Zwei Viertelfinals und zwei Halbfinals heisst: eins und zwei hatten ein
     Freilos. Das steht so in keiner Spalte, aber es ist die einzige Form, in
     der ein Bracket so aussieht — `bracketRounds(6)` baut genau das. */
  const mitFreilos = by('quarter').length === 2 && by('semi').length === 2

  if (mitFreilos) {
    await fillSemisByHandicap(seasonId, by('quarter'), by('semi'))
  } else {
    for (let i = 0; i < order.length - 1; i++) {
      const from = by(order[i])
      const to = by(order[i + 1])
      if (!from.length || !to.length) continue

      for (const [index, target] of to.entries()) {
        const left = from[index * 2]
        const right = from[index * 2 + 1]
        if (!left || !right) continue
        const home = left.winner_id
        const away = right.winner_id
        if (home && (target.home_id !== home || target.home_seed === null)) {
          await sql`
            UPDATE matches SET home_id = ${home}, home_seed = ${seedOfWinner(left)}
            WHERE id = ${target.id}
          `
        }
        if (away && (target.away_id !== away || target.away_seed === null)) {
          await sql`
            UPDATE matches SET away_id = ${away}, away_seed = ${seedOfWinner(right)}
            WHERE id = ${target.id}
          `
        }
      }
    }
  }

  /* Der Final füllt sich in beiden Formen gleich: die zwei Halbfinalsieger. */
  if (mitFreilos) {
    const finale = by('final')[0]
    const semis = by('semi')
    if (finale && semis.length === 2) {
      const [links, rechts] = semis
      if (links.winner_id && (finale.home_id !== links.winner_id || finale.home_seed === null)) {
        await sql`
          UPDATE matches SET home_id = ${links.winner_id}, home_seed = ${seedOfWinner(links)}
          WHERE id = ${finale.id}
        `
      }
      if (rechts.winner_id && (finale.away_id !== rechts.winner_id || finale.away_seed === null)) {
        await sql`
          UPDATE matches SET away_id = ${rechts.winner_id}, away_seed = ${seedOfWinner(rechts)}
          WHERE id = ${finale.id}
        `
      }
    }
  }

  const third = by('third')[0]
  const semis = by('semi')
  if (third && semis.length === 2 && semis.every((s) => s.winner_id)) {
    const losers = semis.map((s) => (s.winner_id === s.home_id ? s.away_id : s.home_id))
    if (third.home_id !== losers[0] || third.home_seed === null) {
      await sql`
        UPDATE matches SET home_id = ${losers[0]}, home_seed = ${seedOfLoser(semis[0])}
        WHERE id = ${third.id}
      `
    }
    if (third.away_id !== losers[1] || third.away_seed === null) {
      await sql`
        UPDATE matches SET away_id = ${losers[1]}, away_seed = ${seedOfLoser(semis[1])}
        WHERE id = ${third.id}
      `
    }
  }
}

/**
 * Die zwei Aufsteiger auf die wartenden Gesetzten verteilen.
 *
 * Nicht nach Bracket-Position, sondern nach Handicap: Die Nummer eins bekommt
 * den schwächeren der beiden. Gerechnet wird mit dem Handicap von jetzt, nicht
 * mit dem vom Saisonstart — wer sich über zehn Wochen verbessert hat, soll
 * auch als der Stärkere gelten.
 */
async function fillSemisByHandicap(
  seasonId: string,
  quarters: any[],
  semis: any[],
): Promise<void> {
  if (quarters.length !== 2 || semis.length !== 2) return
  if (!quarters.every((q) => q.winner_id)) return

  const ids = quarters.map((q) => q.winner_id)
  const handicaps = (await sql`
    SELECT user_id, indoor_handicap FROM season_players
    WHERE season_id = ${seasonId} AND user_id IN (${ids[0]}, ${ids[1]})
  `) as any[]
  const indexOf = new Map<string, number | null>()
  for (const row of handicaps) {
    indexOf.set(row.user_id, row.indoor_handicap === null ? null : Number(row.indoor_handicap))
  }

  const seedOfWinner = (m: any): number =>
    (m.winner_id === m.home_id ? m.home_seed : m.away_seed) ?? 99

  const winners = quarters.map((q) => ({
    userId: q.winner_id as string,
    seed: seedOfWinner(q),
    handicapIndex: indexOf.get(q.winner_id) ?? null,
  })) as [SemiCandidate, SemiCandidate]

  /* Die Gesetzten sitzen seit dem Start als `home` in den Halbfinals. */
  const seeded = semis.map((s) => ({
    userId: s.home_id as string,
    seed: (s.home_seed ?? 99) as number,
    handicapIndex: null,
    matchId: s.id as string,
  }))
  if (seeded.some((s) => !s.userId)) return

  const paarung = semiPairing(
    [seeded[0], seeded[1]] as [SemiCandidate, SemiCandidate],
    winners,
  )

  for (const { home, away } of paarung) {
    const ziel = seeded.find((s) => s.userId === home.userId)
    if (!ziel) continue
    await sql`
      UPDATE matches SET away_id = ${away.userId}, away_seed = ${away.seed}
      WHERE id = ${ziel.matchId} AND (away_id IS DISTINCT FROM ${away.userId} OR away_seed IS NULL)
    `
  }
}
