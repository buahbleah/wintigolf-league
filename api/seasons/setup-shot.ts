import type { VercelRequest, VercelResponse } from '@vercel/node'
import { sql } from '../_lib/db.js'
import { body, handler, HttpError, json, requireString } from '../_lib/http.js'
import { requireUser } from '../_lib/auth.js'
import { requestSeason, requireMember } from '../_lib/season.js'

/**
 * Das Bild der Simulator-Einstellungen.
 *
 * Gimmie, Wind, Greens, Tees: In GSPro lässt sich das alles verstellen, und
 * wenn jeder nach eigenem Gutdünken einstellt, sind die Karten nicht
 * vergleichbar. Die Regelseite sagt zwar, was gilt — aber am Simulator steht
 * man vor einem Menü und nicht vor einer Regelseite. Darum hinterlegt der
 * Admin einmal einen Screenshot seiner Einstellungen, und alle stellen danach.
 *
 * GET    — das Bild, für jeden, der in der Liga mitspielt.
 * POST   — hochladen oder ersetzen (nur Admin).
 * DELETE — wegnehmen (nur Admin).
 *
 * Eines pro Liga. Es liegt wie die Belege in der Datenbank und nicht in einem
 * offenen Speicher: so sieht es nur, wer angemeldet ist.
 */

const MAX_BYTES = 3_000_000

export default handler(['GET', 'POST', 'DELETE'], async (req: VercelRequest, res: VercelResponse) => {
  const user = await requireUser(req)
  const season = await requestSeason(req, user)
  if (!season) throw new HttpError(400, 'Es läuft keine Liga.')

  if (req.method === 'GET') {
    if (user.role !== 'admin') await requireMember(season.id, user.id)
    const rows = (await sql`
      SELECT mime, bytes FROM setup_shots WHERE season_id = ${season.id}
    `) as any[]
    if (!rows[0]) throw new HttpError(404, 'Für diese Liga ist kein Bild hinterlegt.')

    const buffer = toBuffer(rows[0].bytes)
    res.setHeader('Content-Type', rows[0].mime)
    res.setHeader('Content-Length', String(buffer.byteLength))
    /* Privat zwischenspeichern, aber kurz: anders als ein Beleg kann dieses
       Bild sich ändern, wenn der Admin die Einstellungen anpasst. */
    res.setHeader('Cache-Control', 'private, max-age=300')
    res.status(200).send(buffer)
    return
  }

  if (user.role !== 'admin') throw new HttpError(403, 'Das Bild hinterlegt der Admin.')

  if (req.method === 'DELETE') {
    await sql`DELETE FROM setup_shots WHERE season_id = ${season.id}`
    json(res, 200, { ok: true })
    return
  }

  const input = body(req)
  const dataUrl = String(input.image ?? '')
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
  if (!match) throw new HttpError(400, 'Das war kein lesbares Bild.')

  const bytes = Buffer.from(match[2], 'base64')
  if (bytes.byteLength > MAX_BYTES) throw new HttpError(413, 'Das Bild ist zu gross.')

  const note = input.note ? requireString(input.note, 'Die Notiz', 300) : null

  await sql`
    INSERT INTO setup_shots (season_id, mime, bytes, byte_size, note, uploaded_by)
    VALUES (${season.id}, ${match[1]}, decode(${match[2]}, 'base64'), ${bytes.byteLength},
            ${note}, ${user.id})
    ON CONFLICT (season_id) DO UPDATE
      SET mime = EXCLUDED.mime, bytes = EXCLUDED.bytes, byte_size = EXCLUDED.byte_size,
          note = EXCLUDED.note, uploaded_by = EXCLUDED.uploaded_by, created_at = now()
  `

  json(res, 201, { ok: true, bytes: bytes.byteLength })
})

/** Postgres gibt bytea je nach Treiber als Buffer oder als Hex-String zurück. */
function toBuffer(value: unknown): Buffer {
  if (Buffer.isBuffer(value)) return value
  if (value instanceof Uint8Array) return Buffer.from(value)
  const text = String(value)
  return Buffer.from(text.startsWith('\\x') ? text.slice(2) : text, 'hex')
}
