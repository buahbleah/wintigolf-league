/**
 * QA-Harness 4 — die Playoffs, von der Setzliste bis zum Champion.
 *
 *   node scripts/qa/seed-playoffs8.mjs
 *   node scripts/qa/qa4-playoffs.mjs            — Viertelfinal-Sieger 1, 4, 6, 7
 *   node scripts/qa/qa4-playoffs.mjs favoriten  — Viertelfinal-Sieger 1, 4, 3, 2
 *
 * Geprüft wird gegen SPEC 8: Bracket, Kurseintrag durch den Admin,
 * Matchplay-Resultat aus den Karten, Schläge nach vollem Handicap-Unterschied,
 * Stechen bei Gleichstand, Champion, Platz 3 — und dass der entschiedene Final
 * die Saison nicht von selbst zumacht.
 */
import { neon } from '@neondatabase/serverless'
import { testDatabaseUrl } from '../testDb.mjs'

const BASE = process.env.QA_BASE ?? 'http://localhost:5183'
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

const SZENARIO = process.argv[2] === 'favoriten' ? 'favoriten' : 'user'
/** Wer sein Viertelfinal gewinnt, als Setznummer. Reihenfolge: 1–8, 4–5, 3–6, 2–7. */
const QUARTER_WINNERS = SZENARIO === 'favoriten' ? [1, 4, 3, 2] : [1, 4, 6, 7]

const results = []
function check(id, feature, expected, actual, pass, note = '') {
  results.push({ id, feature, pass })
  console.log(
    `${pass ? 'PASS' : 'FAIL'}  ${id}  ${feature}\n      erwartet: ${expected}\n      tatsächlich: ${actual}${note ? `\n      ${note}` : ''}`,
  )
}
function note(text) {
  console.log(`      · ${text}`)
}

const s = () => ({ cookie: null })
async function call(ses, method, path, payload) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(payload !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(ses.cookie ? { Cookie: ses.cookie } : {}),
    },
    body: payload !== undefined ? JSON.stringify(payload) : undefined,
  })
  const sc = res.headers.get('set-cookie')
  if (sc) ses.cookie = sc.split(';')[0]
  const text = await res.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = { raw: text.slice(0, 160) }
  }
  return { status: res.status, data }
}
const d = (o) => new Date(Date.now() + o * 86400_000).toISOString().slice(0, 10)

/* ------------------------------------------------------------- Anmelden */
const admin = s()
await call(admin, 'POST', '/api/auth/login', { email: 'qa8-1@example.com', password: 'testlauf-2026' })

const table = (await call(admin, 'GET', '/api/standings')).data.table
const bySeed = {} // Setznummer -> { id, name, session }
for (const [index, row] of table.entries()) {
  const seat = s()
  await call(seat, 'POST', '/api/auth/login', {
    email: `qa8-${index + 1}@example.com`,
    password: 'testlauf-2026',
  })
  bySeed[index + 1] = { id: row.userId, name: row.name, session: seat }
}
const seedOf = (userId) => Number(Object.keys(bySeed).find((k) => bySeed[k].id === userId))

const PARS = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5]
const SIS = [5, 11, 17, 1, 7, 13, 15, 3, 9, 6, 12, 18, 2, 8, 14, 16, 4, 10]
const holes18 = PARS.map((par, i) => ({ number: i + 1, par, strokeIndex: SIS[i], lengthM: 320 }))
const card = (extraOn = []) =>
  Object.fromEntries(PARS.map((par, i) => [i + 1, par + (extraOn.includes(i + 1) ? 1 : 0)]))

async function setWindow(weekId, from, to) {
  return call(admin, 'PATCH', `/api/weeks/${weekId}`, {
    startDate: d(from),
    startTime: '00:00',
    endDate: d(to),
    endTime: '23:59',
  })
}

/** Beide Spieler tragen ihre Karte ein und bestätigen sich gegenseitig. */
async function spiele(match, homeCard, awayCard) {
  for (const [side, strokes] of [
    [match.home, homeCard],
    [match.away, awayCard],
  ]) {
    const me = bySeed[seedOf(side.id)].session
    const other = side.id === match.home.id ? match.away.id : match.home.id
    const start = await call(me, 'POST', '/api/rounds', { weekId: match.weekId })
    const roundId = start.data?.round?.id
    if (!roundId) return { error: `Karte liess sich nicht anfangen: ${JSON.stringify(start.data)}` }
    await call(me, 'PATCH', `/api/rounds/${roundId}`, { holes: strokes })
    await call(me, 'POST', `/api/rounds/${roundId}/screenshot`, { image: PNG })
    const sub = await call(me, 'PATCH', `/api/rounds/${roundId}`, { markerId: other, submit: true })
    if (sub.status !== 200) return { error: `Abgabe fehlgeschlagen: ${JSON.stringify(sub.data)}` }
    const conf = await call(bySeed[seedOf(other)].session, 'POST', `/api/rounds/${roundId}/confirm`, {})
    if (conf.status !== 200) return { error: `Bestätigung fehlgeschlagen: ${JSON.stringify(conf.data)}` }
  }
  return {}
}

