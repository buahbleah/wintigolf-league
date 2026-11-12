/**
 * Füllt die **Testdatenbank** mit einer Saison, die sich zeigen lässt.
 *
 * Gedacht für Screenshots: Werbung, Einladung, Handbuch. Eine leere Liga sagt
 * niemandem etwas, und die echte Liga gehört echten Leuten — also eine dritte,
 * erfundene, die aussieht wie der Mittwochabend im Januar: sechs Spieler,
 * sechs gespielte Wochen, die siebte läuft noch, eine Karte wartet auf
 * Bestätigung, im Clubhaus wird geredet.
 *
 *   npm run db:test            (einmalig, legt die Testdatenbank an)
 *   node scripts/seed-schaufenster.mjs
 *   npm run dev:test           (Port 5181)
 *
 * Danach als marco@example.com mit testlauf-2026 anmelden.
 *
 * Alle Karten sind gewürfelt, aber nicht zufällig: derselbe Lauf gibt dieselben
 * Zahlen. Ein Screenshot von heute passt damit zu einem von morgen.
 */
import { randomBytes, scryptSync } from 'node:crypto'
import { neon } from '@neondatabase/serverless'
import dotenv from 'dotenv'

dotenv.config({ path: '.env.test' })

/*
 * Der Riegel. Dieses Skript löscht alles, was es findet — es darf nie auf die
 * Liga zeigen, auch nicht, wenn jemand die Umgebung anders gesetzt hat.
 */
const url = process.env.DATABASE_URL
if (!url || !url.includes('wintigolf_test')) {
  console.error('Zeigt nicht auf die Testdatenbank. Erst `npm run db:test` laufen lassen.')
  process.exit(1)
}
const sql = neon(url)

const pw = (() => {
  const salt = randomBytes(16)
  return `scrypt$${salt.toString('hex')}$${scryptSync('testlauf-2026', salt, 64).toString('hex')}`
})()

/** Immer dieselben Würfel: ein Screenshot soll sich wiederholen lassen. */
function würfel(saat) {
  let a = saat >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ----------------------------------------------------------------- Leute

const leute = [
  { email: 'nina@example.com',   name: 'Nina Steiner',   rolle: 'member', draussen: 14.0, hcp: 6.8,  farbe: 2, stärke: 7 },
  { email: 'marco@example.com',  name: 'Marco Brunner',  rolle: 'member', draussen: 22.0, hcp: 10.4, farbe: 0, stärke: 11 },
  { email: 'sandra@example.com', name: 'Sandra Keller',  rolle: 'admin',  draussen: 19.5, hcp: 9.2,  farbe: 4, stärke: 10 },
  { email: 'luca@example.com',   name: 'Luca Frei',      rolle: 'member', draussen: 28.0, hcp: 13.6, farbe: 1, stärke: 15 },
  { email: 'tobias@example.com', name: 'Tobias Meier',   rolle: 'member', draussen: 31.5, hcp: 15.4, farbe: 3, stärke: 17 },
  { email: 'reto@example.com',   name: 'Reto Lüscher',   rolle: 'member', draussen: 36.0, hcp: 18.0, farbe: 5, stärke: 20 },
]

/*
 * Wer in welcher Woche wie gut war, als Brutto über Par. Die Zeilen sind so
 * gelegt, dass die Tabelle Spannung hat: Nina führt, Marco ist dran, und zwei
 * Wochen fehlen jemandem — dafür gibt es ja die Streichresultate.
 */
const verlauf = {
  'nina@example.com':   [9, 7, 10, 6, 8, 7, 8],
  'marco@example.com':  [13, 11, 12, 9, 11, 10, 10],
  'sandra@example.com': [12, 10, 13, 11, 9, 11, null],
  'luca@example.com':   [17, 15, null, 14, 16, 13, 15],
  'tobias@example.com': [19, 18, 20, null, 17, 18, 18],
  'reto@example.com':   [23, 21, 22, 20, 24, 21, null],
}

// ----------------------------------------------------------------- Kurse

const kurse = [
  { name: 'Pebble Beach Golf Links', tee: 'Gelb', par: 72, cr: 71.8, slope: 135, länge: 5820 },
  { name: 'Royal Troon', tee: 'Gelb', par: 71, cr: 72.4, slope: 132, länge: 6010 },
  { name: 'Valderrama', tee: 'Gelb', par: 71, cr: 71.2, slope: 137, länge: 5740 },
  { name: 'Kiawah Island Ocean Course', tee: 'Gelb', par: 72, cr: 73.1, slope: 144, länge: 6180 },
  { name: 'Spyglass Hill', tee: 'Gelb', par: 72, cr: 72.6, slope: 139, länge: 5960 },
  { name: 'Carnoustie Championship', tee: 'Gelb', par: 72, cr: 73.4, slope: 140, länge: 6240 },
  { name: 'Golf Club Winterberg', tee: 'Gelb', par: 71, cr: 70.8, slope: 128, länge: 5560 },
  { name: 'Royal County Down', tee: 'Gelb', par: 71, cr: 72.9, slope: 142, länge: 6090 },
]

const pars = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5]
const sis = [5, 11, 17, 1, 7, 13, 15, 3, 9, 6, 12, 18, 2, 8, 14, 16, 4, 10]
const nummern = pars.map((_, i) => i + 1)

