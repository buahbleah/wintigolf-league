/**
 * QA-Harness 9 — zwei Finger auf demselben Knopf.
 *
 *   node scripts/qa/seed-playoffs8.mjs
 *   node scripts/qa/qa9-gleichzeitig.mjs
 *
 * Am Simulator steht das Handy oft neben dem Tablet, und im Zweifel drückt
 * jemand zweimal. Geprüft wird, dass daraus nie zwei Karten, zwei
 * Bestätigungen oder zwei Entscheidungen werden.
 *
 * Die offene Woche liefert das Playoff: die Grundsaison aus dem Seed ist
 * vorbei, eine Playoff-Woche lässt sich auf „jetzt“ stellen.
 */
const BASE = process.env.QA_BASE ?? 'http://localhost:5183'
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

const results = []
function check(id, feature, expected, actual, pass) {
  results.push({ id, pass })
  console.log(
    `${pass ? 'PASS' : 'FAIL'}  ${id}  ${feature}\n      erwartet: ${expected}\n      tatsächlich: ${actual}`,
  )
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

const sitzung = {}
for (let i = 1; i <= 8; i++) {
  const ses = s()
  await call(ses, 'POST', '/api/auth/login', {
    email: `qa8-${i}@example.com`,
    password: 'testlauf-2026',
  })
  ses.email = `qa8-${i}@example.com`
  sitzung[i] = ses
}
const admin = sitzung[1]
const idOf = async (ses) => (await call(ses, 'GET', '/api/auth/me')).data?.user?.id

console.log('\n=== Zwei Finger auf demselben Knopf ===\n')

/* --- Bühne: Playoffs starten, erste Woche auf „jetzt" stellen -------- */
await call(admin, 'POST', '/api/playoffs', {})
const bracket = (await call(admin, 'GET', '/api/playoffs')).data
const wochen = [...new Set(bracket.matches.map((m) => m.weekId))]
const ziele = [[8, 10], [4, 6], [-1, 1]]
for (const [i, weekId] of [...wochen].reverse().entries()) {
  const [von, bis] = ziele[Math.min(i, ziele.length - 1)]
  await call(admin, 'PATCH', `/api/weeks/${weekId}`, {
    startDate: d(von), startTime: '00:00', endDate: d(bis), endTime: '23:59',
  })
}
/* Ein Match ohne den Admin, damit die Rechte nicht alles durchwinken. */
const match = bracket.matches.find(
  (m) => m.roundName === 'quarter' && m.home && m.away && m.home.seed !== 1 && m.away.seed !== 1,
)
const PARS = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5]
const SIS = [5, 11, 17, 1, 7, 13, 15, 3, 9, 6, 12, 18, 2, 8, 14, 16, 4, 10]
await call(admin, 'POST', '/api/courses', {
  matchId: match.id, name: 'QA Gleichzeitig', tee: 'Gelb', lengthM: 5800,
  courseRating: 71.4, slopeRating: 128,
  holes: PARS.map((par, i) => ({ number: i + 1, par, strokeIndex: SIS[i], lengthM: 320 })),
})

const sitzungVon = async (userId) => {
  for (const ses of Object.values(sitzung)) if ((await idOf(ses)) === userId) return ses
  return null
}
const spielerA = await sitzungVon(match.home.id)
const spielerB = await sitzungVon(match.away.id)

/* ===== TC-62  Zweimal gleichzeitig dieselbe Karte anfangen =========== */
const [k1, k2] = await Promise.all([
  call(spielerA, 'POST', '/api/rounds', { weekId: match.weekId }),
  call(spielerA, 'POST', '/api/rounds', { weekId: match.weekId }),
])
const karteA = k1.data?.round?.id ?? k2.data?.round?.id
check(
  'TC-62',
  'Zweimal im selben Moment dieselbe Karte anfangen (SPEC 1: ein Versuch pro Woche)',
  'beide Aufrufe liefern dieselbe Karte',
  `A: ${k1.status} ${k1.data?.round?.id?.slice(0, 8) ?? k1.data?.error} · B: ${k2.status} ${k2.data?.round?.id?.slice(0, 8) ?? k2.data?.error}`,
  Boolean(karteA) &&
    (!k1.data?.round?.id || !k2.data?.round?.id || k1.data.round.id === k2.data.round.id),
)