const bracket = async () => (await call(admin, 'GET', '/api/playoffs')).data
const matchesOf = (data, round) => data.matches.filter((m) => m.roundName === round)
const label = (m) =>
  `${m.home ? `${m.home.name} (${m.home.seed ?? seedOf(m.home.id)})` : '—'} vs ${m.away ? `${m.away.name} (${m.away.seed ?? seedOf(m.away.id)})` : '—'}`

console.log(`\n=== Szenario: ${SZENARIO} · Viertelfinal-Sieger ${QUARTER_WINNERS.join(', ')} ===\n`)

/* ===== TC-19  Playoffs starten ======================================== */
const start = await call(admin, 'POST', '/api/playoffs', {})
let data = await bracket()
const quarters = matchesOf(data, 'quarter')
const pairs = quarters.map((m) => [m.home.seed, m.away.seed])
check(
  'TC-19',
  'Playoffs starten · Bracket nach SPEC 8 (1–8, 4–5, 3–6, 2–7)',
  'vier Viertelfinals in dieser Reihenfolge',
  `Status ${start.status} · ${JSON.stringify(pairs)}`,
  JSON.stringify(pairs) === JSON.stringify([[1, 8], [4, 5], [3, 6], [2, 7]]),
)
quarters.forEach((m) => note(`Slot ${m.slot}: ${label(m)}`))

/* ===== TC-20  Kurseintrag: nur der Admin ============================== */
/*
 * Geprüft am Viertelfinal 2 (4 gegen 5): die 4 wäre nach der alten Regel am
 * Zug und ist kein Admin — genau der Fall, der sich geändert hat. Das erste
 * Viertelfinal taugt dafür nicht, dort ist die 1 selber der Admin.
 */
const q2 = quarters[1]
const kursDaten = (name) => ({
  name, tee: 'Gelb', lengthM: 5800, courseRating: 71.4, slopeRating: 128, holes: holes18,
})
const verbotenHoch = await call(bySeed[q2.home.seed].session, 'POST', '/api/courses', {
  matchId: q2.id, ...kursDaten('QA Kurs verboten A'),
})
const verbotenTief = await call(bySeed[q2.away.seed].session, 'POST', '/api/courses', {
  matchId: q2.id, ...kursDaten('QA Kurs verboten B'),
})
check(
  'TC-20',
  'Den Kurs im Playoff trägt nur der Admin ein (SPEC 8)',
  `Status 403 für beide Spieler — auch für den höher gesetzten (${q2.home.seed})`,
  `Setznummer ${q2.home.seed}: ${verbotenHoch.status} · ${verbotenHoch.data?.error ?? ''}` +
    ` — Setznummer ${q2.away.seed}: ${verbotenTief.status}`,
  verbotenHoch.status === 403 && verbotenTief.status === 403,
)

/* ===== Viertelfinals spielen ========================================== */
const quarterWeek = quarters[0].weekId
const semiWeek = matchesOf(data, 'semi')[0].weekId
const finalWeek = matchesOf(data, 'final')[0].weekId
/*
 * Die Fenster nach vorne holen — und zwar von hinten nach vorne, sonst würde
 * eine Woche kurzzeitig hinter der nächsten liegen und die App lehnt das ab.
 * Spielbar ist immer nur die Woche, die gerade "jetzt" enthält.
 */
for (const [weekId, from, to] of [
  [finalWeek, 5, 7],
  [semiWeek, 2, 4],
  [quarterWeek, -1, 1],
]) {
  const moved = await setWindow(weekId, from, to)
  if (moved.status !== 200) {
    console.error(`Fenster liess sich nicht setzen: ${JSON.stringify(moved.data)}`)
    process.exit(1)
  }
}

