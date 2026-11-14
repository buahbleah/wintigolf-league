/**
 * QA-Harness 11 — mehrere Ligen nebeneinander.
 *
 *   node scripts/qa/seed-playoffs8.mjs
 *   node scripts/qa/qa11-mehrere-ligen.mjs
 *
 * Der Umbau vom 13./14. November lässt mehrere Ligen gleichzeitig laufen. Hier
 * steht die Frage auf dem Prüfstand, die dabei zählt: Womit startet jemand in
 * einer zweiten Liga — mit dem halbierten Outdoor-Handicap, oder mit dem Stand
 * aus der Liga davor?
 */
const BASE = process.env.QA_BASE ?? 'http://localhost:5183'
const PW = 'testlauf-2026'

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
/** Der nächste Montag — eine Saison darf nur an einem anfangen. */
function naechsterMontag(wochenSpaeter = 1) {
  const d = new Date()
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7) + wochenSpaeter * 7)
  return d.toISOString().slice(0, 10)
}

const admin = s()
await call(admin, 'POST', '/api/auth/login', { email: 'qa8-1@example.com', password: PW })
const spieler = s()
await call(spieler, 'POST', '/api/auth/login', { email: 'qa8-2@example.com', password: PW })
const ich = (await call(spieler, 'GET', '/api/auth/me')).data.user

console.log('\n=== Mehrere Ligen nebeneinander ===\n')
console.log(`Spieler: ${ich.name} · Outdoor-Handicap ${ich.outdoorHandicap}`)

/* Was in der ersten Liga steht — die ist durchgespielt. */
const ersteListe = (await call(admin, 'GET', '/api/admin/players')).data.players
const ersteSaison = (await call(admin, 'GET', '/api/seasons')).data.season
const standErsteLiga = ersteListe.find((p) => p.id === ich.id)
console.log(
  `Erste Liga «${ersteSaison.name}»: Start ${standErsteLiga.startingHandicap} · Indoor ${standErsteLiga.indoorHandicap}\n`,
)

/* ===== TC-75  Eine zweite Liga neben der laufenden anlegen =========== */
const zweite = await call(admin, 'POST', '/api/seasons', {
  name: 'QA Zweite Liga',
  startDate: naechsterMontag(1),
})
const codeZwei = zweite.data?.joinCode ?? zweite.data?.code
check(
  'TC-75',
  'Eine zweite Liga lässt sich anlegen, während die erste läuft',
  'Status 201 und ein eigener Liga-Code',
  `Status ${zweite.status} · Code: ${codeZwei ?? JSON.stringify(zweite.data).slice(0, 120)}`,
  zweite.status === 201 && Boolean(codeZwei),
)

/* ===== TC-76  Beitreten mit dem Konto, das es schon gibt ============= */
const beitritt = codeZwei
  ? await call(spieler, 'POST', '/api/seasons/join', { joinCode: codeZwei })
  : { status: 0, data: null }
const nochmal = codeZwei
  ? await call(spieler, 'POST', '/api/seasons/join', { joinCode: codeZwei })
  : { status: 0 }
const meineLigen = (await call(spieler, 'GET', '/api/auth/me')).data.seasons ?? []
check(
  'TC-76',
  'Mit demselben Konto einer zweiten Liga beitreten',
  'Status 201, der zweite Versuch 200 — und beide Ligen stehen im Konto',
  `Beitritt: ${beitritt.status} · nochmal: ${nochmal.status} · Ligen: ${meineLigen.map((x) => x.name).join(' | ')}`,
  beitritt.status === 201 && nochmal.status === 200 && meineLigen.length >= 2,
)

/* ===== TC-77  Startwert in der zweiten Liga: halbes Outdoor ========= */
const inZwei = (
  await call(admin, 'GET', `/api/admin/players?season=${zweite.data?.id}`)
).data.players.find((p) => p.id === ich.id)
const erwartet = Math.round(ich.outdoorHandicap * 0.5 * 10) / 10
check(
  'TC-77',
  'Der Startwert der zweiten Liga kommt aus dem Outdoor-Handicap (SPEC 6)',
  `${ich.outdoorHandicap} × 0.5 = ${erwartet} — unabhängig davon, wo er in der ersten Liga steht (${standErsteLiga.indoorHandicap})`,
  `Start ${inZwei?.startingHandicap} · Indoor ${inZwei?.indoorHandicap}`,
  inZwei?.startingHandicap === erwartet && inZwei?.indoorHandicap === erwartet,
)

