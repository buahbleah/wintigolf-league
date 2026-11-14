/**
 * QA-Harness 1 — Wintigolf League, Testserver auf :5181 (Testdatenbank).
 * Setup + Integritätstests rund um Runde, Zähler, Deadline, Handicap.
 */
const BASE = process.env.QA_BASE ?? 'http://localhost:5181'

const results = []
function check(id, feature, expected, actual, pass, note = '') {
  results.push({ id, feature, expected, actual, pass, note })
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${id}  ${feature}\n      erwartet: ${expected}\n      tatsächlich: ${actual}${note ? `\n      ${note}` : ''}`)
}

function session() {
  return { cookie: null }
}
async function call(s, method, path, payload) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(payload !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(s.cookie ? { Cookie: s.cookie } : {}),
    },
    body: payload !== undefined ? JSON.stringify(payload) : undefined,
  })
  const setCookie = res.headers.get('set-cookie')
  if (setCookie) s.cookie = setCookie.split(';')[0]
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = { raw: text.slice(0, 200) } }
  return { status: res.status, data }
}

const chef = session(), zwei = session(), drei = session()
await call(chef, 'POST', '/api/auth/login', { email: 'chef@example.com', password: 'testlauf-2026' })
await call(zwei, 'POST', '/api/auth/login', { email: 'zwei@example.com', password: 'testlauf-2026' })
await call(drei, 'POST', '/api/auth/login', { email: 'drei@example.com', password: 'testlauf-2026' })

const me = await call(zwei, 'GET', '/api/auth/me')
console.log('angemeldet:', me.data?.user?.name, '| Rolle:', me.data?.user?.role)

/* ---------------------------------------------------------------- Setup */
let season = (await call(chef, 'GET', '/api/seasons')).data
const seasonId = season.season.id
const weeks = season.weeks
const ids = {}
for (const p of season.players) ids[p.name] = p.id

// Woche 1 auf jetzt legen: Start gestern, Deadline in 6 Tagen.
const d = (offsetDays) => {
  const t = new Date(Date.now() + offsetDays * 86400_000)
  return t.toISOString().slice(0, 10)
}
await call(chef, 'PATCH', `/api/weeks/${weeks[0].id}`, { startDate: d(-1), startTime: '00:00', endDate: d(6), endTime: '23:59' })
await call(chef, 'PATCH', `/api/weeks/${weeks[1].id}`, { startDate: d(7), startTime: '00:00', endDate: d(13), endTime: '23:59' })

const holes18 = Array.from({ length: 18 }, (_, i) => ({
  number: i + 1,
  par: [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5][i],
  strokeIndex: i + 1,
  lengthM: 300,
}))
const course1 = await call(chef, 'POST', '/api/courses', {
  weekId: weeks[0].id, name: 'QA Testplatz A', tee: 'Gelb', lengthM: 5800,
  courseRating: 70.5, slopeRating: 125, ratingSource: 'gspro', holes: holes18,
})
console.log('Kurs Woche 1:', course1.status, JSON.stringify(course1.data).slice(0, 120))

const started = await call(chef, 'PATCH', `/api/seasons/${seasonId}`, { status: 'active' })
console.log('Saison aktiviert:', started.status)

/* ------------------------------------------------------------ Testfälle */

// TC-01 Runde anfangen, Playing Handicap prüfen
const start = await call(zwei, 'POST', '/api/rounds', { weekId: weeks[0].id })
const round = start.data?.round
const par = holes18.reduce((s, h) => s + h.par, 0)
const expectedPlaying = Math.round(9 * (125 / 113) + (70.5 - par)) // Indoor-HCP 9.0 (18 / 2)
check('TC-01', 'Runde anfangen · Playing Handicap',
  `Status 201, playingHandicap ${expectedPlaying} (Index 9.0, Slope 125, CR 70.5, Par ${par})`,
  `Status ${start.status}, playingHandicap ${round?.playingHandicap}, handicapIndex ${round?.handicapIndex}`,
  start.status === 201 && round?.playingHandicap === expectedPlaying)

const roundId = round?.id

// TC-02 Abgeben ohne Foto
const noPhoto = await call(zwei, 'PATCH', `/api/rounds/${roundId}`, { holes: { 1: 5 }, submit: true })
check('TC-02', 'Abgeben ohne Foto', 'Status 400, Hinweis auf fehlendes Foto',
  `Status ${noPhoto.status} · ${noPhoto.data?.error ?? ''}`, noPhoto.status === 400)

// TC-03 Sich selbst als Zähler
const selfMarker = await call(zwei, 'PATCH', `/api/rounds/${roundId}`, { markerId: ids['Zweiter Test'] })
check('TC-03', 'Sich selbst als Zähler wählen', 'Status 400',
  `Status ${selfMarker.status} · ${selfMarker.data?.error ?? ''}`, selfMarker.status === 400)

// TC-04 Zähler, der nicht mitspielt (fremde ID)
const alien = await call(zwei, 'PATCH', `/api/rounds/${roundId}`, { markerId: '00000000-0000-0000-0000-000000000000' })
check('TC-04', 'Zähler ausserhalb der Saison', 'Status 400',
  `Status ${alien.status} · ${alien.data?.error ?? ''}`, alien.status === 400)

// TC-05 Schlagzahlen ausserhalb des Erlaubten
const badStrokes = await call(zwei, 'PATCH', `/api/rounds/${roundId}`, { holes: { 1: 0 } })
const bigStrokes = await call(zwei, 'PATCH', `/api/rounds/${roundId}`, { holes: { 2: 21 } })
const badHole = await call(zwei, 'PATCH', `/api/rounds/${roundId}`, { holes: { 19: 4 } })
check('TC-05', 'Unmögliche Eingaben (0 Schläge, 21 Schläge, Loch 19)',
  'je Status 400', `0→${badStrokes.status}, 21→${bigStrokes.status}, Loch19→${badHole.status}`,
  badStrokes.status === 400 && bigStrokes.status === 400 && badHole.status === 400)

// TC-06 Zweimal anfangen gibt dieselbe Karte
const again = await call(zwei, 'POST', '/api/rounds', { weekId: weeks[0].id })
check('TC-06', 'Ein Versuch pro Woche', 'dieselbe Karten-ID zurück',
  `${again.data?.round?.id === roundId ? 'dieselbe ID' : 'andere ID'} (Status ${again.status})`,
  again.data?.round?.id === roundId)

// TC-07 Stableford-Deckel bei 6 Punkten (SPEC 5: "darüber 6")
// Par-5-Loch 4 mit vielen Schlägen Vorgabe: Albatros brutto 2.
const hcpPlayer = drei // Indoor 15.0
const r3 = await call(hcpPlayer, 'POST', '/api/rounds', { weekId: weeks[0].id })
const r3id = r3.data?.round?.id
await call(hcpPlayer, 'PATCH', `/api/rounds/${r3id}`, { holes: { 4: 2 } })
const r3after = await call(hcpPlayer, 'GET', `/api/rounds/${r3id}`)
const hole4 = r3after.data?.round?.holes?.find((h) => h.number === 4)
check('TC-07', 'Stableford-Obergrenze laut SPEC 5 (max. 6 Punkte)',
  'höchstens 6 Punkte auf einem Loch',
  `Loch 4 (Par 5, ${hole4?.received} Schläge Vorgabe, brutto 2) → ${hole4?.points} Punkte`,
  (hole4?.points ?? 0) <= 6,
  `netto ${hole4?.net}`)

console.log('\n--- Zusammenfassung Teil 1 ---')
console.log(`${results.filter((r) => r.pass).length} PASS / ${results.filter((r) => !r.pass).length} FAIL`)
console.log(JSON.stringify({ seasonId, weekIds: weeks.map((w) => w.id).slice(0, 3), roundId, r3id, ids }, null, 1))
