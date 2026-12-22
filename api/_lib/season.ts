import { randomInt } from 'node:crypto'
import { sql } from './db.js'
import { HttpError } from './http.js'
import { withDefaults, type LeagueSettings } from '../../src/core/settings.js'

/**
 * Was alle Saison-Endpunkte gemeinsam brauchen.
 */

export interface SeasonRow {
  id: string
  name: string
  status: 'draft' | 'active' | 'playoffs' | 'finished' | 'archived'
  join_code: string
  settings: Partial<LeagueSettings>
  started_at: string | null
  paused_at: string | null
}

/** Die Saison, um die es gerade geht: die jüngste, die noch nicht vorbei ist. */
export async function currentSeason(): Promise<SeasonRow | null> {
  const rows = (await sql`
    SELECT id, name, status, join_code, settings, started_at, paused_at
    FROM seasons
    WHERE status IN ('draft','active','playoffs')
    ORDER BY created_at DESC
    LIMIT 1
  `) as any[]
  return rows[0] ?? null
}

/**
 * Dasselbe für den Admin — eine abgeschlossene Saison zählt noch dazu.
 *
 * Für die Spieler ist mit dem Abschluss Schluss. Der Admin muss danach noch
 * hinkommen: ein Handicap richtigstellen, eine Karte nachrechnen lassen. Erst
 * das Archivieren macht die Saison endgültig zu.
 */
export async function adminSeason(): Promise<SeasonRow | null> {
  const rows = (await sql`
    SELECT id, name, status, join_code, settings, started_at, paused_at
    FROM seasons
    WHERE status IN ('draft','active','playoffs','finished')
    ORDER BY created_at DESC
    LIMIT 1
  `) as any[]
  return rows[0] ?? null
}

export async function seasonById(id: string): Promise<SeasonRow> {
  const rows = (await sql`
    SELECT id, name, status, join_code, settings, started_at, paused_at
    FROM seasons WHERE id = ${id}
  `) as any[]
  if (!rows[0]) throw new HttpError(404, 'Diese Saison gibt es nicht.')
  return rows[0]
}

export function settingsOf(season: SeasonRow): LeagueSettings {
  return withDefaults(season.settings)
}

/**
 * Ein Code, den man am Telefon durchgeben kann: keine Vokale, also auch kein
 * Zufallswort, und keine Zeichen, die sich verwechseln lassen (0/O, 1/I/L).
 */
export function makeJoinCode(): string {
  const alphabet = 'BCDFGHJKMNPQRSTVWXYZ23456789'
  let out = ''
  for (let i = 0; i < 6; i++) out += alphabet[randomInt(alphabet.length)]
  return out
}

export async function uniqueJoinCode(): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = makeJoinCode()
    const taken = (await sql`SELECT 1 FROM seasons WHERE join_code = ${code}`) as any[]
    if (!taken.length) return code
  }
  throw new HttpError(500, 'Es liess sich kein freier Liga-Code finden.')
}

/** Nur Zahlen und Wahrheitswerte, die es wirklich gibt — alles andere fliegt raus. */
export function cleanSettings(input: unknown): Partial<LeagueSettings> {
  if (!input || typeof input !== 'object') return {}
  const defaults = withDefaults(null) as unknown as Record<string, unknown>
  const out: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!(key in defaults)) continue
    const expected = typeof defaults[key]
    if (expected === 'number') {
      const num = typeof value === 'number' ? value : Number(String(value).replace(',', '.'))
      if (!Number.isFinite(num)) throw new HttpError(400, `${key} muss eine Zahl sein.`)
      out[key] = Math.round(num * 100) / 100
    } else if (expected === 'boolean') {
      out[key] = Boolean(value)
    } else {
      out[key] = String(value).slice(0, 60)
    }
  }

  const merged = { ...defaults, ...out } as unknown as LeagueSettings
  if (merged.droppedWeeks >= merged.weeks) {
    throw new HttpError(400, 'Es können nicht so viele Wochen gestrichen werden, wie es Wochen gibt.')
  }
  if (merged.minLengthM >= merged.maxLengthM) {
    throw new HttpError(400, 'Der kürzeste Kurs muss kürzer sein als der längste.')
  }
  if (merged.bufferLow > merged.bufferHigh) {
    throw new HttpError(400, 'Die Pufferzone läuft verkehrt herum.')
  }
  if (merged.engine !== 'average' && merged.engine !== 'whs' && merged.engine !== 'congu') {
    throw new HttpError(400, 'Dieses Handicap-Verfahren gibt es nicht.')
  }
  if (merged.handicapWindow < 1) {
    throw new HttpError(400, 'Mindestens eine Runde muss in den Schnitt gehen.')
  }
  if (merged.seedRounds < 0) {
    throw new HttpError(400, 'Startrunden können nicht negativ sein.')
  }
  return out as Partial<LeagueSettings>
}

