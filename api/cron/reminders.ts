import type { VercelRequest, VercelResponse } from '@vercel/node'
import { sql } from '../_lib/db.js'
import { handler, HttpError, json } from '../_lib/http.js'
import { currentUser } from '../_lib/auth.js'
import { activeSeasons, type SeasonRow } from '../_lib/season.js'
import { notify } from '../_lib/notify.js'
import { zurichIsoDate, zurichParts } from '../../src/core/dates.js'

/**
 * Die Erinnerung am letzten Tag vor dem Abgabeschluss.
 *
 * Läuft als Vercel-Cron jeden Morgen um sechs und schickt nur dann etwas, wenn
 * die laufende Woche in weniger als vierundzwanzig Stunden endet — und nur an
 * die, von denen noch keine Karte da ist. Zweimal ausgelöst passiert nichts:
 * der Versand merkt sich seinen Schlüssel.
 *
 * Seit es mehrere Ligen nebeneinander gibt, geht ein Lauf sie alle durch. Vorher
 * nahm er «die laufende Saison», und das wäre ab der zweiten Liga stillschweigend
 * die falsche gewesen: die andere hätte nie eine Erinnerung bekommen, und
 * aufgefallen wäre es erst an den fehlenden Karten.
 *
 * Aufrufen darf das der Vercel-Cron und ein Admin von Hand. Sonst niemand, denn
 * sonst könnte jeder der Liga Mails schicken lassen.
 */
export default handler(['GET', 'POST'], async (req: VercelRequest, res: VercelResponse) => {
  if (!(await allowed(req))) {
    /**
     * Eine abgewiesene Anfrage ist normalerweise nichts Besonderes. Zwei Fälle
     * sind es doch, und beide enden sonst damit, dass wochenlang keine
     * Erinnerung rausgeht und es niemandem auffällt — darum stehen sie im
     * Protokoll.
     */
    if (!process.env.CRON_SECRET) {
      console.error(
        'CRON_SECRET fehlt — der Zeitplan kommt nicht durch, es gehen keine Erinnerungen raus.',
      )
    } else if (req.headers['x-vercel-cron'] !== undefined) {
      console.error(
        'Aufruf mit Cron-Kopf, aber ohne gültiges CRON_SECRET. Entweder stimmt der ' +
          'hinterlegte Wert nicht mehr — dann neu setzen und neu deployen — oder es ' +
          'war gar nicht der Zeitplan, sondern jemand, der sich dafür ausgibt.',
      )
    }
    throw new HttpError(403, 'Das löst der Zeitplan aus.')
  }

  const seasons = await activeSeasons()
  if (!seasons.length) {
    json(res, 200, { sent: 0, reason: 'keine laufende Liga' })
    return
  }

  /*
   * Der Reihe nach, nicht alle auf einmal: mehrere Ligen sind ein paar Dutzend
   * Mails, und der Versand soll den Anbieter nicht in einem Schwall treffen.
   * Scheitert eine Liga, laufen die anderen trotzdem durch — eine kaputte Woche
   * darf nicht den ganzen Morgen verschlucken.
   */
  const leagues: Array<Record<string, unknown>> = []
  let sent = 0
  for (const season of seasons) {
    try {
      const result = await remindSeason(season)
      sent += result.sent
      leagues.push({ liga: season.name, ...result })
    } catch (err) {
      console.error(`Erinnerung für "${season.name}" gescheitert:`, err)
      leagues.push({ liga: season.name, sent: 0, reason: 'gescheitert' })
    }
  }

  json(res, 200, { sent, leagues })
})

interface Result {
  sent: number
  reason?: string
  week?: number
  open?: string[]
}