/**
 * Eine Karte, die aussieht wie eine Karte.
 *
 * Gleichmässig verteilte Bogeys gäbe es nie: eine echte Runde hat ein, zwei
 * Birdies und dafür ein Loch, auf dem alles schiefging. Darum wird gewürfelt
 * und erst danach auf die gewünschte Summe gezogen.
 */
function karte(über, saat) {
  const w = würfel(saat)
  const löcher = pars.map((par, i) => {
    const r = w()
    let ab = 0
    if (r < 0.1) ab = -1 // Birdie
    else if (r < 0.52) ab = 0 // Par
    else if (r < 0.86) ab = 1 // Bogey
    else if (r < 0.97) ab = 2
    else ab = 3
    return { i, par, si: sis[i], ab }
  })

  const ziel = über
  let schritte = 0
  while (löcher.reduce((s, h) => s + h.ab, 0) !== ziel && schritte++ < 400) {
    const ist = löcher.reduce((s, h) => s + h.ab, 0)
    // Zu hoch: das schwerste schlechte Loch entschärfen. Zu tief: eines
    // belasten, und zwar bevorzugt ein schweres.
    const kandidaten = löcher
      .filter((h) => (ist > ziel ? h.ab > -1 : h.ab < 4))
      .sort((a, b) => (ist > ziel ? b.ab - a.ab || a.si - b.si : a.si - b.si))
    const treffer = kandidaten[Math.floor(w() * Math.min(5, kandidaten.length))] ?? kandidaten[0]
    treffer.ab += ist > ziel ? -1 : 1
  }
  return löcher.map((h) => h.par + h.ab)
}

// ----------------------------------------------------------------- Aufbau

await sql`DELETE FROM seasons`
await sql`DELETE FROM users`

const id = {}
for (const p of leute) {
  const r = await sql`
    INSERT INTO users (email, name, password_hash, role, outdoor_handicap, color_index, club_distances)
    VALUES (${p.email}, ${p.name}, ${pw}, ${p.rolle}, ${p.draussen}, ${p.farbe},
            ${JSON.stringify({ Driver: 210, '5 Eisen': 155, '7 Eisen': 132, PW: 95 })}::jsonb)
    RETURNING id`
  id[p.email] = r[0].id
}

const s = await sql`
  INSERT INTO seasons (name, join_code, status, settings, started_at)
  VALUES ('Wintigolf League 2026', 'WNTR26', 'active',
          ${JSON.stringify({ playoffSize: 4, thirdPlace: true })}::jsonb,
          now() - interval '44 days')
  RETURNING id`
const sid = s[0].id

for (const p of leute) {
  await sql`
    INSERT INTO season_players (season_id, user_id, starting_handicap, indoor_handicap)
    VALUES (${sid}, ${id[p.email]}, ${p.draussen / 2}, ${p.hcp})`
}

