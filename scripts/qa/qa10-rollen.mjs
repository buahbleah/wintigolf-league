/**
 * QA-Harness 10 — Superadmin und Startwert.
 *
 *   node scripts/qa/seed-playoffs8.mjs
 *   node scripts/qa/qa10-rollen.mjs
 *
 * Zwei Regeln aus SPEC 6 und SPEC 9:
 *
 * - Admins ernennt **nur der Superadmin**. Sonst darf er genau dasselbe wie
 *   jeder Admin, und die Rechte nehmen kann ihm niemand.
 * - Den **Startwert** setzt der Admin, solange für diese Person noch keine
 *   Karte angefangen ist. Danach steht er fest.
 */
const BASE = process.env.QA_BASE ?? 'http://localhost:5183'
const SUPER = 'phil.hug@gmail.com'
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

/* Der gewöhnliche Admin aus dem Seed. */
const admin = s()
await call(admin, 'POST', '/api/auth/login', { email: 'qa8-1@example.com', password: PW })
const spielerListe = async (ses = admin) =>
  (await call(ses, 'GET', '/api/admin/players')).data.players

console.log('\n=== Superadmin und Startwert ===\n')

/* ===== TC-67  Der Superadmin ist Admin, ohne dass ihn jemand macht ==== */
const chef = s()
let anmeldung = await call(chef, 'POST', '/api/auth/login', { email: SUPER, password: PW })
if (anmeldung.status !== 200) {
  /* Noch kein Konto: mit dem Liga-Code der Testsaison anlegen. */
  anmeldung = await call(chef, 'POST', '/api/auth/register', {
    name: 'Phil Hug',
    email: SUPER,
    password: PW,
    joinCode: 'PLAY08',
  })
}
const ich = (await call(chef, 'GET', '/api/auth/me')).data?.user
check(
  'TC-67',
  'Der Superadmin ist Admin, ohne dass ihn jemand ernennt (SPEC 9)',
  'Rolle admin, isSuperadmin true — frisch angelegt, von niemandem befördert',
  `Anmeldung/Registrierung: ${anmeldung.status} · Rolle: ${ich?.role} · isSuperadmin: ${ich?.isSuperadmin}`,
  ich?.role === 'admin' && ich?.isSuperadmin === true,
)

/* ===== TC-68  Ein gewöhnlicher Admin ernennt niemanden =============== */
const alle = await spielerListe()
const opfer = alle.find((p) => p.email === 'qa8-3@example.com')
const durchAdmin = await call(admin, 'PATCH', '/api/admin/players', {
  userId: opfer.id,
  role: 'admin',
})
check(
  'TC-68',
  'Ein gewöhnlicher Admin kann niemanden zum Admin machen (SPEC 9)',
  'Status 403',
  `Status ${durchAdmin.status} · ${durchAdmin.data?.error ?? 'durchgelassen!'}`,
  durchAdmin.status === 403,
)

/* ===== TC-69  Der Superadmin schon ================================== */
const durchChef = await call(chef, 'PATCH', '/api/admin/players', {
  userId: opfer.id,
  role: 'admin',
})
const nachher = (await spielerListe(chef)).find((p) => p.id === opfer.id)
check(
  'TC-69',
  'Der Superadmin ernennt Admins (SPEC 9)',
  'Status 200, und die Rolle steht auf admin',
  `Status ${durchChef.status} · ${opfer.name}: ${nachher?.role}`,
  durchChef.status === 200 && nachher?.role === 'admin',
)

/* ===== TC-70  Und nimmt sie auch wieder weg ========================= */
const zurueck = await call(chef, 'PATCH', '/api/admin/players', {
  userId: opfer.id,
  role: 'member',
})
const danach = (await spielerListe(chef)).find((p) => p.id === opfer.id)
check(
  'TC-70',
  'Der Superadmin nimmt die Rechte wieder weg',
  'Status 200, Rolle wieder member',
  `Status ${zurueck.status} · ${opfer.name}: ${danach?.role}`,
  zurueck.status === 200 && danach?.role === 'member',
)

