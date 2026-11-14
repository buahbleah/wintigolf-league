import type { VercelRequest, VercelResponse } from '@vercel/node'
import { sql } from '../_lib/db.js'
import { body, handler, HttpError, json, normaliseEmail, optionalNumber, requireString } from '../_lib/http.js'
import { createSession, hashPassword } from '../_lib/auth.js'
import { enrol, requireRoom, seasonByCode } from '../_lib/season.js'

/**
 * Registrierung.
 *
 * Der Zugang läuft über den Liga-Code: ohne gültigen Code kommt niemand in die
 * App. Die einzige Ausnahme ist das allererste Konto — es gibt zu diesem
 * Zeitpunkt noch keine Saison, die einen Code ausgeben könnte, also wird daraus
 * der Admin, der danach alles andere anlegt.
 *
 * Das Indoor-Handicap startet bei 50 % des Outdoor-Handicaps und bleibt bis zum
 * Saisonstart änderbar.
 */
export default handler(['POST'], async (req: VercelRequest, res: VercelResponse) => {
  const input = body(req)
  const name = requireString(input.name, 'Der Name', 60)
  const email = normaliseEmail(input.email)
  const outdoorHandicap = optionalNumber(input.outdoorHandicap, 'Das Handicap', -10, 54)
  const passwordHash = await hashPassword(String(input.password ?? ''))

  const counted = (await sql`SELECT count(*)::int AS n FROM users`) as any[]
  const isFirstAccount = counted[0].n === 0

  const season = isFirstAccount
    ? null
    : await seasonByCode(requireString(input.joinCode, 'Der Liga-Code', 20))

  const taken = (await sql`SELECT 1 FROM users WHERE lower(email) = ${email}`) as any[]
  if (taken.length) throw new HttpError(409, 'Mit dieser Adresse ist schon ein Konto angelegt.')

  /* Erst fragen, ob Platz ist, dann das Konto anlegen — sonst bleibt bei einer
     vollen Liga ein Konto zurück, das nirgends mitspielt. */
  if (season) await requireRoom(season)

  const role = isFirstAccount ? 'admin' : 'member'
  const inserted = (await sql`
    INSERT INTO users (email, name, password_hash, role, outdoor_handicap, color_index)
    VALUES (${email}, ${name}, ${passwordHash}, ${role}, ${outdoorHandicap}, ${counted[0].n % 8})
    RETURNING id
  `) as any[]
  const userId = inserted[0].id as string

  /*
   * Eintragen tut `enrol`: dort stehen Starthandicap, Einstiegswoche und die
   * Obergrenze an einer Stelle, für die Registrierung wie für den Beitritt
   * eines Kontos, das es schon gibt.
   */
  if (season) await enrol(season, userId)

  await createSession(res, userId)
  json(res, 201, {
    user: {
      id: userId,
      email,
      name,
      role,
      outdoorHandicap,
      avatarUrl: null,
      colorIndex: counted[0].n % 8,
      clubDistances: {},
    },
  })
})