/** Spielt jemand in dieser Saison mit? */
export async function requireMember(seasonId: string, userId: string): Promise<void> {
  const rows = (await sql`
    SELECT 1 FROM season_players WHERE season_id = ${seasonId} AND user_id = ${userId}
  `) as any[]
  if (!rows.length) throw new HttpError(403, 'Du spielst in dieser Saison nicht mit.')
}

/* --------------------------------------------- Mehrere Ligen nebeneinander */

/**
 * Seit es mehr als eine Liga gibt, reicht «die jüngste» nicht mehr.
 *
 * `currentSeason` und `adminSeason` oben bleiben für die Stellen, an denen gar
 * kein Mensch dahintersteht. Überall sonst sagt die App mit `?season=…`, welche
 * Liga sie meint, und das Folgende löst das auf.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Alle Ligen, die wirklich laufen — der Zeitplan geht sie der Reihe nach durch. */
export async function activeSeasons(): Promise<SeasonRow[]> {
  return (await sql`
    SELECT id, name, status, join_code, settings, started_at, paused_at
    FROM seasons
    WHERE status = 'active' AND paused_at IS NULL
    ORDER BY created_at
  `) as any[]
}

/**
 * Die Ligen, die dieser Mensch sehen darf.
 *
 * Ein Spieler sieht die, in denen er mitspielt. Ein Admin sieht alle, auch die,
 * die er selbst nicht spielt — verwalten muss er sie trotzdem können.
 */
export async function seasonsFor(user: { id: string; role: string }): Promise<SeasonRow[]> {
  if (user.role === 'admin') {
    return (await sql`
      SELECT id, name, status, join_code, settings, started_at, paused_at
      FROM seasons
      WHERE status <> 'archived'
      ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'playoffs' THEN 1
                           WHEN 'draft' THEN 2 ELSE 3 END, created_at DESC
    `) as any[]
  }
  return (await sql`
    SELECT s.id, s.name, s.status, s.join_code, s.settings, s.started_at, s.paused_at
    FROM seasons s
    JOIN season_players sp ON sp.season_id = s.id AND sp.user_id = ${user.id}
    WHERE s.status <> 'archived'
    ORDER BY CASE s.status WHEN 'active' THEN 0 WHEN 'playoffs' THEN 1
                           WHEN 'draft' THEN 2 ELSE 3 END, s.created_at DESC
  `) as any[]
}

/**
 * Die Liga, um die es in dieser Anfrage geht.
 *
 * Steht kein `?season=` dabei, nimmt der Server die erste aus `seasonsFor` —
 * die, die gerade läuft. Das hält ältere Aufrufe am Leben und trifft für den,
 * der nur eine Liga spielt, immer das Richtige.
 *
 * Was nicht geht: sich eine fremde Liga nennen und hineinschauen. Für alle
 * ausser dem Admin gilt dieselbe Mitgliedsprüfung wie überall sonst.
 */
export async function requestSeason(
  req: { query?: Record<string, unknown> },
  user: { id: string; role: string },
): Promise<SeasonRow | null> {
  const asked = req.query?.season
  if (typeof asked === 'string' && UUID.test(asked)) {
    const season = await seasonById(asked)
    if (season.status === 'archived') throw new HttpError(404, 'Diese Liga ist archiviert.')
    if (user.role !== 'admin') await requireMember(season.id, user.id)
    return season
  }
  return (await seasonsFor(user))[0] ?? null
}

/**
 * Womit jemand in eine Liga startet.
 *
 * `handicapFrom` gehört zur Liga, nicht zum Spieler: entweder `outdoor` — dann
 * zählt das halbierte Outdoor-Handicap, wie seit je — oder die Kennung einer
 * anderen Liga, dann der Stand, mit dem er dort aufgehört hat. So wird eine
 * Preseason zur Eichphase für die Saison danach, ohne dass jemand von Hand
 * Zahlen abschreibt. Wer in jener Liga nicht mitgespielt hat, kommt über den
 * gewohnten Weg herein.
 */
