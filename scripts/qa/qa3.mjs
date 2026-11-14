/**
 * QA-Harness 3 — Eichphase (SPEC 6) und Bewegungsgrenze.
 *
 * Aufbau: frisch geseedete Testdatenbank, Verfahren CONGU, Woche 1 liegt in der
 * Vergangenheit, Woche 2 läuft. Gespielt wird als Admin, weil nur der in einer
 * abgelaufenen Woche noch eine Karte anfangen darf.
 */
const BASE = process.env.QA_BASE ?? 'http://localhost:5181'
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const s = () => ({ cookie: null })
async function call(ses, method, path, payload) {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(payload !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(ses.cookie ? { Cookie: ses.cookie } : {}) },
    body: payload !== undefined ? JSON.stringify(payload) : undefined,
  })
  const sc = res.headers.get('set-cookie')
  if (sc) ses.cookie = sc.split(';')[0]
  const t = await res.text()
  let data = null
  try { data = t ? JSON.parse(t) : null } catch { data = { raw: t.slice(0, 120) } }
  return { status: res.status, data }
}
const d = (o) => new Date(Date.now() + o * 86400_000).toISOString().slice(0, 10)
const card = (v) => Object.fromEntries(Array.from({ length: 18 }, (_, i) => [i + 1, v]))

const chef = s(), zwei = s()
await call(chef, 'POST', '/api/auth/login', { email: 'chef@example.com', password: 'testlauf-2026' })
await call(zwei, 'POST', '/api/auth/login', { email: 'zwei@example.com', password: 'testlauf-2026' })

let season = (await call(chef, 'GET', '/api/seasons')).data
const seasonId = season.season.id
const weeks = season.weeks
const ids = Object.fromEntries(season.players.map((p) => [p.name, p.id]))
const startWerte = Object.fromEntries(season.players.map((p) => [p.name, { start: p.startingHandicap, indoor: p.indoorHandicap }]))
console.log('Startwerte:', JSON.stringify(startWerte))

// Verfahren auf CONGU, Woche 1 in die Vergangenheit, Woche 2 auf jetzt.
await call(chef, 'PATCH', `/api/seasons/${seasonId}`, { settings: { engine: 'congu' } })
console.log('W1:', (await call(chef, 'PATCH', `/api/weeks/${weeks[0].id}`, { startDate: d(-14), startTime: '00:00', endDate: d(-8), endTime: '23:59' })).status)
console.log('W2:', (await call(chef, 'PATCH', `/api/weeks/${weeks[1].id}`, { startDate: d(-7), startTime: '00:00', endDate: d(1), endTime: '23:59' })).status)

const holes18 = Array.from({ length: 18 }, (_, i) => ({ number: i + 1, par: 4, strokeIndex: i + 1, lengthM: 320 }))
console.log('Kurs W1:', (await call(chef, 'POST', '/api/courses', { weekId: weeks[0].id, name: 'QA Eich A', tee: 'Gelb', lengthM: 5800, courseRating: 71, slopeRating: 120, holes: holes18 })).status)
console.log('Kurs W2:', (await call(chef, 'POST', '/api/courses', { weekId: weeks[1].id, name: 'QA Eich B', tee: 'Gelb', lengthM: 5800, courseRating: 71, slopeRating: 120, holes: holes18 })).status)
console.log('Saison:', (await call(chef, 'PATCH', `/api/seasons/${seasonId}`, { status: 'active' })).status)

/* ---- Woche 1: schlechte Runde des Admins, bestätigt durch Zweiter ---- */
const r1 = (await call(chef, 'POST', '/api/rounds', { weekId: weeks[0].id })).data.round
console.log(`Runde W1 angefangen mit Index ${r1.handicapIndex}, Playing ${r1.playingHandicap}`)
await call(chef, 'PATCH', `/api/rounds/${r1.id}`, { holes: card(8) })   // 8 Schläge auf jedem Par 4
await call(chef, 'POST', `/api/rounds/${r1.id}/screenshot`, { image: PNG })
await call(chef, 'PATCH', `/api/rounds/${r1.id}`, { markerId: ids['Zweiter Test'], submit: true })
const confirmed = await call(zwei, 'POST', `/api/rounds/${r1.id}/confirm`, {})
console.log('bestätigt:', confirmed.status, '· Punkte:', confirmed.data?.round?.points)

season = (await call(chef, 'GET', '/api/seasons')).data
const chefNow = season.players.find((p) => p.id === ids['Chefin Test'])
console.log(`Handicap nach Woche 1: Start ${chefNow.startingHandicap} → Indoor ${chefNow.indoorHandicap}`)

/* ---- Woche 2 (immer noch Eichphase, SPEC 6: Wochen 1–3) -------------- */
const r2 = (await call(chef, 'POST', '/api/rounds', { weekId: weeks[1].id })).data.round
const startValue = Number(chefNow.startingHandicap)
const used = Number(r2.handicapIndex)

console.log('\n================ ERGEBNIS ================')
console.log(`SPEC 6: "Woche 1 bis 3 ist Eichphase: gespielt wird auf dem Startwert."`)
console.log(`Startwert: ${startValue}`)
console.log(`Woche 2 wird gespielt mit Index: ${used} (Playing Handicap ${r2.playingHandicap})`)
console.log(used === startValue ? 'PASS — Eichphase wird eingehalten' : 'FAIL — Woche 2 wird nicht auf dem Startwert gespielt')

const bewegung = Math.abs(Number(chefNow.indoorHandicap) - startValue)
console.log(`\nAnstieg in einer Runde: ${bewegung.toFixed(1)} (SPEC 6: "maximal ±2.0 Bewegung pro Runde")`)
console.log(bewegung <= 2.0 ? 'PASS — Anstieg innerhalb ±2.0' : 'FAIL — mehr als ±2.0 nach oben')

/* ---- Teil B: in der Eichphase darf es doppelt so schnell sinken --------
   Zweiter Test (Startwert 9.0) spielt in Woche 2 eine glänzende Runde. */
const rb = (await call(zwei, 'POST', '/api/rounds', { weekId: weeks[1].id })).data.round
await call(zwei, 'PATCH', `/api/rounds/${rb.id}`, { holes: card(2) }) // 2 Schläge auf jedem Par 4
await call(zwei, 'POST', `/api/rounds/${rb.id}/screenshot`, { image: PNG })
await call(zwei, 'PATCH', `/api/rounds/${rb.id}`, { markerId: ids['Chefin Test'], submit: true })
const okB = await call(chef, 'POST', `/api/rounds/${rb.id}/confirm`, {})

season = (await call(chef, 'GET', '/api/seasons')).data
const zweiNow = season.players.find((p) => p.id === ids['Zweiter Test'])
const fall = Number(zweiNow.startingHandicap) - Number(zweiNow.indoorHandicap)
console.log(`\nGlänzende Runde in Woche 2: ${okB.data?.round?.points} Punkte`)
console.log(`Senkung in einer Runde: ${fall.toFixed(1)} (Eichphase: bis 2 × 2.0 = 4.0 erlaubt)`)
console.log(
  fall > 2.0 && fall <= 4.0
    ? 'PASS — sinkt in der Eichphase schneller, aber höchstens 4.0'
    : `FAIL — erwartet zwischen 2.1 und 4.0, gemessen ${fall.toFixed(1)}`,
)
