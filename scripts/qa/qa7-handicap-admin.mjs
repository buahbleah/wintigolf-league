/**
 * QA-Harness 7 — was passiert, wenn der Admin ins Handicap eingreift?
 *
 *   node scripts/qa/seed-playoffs8.mjs
 *   node scripts/qa/qa7-handicap-admin.mjs
 *
 * SPEC 6: „Bearbeitbar ist es, bis die erste Runde der Saison startet. Danach
 * ändert es nur noch das System; der Admin kann eingreifen, sichtbar
 * markiert.“ Und: „Jede Runde speichert fest, mit welchem Handicap sie
 * gespielt wurde. Eine spätere Änderung rechnet nie eine alte Runde um.“
 *
 * Die Saison aus dem Seed steht in Woche 10 — also weit nach der Eichphase.
 * Eine Korrektur darf hier den **Startwert** nicht mehr anfassen, und sie darf
 * von der nächsten bestätigten Karte nicht stillschweigend weggeräumt werden.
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

const admin = s()
await call(admin, 'POST', '/api/auth/login', { email: 'qa8-1@example.com', password: 'testlauf-2026' })

const tabelle = (await call(admin, 'GET', '/api/standings')).data.table
const bySeed = {}
for (const [index, row] of tabelle.entries()) {
  const seat = s()
  await call(seat, 'POST', '/api/auth/login', {
    email: `qa8-${index + 1}@example.com`,
    password: 'testlauf-2026',
  })
  bySeed[index + 1] = { id: row.userId, name: row.name, session: seat }
}
const spieler = async (id) =>
  (await call(admin, 'GET', '/api/admin/players')).data.players.find((p) => p.id === id)

console.log('\n=== Eingriffe des Admins ins Handicap ===\n')

/* ===== TC-42  Korrektur nach der Eichphase =========================== */
const opfer = bySeed[5] // Echo Test, mittendrin in der Tabelle
const vorher = await spieler(opfer.id)
const gesetzt = await call(admin, 'PATCH', '/api/admin/players', {
  userId: opfer.id,
  indoorHandicap: 15.0,
})
const nachher = await spieler(opfer.id)
check(
  'TC-42',
  'Eine Korrektur in Woche 10 lässt den Startwert stehen (SPEC 6)',
  `Startwert bleibt ${vorher.startingHandicap}, Indoor wird 15`,
  `Status ${gesetzt.status} · Start ${vorher.startingHandicap} → ${nachher.startingHandicap} · Indoor ${vorher.indoorHandicap} → ${nachher.indoorHandicap}`,
  gesetzt.status === 200 &&
    nachher.startingHandicap === vorher.startingHandicap &&
    nachher.indoorHandicap === 15,
)

/* ===== TC-43  Die Korrektur ist im Verlauf markiert ================== */
/*
 * Gelesen wird hier ausnahmsweise direkt in der Datenbank statt über
 * /api/players/<id>: dieser Endpunkt liess sich im Arbeitsstand vom 13.11.
 * nicht übersetzen (siehe Bericht), und die Frage — steht der Eingriff im
 * Verlauf? — hängt nicht an ihm.
 */
const { neon } = await import('@neondatabase/serverless')
const { testDatabaseUrl } = await import('../testDb.mjs')
const db = neon(testDatabaseUrl('.env.qa'))
const manuell = await db`
  SELECT engine, reason, after_value AS after FROM handicap_events
  WHERE user_id = ${opfer.id}::uuid AND engine = 'manual'
  ORDER BY created_at`
check(
  'TC-43',
  'Der Eingriff steht sichtbar im Verlauf (SPEC 6: „sichtbar markiert“)',
  'mindestens ein Eintrag mit engine = manual',
  manuell.length
    ? `${manuell.length} Eintrag: „${manuell[manuell.length - 1].reason}“ → ${manuell[manuell.length - 1].after}`
    : `kein manueller Eintrag unter ${verlauf.history?.length ?? 0} Einträgen`,
  manuell.length > 0,
)

