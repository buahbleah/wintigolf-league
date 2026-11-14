/**
 * QA-Harness 8 — die Bereiche, die bisher niemand angefasst hat:
 * Terminplaner, Clubhaus, Konten und ein paar Robustheitsfragen.
 *
 *   node scripts/qa/seed-playoffs8.mjs
 *   node scripts/qa/qa8-nebenwege.mjs
 *
 * Geprüft gegen SPEC 3 (Termine), SPEC 4 (Clubhaus) und SPEC 9 (Konten).
 */
const BASE = process.env.QA_BASE ?? 'http://localhost:5183'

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
/** Ein Zeitpunkt in n Stunden, auf die volle Stunde. */
const inStunden = (n) => {
  const t = new Date(Date.now() + n * 3600_000)
  t.setMinutes(0, 0, 0)
  return t.toISOString()
}

const sitzungen = {}
for (let i = 1; i <= 8; i++) {
  const ses = s()
  const res = await call(ses, 'POST', '/api/auth/login', {
    email: `qa8-${i}@example.com`,
    password: 'testlauf-2026',
  })
  if (res.status === 200) sitzungen[i] = ses
}
const admin = sitzungen[1]

console.log('\n=== Termine, Clubhaus, Konten, Robustheit ===\n')

/* ===================================================== Terminplaner === */

/* ===== TC-47  Termin ausschreiben ==================================== */
const neu = await call(admin, 'POST', '/api/slots', {
  startsAt: inStunden(48),
  note: 'QA-Termin',
})
check(
  'TC-47',
  'Einen Termin ausschreiben',
  'Status 201, und wer ausschreibt, ist selber dabei',
  `Status ${neu.status} · ${JSON.stringify(neu.data).slice(0, 120)}`,
  neu.status === 201 || neu.status === 200,
)
const liste = (await call(admin, 'GET', '/api/slots')).data.slots ?? []
const slot = liste.find((x) => x.note === 'QA-Termin')

/* ===== TC-48  Vergangenheit ========================================== */
const vergangen = await call(admin, 'POST', '/api/slots', { startsAt: inStunden(-48) })
check(
  'TC-48',
  'Ein Termin in der Vergangenheit',
  'Status 400',
  `Status ${vergangen.status} · ${vergangen.data?.error ?? 'angelegt'}`,
  vergangen.status === 400,
)

/* ===== TC-49  Zwei Termine zur selben Stunde ========================= */
const doppelt = await call(sitzungen[2], 'POST', '/api/slots', { startsAt: inStunden(48) })
check(
  'TC-49',
  'Zwei Termine überlappen sich am selben Simulator (SPEC 3)',
  'Status 409 — es gibt nur einen Simulator',
  `Status ${doppelt.status} · ${doppelt.data?.error ?? 'beide angelegt'}`,
  doppelt.status === 409 || doppelt.status === 400,
)

/* ===== TC-50  Plätze pro Termin ====================================== */
let zusagen = []
if (slot) {
  for (let i = 2; i <= 8; i++) {
    const res = await call(sitzungen[i], 'POST', `/api/slots/${slot.id}`, { join: true })
    zusagen.push(`${i}:${res.status}`)
  }
}
const vollMeldung = zusagen.filter((z) => z.endsWith(':409')).length
check(
  'TC-50',
  'Mehr Zusagen als Plätze (Standard: 4)',
  'die ersten drei kommen rein, danach 409',
  slot ? zusagen.join(' · ') : 'kein Termin zum Zusagen da',
  vollMeldung > 0,
)

/* ===== TC-51  Zweimal zusagen ======================================== */
/* Auf einem eigenen, noch leeren Termin — sonst schlägt die Platzgrenze zu,
   bevor die Frage überhaupt gestellt ist. */
const zweiter = await call(sitzungen[2], 'POST', '/api/slots', {
  startsAt: inStunden(96),
  note: 'QA-Termin zwei',
})
const slot2 = ((await call(admin, 'GET', '/api/slots')).data.slots ?? []).find(
  (x) => x.note === 'QA-Termin zwei',
)
const nochmal = slot2
  ? await call(sitzungen[2], 'POST', `/api/slots/${slot2.id}`, { join: true })
  : null
