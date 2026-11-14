import type { VercelRequest, VercelResponse } from '@vercel/node'
import { handler, json } from '../_lib/http.js'
import { currentUser } from '../_lib/auth.js'
import { sql } from '../_lib/db.js'

/**
 * Wer bin ich, und was läuft gerade.
 *
 * Die App fragt das beim Start einmal: daraus ergibt sich, ob der Login-Screen
 * oder die Liga erscheint, ob es überhaupt schon eine Saison gibt und ob noch
 * eine Karte auf eine Bestätigung wartet.
 *
 * Seit es mehrere Ligen nebeneinander gibt, kommt hier die ganze Liste zurück
 * und nicht mehr nur die jüngste. Die App braucht sie für den Umschalter, und
 * sie muss hier stehen und nicht erst in `/api/seasons`: welche Liga gemeint
 * ist, entscheidet sich vor der ersten Abfrage, die eine Liga braucht.
 */
export default handler(['GET'], async (req: VercelRequest, res: VercelResponse) => {
  const user = await currentUser(req)
  if (!user) {
    const any = (await sql`SELECT count(*)::int AS n FROM users`) as any[]
    json(res, 200, { user: null, needsFirstAccount: any[0].n === 0 })
    return
  }

  /*
   * Ein Admin sieht auch Ligen, in denen er nicht mitspielt — er verwaltet sie.
   * Darum das LEFT JOIN: die Zeile aus `season_players` darf fehlen, dann sind
   * Handicap und Einstiegswoche eben leer.
   */
  const seasons = (await sql`
    SELECT s.id, s.name, s.status, s.join_code, sp.indoor_handicap, sp.joined_week,
           (sp.user_id IS NOT NULL) AS playing
    FROM seasons s
    LEFT JOIN season_players sp ON sp.season_id = s.id AND sp.user_id = ${user.id}
    WHERE s.status <> 'archived'
      AND (sp.user_id IS NOT NULL OR ${user.role} = 'admin')
    ORDER BY CASE s.status WHEN 'active' THEN 0 WHEN 'playoffs' THEN 1
                           WHEN 'draft' THEN 2 ELSE 3 END, s.created_at DESC
  `) as any[]

  const asSeason = (row: any) => ({
    id: row.id,
    name: row.name,
    status: row.status,
    joinCode: user.role === 'admin' ? row.join_code : null,
    indoorHandicap: row.indoor_handicap === null ? null : Number(row.indoor_handicap),
    joinedWeek: row.joined_week,
    playing: row.playing,
  })

  const waiting = (await sql`
    SELECT count(*)::int AS n FROM rounds
    WHERE marker_id = ${user.id} AND status = 'submitted'
  `) as any[]

  const unread = (await sql`
    SELECT count(*)::int AS n FROM notifications
    WHERE user_id = ${user.id} AND read_at IS NULL
  `) as any[]

  json(res, 200, {
    user,
    /* `season` ist die oberste der Liste — was die App zeigt, wenn der Mensch
       noch nichts gewählt hat. Die Wahl selbst merkt sich die App. */
    season: seasons[0] ? asSeason(seasons[0]) : null,
    seasons: seasons.map(asSeason),
    awaitingConfirmation: waiting[0].n,
    unreadNotifications: unread[0].n,
  })
})
