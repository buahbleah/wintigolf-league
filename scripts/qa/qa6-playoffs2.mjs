/**
 * QA-Harness 6 — die zwei Playoff-Wege, die der erste Durchgang offenliess:
 * das **kampflose Weiterkommen** und ein Bracket mit **Top 4**.
 *
 *   node scripts/qa/seed-playoffs8.mjs
 *   node scripts/qa/qa6-playoffs2.mjs
 *
 * Gegen SPEC 8: „Kommt ein Match nicht zustande, kommt der höher gesetzte
 * Spieler weiter; der Admin kann das überschreiben.“ Und: „Teilnehmerzahl im
 * Admin-Menü: Top 4 oder Top 8.“
 *
 * Kampflos braucht weder Kurs noch Karten — darum läuft dieser Durchgang in
 * gut einer Minute statt in zehn.
 */
const BASE = process.env.QA_BASE ?? 'http://localhost:5183'

const results = []
function check(id, feature, expected, actual, pass) {
  results.push({ id, pass })
  console.log(
    `${pass ? 'PASS' : 'FAIL'}  ${id}  ${feature}\n      erwartet: ${expected}\n      tatsächlich: ${actual}`,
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

/* ------------------------------------------------------------- Anmelden */
const admin = s()
await call(admin, 'POST', '/api/auth/login', { email: 'qa8-1@example.com', password: 'testlauf-2026' })

const table = (await call(admin, 'GET', '/api/standings')).data.table
const bySeed = {}
for (const [index, row] of table.entries()) {
  const seat = s()
  await call(seat, 'POST', '/api/auth/login', {
    email: `qa8-${index + 1}@example.com`,
    password: 'testlauf-2026',
  })
  bySeed[index + 1] = { id: row.userId, name: row.name, session: seat }
}
const seedOf = (userId) => Number(Object.keys(bySeed).find((k) => bySeed[k].id === userId))
const seasonId = (await call(admin, 'GET', '/api/seasons')).data.season.id

const bracket = async () => (await call(admin, 'GET', '/api/playoffs')).data
const matchesOf = (data, round) => data.matches.filter((m) => m.roundName === round)
const label = (m) =>
  `${m.home ? `${m.home.name} (${m.home.seed})` : '—'} vs ${m.away ? `${m.away.name} (${m.away.seed})` : '—'}`

console.log('\n=== Playoffs II: kampflos und Top 4 ===\n')

/* ===== TC-41  Zu wenig Spieler für die eingestellte Grösse ============ */
await call(admin, 'PATCH', `/api/seasons/${seasonId}`, { settings: { playoffSize: 12 } })
const zuWenig = await call(admin, 'POST', '/api/playoffs', {})
check(
  'TC-41',
  'Playoffs mit mehr Plätzen als Spielern',
  'Status 400, Hinweis auf die fehlenden Spieler — kein halbes Bracket',
  `Status ${zuWenig.status} · ${zuWenig.data?.error ?? 'Bracket wurde angelegt'}`,
  zuWenig.status === 400,
)

/* ===== TC-33  Top-4-Bracket =========================================== */
await call(admin, 'PATCH', `/api/seasons/${seasonId}`, { settings: { playoffSize: 4 } })
const start = await call(admin, 'POST', '/api/playoffs', {})
let data = await bracket()
const semis = matchesOf(data, 'semi')
const pairs = semis.map((m) => [m.home?.seed, m.away?.seed])
check(
  'TC-33',
  'Top 4: das Bracket fängt im Halbfinal an (SPEC 8)',
  'zwei Halbfinals 1–4 und 2–3, kein Viertelfinal, dazu Final und Spiel um Platz 3',
  `Status ${start.status} · Halbfinals ${JSON.stringify(pairs)} · Viertelfinals: ${matchesOf(data, 'quarter').length} · Final: ${matchesOf(data, 'final').length} · Platz 3: ${matchesOf(data, 'third').length}`,
  start.status === 201 &&
    JSON.stringify(pairs) === JSON.stringify([[1, 4], [2, 3]]) &&
    matchesOf(data, 'quarter').length === 0 &&
    matchesOf(data, 'final').length === 1 &&
    matchesOf(data, 'third').length === 1,
)
semis.forEach((m) => note(`Halbfinal ${m.slot}: ${label(m)}`))

/* ===== TC-34  Wer nicht qualifiziert ist, steht nicht im Bracket ====== */
const imBracket = new Set()
for (const m of data.matches) {
  if (m.home) imBracket.add(m.home.id)
  if (m.away) imBracket.add(m.away.id)
}
const zuvielDabei = [5, 6, 7, 8].filter((seed) => imBracket.has(bySeed[seed].id))
check(
  'TC-34',
  'Die Plätze 5 bis 8 bleiben draussen',
  'niemand davon im Bracket',
  zuvielDabei.length ? `dabei: Setznummern ${zuvielDabei.join(', ')}` : 'keiner von ihnen im Bracket',
  zuvielDabei.length === 0,
)

/* ===== TC-39  Kampflos auf einem leeren Match ========================= */
const finalLeer = matchesOf(data, 'final')[0]
const leer = await call(admin, 'PATCH', `/api/matches/${finalLeer.id}`, { walkover: true })
check(
  'TC-39',
  'Kampflos auf einem Match, das noch niemanden hat',
  'Status 400 — es gibt niemanden, der weiterkommen könnte',
  `Status ${leer.status} · ${leer.data?.error ?? 'durchgelassen'}`,
  leer.status === 400,
)

/* ===== TC-35  Kampflos setzt nur der Admin ============================ */
const semi2 = semis[1] // 2 gegen 3
const durchSpieler = await call(bySeed[2].session, 'PATCH', `/api/matches/${semi2.id}`, {
  walkover: true,
})
check(
  'TC-35',
  'Kampflos setzt nur der Admin (SPEC 8)',
  'Status 403 für einen Spieler, auch für den höher gesetzten',
  `Setznummer 2: Status ${durchSpieler.status} · ${durchSpieler.data?.error ?? 'durchgelassen'}`,
  durchSpieler.status === 403,
)

/* ===== TC-36  Ohne Angabe kommt der höher gesetzte weiter ============= */
const kampflos = await call(admin, 'PATCH', `/api/matches/${semi2.id}`, { walkover: true })
data = await bracket()
const semi2Fertig = matchesOf(data, 'semi')[1]
check(
  'TC-36',
  'Kampflos ohne Angabe: der höher gesetzte Spieler kommt weiter (SPEC 8)',
  'Setznummer 2 gewinnt, als „kampflos“ ausgewiesen',
  `Status ${kampflos.status} · Sieger: ${semi2Fertig.winnerId ? seedOf(semi2Fertig.winnerId) : 'keiner'} · Resultat: ${semi2Fertig.result} · entschieden durch: ${semi2Fertig.decidedBy}`,
  kampflos.status === 200 &&
    seedOf(semi2Fertig.winnerId) === 2 &&
    semi2Fertig.result === 'kampflos' &&
    semi2Fertig.decidedBy === 'walkover',
)

/* ===== TC-37  Der Admin kann das überschreiben ======================== */
const semi1 = semis[0] // 1 gegen 4
const ueberschrieben = await call(admin, 'PATCH', `/api/matches/${semi1.id}`, {
  walkover: true,
  winnerId: bySeed[4].id,
})
data = await bracket()
const semi1Fertig = matchesOf(data, 'semi')[0]
check(
  'TC-37',
  'Der Admin schickt kampflos auch den tiefer gesetzten weiter (SPEC 8)',
  'Setznummer 4 gewinnt, obwohl 1 höher gesetzt ist',
  `Status ${ueberschrieben.status} · Sieger: ${semi1Fertig.winnerId ? seedOf(semi1Fertig.winnerId) : 'keiner'} · ${semi1Fertig.result}`,
  ueberschrieben.status === 200 && seedOf(semi1Fertig.winnerId) === 4,
)

/* ===== TC-38  Setznummern überstehen auch ein kampfloses Match ======== */
const finalJetzt = matchesOf(data, 'final')[0]
const drittes = matchesOf(data, 'third')[0]
check(
  'TC-38',
  'Nach einem kampflosen Match stehen die Setznummern in der nächsten Runde',
  'Final 4 gegen 2, Spiel um Platz 3 mit den beiden Verlierern (1 und 3)',
  `Final: ${label(finalJetzt)} · Platz 3: ${label(drittes)}`,
  finalJetzt.home?.seed === 4 &&
    finalJetzt.away?.seed === 2 &&
    drittes.home?.seed === 1 &&
    drittes.away?.seed === 3,
)

/* ===== TC-40  Ein zweites Bracket über dem laufenden ================== */
const nochmal = await call(admin, 'POST', '/api/playoffs', {})
check(
  'TC-40',
  'Die Playoffs lassen sich nicht ein zweites Mal starten',
  'Status 409 — das laufende Bracket bleibt stehen',
  `Status ${nochmal.status} · ${nochmal.data?.error ?? 'neu gesetzt!'}`,
  nochmal.status === 409,
)

console.log('\n--- Ergebnis Playoffs II ---')
console.log(`${results.filter((r) => r.pass).length} PASS / ${results.filter((r) => !r.pass).length} FAIL`)
console.log('FAIL: ' + (results.filter((r) => !r.pass).map((r) => r.id).join(', ') || '—'))
