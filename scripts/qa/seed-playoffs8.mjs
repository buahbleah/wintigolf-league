/**
 * Eine fertige Grundsaison mit **acht** Spielern, damit sich das Top-8-Bracket
 * durchspielen lässt — Viertel-, Halbfinal, Final und Spiel um Platz 3.
 *
 *   node scripts/qa/seed-playoffs8.mjs
 *
 * Alle spielen auf demselben Indoor-Handicap (10.0) und unterscheiden sich nur
 * in der Schlagzahl. Damit steht die Setzliste eindeutig fest — Spieler 1 ist
 * der Beste, Spieler 8 der Schlechteste — und ein Match lässt sich später Loch
 * für Loch steuern, ohne dass Vorgabeschläge dazwischenfunken.
 *
 * Läuft nur gegen die Testdatenbank. Passwort für alle: testlauf-2026
 */
import { randomBytes, scryptSync } from 'node:crypto'
import { neon } from '@neondatabase/serverless'
import { testDatabaseUrl } from '../testDb.mjs'

const sql = neon(testDatabaseUrl('.env.qa'))
const salt = randomBytes(16)
const pw = `scrypt$${salt.toString('hex')}$${scryptSync('testlauf-2026', salt, 64).toString('hex')}`

await sql`DELETE FROM seasons`
/* Auch das Superadmin-Konto aus qa10 — es überlebt sonst den Seed, seine
   Mitgliedschaft aber nicht, und der nächste Durchgang stünde vor einem
   Menschen ohne Liga. */
await sql`
  DELETE FROM users
  WHERE email LIKE 'qa8-%@example.com' OR email = 'phil.hug@gmail.com'`

const NAMES = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel']
const HCP = 10.0
/** Schläge über Par je Woche — sauber gestaffelt, damit die Setzliste steht. */
const OVER = [6, 8, 10, 12, 14, 16, 18, 20]

const people = NAMES.map((name, i) => ({
  email: `qa8-${i + 1}@example.com`,
  name: `${name} Test`,
  role: i === 0 ? 'admin' : 'member',
  over: OVER[i],
}))

const ids = {}
for (const person of people) {
  const row = await sql`
    INSERT INTO users (email, name, password_hash, role, outdoor_handicap, color_index)
    VALUES (${person.email}, ${person.name}, ${pw}, ${person.role}, ${HCP * 2}, 0)
    RETURNING id`
  ids[person.email] = row[0].id
}

const season = await sql`
  INSERT INTO seasons (name, join_code, status, settings, started_at)
  VALUES ('Playoff-Test 8', 'PLAY08', 'active',
          '{"playoffSize": 8, "thirdPlace": true}'::jsonb, now())
  RETURNING id`
const sid = season[0].id

for (const person of people) {
  await sql`
    INSERT INTO season_players (season_id, user_id, starting_handicap, indoor_handicap)
    VALUES (${sid}, ${ids[person.email]}, ${HCP}, ${HCP})`
}

const pars = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5]
const sis = [5, 11, 17, 1, 7, 13, 15, 3, 9, 6, 12, 18, 2, 8, 14, 16, 4, 10]
const numbers = pars.map((_, i) => i + 1)

/** Die Mehrschläge auf die schwersten Löcher verteilen. */
const spread = (over) => {
  const order = numbers
    .map((n, i) => ({ n, si: sis[i] }))
    .sort((x, y) => x.si - y.si)
    .map((h) => h.n)
  const extra = Object.fromEntries(numbers.map((n) => [n, 0]))
  for (let i = 0; i < over; i++) extra[order[i % 18]]++
  return numbers.map((n, i) => pars[i] + extra[n])
}

for (let week = 1; week <= 10; week++) {
  const course = await sql`
    INSERT INTO courses (season_id, name, tee, par, course_rating, slope_rating, length_m,
                         rating_source, created_by)
    VALUES (${sid}, ${'QA Kurs ' + week}, 'Gelb', 72, 71.4, 128, 5800, 'gspro',
            ${ids[people[0].email]})
    RETURNING id`
  await sql`
    INSERT INTO course_holes (course_id, number, par, stroke_index)
    SELECT ${course[0].id}, n, p, si
    FROM unnest(${numbers}::int[], ${pars}::int[], ${sis}::int[]) AS t(n, p, si)`

  /*
   * Die Grundsaison liegt bewusst gut vier Wochen zurück. Dahinter bleibt im
   * Kalender Platz, um die gespielten Playoff-Wochen abzulegen: es kann immer
   * nur eine Woche „jetzt“ enthalten, und Wochen dürfen sich nicht überlappen.
   */
  const w = await sql`
    INSERT INTO weeks (season_id, number, starts_at, ends_at, status, course_id, picker_id)
    VALUES (${sid}, ${week},
            now() - make_interval(days => (11 - ${week}) * 7 + 25),
            now() - make_interval(days => (10 - ${week}) * 7 + 26),
            'closed', ${course[0].id}, ${ids[people[(week - 1) % people.length].email]})
    RETURNING id, ends_at`

  const playing = Math.round(HCP * (128 / 113) + (71.4 - 72))
  /*
   * Gespielt wird innerhalb der eigenen Woche. Stünde hier now(), läge jede
   * Karte ausserhalb ihres Fensters — und die App liesse danach zu Recht keine
   * Woche mehr verschieben, weil das Fenster eine Karte ausschliessen würde.
   */
  const gespielt = new Date(new Date(w[0].ends_at).getTime() - 3600_000).toISOString()
  for (const person of people) {
    const marker = people.find((p) => p.email !== person.email)
    const round = await sql`
      INSERT INTO rounds (season_id, week_id, user_id, course_id, handicap_index, playing_handicap,
                          status, marker_id, confirmed_by, confirmed_at, played_at)
      VALUES (${sid}, ${w[0].id}, ${ids[person.email]}, ${course[0].id}, ${HCP}, ${playing},
              'confirmed', ${ids[marker.email]}, ${ids[marker.email]}, ${gespielt}, ${gespielt})
      RETURNING id`
    await sql`
      INSERT INTO round_holes (round_id, number, strokes)
      SELECT ${round[0].id}, n, s
      FROM unnest(${numbers}::int[], ${spread(person.over)}::int[]) AS t(n, s)`
  }
}

console.log('Grundsaison fertig: acht Spieler, zehn abgeschlossene Wochen, Top-8-Playoff.')
console.log('Setzliste erwartet: ' + NAMES.join(' > '))
console.log('Admin: qa8-1@example.com · Passwort testlauf-2026')