export async function startingHandicap(season: SeasonRow, userId: string): Promise<number | null> {
  const settings = settingsOf(season)
  const from = settings.handicapFrom
  if (from && from !== 'outdoor' && UUID.test(from)) {
    const previous = (await sql`
      SELECT indoor_handicap FROM season_players
      WHERE season_id = ${from} AND user_id = ${userId}
    `) as any[]
    const value = previous[0]?.indoor_handicap
    if (value !== null && value !== undefined) return Math.round(Number(value) * 10) / 10
  }
  /*
   * Der Faktor steht in den Einstellungen und war bisher an zwei Stellen
   * verschieden: beim Anlegen einer Saison galt `startFactor`, bei der
   * Registrierung fest die Hälfte. Bei 0.5 fiel das nicht auf; wer den Faktor
   * je verstellt hätte, hätte zwei Wahrheiten gehabt.
   */
  const rows = (await sql`SELECT outdoor_handicap FROM users WHERE id = ${userId}`) as any[]
  const outdoor = rows[0]?.outdoor_handicap
  if (outdoor === null || outdoor === undefined) return null
  return Math.round(Number(outdoor) * settings.startFactor * 10) / 10
}

/**
 * Ist in dieser Liga noch ein Platz frei?
 *
 * Steht für sich, weil die Registrierung es wissen muss, **bevor** sie ein
 * Konto anlegt. Täte sie es erst beim Eintragen, bliebe bei einer vollen Liga
 * ein Konto ohne Liga zurück: angelegt, bestätigt, und doch nirgends dabei.
 */
export async function requireRoom(season: SeasonRow): Promise<void> {
  const settings = settingsOf(season)
  const count = (await sql`
    SELECT count(*)::int AS n FROM season_players
    WHERE season_id = ${season.id} AND status = 'active'
  `) as any[]
  if (count[0].n >= settings.maxPlayers) {
    throw new HttpError(
      409,
      `Diese Liga ist voll — mehr als ${settings.maxPlayers} sind nicht vorgesehen.`,
    )
  }
}

/**
 * Jemanden in eine Liga eintragen.
 *
 * Registrierung, Beitritt per Code und die Mitnahme beim Eröffnen laufen alle
 * hier durch. Das Starthandicap kommt damit überall gleich zustande, und die
 * Obergrenze gilt an genau einer Stelle — vorher stand sie in den Einstellungen
 * und hat nichts getan, weil sie niemand abgefragt hat.
 *
 * Wer schon drin ist, bleibt unverändert: ein zweiter Lauf ändert nichts.
 */
export async function enrol(season: SeasonRow, userId: string): Promise<boolean> {
  const already = (await sql`
    SELECT 1 FROM season_players WHERE season_id = ${season.id} AND user_id = ${userId}
  `) as any[]
  if (already.length) return false

  await requireRoom(season)

  const starting = await startingHandicap(season, userId)
  /* Nachzügler steigen in der Woche ein, die gerade läuft. */
  const week = (await sql`
    SELECT number FROM weeks
    WHERE season_id = ${season.id} AND kind = 'regular' AND ends_at > now()
    ORDER BY number LIMIT 1
  `) as any[]

  await sql`
    INSERT INTO season_players (season_id, user_id, starting_handicap, indoor_handicap, joined_week)
    VALUES (${season.id}, ${userId}, ${starting}, ${starting}, ${week[0]?.number ?? 1})
    ON CONFLICT (season_id, user_id) DO NOTHING
  `
  return true
}

/**
 * Die Liga zu einem Code.
 *
 * Der Code ist der einzige Weg herein, für ein neues Konto wie für eines, das
 * es schon gibt. Eine abgeschlossene oder archivierte Liga nimmt niemanden mehr
 * auf — sonst stünde jemand in einer Tabelle, die sich nie wieder bewegt.
 */
export async function seasonByCode(code: string): Promise<SeasonRow> {
  const wanted = code.trim().toUpperCase()
  const rows = (await sql`
    SELECT id, name, status, join_code, settings, started_at, paused_at
    FROM seasons WHERE upper(join_code) = ${wanted}
  `) as any[]
  const season = rows[0]
  if (!season) throw new HttpError(400, 'Diesen Liga-Code kennen wir nicht.')
  if (season.status === 'finished' || season.status === 'archived') {
    throw new HttpError(400, 'Diese Liga ist vorbei.')
  }
  return season
}