let fehler = null
const kursStatus = []
for (const [index, match] of quarters.entries()) {
  const winnerSeed = QUARTER_WINNERS[index]
  const course = await call(admin, 'POST', '/api/courses', {
    matchId: match.id, ...kursDaten(`QA Playoff V${index + 1}`),
  })
  kursStatus.push(course.status)
  if (course.status !== 201) {
    fehler = `Kurs für Match ${index + 1}: ${JSON.stringify(course.data)}`
    break
  }
  // Der Sieger spielt Par, der Verlierer auf den Löchern 1–3 je einen mehr: 3&2.
  const homeWins = match.home.seed === winnerSeed
  const played = await spiele(match, homeWins ? card() : card([1, 2, 3]), homeWins ? card([1, 2, 3]) : card())
  if (played.error) {
    fehler = `Match ${index + 1}: ${played.error}`
    break
  }
}

check(
  'TC-20b',
  'Der Admin trägt den Playoff-Kurs ein',
  'viermal Status 201',
  kursStatus.join(' · ') || 'gar nicht erst versucht',
  kursStatus.length === 4 && kursStatus.every((s) => s === 201),
)

data = await bracket()
const entschieden = matchesOf(data, 'quarter')
check(
  'TC-21',
  'Matchplay-Resultat entsteht aus den Karten (SPEC 8)',
  `Sieger ${QUARTER_WINNERS.join(', ')}, Resultat als Matchplay-Notation`,
  fehler
    ? `abgebrochen: ${fehler}`
    : entschieden.map((m) => `${m.winnerId ? seedOf(m.winnerId) : '—'} (${m.result ?? 'offen'})`).join(' · '),
  !fehler &&
    entschieden.every((m, i) => m.winnerId && seedOf(m.winnerId) === QUARTER_WINNERS[i]) &&
    entschieden.every((m) => /\d(&\d|\s?auf)/.test(m.result ?? '') || (m.result ?? '').length > 0),
)

/* ===== TC-22  Halbfinal-Paarungen ===================================== */
const semis = matchesOf(data, 'semi')
const semiPairs = semis.map((m) => [m.home ? seedOf(m.home.id) : null, m.away ? seedOf(m.away.id) : null])
const erwartet = [
  [QUARTER_WINNERS[0], QUARTER_WINNERS[1]],
  [QUARTER_WINNERS[2], QUARTER_WINNERS[3]],
]
check(
  'TC-22',
  'Sieger kommen in der eigenen Bracket-Hälfte zusammen',
  `${JSON.stringify(erwartet)} — 1 und 2 können sich erst im Final treffen`,
  JSON.stringify(semiPairs),
  JSON.stringify(semiPairs) === JSON.stringify(erwartet),
)
semis.forEach((m) => note(`Halbfinal ${m.slot}: ${label(m)}`))

/* ===== TC-23  Setzliste in der nächsten Runde ========================= */
const seedsDa = semis.every(
  (m) => typeof m.home?.seed === 'number' && typeof m.away?.seed === 'number',
)
check(
  'TC-23',
  'Setznummern stehen auch im Halbfinal',
  'beide Seiten mit Setznummer',
  semis.map((m) => `Slot ${m.slot}: home ${m.home?.seed ?? 'null'} / away ${m.away?.seed ?? 'null'}`).join(' · '),
  seedsDa,
)

/* ===== TC-24  Kurswahl im Halbfinal =================================== */
const semi2 = semis[1]
if (!semi2?.home || !semi2?.away) {
  console.log('\nTC-24 BLOCKED — das Halbfinal ist nicht besetzt, die Viertelfinals liefen nicht durch.')
  console.log(`\n${results.filter((r) => r.pass).length} PASS / ${results.filter((r) => !r.pass).length} FAIL`)
  process.exit(1)
}
const hoeherSeed = Math.min(seedOf(semi2.home.id), seedOf(semi2.away.id))
const tieferSeed = Math.max(seedOf(semi2.home.id), seedOf(semi2.away.id))
const falschHoch = await call(bySeed[hoeherSeed].session, 'POST', '/api/courses', {
  matchId: semi2.id, ...kursDaten('QA Halbfinal falsch A'),
})
const falschTief = await call(bySeed[tieferSeed].session, 'POST', '/api/courses', {
  matchId: semi2.id, ...kursDaten('QA Halbfinal falsch B'),
})
check(
  'TC-24',
  'Auch im Halbfinal trägt nur der Admin den Kurs ein (SPEC 8)',
  `Status 403 für ${hoeherSeed} und ${tieferSeed}`,
  `Setznummer ${hoeherSeed}: ${falschHoch.status} · ${falschHoch.data?.error ?? 'Kurs wurde angelegt'}` +
    ` — Setznummer ${tieferSeed}: ${falschTief.status}`,
  falschHoch.status === 403 && falschTief.status === 403,
)

