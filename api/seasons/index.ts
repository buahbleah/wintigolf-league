import type { VercelRequest, VercelResponse } from '@vercel/node'
import { sql } from '../_lib/db.js'
import { body, handler, HttpError, json, requireString } from '../_lib/http.js'
import { currentUser, requireAdmin } from '../_lib/auth.js'
import {
  cleanSettings,
  enrol,
  requestSeason,
  seasonById,
  seasonsFor,
  settingsOf,
  uniqueJoinCode,
} from '../_lib/season.js'
import { buildWeeks, weekdayOf } from '../../src/core/dates.js'
import { withDefaults } from '../../src/core/settings.js'

/**
 * GET  — die laufende Saison mit allem, was die Liga-Ansicht braucht.
 * POST — eine neue Saison anlegen (nur Admin).
 */
export default handler(['GET', 'POST'], async (req: VercelRequest, res: VercelResponse) => {
  if (req.method === 'GET') return show(req, res)
  return create(req, res)
})

async function show(req: VercelRequest, res: VercelResponse) {
  const user = await currentUser(req)
  /**
   * Für die Spieler ist eine abgeschlossene Saison vorbei — die Liga-Ansicht
   * ist leer, bis die nächste anfängt. Der Admin sieht sie weiter, sonst käme
   * er nach dem Abschliessen nicht mehr an seine eigene Verwaltung: weder zum
   * Archivieren noch, um die Saison noch einmal zu öffnen.
   */
  if (!user) {
    json(res, 200, { season: null, seasons: [] })
    return
  }

  /*
   * `seasons` ist die Liste für den Umschalter: alles, was dieser Mensch sehen
   * darf. `season` ist die eine, um die es gerade geht — die aus `?season=`,
   * sonst die oberste der Liste.
   */
  const mine = await seasonsFor(user)
  const season = await requestSeason(req, user)
  const brief = mine.map((s) => ({ id: s.id, name: s.name, status: s.status }))

  if (!season) {
    json(res, 200, { season: null, seasons: brief })
    return
  }

  const settings = settingsOf(season)

  const weeks = (await sql`
    SELECT w.id, w.number, w.kind, w.playoff_round, w.starts_at, w.ends_at, w.status,
           w.picker_id, p.name AS picker_name,
           w.course_id, c.name AS course_name, c.tee, c.par, c.course_rating, c.slope_rating,
           c.length_m, c.rating_source,
           (SELECT count(*)::int FROM rounds r WHERE r.week_id = w.id) AS submitted
    FROM weeks w
    LEFT JOIN users p ON p.id = w.picker_id
    LEFT JOIN courses c ON c.id = w.course_id
    WHERE w.season_id = ${season.id}
    ORDER BY w.number
  `) as any[]

  const players = (await sql`
    SELECT u.id, u.name, u.avatar_url, u.color_index, u.role,
           sp.indoor_handicap, sp.starting_handicap, sp.joined_week, sp.status
    FROM season_players sp
    JOIN users u ON u.id = sp.user_id
    WHERE sp.season_id = ${season.id}
    ORDER BY u.name
  `) as any[]

  /* Ob ein Bild der Simulator-Einstellungen hinterlegt ist — nur das Ja oder
     Nein, das Bild selbst holt der Screen erst, wenn er es zeigt. */
  const setup = (await sql`
    SELECT note FROM setup_shots WHERE season_id = ${season.id}
  `) as any[]

  json(res, 200, {
    seasons: brief,
    setupShot: setup[0] ? { note: setup[0].note } : null,
    season: {
      id: season.id,
      name: season.name,
      status: season.status,
      joinCode: user?.role === 'admin' ? season.join_code : null,
      startedAt: season.started_at,
      pausedAt: season.paused_at,
      settings,
    },
    weeks: weeks.map((w) => ({
      id: w.id,
      number: w.number,
      kind: w.kind,
      playoffRound: w.playoff_round,
      startsAt: w.starts_at,
      endsAt: w.ends_at,
      status: w.status,
      submitted: w.submitted,
      picker: w.picker_id ? { id: w.picker_id, name: w.picker_name } : null,
      course: w.course_id
        ? {
            id: w.course_id,
            name: w.course_name,
            tee: w.tee,
            par: w.par,
            courseRating: Number(w.course_rating),
            slopeRating: w.slope_rating,
            lengthM: w.length_m,
            ratingSource: w.rating_source,
          }
        : null,
    })),
    players: players.map((p) => ({
      id: p.id,
      name: p.name,
      avatarUrl: p.avatar_url,
      colorIndex: p.color_index,
      role: p.role,
      indoorHandicap: p.indoor_handicap === null ? null : Number(p.indoor_handicap),
      startingHandicap: p.starting_handicap === null ? null : Number(p.starting_handicap),
      joinedWeek: p.joined_week,
      status: p.status,
    })),
  })
}

