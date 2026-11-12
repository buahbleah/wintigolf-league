/**
 * Nimmt die App Screen für Screen auf, in Videoauflösung.
 *
 * Gedacht für Werbung und Einladung: Material, aus dem sich ein Motion-Video
 * schneiden lässt. Aufgenommen wird gegen die **Testdatenbank** mit der
 * Schaufenster-Saison — nie gegen die Liga, in der echte Leute stehen.
 *
 *   node scripts/seed-schaufenster.mjs
 *   npm run dev:test                      (Port 5181, in einem zweiten Fenster)
 *   node scripts/make-screenshots.mjs
 *
 * Die Bilder landen in docs/screenshots/ als PNG, 1170 x 2532 — ein iPhone in
 * dreifacher Auflösung. Damit lässt sich im Schnittprogramm noch
 * hineinfahren, ohne dass es matschig wird.
 *
 * Gesteuert wird Chrome über das Debugging-Protokoll, ohne weitere Pakete:
 * anmelden per fetch, Cookie setzen, Route für Route abfahren, auslösen.
 */
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { neon } from '@neondatabase/serverless'
import dotenv from 'dotenv'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ziel = resolve(root, 'docs/screenshots')
const BASIS = process.env.SCREENSHOT_URL ?? 'http://localhost:5181'

/* Ein Handy, dreifach aufgelöst. */
const BREITE = 390
const HÖHE = 844
const SCHÄRFE = 3

dotenv.config({ path: resolve(root, '.env.test') })
if (!process.env.DATABASE_URL?.includes('wintigolf_test')) {
  console.error('Zeigt nicht auf die Testdatenbank. Erst `npm run db:test` und das Schaufenster-Seed.')
  process.exit(1)
}
const sql = neon(process.env.DATABASE_URL)

// ------------------------------------------------------- Was aufgenommen wird

/*
 * Die Reihenfolge ist die eines Videos: erst die Tür, dann die Liga, dann eine
 * Woche, dann das Eintragen, dann das Drumherum. `vor` läuft im Browser, bevor
 * ausgelöst wird — damit auch die Stelle im Bild ist, auf die es ankommt.
 */
async function drehbuch() {
  const [woche] = await sql`
    SELECT w.id FROM weeks w
    JOIN seasons s ON s.id = w.season_id
    WHERE w.status = 'open' ORDER BY w.number LIMIT 1`
  const [marco] = await sql`SELECT id FROM users WHERE email = 'marco@example.com'`
  const [karte] = await sql`
    SELECT r.id FROM rounds r JOIN weeks w ON w.id = r.week_id
    WHERE r.user_id = ${marco.id} AND r.status = 'confirmed'
    ORDER BY w.number DESC LIMIT 1`
  const [thema] = await sql`SELECT id FROM topics ORDER BY last_post_at DESC LIMIT 1`

  /*
   * `erwartet` ist das Wort, an dem sich erkennen lässt, dass der Screen
   * wirklich steht. Es braucht das, weil im Entwicklungsmodus jeder Abruf
   * doppelt läuft und eine der gleichzeitigen Anfragen abgewiesen wird — die
   * Seite zeigt dann ihren leeren Zustand statt der Tabelle. Fehlt das Wort,
   * wird neu geladen statt ein leeres Bild aufzunehmen.
   */
  return [
    { datei: '01-anmelden', route: '/', ohneAnmeldung: true, erwartet: 'Anmelden', mindestens: 40 },
    { datei: '02-tabelle', route: '/', rahmen: true, nicht: 'Noch keine Runde gespielt' },
    { datei: '03-alle-wochen', route: '/', rahmen: true, scroll: 980, weiter: true, nicht: 'Noch keine Runde gespielt' },
    { datei: '04-power-rankings', route: '/power', nicht: 'Dafür braucht es' },
    { datei: '05-woche-kurs', route: '/woche', erwartet: 'Winterberg' },
    { datei: '06-woche-rangliste', route: '/woche', scroll: 1100, weiter: true, erwartet: 'Winterberg' },
    { datei: '07-score-eingabe', route: `/runde/${woche.id}`, erwartet: 'Brutto' },
    { datei: '08-score-eingabe-unten', route: `/runde/${woche.id}`, scroll: 900, weiter: true, erwartet: 'Brutto' },
    { datei: '09-karte', route: `/karte/${karte.id}`, erwartet: 'Punkte' },
    { datei: '10-karte-loch-fuer-loch', route: `/karte/${karte.id}`, scroll: 700, weiter: true, erwartet: 'Punkte' },
    { datei: '11-spielerseite', route: `/spieler/${marco.id}`, erwartet: 'Marco Brunner' },
    { datei: '12-termine', route: '/termine', nicht: 'Noch kein Termin ausgeschrieben' },
    { datei: '13-clubhaus', route: '/clubhaus', erwartet: 'Woche 7' },
    { datei: '14-thema', route: `/thema/${thema.id}`, erwartet: 'Carnoustie' },
    { datei: '15-mitteilungen', route: '/mitteilungen', erwartet: 'Karte' },
    { datei: '16-profil', route: '/profil', erwartet: 'Handicap' },
    { datei: '17-regeln', route: '/regeln', erwartet: 'Gimmie' },
  ]
}

