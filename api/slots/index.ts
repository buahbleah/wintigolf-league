import type { VercelRequest, VercelResponse } from '@vercel/node'
import { sql } from '../_lib/db.js'
import { body, handler, HttpError, json, requireString } from '../_lib/http.js'
import { requireUser } from '../_lib/auth.js'
import { requestSeason, requireMember, settingsOf } from '../_lib/season.js'
import { notify } from '../_lib/notify.js'

/**
 * Termine am Simulator.
 *
 * GET  — was ansteht, mit Zusagen.
 * POST — einen Termin ausschreiben.
 *
 * Es gibt genau einen Simulator, also darf sich nichts überlappen. Die Dauer
 * wächst mit den Zusagen — eine Stunde pro Person, mindestens zwei — bis an den
 * nächsten Termin heran; weiter nicht, sonst schiebt eine späte Zusage den
 * nächsten Flight aus dem Kalender.
 *
 * **Der Kalender ist einer, die Ligen sind mehrere.** Ein Termin gehört einer
 * Liga — die entscheidet, wer zusagen darf und zu welcher Woche er zählt —,
 * aber er belegt das eine Gerät. Darum zeigt die Liste alles, was ansteht, quer
 * über die Ligen, und die Belegungsprüfung fragt nicht nach der Liga. Täte sie
 * es, liessen sich zwei Flights zur selben Zeit ausschreiben, jeder in seiner
 * Liga, jeder für sich korrekt — und am Dienstagabend stünden sechs Leute vor
 * einem Simulator.
 */
export default handler(['GET', 'POST'], async (req: VercelRequest, res: VercelResponse) => {
  const user = await requireUser(req)

  /* Den Kalender sieht jeder Angemeldete, auch Termine fremder Ligen: sonst
     sähe er freie Zeiten, die längst belegt sind. Wer dort zusagen darf,
     entscheidet die Liga des Termins — siehe `canJoin` unten. */
  if (req.method === 'GET') return list(user, res)

  const season = await requestSeason(req, user)
  if (!season) throw new HttpError(400, 'Es läuft keine Liga.')
  await requireMember(season.id, user.id)

  const settings = settingsOf(season)
  const input = body(req)
  const startsAt = new Date(requireString(input.startsAt, 'Der Zeitpunkt', 40))
  if (Number.isNaN(startsAt.getTime())) throw new HttpError(400, 'Das ist kein Zeitpunkt.')
  if (startsAt.getTime() < Date.now() - 3600_000) {
    throw new HttpError(400, 'Dieser Zeitpunkt liegt in der Vergangenheit.')
  }
  const note = input.note ? requireString(input.note, 'Die Notiz', 200) : null

  // Zur laufenden Woche gehören, wenn der Termin in sie hineinfällt.
  const weeks = (await sql`
    SELECT id FROM weeks
    WHERE season_id = ${season.id} AND ${startsAt.toISOString()}::timestamptz BETWEEN starts_at AND ends_at
    ORDER BY number LIMIT 1
  `) as any[]

  const minutes = Math.round(Math.max(settings.minSlotHours, settings.hoursPerPlayer) * 60)
  await ensureFree(startsAt, minutes, null)

  const created = (await sql`
    INSERT INTO slots (season_id, week_id, created_by, starts_at, duration_min, note)
    VALUES (${season.id}, ${weeks[0]?.id ?? null}, ${user.id}, ${startsAt.toISOString()},
            ${minutes}, ${note})
    RETURNING id
  `) as any[]

  // Wer ausschreibt, ist dabei.
  await sql`
    INSERT INTO slot_signups (slot_id, user_id) VALUES (${created[0].id}, ${user.id})
    ON CONFLICT DO NOTHING
  `

  // Die anderen erfahren davon in der App, nicht per Mail.
  const others = (await sql`
    SELECT user_id FROM season_players
    WHERE season_id = ${season.id} AND status = 'active' AND user_id <> ${user.id}
  `) as any[]
  for (const other of others) {
    await notify({
      userId: other.user_id,
      kind: 'slot-created',
      title: `${user.name} hat einen Termin ausgeschrieben`,
      body: note ?? undefined,
      link: '#/termine',
    })
  }

  json(res, 201, { id: created[0].id })
})

/**
 * Der ganze Kalender, quer über die Ligen.
 *
 * Von einer fremden Liga steht hier die Zeit und dass sie belegt ist, aber
 * keine Namen: dass das Gerät besetzt ist, geht jeden an; wer dort spielt,
 * nicht. Ein Admin sieht alles, er verwaltet ja alle Ligen.
 */