async function create(req: VercelRequest, res: VercelResponse) {
  const admin = await requireAdmin(req)
  const input = body(req)

  /*
   * Hier stand einmal: «Es läuft schon eine Saison.» Das stimmt nicht mehr.
   * Eine vierwöchige Preseason im November und die richtige Liga ab Januar
   * laufen nebeneinander, jede mit eigenem Code, eigenen Wochen und eigener
   * Tabelle. Das Datenmodell konnte das von Anfang an — nur diese Zeile nicht.
   */

  const name = requireString(input.name, 'Der Name der Saison', 80)
  const startDate = requireString(input.startDate, 'Das Startdatum', 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) throw new HttpError(400, 'Das Startdatum ist kein Datum.')

  const overrides = cleanSettings(input.settings)
  const settings = withDefaults(overrides)

  if (weekdayOf(startDate) !== settings.weekStartsOn) {
    throw new HttpError(
      400,
      'Die Saison muss an einem Montag beginnen, sonst laufen die Wochen schief.',
    )
  }

  /* Übernimmt diese Liga das Handicap aus einer anderen, muss es sie geben. */
  if (settings.handicapFrom && settings.handicapFrom !== 'outdoor') {
    await seasonById(settings.handicapFrom)
  }

  const code = await uniqueJoinCode()
  const created = (await sql`
    INSERT INTO seasons (name, join_code, status, settings)
    VALUES (${name}, ${code}, 'draft', ${JSON.stringify(overrides)}::jsonb)
    RETURNING id
  `) as any[]
  const seasonId = created[0].id as string

  const windows = buildWeeks({
    startDate,
    weeks: settings.weeks,
    deadlineHour: settings.deadlineHour,
    openWeeks: settings.openWeeks,
  })
  // Alle Wochen in einer Anweisung statt in zehn Rundreisen.
  await sql`
    INSERT INTO weeks (season_id, number, starts_at, ends_at, status)
    SELECT ${seasonId}, n, s::timestamptz, e::timestamptz, 'upcoming'
    FROM unnest(
      ${windows.map((w) => w.number)}::int[],
      ${windows.map((w) => w.startsAt.toISOString())}::text[],
      ${windows.map((w) => w.endsAt.toISOString())}::text[]
    ) AS t(n, s, e)
  `

  /**
   * Wer mitkommt, hakt der Admin beim Eröffnen an.
   *
   * Vorher zog jede neue Saison stillschweigend jeden herein, der irgendwann
   * einmal in einer abgeschlossenen Saison stand. Solange es nur eine Liga
   * nacheinander gab, war das bequem. Mit zweien nebeneinander wäre es falsch:
   * eine Preseason ist keine Anmeldeliste für die Saison danach, und wer nur
   * die Preseason mitspielen wollte, stünde plötzlich im Januar in der Tabelle.
   *
   * Der Admin ist immer dabei, sonst stünde er als Einziger nicht drin. Mit
   * welchem Handicap jemand startet, entscheidet `handicapFrom` der Liga —
   * `enrol` kennt die Regel, hier steht nur, wer gemeint ist.
   */
  const season = await seasonById(seasonId)
  const asked = Array.isArray(input.carryPlayers)
    ? (input.carryPlayers as unknown[]).filter(
        (v): v is string => typeof v === 'string' && v.length === 36,
      )
    : []
  const wanted = [admin.id, ...asked.filter((id) => id !== admin.id)]

  let joined = 0
  for (const id of wanted.slice(0, settings.maxPlayers)) {
    if (await enrol(season, id)) joined++
  }

  json(res, 201, { id: seasonId, joinCode: code, players: joined })
}