// ------------------------------------------------------------------ Anmelden

/*
 * Angemeldet wird in der Seite selbst, nicht über ein gesetztes Cookie.
 *
 * Das Sitzungs-Cookie ist httpOnly und SameSite — von aussen gesetzt kam es
 * nicht an, und die Aufnahme zeigte siebzehnmal den Anmeldeschirm. Lässt man
 * die Seite sich selbst anmelden, setzt der Server das Cookie wie bei jedem
 * anderen Besucher auch, und es stimmt dann auch alles andere daran.
 */
async function anmelden(cdp, email) {
  const r = await cdp.ruf('Runtime.evaluate', {
    expression: `fetch('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({email:'${email}',password:'testlauf-2026'})}).then(r=>r.status)`,
    awaitPromise: true,
    returnByValue: true,
  })
  if (r.result?.value !== 200) {
    throw new Error(`Anmeldung fehlgeschlagen (${r.result?.value}). Läuft der Testserver auf ${BASIS}?`)
  }
  /* Die App fragt beim Laden einmal, wer da ist. Ohne Neuladen bliebe sie bei
     der Antwort von vorhin — und zeigte siebzehnmal den Anmeldeschirm. */
  await neuLaden(cdp)
}

async function neuLaden(cdp) {
  await cdp.ruf('Page.reload', { ignoreCache: true })
  await schlaf(1600)
}

async function abmelden(cdp) {
  await cdp.ruf('Runtime.evaluate', {
    expression: `fetch('/api/auth/logout',{method:'POST'}).then(r=>r.status)`,
    awaitPromise: true,
    returnByValue: true,
  })
  await neuLaden(cdp)
}

// --------------------------------------------------------------------- Chrome

const chromePfade = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean)

const chrome = chromePfade.find((p) => existsSync(p))
if (!chrome) {
  console.error('Kein Chrome gefunden. Pfad in CHROME_PATH setzen.')
  process.exit(1)
}

/*
 * Ein festes Profil, das zwischen den Läufen stehen bleibt.
 *
 * Vorher bekam jeder Lauf ein eigenes, frisches — und damit einen leeren
 * Zwischenspeicher. Der Dev-Server musste dann jedes Modul neu ausliefern,
 * während die App schon ihre Daten holte, und unter all dem fiel ausgerechnet
 * die Tabelle hinten runter. Mit Zwischenspeicher lädt die Seite wie bei
 * einem Menschen, der die Adresse zum zweiten Mal öffnet.
 */
const profil = resolve(tmpdir(), 'wintigolf-shots')
const port = 9333

/*
 * Mit sichtbarem Fenster, nicht im Verborgenen.
 *
 * Ohne Fenster lud die App die Tabelle nicht fertig — das Dokument blieb bei
 * "Noch keine Runde gespielt", während dieselbe Adresse im sichtbaren Browser
 * sofort die ganze Liga zeigte. Zu sehen ist das Fenster nur, solange die
 * Aufnahme läuft; in Handygrösse, damit die Screens stimmen.
 */
const prozess = execFile(chrome, [
  `--window-size=${BREITE + 40},${HÖHE + 80}`,
  '--window-position=40,40',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${profil}`,
  '--hide-scrollbars',
  '--disable-gpu',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-extensions',
  /*
   * Ohne sichtbares Fenster hält Chrome die Seite für Hintergrund und drosselt
   * sie. Die Tabelle wurde dann nie fertig geladen — im sichtbaren Browser
   * dieselbe Seite sofort. Diese drei Schalter nehmen die Bremse weg.
   */
  '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  'about:blank',
])

/** Wartet, bis Chrome das Protokoll anbietet. */
async function warteAufChrome() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`)
      if (r.ok) return
    } catch {
      /* noch nicht da */
    }
    await new Promise((f) => setTimeout(f, 250))
  }
  throw new Error('Chrome hat das Debugging nicht geöffnet.')
}

