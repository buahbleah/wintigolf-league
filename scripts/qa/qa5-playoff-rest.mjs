/**
 * QA-Harness 5 — zwei Nachzügler aus dem Playoff-Durchgang.
 *
 *   node scripts/qa/qa5-playoff-rest.mjs
 *
 * Teil A läuft gegen die **fertige** Saison, die qa4 hinterlässt: darf der
 * Admin ein Playoff-Resultat noch korrigieren, wenn der Final entschieden ist?
 * Teil B legt frisch an und prüft, dass ein Unbeteiligter kein Stechen
 * eintragen kann.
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
  const t = await res.text()
  let data = null
  try {
    data = t ? JSON.parse(t) : null
  } catch {
    data = { raw: t.slice(0, 160) }
  }
  return { status: res.status, data }
}

const admin = s()
await call(admin, 'POST', '/api/auth/login', { email: 'qa8-1@example.com', password: 'testlauf-2026' })

/* ===== Teil A — Korrektur nach dem Final ============================== */
const vorher = (await call(admin, 'GET', '/api/playoffs')).data
const finalMatch = vorher.matches?.find((m) => m.roundName === 'final')

if (!finalMatch?.winnerId) {
  console.log('Teil A übersprungen: es liegt keine entschiedene Saison vor (erst qa4 laufen lassen).')
} else {
  const anderer = finalMatch.winnerId === finalMatch.home.id ? finalMatch.away.id : finalMatch.home.id
  const korrektur = await call(admin, 'PATCH', `/api/matches/${finalMatch.id}`, {
    winnerId: anderer,
    result: 'vom Admin korrigiert',
  })
  const nachher = (await call(admin, 'GET', '/api/playoffs')).data
  check(
    'TC-30',
    'Der Admin korrigiert ein Playoff-Resultat nach dem Final',
    'Status 200, und der Champion wechselt (SPEC 9)',
    `Status ${korrektur.status} · ${korrektur.data?.error ?? 'korrigiert'} · Saison: ${vorher.season.status}` +
      ` · Champion vorher: ${vorher.champion?.name ?? '—'}, nachher: ${nachher.champion?.name ?? '—'}`,
    korrektur.status === 200 && nachher.champion?.userId === anderer,
  )

  /* Für die Spieler ist mit dem Abschluss Schluss — auch für die beiden, die
     im Final standen. Gesucht wird darum einer von ihnen, der nicht Admin ist. */
  let finalist = null
  for (let seat = 2; seat <= 8; seat++) {
    const ses = s()
    await call(ses, 'POST', '/api/auth/login', {
      email: `qa8-${seat}@example.com`,
      password: 'testlauf-2026',
    })
    const me = (await call(ses, 'GET', '/api/auth/me')).data?.user
    if (me && me.role !== 'admin' && (me.id === finalMatch.home.id || me.id === finalMatch.away.id)) {
      finalist = { ses, me }
      break
    }
  }
  if (!finalist) {
    console.log('TC-32 übersprungen: im Final stand kein Spieler ohne Adminrechte.')
  } else {
    const versuchSpieler = await call(finalist.ses, 'PATCH', `/api/matches/${finalMatch.id}`, {
      suddenDeathWinnerId: finalMatch.home.id,
    })
    check(
      'TC-32',
      'In einer abgeschlossenen Saison ändert nur noch der Admin etwas',
      'Status 400 für einen der beiden Finalisten',
      `${finalist.me.name}: Status ${versuchSpieler.status} · ${versuchSpieler.data?.error ?? ''}`,
      versuchSpieler.status === 400,
    )
  }
}

/* ===== Teil B — Stechen durch einen Unbeteiligten ===================== */
console.log('\nFrische Saison für Teil B …')
const { execSync } = await import('node:child_process')
execSync('node scripts/qa/seed-playoffs8.mjs', { stdio: 'ignore' })

const neu = s()
await call(neu, 'POST', '/api/auth/login', { email: 'qa8-1@example.com', password: 'testlauf-2026' })
await call(neu, 'POST', '/api/playoffs', {})
const bracket = (await call(neu, 'GET', '/api/playoffs')).data
const match = bracket.matches.find((m) => m.roundName === 'quarter' && m.home && m.away)

/* Ein Mitglied, das in diesem Match nicht mitspielt — und nicht der Admin ist. */
let fremd = null
for (let seat = 2; seat <= 8; seat++) {
  const ses = s()
  const login = await call(ses, 'POST', '/api/auth/login', {
    email: `qa8-${seat}@example.com`,
    password: 'testlauf-2026',
  })
  const me = (await call(ses, 'GET', '/api/auth/me')).data?.user
  if (login.status === 200 && me && me.id !== match.home.id && me.id !== match.away.id && me.role !== 'admin') {
    fremd = { ses, me }
    break
  }
}

const versuch = await call(fremd.ses, 'PATCH', `/api/matches/${match.id}`, {
  suddenDeathWinnerId: match.home.id,
})
check(
  'TC-28',
  'Ein Stechen trägt nur ein, wer mitspielt',
  'Status 403',
  `${fremd.me.name} (nicht im Match): Status ${versuch.status} · ${versuch.data?.error ?? ''}`,
  versuch.status === 403,
)

console.log(`\n${results.filter((r) => r.pass).length} PASS / ${results.filter((r) => !r.pass).length} FAIL`)