/* ===== TC-78  Die erste Liga bleibt davon unberührt ================= */
const ersteDanach = (
  await call(admin, 'GET', `/api/admin/players?season=${ersteSaison.id}`)
).data.players.find((p) => p.id === ich.id)
check(
  'TC-78',
  'Die erste Liga merkt nichts davon',
  `Start ${standErsteLiga.startingHandicap} und Indoor ${standErsteLiga.indoorHandicap} stehen unverändert`,
  `Start ${ersteDanach?.startingHandicap} · Indoor ${ersteDanach?.indoorHandicap}`,
  ersteDanach?.startingHandicap === standErsteLiga.startingHandicap &&
    ersteDanach?.indoorHandicap === standErsteLiga.indoorHandicap,
)

/* ===== TC-79  Eine Liga, die das Handicap aus der ersten übernimmt == */
/*
 * Erst den Stand in der ersten Liga verschieben, sonst sind «halbes Outdoor»
 * und «Stand aus Liga eins» zufällig dieselbe Zahl und der Testfall beweist
 * nichts: 20 × 0.5 ist 10, und auf 10 steht er dort ohnehin.
 */
await call(admin, 'PATCH', `/api/admin/players?season=${ersteSaison.id}`, {
  userId: ich.id,
  indoorHandicap: 7.5,
})
const standVerschoben = (
  await call(admin, 'GET', `/api/admin/players?season=${ersteSaison.id}`)
).data.players.find((p) => p.id === ich.id)
console.log(`      (Stand in Liga eins jetzt: Indoor ${standVerschoben?.indoorHandicap})`)

const dritte = await call(admin, 'POST', '/api/seasons', {
  name: 'QA Dritte Liga',
  startDate: naechsterMontag(3),
  settings: { handicapFrom: ersteSaison.id },
})
const codeDrei = dritte.data?.joinCode ?? dritte.data?.code
if (codeDrei) await call(spieler, 'POST', '/api/seasons/join', { joinCode: codeDrei })
const inDrei = (
  await call(admin, 'GET', `/api/admin/players?season=${dritte.data?.id}`)
).data.players.find((p) => p.id === ich.id)
check(
  'TC-79',
  'Eine Liga kann das Handicap aus einer anderen übernehmen',
  `Startwert ${standVerschoben?.indoorHandicap} — der Stand aus der ersten Liga, nicht das halbierte Outdoor-Handicap (${erwartet})`,
  `Status ${dritte.status} · Start ${inDrei?.startingHandicap} · Indoor ${inDrei?.indoorHandicap}`,
  dritte.status === 201 && inDrei?.startingHandicap === standVerschoben?.indoorHandicap,
)

/* ===== TC-80  Die Tabellen bleiben getrennt ========================= */
const tabelleEins = (await call(spieler, 'GET', `/api/standings?season=${ersteSaison.id}`)).data
const tabelleZwei = (await call(spieler, 'GET', `/api/standings?season=${zweite.data?.id}`)).data
check(
  'TC-80',
  'Jede Liga hat ihre eigene Tabelle',
  'zwei verschiedene Tabellen, die zweite noch ohne gespielte Runden',
  `«${tabelleEins.season?.name}»: ${tabelleEins.table?.length} Spieler, ${tabelleEins.table?.[0]?.total} Punkte an der Spitze · ` +
    `«${tabelleZwei.season?.name}»: ${tabelleZwei.table?.length} Spieler, ${tabelleZwei.table?.[0]?.total ?? 0} Punkte`,
  tabelleEins.season?.id !== tabelleZwei.season?.id &&
    (tabelleEins.table?.[0]?.total ?? 0) > 0 &&
    (tabelleZwei.table?.[0]?.total ?? 0) === 0,
)

/* ===== TC-81  In eine fremde Liga lässt sich nicht hineinsehen ====== */
const fremder = s()
await call(fremder, 'POST', '/api/auth/login', { email: 'qa8-7@example.com', password: PW })
const fremdBlick = await call(fremder, 'GET', `/api/standings?season=${zweite.data?.id}`)
check(
  'TC-81',
  'Wer in einer Liga nicht mitspielt, sieht ihre Tabelle nicht',
  'Status 403',
  `Status ${fremdBlick.status} · ${fremdBlick.data?.error ?? JSON.stringify(fremdBlick.data).slice(0, 80)}`,
  fremdBlick.status === 403,
)

console.log('\n--- Ergebnis mehrere Ligen ---')
console.log(`${results.filter((r) => r.pass).length} PASS / ${results.filter((r) => !r.pass).length} FAIL`)
console.log('FAIL: ' + (results.filter((r) => !r.pass).map((r) => r.id).join(', ') || '—'))