/** Ein winziger Client für das Debugging-Protokoll. */
function verbinden(wsUrl) {
  const ws = new WebSocket(wsUrl)
  let nummer = 0
  const offen = new Map()

  ws.addEventListener('message', (e) => {
    const nachricht = JSON.parse(e.data)
    const warte = offen.get(nachricht.id)
    if (!warte) return
    offen.delete(nachricht.id)
    nachricht.error ? warte.ab(new Error(nachricht.error.message)) : warte.auf(nachricht.result)
  })

  const bereit = new Promise((auf, ab) => {
    ws.addEventListener('open', auf)
    ws.addEventListener('error', () => ab(new Error('Verbindung zu Chrome fehlgeschlagen.')))
  })

  return {
    bereit,
    schliessen: () => ws.close(),
    ruf(method, params = {}) {
      const id = ++nummer
      return new Promise((auf, ab) => {
        offen.set(id, { auf, ab })
        ws.send(JSON.stringify({ id, method, params }))
      })
    },
  }
}

const schlaf = (ms) => new Promise((f) => setTimeout(f, ms))

async function auswerten(cdp, ausdruck, aufPromise = false) {
  const r = await cdp.ruf('Runtime.evaluate', {
    expression: ausdruck,
    awaitPromise: aufPromise,
    returnByValue: true,
  })
  return r.result?.value
}

/**
 * Wartet, bis der Screen wirklich steht.
 *
 * Eine feste Wartezeit traf entweder den Ladekreisel oder kostete bei jedem
 * Bild Sekunden. Also wird gefragt: kein Kreisel mehr, und Text da, der nicht
 * nur die Navigation ist.
 */
/**
 * Steht der Screen so da, wie er aufs Bild soll?
 *
 * Jede Szene nennt ein Wort, das vorkommen muss, oder eines, das nicht
 * vorkommen darf. Dazu zwei Bedingungen für alle: genug Text — denn während
 * des Ladens ist das Dokument leer, und ein "dieses Wort darf nicht vorkommen"
 * wäre dann immer erfüllt — und kein Ladekreisel.
 */
/**
 * Das Dokument, um das es geht.
 *
 * Normalerweise die Seite selbst. Szenen mit `rahmen` laufen in einem Rahmen
 * innerhalb der Seite — siehe `rahmenSetzen`, warum.
 */
function dok(szene) {
  return szene.rahmen ? `document.getElementById('shot').contentDocument` : 'document'
}

async function prüfeSzene(cdp, szene) {
  return await auswerten(
    cdp,
    `(() => {
      const d = ${dok(szene)}
      if (!d || !d.body) return false
      const t = d.body.textContent
      if (t.trim().length < ${szene.mindestens ?? 200}) return false
      if (d.querySelector('.spinner')) return false
      ${szene.erwartet ? `if (!t.includes(${JSON.stringify(szene.erwartet)})) return false` : ''}
      ${szene.nicht ? `if (t.includes(${JSON.stringify(szene.nicht)})) return false` : ''}
      return true
    })()`,
  )
}

/**
 * Die Liga-Startseite in einem Rahmen laden.
 *
 * Diese eine Seite holt beim Start mehr Daten als jede andere, und im
 * ferngesteuerten Browser kam die Tabelle dabei nie an — auf dem Bild stand
 * "Noch keine Runde gespielt", mitten in der Saison. In einem Rahmen auf einer
 * ansonsten leeren Seite lädt dieselbe Adresse auf Anhieb. Warum, ist nicht
 * geklärt; dass es verlässlich funktioniert, schon.
 */
function rahmenSetzen(route) {
  return `(() => {
    document.documentElement.style.cssText = 'margin:0;background:#0b0f0d'
    document.body.style.cssText = 'margin:0;background:#0b0f0d;overflow:hidden'
    document.body.innerHTML =
      '<iframe id=shot src="${BASIS}/#${route}" style="width:${BREITE}px;height:${HÖHE}px;border:0;display:block"></iframe>'
    return true
  })()`
}

/**
 * Wartet, bis im Rahmen alles steht.
 *
 * Eine feste Wartezeit war hier der Fehler: lief sie ab, bevor die App fertig
 * war, setzte der nächste Anlauf den Rahmen neu — und verwarf damit genau das
 * Laden, auf das zu warten sich gelohnt hätte.
 */
