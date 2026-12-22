import type { VercelRequest, VercelResponse } from '@vercel/node'
import { sql } from '../_lib/db.js'
import { body, handler, HttpError, json, optionalNumber, requireString } from '../_lib/http.js'
import { requireUser } from '../_lib/auth.js'
import { requestSeason, settingsOf } from '../_lib/season.js'
import { removeOrphanCourse } from '../_lib/courses.js'

/**
 * Den Kurs einer Woche eintragen.
 *
 * Eintragen darf der Spieler, dem die Woche gehört — bis zur Deadline — und der
 * Admin jederzeit. Geprüft wird alles, was später das Ergebnis verzerren würde:
 * achtzehn Löcher, jeder Stroke-Index genau einmal, Par passt zur Summe, Länge
 * in der erlaubten Spanne, und ein Rating, das wirklich eines ist.
 */
export default handler(['GET', 'POST'], async (req: VercelRequest, res: VercelResponse) => {
  if (req.method === 'GET') return list(req, res)
  return create(req, res)
})

async function list(req: VercelRequest, res: VercelResponse) {
  const user = await requireUser(req)
  const season = await requestSeason(req, user)
  if (!season) {
    json(res, 200, { courses: [] })
    return
  }
  const courses = (await sql`
    SELECT c.id, c.name, c.tee, c.par, c.course_rating, c.slope_rating, c.length_m,
           c.rating_source, c.notes, w.number AS week_number
    FROM courses c
    LEFT JOIN weeks w ON w.course_id = c.id
    WHERE c.season_id = ${season.id}
    ORDER BY w.number NULLS LAST, c.created_at
  `) as any[]

  json(res, 200, {
    courses: courses.map((c) => ({
      id: c.id,
      name: c.name,
      tee: c.tee,
      par: c.par,
      courseRating: Number(c.course_rating),
      slopeRating: c.slope_rating,
      lengthM: c.length_m,
      ratingSource: c.rating_source,
      notes: c.notes,
      weekNumber: c.week_number,
    })),
  })
}

interface HoleInput {
  number: number
  par: number
  strokeIndex: number
  lengthM?: number | null
}