async function list(user: { id: string; role: string }, res: VercelResponse) {
  const slots = (await sql`
    SELECT s.id, s.season_id, s.starts_at, s.duration_min, s.note, s.created_by, s.week_id,
           se.name AS season_name, u.name AS created_by_name, w.number AS week_number,
           (SELECT count(*)::int FROM slot_signups x WHERE x.slot_id = s.id) AS taken,
           EXISTS (
             SELECT 1 FROM season_players sp
             WHERE sp.season_id = s.season_id AND sp.user_id = ${user.id}
           ) AS member
    FROM slots s
    JOIN seasons se ON se.id = s.season_id
    JOIN users u ON u.id = s.created_by
    LEFT JOIN weeks w ON w.id = s.week_id
    WHERE s.cancelled_at IS NULL
      AND s.starts_at > now() - interval '12 hours'
    ORDER BY s.starts_at
  `) as any[]

  const meine = slots.filter((s) => s.member || user.role === 'admin').map((s) => s.id)
  const signups = meine.length
    ? ((await sql`
        SELECT ss.slot_id, ss.user_id, u.name, u.avatar_url
        FROM slot_signups ss
        JOIN users u ON u.id = ss.user_id
        WHERE ss.slot_id = ANY(${meine}::uuid[])
        ORDER BY ss.created_at
      `) as any[])
    : []

  json(res, 200, {
    slots: slots.map((slot) => {
      const offen = slot.member || user.role === 'admin'
      return {
        id: slot.id,
        seasonId: slot.season_id,
        seasonName: slot.season_name,
        /* Zusagen darf nur, wer in der Liga des Termins mitspielt. Ein Admin
           verwaltet zwar alle, spielt aber nicht überall mit. */
        canJoin: Boolean(slot.member),
        startsAt: slot.starts_at,
        durationMin: slot.duration_min,
        note: offen ? slot.note : null,
        createdBy: slot.created_by,
        createdByName: offen ? slot.created_by_name : null,
        weekNumber: slot.week_number,
        taken: slot.taken,
        players: signups
          .filter((s) => s.slot_id === slot.id)
          .map((s) => ({ id: s.user_id, name: s.name, avatarUrl: s.avatar_url })),
      }
    }),
  })
}

/**
 * Prüft, dass das Zeitfenster frei ist. `exclude` lässt den eigenen Termin
 * aus — beim Verlängern vergleicht man sich sonst mit sich selbst.
 *
 * Ohne Liga, mit Absicht: es gibt einen Simulator. Vorher stand hier ein
 * `season_id = …`, und solange es eine Liga gab, fiel das nicht auf. Mit zwei
 * Ligen wären zwei Termine zur selben Zeit durchgegangen — jeder in seiner
 * Liga geprüft, beide am selben Gerät.
 */
export async function ensureFree(
  startsAt: Date,
  minutes: number,
  exclude: string | null,
): Promise<void> {
  const endsAt = new Date(startsAt.getTime() + minutes * 60_000)
  const clash = (await sql`
    SELECT s.starts_at, s.duration_min, se.name AS season_name
    FROM slots s
    JOIN seasons se ON se.id = s.season_id
    WHERE s.cancelled_at IS NULL
      AND (${exclude}::uuid IS NULL OR s.id <> ${exclude}::uuid)
      AND s.starts_at < ${endsAt.toISOString()}::timestamptz
      AND s.starts_at + make_interval(mins => s.duration_min) > ${startsAt.toISOString()}::timestamptz
    LIMIT 1
  `) as any[]
  if (clash.length) {
    /* Den Liganamen nennen, sonst sucht jemand in seinem eigenen Kalender nach
       einem Termin, der dort gar nicht steht. */
    throw new HttpError(
      409,
      `Zu dieser Zeit ist der Simulator schon belegt (${clash[0].season_name}). Es gibt nur einen.`,
    )
  }
}

/**
 * Die Minuten bis zum nächsten Termin danach — mehr darf keiner wachsen.
 * Auch das über alle Ligen: der nächste Flight kann ein fremder sein.
 */
export async function gapAfter(slotId: string, startsAt: Date): Promise<number> {
  const next = (await sql`
    SELECT starts_at FROM slots
    WHERE cancelled_at IS NULL AND id <> ${slotId}
      AND starts_at >= ${startsAt.toISOString()}::timestamptz
    ORDER BY starts_at LIMIT 1
  `) as any[]
  if (!next[0]) return Number.MAX_SAFE_INTEGER
  return Math.round((new Date(next[0].starts_at).getTime() - startsAt.getTime()) / 60_000)
}