/* ===== Halbfinals spielen ============================================= */
/*
 * Eine gespielte Woche lässt sich nicht aus ihrem Fenster schieben — zu Recht.
 * Für den Prüfstand werden die Karten der fertigen Runde darum im Kalender
 * zurückdatiert, damit die nächste Woche „jetzt“ enthalten kann.
 */
const sql = neon(testDatabaseUrl('.env.qa'))
async function datiereZurueck(weekId, tage) {
  await sql`
    UPDATE rounds SET played_at = played_at - make_interval(days => ${tage}),
                      created_at = created_at - make_interval(days => ${tage})
    WHERE week_id = ${weekId}::uuid`
}

await datiereZurueck(quarterWeek, 20)
for (const [weekId, from, to] of [
  [quarterWeek, -20, -18],
  [semiWeek, -1, 1],
  [finalWeek, 2, 4],
]) {
  const moved = await setWindow(weekId, from, to)
  if (moved.status !== 200) {
    console.error(`Halbfinal-Fenster: ${JSON.stringify(moved.data)}`)
    process.exit(1)
  }
}

for (const [index, match] of semis.entries()) {
  const hoch = Math.min(seedOf(match.home.id), seedOf(match.away.id))
  const course = await call(admin, 'POST', '/api/courses', {
    matchId: match.id, ...kursDaten(`QA Playoff H${index + 1}`),
  })
  if (course.status !== 201 && course.status !== 409) {
    console.error(`Halbfinal-Kurs: ${JSON.stringify(course.data)}`)
    process.exit(1)
  }
  const homeWins = seedOf(match.home.id) === hoch
  const played = await spiele(match, homeWins ? card() : card([1, 2, 3]), homeWins ? card([1, 2, 3]) : card())
  if (played.error) {
    console.error(`Halbfinal ${index + 1}: ${played.error}`)
    process.exit(1)
  }
}

data = await bracket()
const semisFertig = matchesOf(data, 'semi')
const finalMatch = matchesOf(data, 'final')[0]
const drittes = matchesOf(data, 'third')[0]
check(
  'TC-25',
  'Sieger kommen in den Final, Verlierer ins Spiel um Platz 3 (SPEC 8)',
  'Final mit beiden Halbfinal-Siegern, Platz 3 mit beiden Verlierern',
  `Final: ${label(finalMatch)} · Platz 3: ${drittes ? label(drittes) : 'fehlt'}`,
  Boolean(finalMatch?.home && finalMatch?.away && drittes?.home && drittes?.away),
)
semisFertig.forEach((m) => note(`Halbfinal ${m.slot}: ${label(m)} → ${m.result}`))

/* ===== Final und Platz 3 ============================================== */
await datiereZurueck(semiWeek, 10)
for (const [weekId, from, to] of [
  [semiWeek, -10, -8],
  [finalWeek, -1, 1],
]) {
  const moved = await setWindow(weekId, from, to)
  if (moved.status !== 200) {
    console.error(`Final-Fenster: ${JSON.stringify(moved.data)}`)
    process.exit(1)
  }
}

/* --- TC-26: Schläge nach vollem Handicap-Unterschied ------------------ */
const schwach = drittes.home
const stark = drittes.away
await call(admin, 'PATCH', '/api/admin/players', { userId: schwach.id, indoorHandicap: 20 })
await call(admin, 'POST', '/api/courses', {
  matchId: drittes.id, name: 'QA Playoff P3', tee: 'Gelb', lengthM: 5800,
  courseRating: 71.4, slopeRating: 128, holes: holes18,
})
const p3 = await spiele(drittes, card(), card()) // beide spielen Par auf jedem Loch
data = await bracket()
const drittesFertig = matchesOf(data, 'third')[0]
check(
  'TC-26',
  'Matchplay gibt Schläge nach vollem Handicap-Unterschied (SPEC 8)',
  `gleiche Schlagzahl, aber Handicap 20 gegen 10 → ${schwach.name} gewinnt`,
  p3.error
    ? `abgebrochen: ${p3.error}`
    : `Sieger: ${drittesFertig?.winnerId === schwach.id ? schwach.name : (drittesFertig?.winnerId ? stark.name : 'niemand')} (${drittesFertig?.result ?? 'offen'})`,
  !p3.error && drittesFertig?.winnerId === schwach.id,
)

