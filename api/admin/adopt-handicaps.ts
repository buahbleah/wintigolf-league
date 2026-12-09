import type { VercelRequest, VercelResponse } from '@vercel/node'
import { sql } from '../_lib/db.js'
import { body, handler, HttpError, json, requireString } from '../_lib/http.js'
import { requireAdmin } from '../_lib/auth.js'
import { requestSeason, seasonById } from '../_lib/season.js'
import { recomputeHandicap } from '../_lib/handicap.js'

/**
 * Die Startwerte einer Liga aus einer anderen übernehmen.
 *
 * Gedacht für den Übergang: eine Preseason läuft vier Wochen, und was dabei
 * herauskommt, ist ein Handicap, das näher an der Wahrheit liegt als jede
 * Schätzung aus dem Outdoor-Wert. Beim Eröffnen der nächsten Liga steht das
 * aber noch gar nicht fest — die Preseason läuft ja noch. Darum hier, als
 * eigener Griff, wenn es so weit ist.
 *
 * Was passiert: Wer in beiden Ligen mitspielt, bekommt den Stand aus der
 * Quelle als neuen Startwert. Wer dort nicht dabei war, bleibt, wie er ist.
 * Danach rechnet der Motor die Zielliga durch — hat dort schon jemand
 * gespielt, sitzen seine Runden wieder auf dem neuen Startwert auf.
 *
 * Was nicht passiert: gespielte Runden ändern sich nicht. Jede hält das
 * Handicap fest, mit dem sie gespielt wurde.
 */
export default handler(['POST'], async (req: VercelRequest, res: VercelResponse) => {
  const admin = await requireAdmin(req)
  const ziel = await requestSeason(req, admin)
  if (!ziel) throw new HttpError(400, 'Es läuft keine Liga.')

  const quelleId = requireString(body(req).fromSeasonId, 'Die Liga, aus der übernommen wird', 40)
  if (quelleId === ziel.id) throw new HttpError(400, 'Das ist dieselbe Liga.')
  const quelle = await seasonById(quelleId)

  /*
   * Nur, wer in beiden steht, und nur mit einem Wert, den es dort gibt.
   * `status` der Quelle lassen wir offen: ob die Preseason schon abgeschlossen
   * oder noch am Laufen ist, entscheidet der Admin mit dem Zeitpunkt, nicht
   * dieser Endpunkt.
   */
  const paare = (await sql`
    SELECT zp.user_id, u.name,
           zp.starting_handicap AS alt,
           qp.indoor_handicap   AS neu
    FROM season_players zp
    JOIN season_players qp ON qp.user_id = zp.user_id AND qp.season_id = ${quelle.id}
    JOIN users u ON u.id = zp.user_id
    WHERE zp.season_id = ${ziel.id} AND qp.indoor_handicap IS NOT NULL
    ORDER BY u.name
  `) as any[]

  const übernommen: { name: string; von: number | null; auf: number }[] = []
  for (const p of paare) {
    const neu = Math.round(Number(p.neu) * 10) / 10
    const alt = p.alt === null ? null : Number(p.alt)
    if (alt === neu) continue
    await sql`
      UPDATE season_players SET starting_handicap = ${neu}, indoor_handicap = ${neu}
      WHERE season_id = ${ziel.id} AND user_id = ${p.user_id}
    `
    übernommen.push({ name: p.name, von: alt, auf: neu })
  }

  /* Durchrechnen, damit schon gespielte Runden der Zielliga wieder auf dem
     neuen Startwert aufsitzen. Ohne Runden ändert das nichts. */
  for (const p of paare) await recomputeHandicap(ziel, p.user_id)

  json(res, 200, {
    from: quelle.name,
    to: ziel.name,
    matched: paare.length,
    changed: übernommen,
  })
})