async function create(req: VercelRequest, res: VercelResponse) {
  const user = await requireUser(req)
  const season = await requestSeason(req, user)
  if (!season) throw new HttpError(400, 'Es läuft keine Saison.')
  const settings = settingsOf(season)
  const input = body(req)

  /**
   * In der Grundsaison hängt der Kurs an der Woche, im Playoff am Match: dort
   * trägt ihn der Admin ein, und zwei Paarungen derselben Runde können auf
   * verschiedenen Plätzen spielen.
   */
  const matchId = input.matchId ? requireString(input.matchId, 'Das Match', 40) : null
  /* Ein Playoff-Match hat zwei Plätze: den für Front und Back, und den für
     die Entscheidungsneun. Welcher gemeint ist, sagt `matchSlot`. */
  const matchSlot = input.matchSlot === 'decider' ? 'decider' : 'main'
  const deciderNine = input.deciderNine === 'back' ? 'back' : 'front'
  let match: any = null
  if (matchId) {
    const found = (await sql`
      SELECT m.id, m.week_id, m.home_id, m.away_id, m.home_seed, m.away_seed, m.course_id,
             m.decider_course_id, w.starts_at
      FROM matches m JOIN weeks w ON w.id = m.week_id
      WHERE m.id = ${matchId} AND m.season_id = ${season.id}
    `) as any[]
    if (!found[0]) throw new HttpError(404, 'Dieses Match gibt es nicht.')
    match = found[0]
  }

  const weekId = match ? String(match.week_id) : requireString(input.weekId, 'Die Woche', 40)
  const weeks = (await sql`
    SELECT id, number, starts_at, ends_at, course_id, picker_id FROM weeks
    WHERE id = ${weekId} AND season_id = ${season.id}
  `) as any[]
  if (!weeks[0]) throw new HttpError(404, 'Diese Woche gibt es nicht.')
  const week = weeks[0]

  const isAdmin = user.role === 'admin'

  if (match) {
    /* Im Playoff trägt der Admin den Kurs ein, nicht die Spieler. Ab dem
       Halbfinal steht erst kurz vorher fest, wer überhaupt antritt, und beide
       Paarungen einer Runde sollen auf demselben Platz spielen — beides kann
       nur jemand entscheiden, der das ganze Bracket vor sich hat. */
    if (!isAdmin) throw new HttpError(403, 'Den Kurs im Playoff trägt der Admin ein.')
  } else if (!isAdmin) {
    if (week.picker_id !== user.id) throw new HttpError(403, 'Diese Woche gehört jemand anderem.')
    /*
     * Bis die Woche vorbei ist, nicht bis sie anfängt.
     *
     * Hier stand die Frist `Wochenbeginn minus coursePickLeadDays`: wer sie
     * verpasste, kam gar nicht mehr an die Eingabe, und der Kurs musste über
     * den Admin laufen, während die Woche schon lief und niemand spielen
     * konnte. Der Vorlauf bleibt als Soll — er steht in den Regeln und sagt,
     * wann der Kurs stehen sollte —, aber er sperrt nicht mehr zu. Zu ist
     * erst, wenn die Woche um ist: danach wäre ein neuer Kurs eine Runde,
     * die niemand mehr spielen kann.
     */
    if (Date.now() > new Date(week.ends_at).getTime()) {
      throw new HttpError(
        403,
        'Diese Woche ist vorbei — einen Kurs trägt jetzt nur noch der Admin nach.',
      )
    }
  }
  // In einer Playoff-Woche gibt es mehrere Kurse, darum gilt das nur für die
  // Grundsaison.
  if (!match && week.course_id && !isAdmin) {
    throw new HttpError(409, 'Für diese Woche steht der Kurs schon fest.')
  }

  const name = requireString(input.name, 'Der Kursname', 120)
  const tee = requireString(input.tee, 'Das Tee', 40)
  const lengthM = Math.round(Number(input.lengthM))
  const courseRating = optionalNumber(input.courseRating, 'Das Course Rating', 50, 85)
  const slopeRating = Math.round(Number(input.slopeRating))
  const ratingSource = ['gspro', 'api', 'estimate'].includes(String(input.ratingSource))
    ? String(input.ratingSource)
    : 'gspro'
  const notes = input.notes ? requireString(input.notes, 'Die Notiz', 400) : null

  if (!Number.isFinite(lengthM) || lengthM < settings.minLengthM || lengthM > settings.maxLengthM) {
    throw new HttpError(
      400,
      `Der Kurs muss zwischen ${settings.minLengthM} und ${settings.maxLengthM} Metern lang sein.`,
    )
  }
  if (courseRating === null) throw new HttpError(400, 'Ohne Course Rating geht es nicht.')
  if (!Number.isFinite(slopeRating) || slopeRating < 55 || slopeRating > 155) {
    throw new HttpError(400, 'Das Slope Rating muss zwischen 55 und 155 liegen.')
  }

  const holes = normaliseHoles(input.holes)
  const par = holes.reduce((sum, h) => sum + h.par, 0)

  /**
   * Steht hier schon ein Kurs, wird er ersetzt — das darf nur der Admin, und
   * nur solange keine Karte abgegeben ist. Deren Punkte hängen an Par und
   * Stroke-Index genau dieses Kurses; tauscht man ihn darunter weg, stimmt
   * rückwirkend keine Rechnung mehr.
   */
  /* Welcher Eintrag hier ersetzt wird: bei der Entscheidungsneun der zweite
     Platz, sonst der erste. Verwechselt man das, räumt eine Neun-Wahl die
     angefangenen Achtzehner-Karten weg. */
  const replacing: string | null = match
    ? matchSlot === 'decider'
      ? (match.decider_course_id ?? null)
      : (match.course_id ?? null)
    : (week.course_id ?? null)
  if (replacing) {
    const played = (await sql`
      SELECT count(*)::int AS n FROM rounds
      WHERE course_id = ${replacing} AND status IN ('submitted','confirmed')
    `) as any[]
    if (played[0].n > 0) {
      throw new HttpError(
        409,
        played[0].n === 1
          ? 'Auf diesem Kurs liegt schon eine abgegebene Karte. Solange die zählt, bleibt der Kurs stehen.'
          : `Auf diesem Kurs liegen schon ${played[0].n} abgegebene Karten. Solange die zählen, bleibt der Kurs stehen.`,
      )
    }
  }

  if (!settings.allowDuplicateCourses) {
    /* Beim Ersetzen zählt der Kurs, der gerade ersetzt wird, nicht als
       Doppelung — sonst liesse sich ein Tippfehler im eigenen Eintrag nie
       korrigieren. */
    const lower = name.toLowerCase()
    const duplicate = (
      replacing
        ? await sql`
            SELECT 1 FROM courses
            WHERE season_id = ${season.id} AND lower(name) = ${lower} AND id <> ${replacing}
          `
        : await sql`
            SELECT 1 FROM courses WHERE season_id = ${season.id} AND lower(name) = ${lower}
          `
    ) as any[]
    if (duplicate.length) {
      throw new HttpError(409, 'Dieser Kurs wurde in dieser Saison schon gespielt.')
    }
  }

  const created = (await sql`
    INSERT INTO courses (season_id, name, tee, par, course_rating, slope_rating, length_m,
                         rating_source, notes, created_by)
    VALUES (${season.id}, ${name}, ${tee}, ${par}, ${courseRating}, ${slopeRating}, ${lengthM},
            ${ratingSource}, ${notes}, ${user.id})
    RETURNING id
  `) as any[]
  const courseId = created[0].id as string

  // Alle achtzehn Löcher in einer Anweisung. Achtzehn einzelne Inserts wären
  // achtzehn Rundreisen zur Datenbank — spürbar, wenn man den Knopf drückt.
  await sql`
    INSERT INTO course_holes (course_id, number, par, stroke_index, length_m)
    SELECT ${courseId}, n, p, si, len
    FROM unnest(
      ${holes.map((h) => h.number)}::int[],
      ${holes.map((h) => h.par)}::int[],
      ${holes.map((h) => h.strokeIndex)}::int[],
      ${holes.map((h) => h.lengthM ?? null)}::int[]
    ) AS t(n, p, si, len)
  `

  if (match && matchSlot === 'decider') {
    /* Der zweite Platz. Er darf nicht derselbe sein wie der erste — sonst
       entschiede eine dritte Neun auf demselben Platz, und genau das soll
       die Entscheidungsneun ja vermeiden. */
    if (match.course_id && String(match.course_id) === String(courseId)) {
      throw new HttpError(
        409,
        'Die Entscheidungsneun läuft auf einem anderen Platz als Front und Back.',
      )
    }
    await sql`
      UPDATE matches SET decider_course_id = ${courseId}, decider_nine = ${deciderNine}
      WHERE id = ${match.id}
    `
  } else if (match) {
    await sql`UPDATE matches SET course_id = ${courseId} WHERE id = ${match.id}`
    // Die Woche bekommt denselben Kurs, solange sie noch keinen hat — damit die
    // Wochenansicht etwas anzeigen kann.
    await sql`UPDATE weeks SET course_id = ${courseId} WHERE id = ${weekId} AND course_id IS NULL`
  } else {
    await sql`UPDATE weeks SET course_id = ${courseId} WHERE id = ${weekId}`
  }

  /* Angefangene Karten gehörten zum alten Kurs und taugen für den neuen nicht
     mehr. Der alte Eintrag selbst wird weggeräumt, sonst sperrt er seinen
     eigenen Namen für den Rest der Saison. */
  let droppedDrafts = 0
  if (replacing && replacing !== courseId) {
    const dropped = (await sql`
      DELETE FROM rounds WHERE course_id = ${replacing} AND status IN ('draft','rejected')
      RETURNING id
    `) as any[]
    droppedDrafts = dropped.length
    await removeOrphanCourse(replacing)
  }

  json(res, 201, { id: courseId, par, replaced: Boolean(replacing), droppedDrafts })
}