/** Eine Liga: die laufende Woche, und wer darin noch keine Karte abgegeben hat. */
async function remindSeason(season: SeasonRow): Promise<Result> {
  const weeks = (await sql`
    SELECT w.id, w.number, w.ends_at, c.name AS course_name
    FROM weeks w LEFT JOIN courses c ON c.id = w.course_id
    WHERE w.season_id = ${season.id} AND w.kind = 'regular'
      AND now() BETWEEN w.starts_at AND w.ends_at
    ORDER BY w.number LIMIT 1
  `) as any[]
  if (!weeks[0]) return { sent: 0, reason: 'keine laufende Woche' }
  const week = weeks[0]

  /**
   * Die letzten vierundzwanzig Stunden vor dem Abgabeschluss.
   *
   * Der Lauf ist morgens um sechs und wiederholt sich alle vierundzwanzig
   * Stunden. Damit fällt vor jeden Abgabeschluss genau ein Lauf in dieses
   * Fenster — zu welcher Uhrzeit er auch liegt, und ohne dass je zwei
   * Erinnerungen für dieselbe Woche entstehen.
   *
   * Eine Untergrenze gibt es bewusst nicht. Sie würde ein Loch reissen: Ein
   * Abgabeschluss um 07:00 hätte beim Lauf um 06:00 nur eine Stunde Vorlauf,
   * beim Lauf des Vortags aber schon fünfundzwanzig — er bekäme also gar keine
   * Erinnerung mehr.
   */
  const endsAt = new Date(week.ends_at)
  const hoursLeft = (endsAt.getTime() - Date.now()) / 3600_000
  if (hoursLeft > 24) {
    return { sent: 0, reason: `Abgabeschluss in ${Math.round(hoursLeft)} Stunden` }
  }

  const missing = (await sql`
    SELECT sp.user_id, u.name
    FROM season_players sp
    JOIN users u ON u.id = sp.user_id
    WHERE sp.season_id = ${season.id} AND sp.status = 'active'
      AND sp.joined_week <= ${week.number}
      AND NOT EXISTS (
        SELECT 1 FROM rounds r
        WHERE r.week_id = ${week.id} AND r.user_id = sp.user_id
          AND r.status IN ('submitted','confirmed')
      )
  `) as any[]

  const deadline = zurichParts(endsAt)
  const uhrzeit = `${String(deadline.hour).padStart(2, '0')}:${String(deadline.minute).padStart(2, '0')}`
  /* Innerhalb von vierundzwanzig Stunden liegt der Abgabeschluss entweder noch
     heute oder am nächsten Morgen. "Morgen" zu schreiben, wenn es heute um eins
     vorbei ist, wäre schlimmer als gar keine Erinnerung. */
  const wann = zurichIsoDate(endsAt) === zurichIsoDate(new Date()) ? 'heute' : 'morgen'

  /* Der Name der Liga steht jetzt in der Mail. Wer in zwei Ligen spielt, bekäme
     sonst zwei fast gleiche Erinnerungen und wüsste nicht, welche Karte fehlt. */
  let sent = 0
  for (const player of missing) {
    const fresh = await notify({
      userId: player.user_id,
      kind: 'deadline',
      title: `${season.name}: Woche ${week.number} endet ${wann}`,
      body: week.course_name ? `${week.course_name} — bis ${wann} ${uhrzeit}` : undefined,
      link: `#/woche?liga=${season.id}`,
      mail: {
        subject: `${season.name}: Woche ${week.number} endet ${wann}`,
        paragraphs: [
          `Hallo ${player.name}`,
          week.course_name
            ? `Von dir fehlt noch die Karte aus Woche ${week.number} auf ${week.course_name} (${season.name}).`
            : `Von dir fehlt noch die Karte aus Woche ${week.number} (${season.name}).`,
          `Abgabeschluss ist ${wann} um ${uhrzeit}. Danach gibt es für die Woche null Punkte.`,
          'Denk daran: nie allein spielen — es braucht einen Mitspieler, der die Karte bestätigt.',
        ],
        action: { label: 'Zur Woche', path: `#/woche?liga=${season.id}` },
      },
      dedupeKey: `reminder:${week.id}:${player.user_id}`,
    })
    if (fresh) sent++
  }

  return { sent, week: week.number, open: missing.map((m) => m.name) }
}

/**
 * Wer den Versand auslösen darf.
 *
 * Vercel hängt an jeden geplanten Aufruf das Geheimnis aus CRON_SECRET, im Kopf
 * `Authorization: Bearer …`. Nur wer das mitbringt, bringt die Liga dazu, Mails
 * zu verschicken.
 *
 * Früher stand hier der Kopf `x-vercel-cron`. Der taugt nicht: so einen Vermerk
 * darf jeder an jede Anfrage hängen, er ist eine Behauptung und kein Nachweis.
 * Die Adresse steht im offenen Internet, also hätte jeder, der sie kennt, den
 * Versand anstossen können.
 *
 * Fehlt das Geheimnis ganz, kommt niemand durch — auch der Zeitplan nicht. Das
 * ist Absicht: lieber eine Erinnerung, die ausbleibt und sich im Protokoll
 * erklärt, als eine Tür, die offen steht.
 *
 * Ein Admin darf es ausserdem von Hand, mit seiner angemeldeten Sitzung.
 */
async function allowed(req: VercelRequest): Promise<boolean> {
  const secret = process.env.CRON_SECRET
  if (secret && req.headers.authorization === `Bearer ${secret}`) return true
  const user = await currentUser(req)
  return user?.role === 'admin'
}