/* ===== TC-44  Überlebt die Korrektur die nächste bestätigte Karte? === */
/* Dafür braucht es eine offene Woche: die Playoffs liefern eine. */
await call(admin, 'POST', '/api/playoffs', {})
const bracketDaten = (await call(admin, 'GET', '/api/playoffs')).data
const match = bracketDaten.matches.find(
  (m) => m.home && m.away && (m.home.id === opfer.id || m.away.id === opfer.id),
)
if (!match) {
  console.log('TC-44 übersprungen: Echo Test steht in keinem Playoff-Match.')
} else {
  /* Die Fenster von hinten nach vorne holen, sonst läge eine Woche kurz
     hinter der nächsten und die App lehnt das zu Recht ab. */
  const wochen = [...new Set(bracketDaten.matches.map((m) => m.weekId))]
  const ziele = [[8, 10], [4, 6], [-1, 1]]
  for (const [i, weekId] of [...wochen].reverse().entries()) {
    const [von, bis] = ziele[Math.min(i, ziele.length - 1)]
    const fenster = await call(admin, 'PATCH', `/api/weeks/${weekId}`, {
      startDate: d(von), startTime: '00:00', endDate: d(bis), endTime: '23:59',
    })
    if (fenster.status !== 200) {
      console.log(`      (Fenster liess sich nicht setzen: ${fenster.status} ${fenster.data?.error})`)
    }
  }
  const PARS = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5]
  const SIS = [5, 11, 17, 1, 7, 13, 15, 3, 9, 6, 12, 18, 2, 8, 14, 16, 4, 10]
  await call(admin, 'POST', '/api/courses', {
    matchId: match.id, name: 'QA Handicap-Kurs', tee: 'Gelb', lengthM: 5800,
    courseRating: 71.4, slopeRating: 128,
    holes: PARS.map((par, i) => ({ number: i + 1, par, strokeIndex: SIS[i], lengthM: 320 })),
  })

  const seiten = [match.home, match.away]
  const sitzungOf = (id) => Object.values(bySeed).find((p) => p.id === id).session
  let indexDerKarte = null
  for (const seite of seiten) {
    const me = sitzungOf(seite.id)
    const other = seite.id === match.home.id ? match.away.id : match.home.id
    const start = await call(me, 'POST', '/api/rounds', { weekId: match.weekId })
    const rid = start.data?.round?.id
    if (!rid) {
      console.log(`      (Karte liess sich nicht anfangen: ${start.status} ${start.data?.error})`)
      break
    }
    if (seite.id === opfer.id) indexDerKarte = start.data?.round?.handicapIndex
    await call(me, 'PATCH', `/api/rounds/${rid}`, {
      holes: Object.fromEntries(PARS.map((par, i) => [i + 1, par])),
    })
    await call(me, 'POST', `/api/rounds/${rid}/screenshot`, { image: PNG })
    await call(me, 'PATCH', `/api/rounds/${rid}`, { markerId: other, submit: true })
    await call(sitzungOf(other), 'POST', `/api/rounds/${rid}/confirm`, {})
  }

  const danach = await spieler(opfer.id)
  check(
    'TC-44',
    'Die Korrektur des Admins überlebt die nächste bestätigte Karte (SPEC 6)',
    'das Handicap bewegt sich von 15 aus, höchstens ±2.0 — also zwischen 13 und 17',
    `gespielt wurde auf Index ${indexDerKarte} · Indoor danach: ${danach.indoorHandicap} (Startwert ${danach.startingHandicap})`,
    danach.indoorHandicap !== null &&
      danach.indoorHandicap >= 13 &&
      danach.indoorHandicap <= 17,
  )
}

/* ===== TC-45  Ausgeschiedene in der Tabelle ========================== */
const austritt = bySeed[6]
const raus = await call(admin, 'PATCH', '/api/admin/players', {
  userId: austritt.id,
  status: 'withdrawn',
})
const tabelleDanach = (await call(admin, 'GET', '/api/standings')).data.table
const zeile = tabelleDanach.find((r) => r.userId === austritt.id)
check(
  'TC-45',
  'Wer ausscheidet, verschwindet aus der Tabelle (SPEC 1)',
  'Status 200, und der Name steht nicht mehr in der Tabelle',
  `Status ${raus.status} · ${zeile ? `steht weiterhin auf Platz ${tabelleDanach.indexOf(zeile) + 1} von ${tabelleDanach.length}, markiert als "${zeile.status}"` : 'nicht mehr in der Tabelle'}`,
  raus.status === 200 && !zeile,
)

/* ===== TC-46  Ausgeschiedene im Playoff-Seeding ====================== */
/*
 * Der heiklere Teil derselben Regel: ein Ausgeschiedener darf nicht in ein
 * Bracket gesetzt werden. Geprüft mit Top 4 auf einer frischen Setzliste, in
 * der die Nummer 3 ausgeschieden ist — gesetzt gehören dann 1, 2, 4 und 5.
 */
const { execSync } = await import('node:child_process')
execSync('node scripts/qa/seed-playoffs8.mjs', { stdio: 'ignore' })
const admin2 = s()
await call(admin2, 'POST', '/api/auth/login', { email: 'qa8-1@example.com', password: 'testlauf-2026' })
const tabelle2 = (await call(admin2, 'GET', '/api/standings')).data.table
const namen = Object.fromEntries(tabelle2.map((r, i) => [r.userId, { seed: i + 1, name: r.name }]))
const dritter = tabelle2[2]
await call(admin2, 'PATCH', '/api/admin/players', { userId: dritter.userId, status: 'withdrawn' })

const sid2 = (await call(admin2, 'GET', '/api/seasons')).data.season.id
await call(admin2, 'PATCH', `/api/seasons/${sid2}`, { settings: { playoffSize: 4 } })
const start2 = await call(admin2, 'POST', '/api/playoffs', {})
const bracket2 = (await call(admin2, 'GET', '/api/playoffs')).data
const gesetzte = new Set()
for (const m of bracket2.matches) {
  if (m.home) gesetzte.add(m.home.id)
  if (m.away) gesetzte.add(m.away.id)
}
check(
  'TC-46',
  'Wer ausgeschieden ist, wird nicht ins Playoff gesetzt (SPEC 1)',
  `${namen[dritter.userId].name} steht nicht im Bracket`,
  `Status ${start2.status} · gesetzt: ${[...gesetzte].map((id) => `${namen[id]?.name} (${namen[id]?.seed})`).join(', ')}`,
  !gesetzte.has(dritter.userId),
)

console.log('\n--- Ergebnis Handicap-Eingriffe ---')
console.log(`${results.filter((r) => r.pass).length} PASS / ${results.filter((r) => !r.pass).length} FAIL`)
console.log('FAIL: ' + (results.filter((r) => !r.pass).map((r) => r.id).join(', ') || '—'))