async function warteAufRahmen(cdp, szene, höchstens = 15000) {
  const bis = Date.now() + höchstens
  while (Date.now() < bis) {
    if (await prüfeSzene(cdp, szene)) {
      await schlaf(400) // Diagramme zu Ende zeichnen lassen
      return true
    }
    await schlaf(500)
  }
  return false
}

/** Scrollt den Container, der sich wirklich scrollen lässt. */
function scrollBefehl(wohin, szene = {}) {
  return `(() => {
    const d = ${dok(szene)}
    const kandidaten = [...d.querySelectorAll('.page,.app,main'), d.scrollingElement, d.body]
    for (const k of kandidaten) {
      if (k && k.scrollHeight > k.clientHeight + 40) {
        k.scrollTop = ${wohin}
        return (k.className || k.tagName) + ' auf ' + Math.round(k.scrollTop)
      }
    }
    return 'nichts scrollbar'
  })()`
}

async function warteAufInhalt(cdp, höchstens = 20000) {
  const bis = Date.now() + höchstens
  let vorher = -1
  let gleich = 0

  while (Date.now() < bis) {
    const stand = await auswerten(
      cdp,
      `(() => {
        if (document.querySelector('.spinner')) return -1
        return document.body.textContent.trim().length
      })()`,
    )

    /*
     * Kein Ladekreisel heisst noch nicht fertig: die Tabelle und die
     * Rangliste kommen in einem zweiten Zug nach. Ein Bild davor zeigte eine
     * Liga ohne Tabelle — «Noch keine Runde gespielt», mitten in der Saison.
     * Also wird gewartet, bis sich am Text nichts mehr ändert.
     */
    if (stand > 120 && stand === vorher) {
      if (++gleich >= 2) {
        await schlaf(400) // Diagramme und Übergänge zu Ende zeichnen lassen
        return true
      }
    } else {
      gleich = 0
    }
    vorher = stand
    await schlaf(350)
  }
  return false
}

// ----------------------------------------------------------------- Aufnehmen