/* Zehn Wochen: sechs gespielt, die siebte läuft, der Rest wartet. */
const wochen = []
for (let n = 1; n <= 10; n++) {
  const k = kurse[n - 1]
  let kid = null
  if (k) {
    const c = await sql`
      INSERT INTO courses (season_id, name, tee, par, course_rating, slope_rating, length_m,
                           rating_source, created_by)
      VALUES (${sid}, ${k.name}, ${k.tee}, ${k.par}, ${k.cr}, ${k.slope}, ${k.länge}, 'gspro',
              ${id[leute[(n - 1) % leute.length].email]})
      RETURNING id`
    kid = c[0].id
    await sql`
      INSERT INTO course_holes (course_id, number, par, stroke_index)
      SELECT ${kid}, n, p, si
      FROM unnest(${nummern}::int[], ${pars}::int[], ${sis}::int[]) AS t(n, p, si)`
  }

  // Woche 7 läuft und endet morgen um acht; davor die abgeschlossenen.
  const status = n < 7 ? 'closed' : n === 7 ? 'open' : 'upcoming'
  const start =
    n === 7
      ? sql`date_trunc('day', now()) - interval '3 days'`
      : sql`date_trunc('day', now()) - make_interval(days => (7 - ${n}) * 7 + 3)`
  const ende =
    n === 7
      ? sql`date_trunc('day', now()) + interval '1 day 20 hours'`
      : sql`date_trunc('day', now()) - make_interval(days => (7 - ${n}) * 7 - 1) + interval '20 hours'`

  const w = await sql`
    INSERT INTO weeks (season_id, number, starts_at, ends_at, status, course_id, picker_id)
    VALUES (${sid}, ${n}, ${start}, ${ende}, ${status}, ${kid},
            ${id[leute[(n - 1) % leute.length].email]})
    RETURNING id`
  wochen.push({ id: w[0].id, nummer: n, kurs: kid, k })
}

/* Die Runden. */
let hioGesetzt = false
for (const woche of wochen) {
  if (woche.nummer > 7 || !woche.k) continue

  for (const [index, p] of leute.entries()) {
    const über = verlauf[p.email][woche.nummer - 1]
    if (über === null || über === undefined) continue // verpasste Woche

    // In der laufenden Woche fehlen zwei noch, und eine Karte wartet auf Marco.
    let status = 'confirmed'
    let zähler = leute[(index + 1) % leute.length]
    if (woche.nummer === 7) {
      if (p.email === 'tobias@example.com') status = 'submitted'
      if (p.email === 'luca@example.com') continue
      if (p.email === 'reto@example.com') continue
    }
    if (status === 'submitted') zähler = leute.find((x) => x.email === 'marco@example.com')

    const playing = Math.round(p.hcp * (woche.k.slope / 113) + (woche.k.cr - woche.k.par))
    const r = await sql`
      INSERT INTO rounds (season_id, week_id, user_id, course_id, handicap_index, playing_handicap,
                          status, marker_id, confirmed_by, confirmed_at, played_at)
      VALUES (${sid}, ${woche.id}, ${id[p.email]}, ${woche.kurs}, ${p.hcp}, ${playing},
              ${status}, ${id[zähler.email]},
              ${status === 'confirmed' ? id[zähler.email] : null},
              ${status === 'confirmed' ? sql`now() - make_interval(days => (7 - ${woche.nummer}) * 7)` : null},
              ${sql`now() - make_interval(days => (7 - ${woche.nummer}) * 7 + 1)`})
      RETURNING id`

    let schläge = karte(über, woche.nummer * 97 + index * 13)

    // Ein Hole-in-One, einmal in der Saison, auf einem Par 3 — das Abzeichen,
    // über das in jeder Liga am längsten geredet wird.
    if (!hioGesetzt && p.email === 'nina@example.com' && woche.nummer === 4) {
      const par3 = pars.findIndex((x) => x === 3)
      schläge = schläge.map((v, i) => (i === par3 ? 1 : v))
      hioGesetzt = true
      await sql`
        INSERT INTO badges (season_id, user_id, kind, detail, round_id)
        VALUES (${sid}, ${id[p.email]}, 'hole-in-one', ${JSON.stringify({ hole: par3 + 1 })}::jsonb, ${r[0].id})`
    }

    await sql`
      INSERT INTO round_holes (round_id, number, strokes)
      SELECT ${r[0].id}, n, s
      FROM unnest(${nummern}::int[], ${schläge}::int[]) AS t(n, s)`

    // Eagles und die erste Runde als Abzeichen nachtragen — im Betrieb macht
    // das die Bestätigung, hier gibt es keine.
    if (woche.nummer === 1) {
      await sql`
        INSERT INTO badges (season_id, user_id, kind, detail, round_id)
        VALUES (${sid}, ${id[p.email]}, 'first-round', '{}'::jsonb, ${r[0].id})`
    }
    for (const [i, v] of schläge.entries()) {
      if (v === pars[i] - 2 && pars[i] >= 4) {
        await sql`
          INSERT INTO badges (season_id, user_id, kind, detail, round_id)
          VALUES (${sid}, ${id[p.email]}, 'eagle', ${JSON.stringify({ hole: i + 1 })}::jsonb, ${r[0].id})`
      }
    }
  }
}

