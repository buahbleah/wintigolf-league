import type { VercelRequest, VercelResponse } from '@vercel/node'
import { body, handler, json, requireString } from '../_lib/http.js'
import { requireUser } from '../_lib/auth.js'
import { enrol, seasonByCode } from '../_lib/season.js'

/**
 * Einer weiteren Liga beitreten, mit einem Konto, das es schon gibt.
 *
 * Bisher führte der Liga-Code nur durch die Registrierung. Das reichte, solange
 * es eine Liga nach der anderen gab: wer drin war, war drin. Mit mehreren
 * nebeneinander fehlte der Weg — wer die Preseason spielt und im Januar wieder
 * dabei sein will, hätte sich sonst ein zweites Konto anlegen müssen, mit
 * eigener Mailadresse und einem Handicap, das nichts von seinen Runden weiss.
 *
 * Wer schon mitspielt, bekommt kein zweites Mal einen Platz, sondern dieselbe
 * freundliche Antwort — der Knopf darf zweimal gedrückt werden.
 */
export default handler(['POST'], async (req: VercelRequest, res: VercelResponse) => {
  const user = await requireUser(req)
  const input = body(req)
  const season = await seasonByCode(requireString(input.joinCode, 'Der Liga-Code', 20))

  const fresh = await enrol(season, user.id)

  json(res, fresh ? 201 : 200, {
    id: season.id,
    name: season.name,
    status: season.status,
    joined: fresh,
  })
})