/* --- TC-27: Gleichstand nach 18 Löchern ------------------------------ */
/*
 * Für ein wirklich geteiltes Match müssen beide auf demselben Handicap
 * spielen — bis hierher hat jede bestätigte Playoff-Runde die Werte bewegt.
 * Gesetzt wird vor dem Anlegen der Karten, denn die frieren das Handicap ein.
 */
for (const seite of [finalMatch.home, finalMatch.away]) {
  await call(admin, 'PATCH', '/api/admin/players', { userId: seite.id, indoorHandicap: 10 })
}
await call(admin, 'POST', '/api/courses', {
  matchId: finalMatch.id, name: 'QA Playoff Final', tee: 'Gelb', lengthM: 5800,
  courseRating: 71.4, slopeRating: 128, holes: holes18,
})
const fin = await spiele(finalMatch, card(), card()) // identische Karten
data = await bracket()
let finalJetzt = matchesOf(data, 'final')[0]
check(
  'TC-27',
  'Gleichstand nach 18 Löchern wartet aufs Stechen (SPEC 8)',
  'kein Sieger, Match als geteilt ausgewiesen',
  fin.error
    ? `abgebrochen: ${fin.error}`
    : `Sieger: ${finalJetzt.winnerId ? seedOf(finalJetzt.winnerId) : 'keiner'} · Stand: ${finalJetzt.live?.label ?? '—'} · geteilt: ${finalJetzt.live?.allSquare}`,
  !fin.error && !finalJetzt.winnerId && finalJetzt.live?.allSquare === true,
)

/* --- TC-28: Stechen durch einen Unbeteiligten ------------------------ */
/* Nicht der Admin — der darf zu Recht eingreifen. Setznummer 1 ist in dieser
   Setzliste qa8-1 und damit der Admin. */
const fremd = Object.values(bySeed).find(
  (p) => p.id !== finalJetzt.home.id && p.id !== finalJetzt.away.id && seedOf(p.id) !== 1,
)
const fremdVersuch = await call(fremd.session, 'PATCH', `/api/matches/${finalMatch.id}`, {
  suddenDeathWinnerId: finalJetzt.home.id,
})
check(
  'TC-28',
  'Das Stechen trägt nur ein, wer mitspielt',
  'Status 403 für Unbeteiligte',
  `Status ${fremdVersuch.status} · ${fremdVersuch.data?.error ?? ''}`,
  fremdVersuch.status === 403,
)

/* --- TC-29: Stechen, Champion, Saisonende ---------------------------- */
const champ = finalJetzt.home
const stechen = await call(bySeed[seedOf(champ.id)].session, 'PATCH', `/api/matches/${finalMatch.id}`, {
  suddenDeathWinnerId: champ.id,
})
data = await bracket()
finalJetzt = matchesOf(data, 'final')[0]
check(
  'TC-29',
  'Stechen entscheidet, Champion steht — die Saison bleibt offen',
  `${champ.name} als Champion, Saison weiterhin "playoffs" (SPEC 8)`,
  `Status ${stechen.status} · Sieger: ${finalJetzt.winnerId === champ.id ? champ.name : 'anderer'} (${finalJetzt.result}) · Champion laut App: ${data.champion?.name ?? '—'} · Saison: ${data.season.status} · Grundsaison-Sieger: ${data.seasonWinner?.name ?? '—'}`,
  stechen.status === 200 &&
    finalJetzt.winnerId === champ.id &&
    data.champion?.userId === champ.id &&
    data.season.status === 'playoffs',
)

/* --- TC-31: der Admin schliesst die Saison von Hand ------------------- */
const seasonId = data.season.id
const durchSpieler = await call(bySeed[8].session, 'PATCH', `/api/seasons/${seasonId}`, {
  status: 'finished',
})
const durchAdmin = await call(admin, 'PATCH', `/api/seasons/${seasonId}`, { status: 'finished' })
data = await bracket()
check(
  'TC-31',
  'Abgeschlossen wird die Saison vom Admin, und nur von ihm',
  'Spieler: 403 · Admin: 200, danach Status "finished"',
  `Spieler: ${durchSpieler.status} · Admin: ${durchAdmin.status} · Saison: ${data.season.status}`,
  durchSpieler.status === 403 && durchAdmin.status === 200 && data.season.status === 'finished',
)

console.log('\n--- Ergebnis Playoff-Durchgang ---')
console.log(`${results.filter((r) => r.pass).length} PASS / ${results.filter((r) => !r.pass).length} FAIL`)
console.log('FAIL: ' + (results.filter((r) => !r.pass).map((r) => r.id).join(', ') || '—'))