/** Achtzehn Löcher, jeder Stroke-Index genau einmal. */
function normaliseHoles(value: unknown): HoleInput[] {
  if (!Array.isArray(value) || value.length !== 18) {
    throw new HttpError(400, 'Es braucht alle achtzehn Löcher.')
  }
  const holes: HoleInput[] = []
  const seenIndex = new Set<number>()

  value.forEach((raw, i) => {
    const par = Math.round(Number((raw as any)?.par))
    const strokeIndex = Math.round(Number((raw as any)?.strokeIndex))
    const lengthRaw = (raw as any)?.lengthM
    if (!Number.isFinite(par) || par < 3 || par > 6) {
      throw new HttpError(400, `Loch ${i + 1}: Par muss zwischen 3 und 6 liegen.`)
    }
    if (!Number.isFinite(strokeIndex) || strokeIndex < 1 || strokeIndex > 18) {
      throw new HttpError(400, `Loch ${i + 1}: Der Stroke-Index muss zwischen 1 und 18 liegen.`)
    }
    if (seenIndex.has(strokeIndex)) {
      throw new HttpError(400, `Der Stroke-Index ${strokeIndex} kommt zweimal vor.`)
    }
    seenIndex.add(strokeIndex)
    holes.push({
      number: i + 1,
      par,
      strokeIndex,
      lengthM:
        lengthRaw === null || lengthRaw === undefined || lengthRaw === ''
          ? null
          : Math.round(Number(lengthRaw)),
    })
  })

  return holes
}