// ----------------------------------------------------------------- Termine

const w7 = wochen[6]
const t1 = await sql`
  INSERT INTO slots (season_id, week_id, created_by, starts_at, duration_min, note)
  VALUES (${sid}, ${w7.id}, ${id['marco@example.com']},
          date_trunc('day', now()) + interval '1 day 18 hours', 180,
          'Letzte Chance vor dem Abgabeschluss — wer kommt mit?')
  RETURNING id`
for (const e of ['marco@example.com', 'nina@example.com', 'sandra@example.com']) {
  await sql`INSERT INTO slot_signups (slot_id, user_id) VALUES (${t1[0].id}, ${id[e]})`
}

const t2 = await sql`
  INSERT INTO slots (season_id, week_id, created_by, starts_at, duration_min, note)
  VALUES (${sid}, ${w7.id}, ${id['reto@example.com']},
          date_trunc('day', now()) + interval '1 day 9 hours', 120,
          'Frühschicht. Kaffee bring ich mit.')
  RETURNING id`
await sql`INSERT INTO slot_signups (slot_id, user_id) VALUES (${t2[0].id}, ${id['reto@example.com']})`

// ---------------------------------------------------------------- Clubhaus

const thema = await sql`
  INSERT INTO topics (season_id, week_id, title, created_by, last_post_at)
  VALUES (${sid}, ${w7.id}, ${'Woche 7 — ' + kurse[6].name}, ${id['sandra@example.com']},
          now() - interval '2 hours')
  RETURNING id`
const beiträge = [
  ['sandra@example.com', 'Carnoustie. Viel Spass mit Loch 17, ich sage nur Barry Burn.', 26],
  ['reto@example.com', 'Habe gestern eine 9 auf der 6 geschrieben. Frage mich gerade, warum ich das hier erzähle.', 20],
  ['nina@example.com', 'Weil wir es sowieso auf deiner Karte sehen 🙂', 19],
  ['marco@example.com', 'Morgen 18 Uhr steht ein Flight, zwei Plätze sind noch frei.', 2],
]
for (const [email, text, vorStunden] of beiträge) {
  await sql`
    INSERT INTO posts (topic_id, author_id, body, created_at)
    VALUES (${thema[0].id}, ${id[email]}, ${text}, now() - make_interval(hours => ${vorStunden}))`
}

const thema2 = await sql`
  INSERT INTO topics (season_id, title, created_by, last_post_at)
  VALUES (${sid}, 'Welcher Kurs für Woche 9?', ${id['luca@example.com']}, now() - interval '1 day')
  RETURNING id`
await sql`
  INSERT INTO posts (topic_id, author_id, body, created_at)
  VALUES (${thema2[0].id}, ${id['luca@example.com']},
          'Ich habe die Woche 9 und schwanke zwischen St Andrews und etwas Kürzerem. Meinungen?',
          now() - interval '1 day')`

// ------------------------------------------------------------ Mitteilungen

const post = [
  ['confirm', 'Eine Karte wartet auf dich', 'Tobias Meier — Woche 7', '#/woche', null],
  ['topic', 'Neue Antwort im Clubhaus', 'Nina Steiner in «Woche 7 — Carnoustie Championship»', '#/clubhaus', null],
  ['slot', 'Zusage zu deinem Termin', 'Sandra Keller spielt mit', '#/termine', '4 hours'],
  ['badge', 'Abzeichen: Eagle', 'Woche 5, Loch 9', '#/profil', '6 days'],
]
for (const [kind, titel, text, link, gelesen] of post) {
  await sql`
    INSERT INTO notifications (user_id, kind, title, body, link, read_at, created_at)
    VALUES (${id['marco@example.com']}, ${kind}, ${titel}, ${text}, ${link},
            ${gelesen ? sql`now() - make_interval(hours => 1)` : null},
            ${sql`now() - make_interval(hours => ${kind === 'confirm' ? 2 : 5})`})`
}

const zahl = await sql`SELECT count(*)::int c FROM rounds WHERE season_id = ${sid}`
console.log(`Schaufenster steht: ${leute.length} Spieler, ${zahl[0].c} Runden, Woche 7 läuft.`)
console.log('Anmelden als marco@example.com (oder sandra@example.com für Admin), Passwort testlauf-2026.')
console.log('Danach einmal POST /api/admin/recompute, damit die Handicaps gerechnet sind.')