const slot2Jetzt = ((await call(admin, 'GET', '/api/slots')).data.slots ?? []).find(
  (x) => x.id === slot2?.id,
)
const namen = (slot2Jetzt?.players ?? []).map((p) => p.id)
check(
  'TC-51',
  'Zweimal zusagen zählt nicht doppelt',
  'eine Zusage, nicht zwei',
  `Termin angelegt: ${zweiter.status} · zweite Zusage: Status ${nochmal?.status} · Liste: ${namen.length} Namen, davon verschieden: ${new Set(namen).size}`,
  namen.length === new Set(namen).size && namen.length === 1,
)

/* ===== TC-52  Absagen darf nur, wer ausgeschrieben hat =============== */
const fremdAbsage = slot ? await call(sitzungen[3], 'DELETE', `/api/slots/${slot.id}`) : null
check(
  'TC-52',
  'Einen fremden Termin absagen (SPEC 3)',
  'Status 403',
  `Status ${fremdAbsage?.status} · ${fremdAbsage?.data?.error ?? ''}`,
  fremdAbsage?.status === 403,
)

/* ======================================================== Clubhaus === */

/* ===== TC-53  Thema und Antwort ====================================== */
const thema = await call(sitzungen[2], 'POST', '/api/topics', {
  title: 'QA-Thema',
  body: 'Erster Beitrag.',
})
const themaId = thema.data?.id ?? thema.data?.topic?.id
const antwort = themaId
  ? await call(sitzungen[3], 'POST', `/api/topics/${themaId}`, { body: 'Zweiter Beitrag.' })
  : null
const gelesen = themaId ? await call(sitzungen[4], 'GET', `/api/topics/${themaId}`) : null
const beitraege = gelesen?.data?.posts?.length ?? 0
check(
  'TC-53',
  'Im Clubhaus ein Thema anfangen und darauf antworten (SPEC 4)',
  'Thema angelegt, Antwort steht drin — zwei Beiträge',
  `Thema: ${thema.status} · Antwort: ${antwort?.status} · Beiträge: ${beitraege}`,
  thema.status < 300 && antwort?.status < 300 && beitraege >= 2,
)

/* ===== TC-54  Leerer Beitrag ========================================= */
const leer = themaId ? await call(sitzungen[3], 'POST', `/api/topics/${themaId}`, { body: '   ' }) : null
check(
  'TC-54',
  'Ein Beitrag aus lauter Leerzeichen',
  'Status 400',
  `Status ${leer?.status} · ${leer?.data?.error ?? 'angelegt'}`,
  leer?.status === 400,
)

/* ===== TC-55  Ohne Konto ins Clubhaus ================================ */
const anonym = s()
const ohne = await call(anonym, 'GET', '/api/topics')
check(
  'TC-55',
  'Clubhaus ohne Anmeldung',
  'Status 401',
  `Status ${ohne.status}`,
  ohne.status === 401,
)

/* ========================================================== Konten === */

/* ===== TC-56  Registrierung mit falschem Liga-Code =================== */
const falscherCode = await call(s(), 'POST', '/api/auth/register', {
  name: 'Eindringling',
  email: 'eindringling@example.com',
  password: 'testlauf-2026',
  joinCode: 'XXXXXX',
})
check(
  'TC-56',
  'Registrierung mit einem Liga-Code, den es nicht gibt (SPEC 9)',
  'Status 400 oder 404, kein Konto',
  `Status ${falscherCode.status} · ${falscherCode.data?.error ?? 'angelegt!'}`,
  falscherCode.status === 400 || falscherCode.status === 404,
)

/* ===== TC-57  Zweites Konto auf dieselbe Adresse ===================== */
const doppeltesKonto = await call(s(), 'POST', '/api/auth/register', {
  name: 'Alpha nochmal',
  email: 'qa8-1@example.com',
  password: 'testlauf-2026',
  joinCode: 'PLAY08',
})
check(
  'TC-57',
  'Zwei Konten auf dieselbe E-Mail',
  'Status 409',
  `Status ${doppeltesKonto.status} · ${doppeltesKonto.data?.error ?? 'angelegt!'}`,
  doppeltesKonto.status === 409,
)

