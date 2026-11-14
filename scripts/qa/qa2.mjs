/**
 * QA-Harness 2 — Deadline, Bestätigung, Eichphase, Grenzwerte.
 */
const BASE = process.env.QA_BASE ?? 'http://localhost:5181'
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

const results = []
function check(id, feature, expected, actual, pass, note = '') {
  results.push({ id, feature, pass })
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${id}  ${feature}\n      erwartet: ${expected}\n      tatsächlich: ${actual}${note ? `\n      ${note}` : ''}`)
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
  try { data = text ? JSON.parse(text) : null } catch { data = { raw: text.slice(0, 120) } }
  return { status: res.status, data }
}
const d = (o) => new Date(Date.now() + o * 86400_000).toISOString().slice(0, 10)

const chef = s(), zwei = s(), drei = s()
await call(chef, 'POST', '/api/auth/login', { email: 'chef@example.com', password: 'testlauf-2026' })
await call(zwei, 'POST', '/api/auth/login', { email: 'zwei@example.com', password: 'testlauf-2026' })
await call(drei, 'POST', '/api/auth/login', { email: 'drei@example.com', password: 'testlauf-2026' })

const season = (await call(chef, 'GET', '/api/seasons')).data
const seasonId = season.season.id
const weeks = season.weeks
const ids = {}
for (const p of season.players) ids[p.name] = p.id
const card = (v) => Object.fromEntries(Array.from({ length: 18 }, (_, i) => [i + 1, v]))

/* ===== TC-08  Abgabe nach der Deadline ================================= */
// Entwurf von "Dritte" existiert bereits (aus Harness 1) und ist in Woche 1.
const r3 = (await call(drei, 'POST', '/api/rounds', { weekId: weeks[0].id })).data.round
await call(drei, 'PATCH', `/api/rounds/${r3.id}`, { holes: card(5) })
await call(drei, 'POST', `/api/rounds/${r3.id}/screenshot`, { image: PNG })
await call(drei, 'PATCH', `/api/rounds/${r3.id}`, { markerId: ids['Zweiter Test'] })

// Admin zieht die Deadline in die Vergangenheit.
const moved = await call(chef, 'PATCH', `/api/weeks/${weeks[0].id}`, {
  startDate: d(-8), startTime: '00:00', endDate: d(-1), endTime: '23:59',
})
const late = await call(drei, 'PATCH', `/api/rounds/${r3.id}`, { holes: card(6), submit: true })
check('TC-08', 'Karte nach Ablauf des Fensters abgeben (SPEC 1: Upload muss im Fenster passieren)',
  'Status 400 — die Woche ist vorbei',
  `Fenster verschoben: ${moved.status} · Abgabe: Status ${late.status}${late.data?.error ? ' · ' + late.data.error : ''}` +
  (late.status === 200 ? ` · Karte steht jetzt auf "${late.data?.round?.status}"` : ''),
  late.status === 400)

// Fenster zurück auf "läuft gerade"
await call(chef, 'PATCH', `/api/weeks/${weeks[0].id}`, { startDate: d(-1), startTime: '00:00', endDate: d(0), endTime: '23:59' })

// TC-08b: im offenen Fenster muss dieselbe Abgabe durchgehen.
const inTime = await call(drei, 'PATCH', `/api/rounds/${r3.id}`, { holes: card(6), submit: true })
check('TC-08b', 'Abgabe im offenen Fenster', 'Status 200, Karte steht auf "submitted"',
  `Status ${inTime.status} · Karte: ${inTime.data?.round?.status ?? inTime.data?.error}`,
  inTime.status === 200 && inTime.data?.round?.status === 'submitted')

/* ===== TC-09  Bestätigen durch jemand Drittes ========================== */
const byChefAsThird = await call(zwei, 'POST', `/api/rounds/${r3.id}/confirm`, {})
check('TC-09', 'Bestätigen durch den gewählten Zähler', 'Status 200, Karte bestätigt',
  `Status ${byChefAsThird.status} · Status der Karte: ${byChefAsThird.data?.round?.status}`,
  byChefAsThird.status === 200 && byChefAsThird.data?.round?.status === 'confirmed')

/* ===== TC-10  Eigene Karte nach Bestätigung ändern ===================== */
const editAfter = await call(drei, 'PATCH', `/api/rounds/${r3.id}`, { holes: { 1: 3 } })
check('TC-10', 'Eigene Karte nach der Bestätigung ändern', 'Status 409',
  `Status ${editAfter.status} · ${editAfter.data?.error ?? ''}`, editAfter.status === 409)

/* ===== TC-11  Nochmals bestätigen ====================================== */
const twice = await call(zwei, 'POST', `/api/rounds/${r3.id}/confirm`, {})
check('TC-11', 'Dieselbe Karte zweimal bestätigen', 'Status 409',
  `Status ${twice.status} · ${twice.data?.error ?? ''}`, twice.status === 409)

/* ===== TC-12  Stableford über 6 Punkten ================================ */
await call(chef, 'PATCH', '/api/admin/players', { userId: ids['Chefin Test'], indoorHandicap: 24 })
const rc = (await call(chef, 'POST', '/api/rounds', { weekId: weeks[0].id })).data.round
await call(chef, 'PATCH', `/api/rounds/${rc.id}`, { holes: { 1: 1 } }) // Hole-in-One auf Par 4, SI 1
const rcAfter = (await call(chef, 'GET', `/api/rounds/${rc.id}`)).data.round
const h1 = rcAfter?.holes?.find((h) => h.number === 1)
check('TC-12', 'Stableford-Obergrenze (SPEC 5: Albatros 5 · darüber 6)',
  'höchstens 6 Punkte auf einem Loch',
  `Playing Handicap ${rcAfter?.playingHandicap}, Loch 1 (Par ${h1?.par}, ${h1?.received} Vorgabeschläge, brutto 1) → ${h1?.points} Punkte, netto ${h1?.net}`,
  (h1?.points ?? 0) <= 6)

/* ===== TC-13  Kursgrenzen ============================================== */
const holes18 = Array.from({ length: 18 }, (_, i) => ({ number: i + 1, par: 4, strokeIndex: i + 1, lengthM: 300 }))
const tooShort = await call(chef, 'POST', '/api/courses', {
  weekId: weeks[1].id, name: 'QA Zu kurz', tee: 'Gelb', lengthM: 5199, courseRating: 70, slopeRating: 120, holes: holes18,
})
const dupSI = await call(chef, 'POST', '/api/courses', {
  weekId: weeks[1].id, name: 'QA Doppelindex', tee: 'Gelb', lengthM: 5800, courseRating: 70, slopeRating: 120,
  holes: holes18.map((h, i) => (i === 1 ? { ...h, strokeIndex: 1 } : h)),
})
const dupName = await call(chef, 'POST', '/api/courses', {
  weekId: weeks[1].id, name: 'qa testplatz a', tee: 'Gelb', lengthM: 5800, courseRating: 70, slopeRating: 120, holes: holes18,
})
check('TC-13', 'Kursprüfungen: Länge, Stroke-Index, Doppelung',
  '5199 m → 400 · doppelter Stroke-Index → 400 · gleicher Name → 409',
  `${tooShort.status} / ${dupSI.status} / ${dupName.status}`,
  tooShort.status === 400 && dupSI.status === 400 && dupName.status === 409)

/* ===== TC-14  Überlappende Wochenfenster =============================== */
const overlap = await call(chef, 'PATCH', `/api/weeks/${weeks[1].id}`, {
  startDate: d(-1), startTime: '00:00', endDate: d(5), endTime: '23:59',
})
check('TC-14', 'Zwei Wochen dürfen sich nicht überlappen (SPEC 1)', 'Status 400 oder 409',
  `Status ${overlap.status} · ${overlap.data?.error ?? JSON.stringify(overlap.data)}`,
  overlap.status === 400 || overlap.status === 409)

/* ===== TC-15  Saison mit abgegebenen Karten löschen ==================== */
const del = await call(chef, 'DELETE', `/api/seasons/${seasonId}`)
check('TC-15', 'Saison mit abgegebener Karte löschen', 'Status 409',
  `Status ${del.status} · ${del.data?.error ?? ''}`, del.status === 409)

/* ===== TC-16  Anmeldung: unbekannt vs. falsches Passwort =============== */
const unknown = await call(s(), 'POST', '/api/auth/login', { email: 'gibtsnicht@example.com', password: 'irgendwas1' })
const wrongPw = await call(s(), 'POST', '/api/auth/login', { email: 'zwei@example.com', password: 'falschfalsch' })
check('TC-16', 'Konten lassen sich nicht aufzählen',
  'gleiche Antwort für unbekannte Adresse und falsches Passwort',
  `unbekannt: ${unknown.status} "${unknown.data?.error}" · falsches Passwort: ${wrongPw.status} "${wrongPw.data?.error}"`,
  unknown.status === wrongPw.status && unknown.data?.error === wrongPw.data?.error)

/* ===== TC-17  Registrierung ohne gültigen Liga-Code ==================== */
const badCode = await call(s(), 'POST', '/api/auth/register', {
  email: 'qa-eindringling@example.com', name: 'QA Fremd', password: 'testlauf-2026', code: 'FALSCH',
})
check('TC-17', 'Registrierung nur mit Liga-Code (SPEC 9)', 'Status 400/403, kein Konto',
  `Status ${badCode.status} · ${badCode.data?.error ?? JSON.stringify(badCode.data).slice(0, 100)}`,
  badCode.status === 400 || badCode.status === 403)

/* ===== TC-18  Ungültige IDs ============================================ */
const badWeek = await call(zwei, 'POST', '/api/rounds', { weekId: 'nicht-eine-uuid' })
const badRound = await call(zwei, 'GET', '/api/rounds/nicht-eine-uuid')
check('TC-18', 'Unsinnige IDs geben einen sauberen Fehler',
  'Status 400 oder 404, kein 500',
  `Woche: ${badWeek.status} "${badWeek.data?.error}" · Runde: ${badRound.status} "${badRound.data?.error}"`,
  badWeek.status !== 500 && badRound.status !== 500)

/* ===== TC-19b  Korrektur in der Eichphase zieht den Startwert mit ===== */
/*
 * Die andere Hälfte der Regel aus SPEC 6, Gegenstück zu TC-42 in qa7: in der
 * Eichphase wird auf dem Startwert gespielt, eine Korrektur muss ihn also
 * mitnehmen. Nach der Eichphase darf sie es nicht mehr.
 */
const spielerVorher = (await call(chef, 'GET', '/api/admin/players')).data.players.find(
  (p) => p.email === 'drei@example.com',
)
const eichKorrektur = await call(chef, 'PATCH', '/api/admin/players', {
  userId: spielerVorher.id,
  indoorHandicap: 21.5,
})
const spielerNachher = (await call(chef, 'GET', '/api/admin/players')).data.players.find(
  (p) => p.id === spielerVorher.id,
)
check(
  'TC-19b',
  'Korrektur in der Eichphase bewegt auch den Startwert (SPEC 6)',
  'Startwert und Indoor stehen beide auf 21.5 — gespielt wird in Woche 1 bis 3 auf dem Startwert',
  `Status ${eichKorrektur.status} · Start ${spielerVorher.startingHandicap} → ${spielerNachher.startingHandicap} · Indoor ${spielerVorher.indoorHandicap} → ${spielerNachher.indoorHandicap}`,
  eichKorrektur.status === 200 &&
    spielerNachher.startingHandicap === 21.5 &&
    spielerNachher.indoorHandicap === 21.5,
)

console.log('\n--- Zusammenfassung Teil 2 ---')
console.log(`${results.filter((r) => r.pass).length} PASS / ${results.filter((r) => !r.pass).length} FAIL`)
console.log('FAIL:', results.filter((r) => !r.pass).map((r) => r.id).join(', ') || '—')