/* ===== TC-71  Dem Superadmin nimmt niemand die Rechte =============== */
const selbst = await call(chef, 'PATCH', '/api/admin/players', {
  userId: ich.id,
  role: 'member',
})
const immerNoch = (await call(chef, 'GET', '/api/auth/me')).data?.user
check(
  'TC-71',
  'Dem Superadmin lassen sich die Rechte nicht nehmen (SPEC 9)',
  'Status 400, und er ist weiterhin Admin',
  `Status ${selbst.status} · ${selbst.data?.error ?? ''} · Rolle danach: ${immerNoch?.role}`,
  selbst.status === 400 && immerNoch?.role === 'admin',
)

/* ===== TC-72  Startwert, solange keine Karte angefangen ist ========= */
/* Der Superadmin ist eben erst dazugestossen und hat nichts gespielt. */
const vorher = (await spielerListe(chef)).find((p) => p.id === ich.id)
const gesetzt = await call(chef, 'PATCH', '/api/admin/players', {
  userId: ich.id,
  startingHandicap: 18.5,
})
const jetzt = (await spielerListe(chef)).find((p) => p.id === ich.id)
check(
  'TC-72',
  'Der Startwert lässt sich setzen, solange keine Karte angefangen ist (SPEC 6)',
  'Status 200 · Start und Indoor stehen auf 18.5',
  `Status ${gesetzt.status} · gesperrt vorher: ${vorher?.startingLocked} · Start ${vorher?.startingHandicap} → ${jetzt?.startingHandicap} · Indoor ${vorher?.indoorHandicap} → ${jetzt?.indoorHandicap}`,
  gesetzt.status === 200 && jetzt?.startingHandicap === 18.5 && jetzt?.indoorHandicap === 18.5,
)

/* ===== TC-73  Und nicht mehr, sobald gespielt wurde ================= */
const gespielt = (await spielerListe(chef)).find((p) => p.email === 'qa8-5@example.com')
const zuSpaet = await call(chef, 'PATCH', '/api/admin/players', {
  userId: gespielt.id,
  startingHandicap: 30,
})
const unveraendert = (await spielerListe(chef)).find((p) => p.id === gespielt.id)
check(
  'TC-73',
  'Sobald eine Karte angefangen ist, steht der Startwert fest (SPEC 6)',
  'Status 409, und der Wert bleibt, wie er war',
  `gesperrt: ${gespielt?.startingLocked} · Status ${zuSpaet.status} · ${zuSpaet.data?.error ?? ''} · Start: ${unveraendert?.startingHandicap}`,
  zuSpaet.status === 409 && unveraendert?.startingHandicap === gespielt?.startingHandicap,
)

/* ===== TC-74  Das Indoor-Handicap geht weiterhin ==================== */
const indoor = await call(chef, 'PATCH', '/api/admin/players', {
  userId: gespielt.id,
  indoorHandicap: 12.5,
})
const indoorJetzt = (await spielerListe(chef)).find((p) => p.id === gespielt.id)
check(
  'TC-74',
  'Das Indoor-Handicap bleibt auch danach änderbar (SPEC 6)',
  'Status 200 · Indoor 12.5, Startwert unverändert',
  `Status ${indoor.status} · Indoor: ${indoorJetzt?.indoorHandicap} · Start: ${indoorJetzt?.startingHandicap}`,
  indoor.status === 200 &&
    indoorJetzt?.indoorHandicap === 12.5 &&
    indoorJetzt?.startingHandicap === gespielt?.startingHandicap,
)

console.log('\n--- Ergebnis Rollen und Startwert ---')
console.log(`${results.filter((r) => r.pass).length} PASS / ${results.filter((r) => !r.pass).length} FAIL`)
console.log('FAIL: ' + (results.filter((r) => !r.pass).map((r) => r.id).join(', ') || '—'))