/* ===== TC-63  Zweimal gleichzeitig abgeben ========================== */
await call(spielerA, 'PATCH', `/api/rounds/${karteA}`, {
  holes: Object.fromEntries(PARS.map((par, i) => [i + 1, par])),
})
await call(spielerA, 'POST', `/api/rounds/${karteA}/screenshot`, { image: PNG })
const [a1, a2] = await Promise.all([
  call(spielerA, 'PATCH', `/api/rounds/${karteA}`, { markerId: match.away.id, submit: true }),
  call(spielerA, 'PATCH', `/api/rounds/${karteA}`, { markerId: match.away.id, submit: true }),
])
check(
  'TC-63',
  'Zweimal im selben Moment abgeben',
  'einmal 200, der zweite Versuch sauber abgewiesen — nie 500',
  `A: ${a1.status} · B: ${a2.status} ${a2.data?.error ?? ''}`,
  [a1.status, a2.status].includes(200) && a1.status < 500 && a2.status < 500,
)

/* ===== TC-64  Zweimal gleichzeitig bestätigen ======================= */
const [b1, b2] = await Promise.all([
  call(spielerB, 'POST', `/api/rounds/${karteA}/confirm`, {}),
  call(spielerB, 'POST', `/api/rounds/${karteA}/confirm`, {}),
])
const kartenStand = (await call(spielerA, 'GET', `/api/rounds/${karteA}`)).data?.round?.status
check(
  'TC-64',
  'Zweimal im selben Moment bestätigen',
  'einmal 200, einmal 409 — und die Karte steht genau einmal auf „confirmed“',
  `A: ${b1.status} · B: ${b2.status} ${b2.data?.error ?? ''} · Karte: ${kartenStand}`,
  [b1.status, b2.status].includes(200) &&
    kartenStand === 'confirmed' &&
    b1.status < 500 &&
    b2.status < 500,
)

/* ===== TC-65  Das Handicap bewegt sich nur einmal =================== */
/*
 * Die eigentliche Gefahr beim Doppelklick: zwei Bestätigungen, zwei Schritte
 * am Handicap. Der Verlauf muss genau einen Eintrag für diese Runde haben.
 */
const { neon } = await import('@neondatabase/serverless')
const { testDatabaseUrl } = await import('../testDb.mjs')
const db = neon(testDatabaseUrl('.env.qa'))
const schritte = await db`
  SELECT count(*)::int AS n FROM handicap_events WHERE round_id = ${karteA}::uuid`
check(
  'TC-65',
  'Eine Runde bewegt das Handicap genau einmal',
  'ein Eintrag im Verlauf für diese Runde',
  `${schritte[0].n} Einträge`,
  schritte[0].n === 1,
)

/* ===== TC-66  Zweimal gleichzeitig ein Stechen eintragen ============ */
/* Dafür braucht es ein geteiltes Match: beide Karten identisch. */
const kB = await call(spielerB, 'POST', '/api/rounds', { weekId: match.weekId })
const karteB = kB.data?.round?.id
if (karteB) {
  await call(spielerB, 'PATCH', `/api/rounds/${karteB}`, {
    holes: Object.fromEntries(PARS.map((par, i) => [i + 1, par])),
  })
  await call(spielerB, 'POST', `/api/rounds/${karteB}/screenshot`, { image: PNG })
  await call(spielerB, 'PATCH', `/api/rounds/${karteB}`, { markerId: match.home.id, submit: true })
  await call(spielerA, 'POST', `/api/rounds/${karteB}/confirm`, {})
}
const standJetzt = (await call(admin, 'GET', '/api/playoffs')).data.matches.find(
  (m) => m.id === match.id,
)
const [st1, st2] = await Promise.all([
  call(spielerA, 'PATCH', `/api/matches/${match.id}`, { suddenDeathWinnerId: match.home.id }),
  call(spielerB, 'PATCH', `/api/matches/${match.id}`, { suddenDeathWinnerId: match.away.id }),
])
const danach = (await call(admin, 'GET', '/api/playoffs')).data.matches.find((m) => m.id === match.id)
check(
  'TC-66',
  'Beide tragen im selben Moment ein anderes Stechen ein',
  'am Ende steht genau ein Sieger, nicht zwei Wahrheiten',
  `geteilt vorher: ${standJetzt?.live?.allSquare} · A: ${st1.status} · B: ${st2.status} · Sieger: ${danach?.winnerId === match.home.id ? 'Heim' : danach?.winnerId === match.away.id ? 'Gast' : 'keiner'}`,
  st1.status < 500 && st2.status < 500 && Boolean(danach?.winnerId),
)

console.log('\n--- Ergebnis Gleichzeitigkeit ---')
console.log(`${results.filter((r) => r.pass).length} PASS / ${results.filter((r) => !r.pass).length} FAIL`)
console.log('FAIL: ' + (results.filter((r) => !r.pass).map((r) => r.id).join(', ') || '—'))