/* ===== TC-58  Passwort vergessen verrät keine Adressen =============== */
const bekannt = await call(s(), 'POST', '/api/auth/request-reset', { email: 'qa8-2@example.com' })
const unbekannt = await call(s(), 'POST', '/api/auth/request-reset', {
  email: 'gibtsnicht@example.com',
})
check(
  'TC-58',
  'Passwort vergessen: bekannte und unbekannte Adresse (SPEC 9)',
  'dieselbe Antwort für beide',
  `bekannt: ${bekannt.status} ${JSON.stringify(bekannt.data)} · unbekannt: ${unbekannt.status} ${JSON.stringify(unbekannt.data)}`,
  bekannt.status === unbekannt.status &&
    JSON.stringify(bekannt.data) === JSON.stringify(unbekannt.data),
)

/* ===== TC-59  Erfundenes Reset-Token ================================= */
const falschesToken = await call(s(), 'POST', '/api/auth/reset', {
  token: 'a'.repeat(64),
  password: 'neues-passwort-2026',
})
check(
  'TC-59',
  'Passwort setzen mit einem erfundenen Token',
  'Status 400 oder 404',
  `Status ${falschesToken.status} · ${falschesToken.data?.error ?? 'Passwort gesetzt!'}`,
  falschesToken.status === 400 || falschesToken.status === 404,
)

/* ===================================================== Robustheit === */

/* ===== TC-60  Unsinnige IDs quer durch die App ======================= */
const kaputt = {}
for (const [name, pfad] of [
  ['Spieler', '/api/players/nicht-eine-id'],
  ['Termin', '/api/slots/nicht-eine-id'],
  ['Thema', '/api/topics/nicht-eine-id'],
  ['Match', '/api/matches/nicht-eine-id'],
  ['Saison', '/api/seasons/nicht-eine-id'],
]) {
  const res = await call(
    admin,
    name === 'Match' || name === 'Saison' ? 'PATCH' : 'GET',
    pfad,
    name === 'Match' ? { walkover: true } : name === 'Saison' ? { status: 'active' } : undefined,
  )
  kaputt[name] = res.status
}
const fuenfhunderter = Object.entries(kaputt).filter(([, st]) => st >= 500)
check(
  'TC-60',
  'Unsinnige IDs quer durch die App geben einen sauberen Fehler',
  'überall 400 oder 404, nirgends 500',
  Object.entries(kaputt).map(([k, v]) => `${k}: ${v}`).join(' · '),
  fuenfhunderter.length === 0,
)

/* ===== TC-61  Riesiger Text ========================================== */
const riesig = themaId
  ? await call(sitzungen[3], 'POST', `/api/topics/${themaId}`, { body: 'x'.repeat(50_000) })
  : null
check(
  'TC-61',
  'Ein Beitrag mit 50 000 Zeichen',
  'Status 400 — abgewiesen, nicht gespeichert und nicht 500',
  `Status ${riesig?.status} · ${riesig?.data?.error ?? 'gespeichert!'}`,
  riesig?.status === 400 || riesig?.status === 413,
)

/* ===== TC-62  Zweimal gleichzeitig dieselbe Karte anfangen =========== */
const woche = (await call(admin, 'GET', '/api/seasons')).data.season
const offeneWoche = (woche?.id ? (await call(admin, 'GET', '/api/seasons')).data.weeks : []).find(
  (w) => new Date(w.startsAt) <= new Date() && new Date(w.endsAt) >= new Date(),
)
if (!offeneWoche) {
  console.log('TC-62 übersprungen: gerade läuft keine Woche.')
} else {
  const [a, b] = await Promise.all([
    call(sitzungen[7], 'POST', '/api/rounds', { weekId: offeneWoche.id }),
    call(sitzungen[7], 'POST', '/api/rounds', { weekId: offeneWoche.id }),
  ])
  check(
    'TC-62',
    'Zweimal im selben Moment dieselbe Karte anfangen (SPEC 1: ein Versuch pro Woche)',
    'beide Male dieselbe Karte, keine zwei Runden',
    `A: ${a.status} ${a.data?.round?.id?.slice(0, 8)} · B: ${b.status} ${b.data?.round?.id?.slice(0, 8)}`,
    a.data?.round?.id && a.data?.round?.id === b.data?.round?.id,
  )
}

console.log('\n--- Ergebnis Nebenwege ---')
console.log(`${results.filter((r) => r.pass).length} PASS / ${results.filter((r) => !r.pass).length} FAIL`)
console.log('FAIL: ' + (results.filter((r) => !r.pass).map((r) => r.id).join(', ') || '—'))