try {
  const alle = await drehbuch()
  /* Der Anmeldeschirm kommt zuletzt an die Reihe: danach ist die Sitzung weg,
     und alles davor hätte sie gebraucht. Im Video steht er trotzdem vorn — die
     Reihenfolge macht der Dateiname. */
  /* Ein Argument nimmt nur die Szenen auf, deren Name darauf passt — damit sich
     ein einzelnes Bild nachziehen lässt, ohne die anderen anzufassen. */
  const filter = process.argv[2]
  const gewählt = filter ? alle.filter((s) => s.datei.includes(filter)) : alle
  if (!gewählt.length) {
    console.error(`Keine Szene passt auf «${filter}».`)
    process.exit(1)
  }
  const szenen = [
    ...gewählt.filter((s) => !s.ohneAnmeldung),
    ...gewählt.filter((s) => s.ohneAnmeldung),
  ]
  mkdirSync(ziel, { recursive: true })

  await warteAufChrome()
  const seiten = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  const seite = seiten.find((s) => s.type === 'page')
  const cdp = verbinden(seite.webSocketDebuggerUrl)
  await cdp.bereit

  await cdp.ruf('Page.enable')
  await cdp.ruf('Network.enable')

  /* Handyformat von Anfang an: so lädt jeder Screen gleich in der Grösse, in
     der er fotografiert wird, und nichts muss später umgebrochen werden. */
  await cdp.ruf('Emulation.setDeviceMetricsOverride', {
    width: BREITE,
    height: HÖHE,
    deviceScaleFactor: SCHÄRFE,
    mobile: false,
  })
  await cdp.ruf('Page.navigate', { url: BASIS })
  await schlaf(1200)
  await anmelden(cdp, 'marco@example.com')

  for (const szene of szenen) {
    if (szene.ohneAnmeldung) await abmelden(cdp)

    /*
     * Erst die Adresse setzen, dann wirklich neu laden.
     *
     * Ein Wechsel, der nur den Teil hinter der Raute ändert, lädt die Seite
     * nicht neu — der Screen wurde dann zwar gezeigt, hing aber am Ladekreisel
     * und wurde so fotografiert. Jeder Screen bekommt darum seinen eigenen
     * Start, und nebenbei ist auch die Scroll-Position wieder oben.
     */
    /*
     * Die gescrollten Bilder zeigen dieselbe Seite wie das Bild davor, nur
     * weiter unten. Sie neu zu laden hiesse, dasselbe Laden noch einmal zu
     * riskieren — und genau dort ging es manchmal schief. Also bleibt stehen,
     * was schon steht.
     */
    const neuLadenNötig = !szene.weiter
    if (neuLadenNötig && szene.rahmen) {
      /* Die Seite selbst bleibt leer und trägt nur den Rahmen; geladen wird
         die App darin. */
      await cdp.ruf('Page.navigate', { url: BASIS })
      await schlaf(900)
      await auswerten(cdp, rahmenSetzen(szene.route))
      await warteAufRahmen(cdp, szene)
    } else if (neuLadenNötig) {
      await cdp.ruf('Page.navigate', { url: `${BASIS}/#${szene.route}` })
    }

    let steht = szene.weiter || szene.rahmen ? await prüfeSzene(cdp, szene) : false
    for (let versuch = 1; versuch <= 5 && !steht; versuch++) {
      if (szene.rahmen) {
        /* Im Rahmen hilft nur, ihn noch einmal zu setzen. */
        await auswerten(cdp, rahmenSetzen(szene.route))
        steht = await warteAufRahmen(cdp, szene)
        continue
      }
      if (versuch === 1) {
        await cdp.ruf('Page.reload', {})
      } else {
        /*
         * Nicht die ganze Seite neu starten, nur die Ansicht.
         *
         * Beim Seitenstart feuert die App ein Dutzend Anfragen auf einmal —
         * im Entwicklungsmodus jede doppelt — und der Dev-Server lässt dann
         * welche fallen. Die Tabelle fehlte danach, und ein weiterer Start
         * hatte dasselbe Problem. Ein Umweg über einen anderen Screen baut
         * nur diese eine Ansicht neu auf, mit ihren eigenen zwei Anfragen.
         */
        await auswerten(cdp, `location.hash = '#/profil'`)
        await schlaf(500)
        await auswerten(cdp, `location.hash = '#${szene.route}'`)
      }
      await warteAufInhalt(cdp)
      steht = await prüfeSzene(cdp, szene)

      /* Steht statt des Screens der Anmeldeschirm da, ist die Sitzung weg —
         das passiert, wenn jemand parallel die Testdatenbank neu aufsetzt.
         Dann hilft kein weiteres Neuladen, sondern nur neu anmelden. */
      if (!steht && !szene.ohneAnmeldung) {
        const abgemeldet = await auswerten(cdp, `!!document.querySelector('input[type=password]')`)
        if (abgemeldet) {
          console.warn(`  ${szene.datei}: Sitzung war weg, melde neu an.`)
          await anmelden(cdp, 'marco@example.com')
          await cdp.ruf('Page.navigate', { url: `${BASIS}/#${szene.route}` })
        }
      }
      if (!steht && versuch < 5) await schlaf(800)
    }
    if (!steht) console.warn(`  ${szene.datei}: Prüfung nicht bestanden — Bild ansehen.`)

    if (szene.scroll) {
      const wohin = await auswerten(cdp, scrollBefehl(szene.scroll, szene))
      if (String(wohin).startsWith('nichts')) console.warn(`  ${szene.datei}: ${wohin}`)
      await schlaf(500)
    }

    /*
     * Mit festem Ausschnitt und erzwungenem Neuzeichnen.
     *
     * Ohne das nahm Chrome den zuletzt gezeichneten Stand — die Prüfung las
     * die volle Tabelle aus dem Dokument, und auf dem Bild stand trotzdem
     * "Noch keine Runde gespielt". Der Ausschnitt gibt zugleich die Grösse
     * vor, unabhängig davon, wie gross das Fenster gerade ist.
     */
    const bild = await cdp.ruf('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: BREITE, height: HÖHE, scale: 1 },
    })
    writeFileSync(resolve(ziel, `${szene.datei}.png`), Buffer.from(bild.data, 'base64'))

    /* Was im Augenblick der Aufnahme wirklich im Dokument stand — die Zeile
       hat mehr geklärt als jedes Hinsehen auf das fertige Bild. */
    const geprüft = await prüfeSzene(cdp, szene)
    console.log(`${szene.datei}.png${geprüft ? '' : '   ← LEER ODER UNVOLLSTÄNDIG'}`)
  }

  cdp.schliessen()
  console.log(`\n${szenen.length} Bilder in ${ziel} — ${BREITE * SCHÄRFE} x ${HÖHE * SCHÄRFE}`)
} finally {
  prozess.kill()
  await schlaf(300)
}
