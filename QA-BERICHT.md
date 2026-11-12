# QA-Bericht — Wintigolf League

**Durchgang:** 11. November 2026 · fokussierter Durchgang (ca. 1 Stunde)
**Prüfstand:** lokaler Dev-Server `npm run dev:test` auf <http://localhost:5181>, Daten in der
getrennten Testdatenbank `wintigolf_test` (aus `scripts/make-test-db.mjs` + `scripts/seed-test.mjs`).
**Die Liga-Datenbank wurde nicht angefasst.**
**Konten:** `chef@example.com` (Admin), `zwei@example.com`, `drei@example.com` — alle `testlauf-2026`.
**Browser:** Chromium, Ansicht 375×812 (Handy) und Desktop.
**Massstab:** `SPEC.md` — was dort steht, ist die Abmachung.

---

## 1. Überblick

| | |
| --- | --- |
| Ausgeführte Testfälle | 43 (Grundsaison 19 · Playoffs 15 · Oberfläche 8 · Handicap-Motor 2) |
| Bestanden | 35 |
| Fehlgeschlagen | 8 |
| Blockiert | 0 |
| Bestätigte Fehler | 12 (davon 8 behoben, siehe 2b und 2d) |
| davon kritisch | 0 |
| davon hoch | 4 |
| davon mittel | 6 |
| davon niedrig | 2 |
| Vorhandene Testsuite | 128 Unit-Tests grün, `tsc --noEmit` sauber |
| Abdeckung dieses Durchgangs | Konten, Saison, Wochen, Kurse, Score-Eingabe, Bestätigung, Handicap-Motor, Tabelle, Playoffs von der Setzliste bis zum Champion, Oberfläche der Hauptwege |

Nicht geprüft (siehe Abschnitt 5): Walkover, Top-4-Playoff, Terminplaner, Clubhaus, Mails,
Badges, Scorecard-Foto-Auswertung, GolfCourseAPI-Abfrage, PWA/Offline, Passwort-Reset,
gleichzeitige Zugriffe von mehreren Geräten.

---

## 2. Fehlerübersicht

| ID | Bereich | Kurz | Schwere | Reproduzierbar | Status |
| --- | --- | --- | --- | --- | --- |
| BUG-01 | Backend / Integrität | Karte lässt sich nach Ablauf des Wochenfensters abgeben | Hoch | 100 % | **Behoben** (11.11.) |
| BUG-02 | Handicap | Eichphase (Woche 1–3) wird beim Start einer Runde nicht angewendet | Hoch | 100 % | **Behoben** (11.11.) |
| BUG-03 | Werkzeuge / Daten | `seed-playoffs.mjs` und `seed-demo.mjs` löschen die **Liga**-Datenbank | Hoch | 100 % (Code) | **Behoben** (11.11.) |
| BUG-04 | Handicap | Bewegung von 4.0 in einer Runde, SPEC erlaubt ±2.0 | Mittel | 100 % | **Behoben** (11.11.) |
| BUG-05 | Scoring | 7 Stableford-Punkte auf einem Loch möglich, SPEC deckelt bei 6 | Mittel | 100 % | **Behoben** (11.11.) |
| BUG-06 | Backend | Unsinnige IDs geben HTTP 500 statt 400/404 | Mittel | 100 % | Offen |
| BUG-07 | Oberfläche | Zähler-Auswahl: weisser Text auf weissem Grund | Mittel | 100 % | Offen |
| BUG-08 | Integrität | Zähler muss nicht mitgespielt haben | Mittel | 100 % | Offen |
| BUG-09 | Oberfläche | Tabelle meldet „Noch keine Runde gespielt“, während sie lädt | Niedrig | 100 % | Offen |
| BUG-10 | Playoffs | Setznummern fehlen ab dem Halbfinal — der Falsche wählt den Kurs | Hoch | 100 % | **Behoben** (12.11.) |
| BUG-11 | Playoffs | Nach dem Final lässt sich kein Match mehr korrigieren | Mittel | 100 % | **Behoben** (12.11.) |
| BUG-12 | Verwaltung | Abgeschlossene Saison verschwindet aus der Verwaltung — „Archivieren“ unerreichbar | Mittel | 100 % | **Behoben** (12.11.) |

---

## 2b. Nachtrag vom 11. November: BUG-01 bis BUG-05 behoben

| Was | Wo |
| --- | --- |
| Fenster wird auch beim Eintragen und Abgeben geprüft, nicht nur beim Anfangen | `api/rounds/[id]/index.ts`, dazu Wochenfenster in `api/_lib/rounds.ts` mitgeladen |
| Regel „in der Eichphase gilt der Startwert“ liegt jetzt an einer Stelle und wird beim Anlegen der Karte befragt | `indexToPlay()` in `src/core/handicapEngine.ts`, benutzt in `api/rounds/index.ts`; `indexForWeek()` greift auf dieselbe Funktion zu |
| Eine Handicap-Korrektur des Admins während der Eichphase bewegt jetzt auch den Startwert — sonst stünde sie in der Tabelle, gespielt würde aber weiter auf dem alten Wert | `api/admin/players.ts` |
| Die Seed-Skripte nehmen `.env.test` und brechen ab, wenn die Adresse nicht auf `wintigolf_test` zeigt | neu `scripts/testDb.mjs`, benutzt in `seed-demo.mjs` und `seed-playoffs.mjs`; README nachgeführt |

**Belege nach der Behebung**

```
PASS  TC-08   Abgabe nach Ablauf des Fensters → 400 „Der Einreichetermin dieser Woche ist vorbei“
PASS  TC-08b  Abgabe im offenen Fenster → 200, Karte steht auf „submitted“   (neuer Testfall)
PASS  TC-09   Bestätigen durch den Zähler → 200
qa3:  Startwert 12 · Handicap nach Woche 1: 12 → 16 · Woche 2 wird gespielt mit Index 12
      PASS — Eichphase wird eingehalten
Negativtest Seed: „Abbruch: Dieses Skript löscht Saisons und läuft nur gegen wintigolf_test.
                   Die Adresse in .env.test zeigt aber auf wintigolf.“ (exit 1, beide Skripte)
Positivtest Seed: seed-demo, seed-playoffs und seed-test laufen gegen die Testdatenbank weiter durch.
```

`npm test` 125 grün (5 neue Tests für `indexToPlay`), `npm run typecheck` sauber. Die Eingabe
einer Karte im offenen Fenster wurde zusätzlich im Browser durchgeklickt: Loch 1 gespeichert,
Punkte und Brutto stimmen, keine Fehler in der Konsole.

### Zweiter Durchgang: BUG-04 und BUG-05

**BUG-04 — entschieden: in der Eichphase nur nach unten schneller.** Die Bewegung pro Runde
ist in Woche 1 bis 3 nach unten doppelt erlaubt (bis −4.0), nach oben bleibt es bei ±2.0.
Wer am Simulator besser ist als geschätzt, ist so nach drei Wochen dort, wo er wirklich
spielt; eine einzige Katastrophenrunde in Woche 1 bläht dagegen kein Handicap mehr auf. Der
Preis, bewusst in Kauf genommen: ein zu tief geratener Startwert wandert in Zweierschritten
nach oben. Umgesetzt in `replaySeason()` (`maxRise` / `maxFall`), als Regel in **SPEC 6**
aufgenommen und auf der Regelseite der App sichtbar.

**BUG-05 — Stableford deckelt bei 6.** `stablefordPoints()` in `src/core/scoring.ts` begrenzt
auf `MAX_POINTS = 6`.

**Belege**

```
PASS  TC-12  Hole-in-One auf Par 4 mit zwei Vorgabeschlägen → 6 Punkte (vorher 7)
qa3   Anstieg in einer Runde: 2.0   → PASS (schlechte Runde, Woche 1)
qa3   Senkung in einer Runde: 4.0   → PASS (81 Punkte in Woche 2, Eichphase)
qa2   11 PASS / 1 FAIL — der verbleibende FAIL ist TC-18 (BUG-06)
```

`npm test` 128 grün (`npm run typecheck` sauber). Drei bestehende Tests, die die alte Regel
festschrieben, wurden auf die neue angepasst — darunter „holt einen zu tief geschätzten
Startwert wieder ein“, der jetzt `[8, 8, 10, 12, 14, 16]` erwartet statt `[8, 8, 12, 14, 16, 18]`.
Die Regelseite wurde im Browser nachgesehen: „Eichphase · Woche 1 bis 3 auf dem Startwert,
Senkung läuft 2-fach“ und „Grösste Bewegung · ±2 pro Runde, in der Eichphase bis −4.0“.

**Offen geblieben:** BUG-06 bis BUG-09.

---

## 2c. Playoff-Durchgang vom 12. November

Acht Spieler, fertige Grundsaison, Top-8-Bracket, eigene Datenbank (`wintigolf_qa`).
Gespielt wurde über die API wie ein Spieler es täte: Kurs eintragen, Karte Loch für Loch,
Foto, Zähler, Abgabe, Bestätigung durch den Gegner.

**Was hält**

- Das Bracket steht nach SPEC 8: **1–8, 4–5, 3–6, 2–7**, und die Sieger treffen in der
  eigenen Hälfte zusammen. Mit den Siegern 1, 4, 6, 7 lauten die Halbfinals **1 gegen 4**
  und **6 gegen 7** — die Nummern 1 und 2 können sich frühestens im Final treffen.
- Das Matchplay-Resultat rechnet die App Loch für Loch aus beiden Karten: alle vier
  Viertelfinals endeten 3&2, die Halbfinals 3&1 und „1 auf“.
- Die Schläge folgen dem **vollen Handicap-Unterschied**: im Spiel um Platz 3 gewann bei
  identischer Schlagzahl der Spieler mit Handicap 20 gegen den mit 10, und zwar 7&5.
- Sieger kommen in den Final, Verlierer ins Spiel um Platz 3.
- Gleichstand nach 18 Löchern gibt **keinen** Sieger, sondern wartet aufs Stechen. Das
  Stechen trägt nur ein, wer mitspielt (ein Unbeteiligter bekommt 403), und danach stehen
  Champion, Grundsaison-Sieger und der Saisonzustand `finished` richtig da.
- Im Viertelfinal darf nur der höher gesetzte Spieler den Kurs eintragen.

**Was nicht hält:** BUG-10 (Setznummern fehlen ab dem Halbfinal, dadurch wählt der falsche
Spieler den Kurs) und BUG-11 (nach dem Final lässt sich kein Match mehr korrigieren).
Beide noch am selben Tag behoben — Abschnitt 2d. Dabei haben sich zwei Regeln geändert:
den Kurs im Playoff trägt seither der **Admin** ein, und der entschiedene Final schliesst
die Saison nicht mehr von selbst. Die Stichpunkte oben beschreiben den Stand **vor** dieser
Änderung.

**Noch offen im Playoff:** das kampflose Weiterkommen (`walkover`) und ein Playoff mit Top 4.

**Beobachtung B-1 (nicht nachgestellt):** `recomputeHandicap()` schreibt `indoor_handicap`
bei jeder Bestätigung aus dem durchgerechneten Verlauf neu. Ein von Hand gesetztes Handicap
des Admins (`engine = 'manual'`) geht in diese Rechnung nicht ein — es dürfte also bei der
nächsten bestätigten Karte wieder überschrieben werden. Das widerspräche SPEC 6 („der Admin
kann eingreifen, sichtbar markiert“) und wäre einen eigenen Testfall wert.

---

## 2d. Nachtrag vom 12. November: BUG-10 und BUG-11 behoben

Beide Fehler sind repariert — und bei beiden hat der Auftraggeber die Regel dahinter
geändert, statt nur die Umsetzung richtigzustellen. Das ist in SPEC 8 und 9 nachgeführt.

### BUG-10 — den Kurs im Playoff trägt der Admin ein

Statt die Setznummer bis zum Final durchzureichen, damit der höher gesetzte Spieler wählen
kann, wählt im Playoff jetzt **niemand mehr aus dem Feld**: `POST /api/courses` mit `matchId`
gibt jedem Spieler 403, der Admin trägt ein. Das passt zur Sache — ab dem Halbfinal steht
erst kurz vorher fest, wer überhaupt antritt, und beide Paarungen einer Runde sollen auf
demselben Platz spielen. In der Bracket-Ansicht steht der Knopf „Kurs eintragen“ seither
beim Admin, `pickerId` ist aus der API verschwunden.

Die eigentliche Ursache ist trotzdem behoben: `fillNextRounds()` schreibt die **Setznummer
des Siegers** in die nächste Runde mit (und die des Verlierers ins Spiel um Platz 3). Sonst
stünde ab dem Halbfinal weiterhin niemand mit einer Nummer da — in der Ansicht nicht, und
beim kampflosen Weiterkommen nicht, das ohne Nummern immer den Heim-Platz bevorzugen würde.

### BUG-11 — die Saison endet von Hand

`advanceBracket()` setzt die Saison nicht mehr auf `finished`. Der entschiedene Final macht
den Champion fest, mehr nicht; abgeschlossen wird die Saison vom Admin, wenn alles stimmt
(Knopf „Saison abschliessen“ in der Verwaltung, daneben „Doch noch einmal öffnen“). Damit
der Admin auch danach noch hinkommt:

- `api/matches/[id].ts` löst die Saison über das Match auf (`season_id` steht in der Zeile)
  statt über `currentSeason()`. Für Spieler gilt ab dem Abschluss 400.
- `api/admin/players.ts` und `api/admin/recompute.ts` nehmen `adminSeason()` — wie
  `currentSeason()`, aber `finished` zählt noch dazu.

### Beleg

`node scripts/qa/seed-playoffs8.mjs && node scripts/qa/qa4-playoffs.mjs`, danach
`node scripts/qa/qa5-playoff-rest.mjs`, beides gegen `wintigolf_qa`:

```
PASS  TC-20   Den Kurs im Playoff trägt nur der Admin ein
      Setznummer 4: 403 · Den Kurs im Playoff trägt der Admin ein. — Setznummer 5: 403
PASS  TC-20b  Der Admin trägt den Playoff-Kurs ein: 201 · 201 · 201 · 201
PASS  TC-23   Setznummern stehen auch im Halbfinal
      Slot 1: home 1 / away 4 · Slot 2: home 6 / away 7
PASS  TC-24   Auch im Halbfinal trägt nur der Admin den Kurs ein
      Setznummer 6: 403 — Setznummer 7: 403
PASS  TC-29   Champion Delta Test · Saison: playoffs   (schliesst sich nicht mehr selber)
PASS  TC-31   Abschluss: Spieler 403 · Admin 200 · Saison: finished
PASS  TC-30   Admin korrigiert nach dem Final: Status 200
      Champion vorher: Delta Test, nachher: Foxtrot Test
PASS  TC-32   Finalist in abgeschlossener Saison: Status 400
      «Diese Saison ist abgeschlossen — das ändert nur noch der Admin.»
```

Dazu 128 Unit-Tests grün und `tsc --noEmit` sauber.

Im ersten Lauf fiel TC-28 („Stechen nur durch Mitspieler“) noch um — wieder ein Fehler im
Prüfstand, nicht in der App: als „Unbeteiligten“ hatte er den Admin genommen, der
selbstverständlich eingreifen darf. `qa5-playoff-rest.mjs` prüft denselben Fall mit einem
Spieler ohne Adminrechte und bekommt 403; in `qa4-playoffs.mjs` ist die Auswahl jetzt
ebenso eingeschränkt.

Danach ein zweiter vollständiger Durchgang im Szenario **favoriten** (Viertelfinal-Sieger
1, 4, 3, 2) — genau die Stellung, in der BUG-10 aufgefallen war, weil im Halbfinal 2 die
höher gesetzte 2 im Gast-Platz steht: **13 PASS / 0 FAIL**.

```
PASS  TC-23  Setznummern stehen auch im Halbfinal
      Slot 1: home 1 / away 4 · Slot 2: home 3 / away 2
PASS  TC-24  Setznummer 2: 403 — Setznummer 3: 403
PASS  TC-28  Status 403 · Da spielst du nicht mit.
PASS  TC-29  Champion Delta Test · Saison: playoffs
PASS  TC-31  Spieler: 403 · Admin: 200 · Saison: finished
```

### Dabei gefunden: BUG-12

Beim Nachsehen in der Oberfläche — ist der Knopf „Saison abschliessen“ da, tut er, was er
soll? — fiel auf, dass die Verwaltung nach dem Abschliessen leer dasteht und „Saison
anlegen“ anbietet. `api/seasons/index.ts` lieferte die Saison über `currentSeason()`, und
das kennt `finished` nicht. Damit war auch der Knopf „Archivieren“ nie erreichbar, den es
im Code seit jeher gibt — vorher ist es bloss niemandem aufgefallen, weil die Saison sich
selber zumachte und man danach ohnehin nichts mehr vorhatte. Behoben: der Admin bekommt die
abgeschlossene Saison weiterhin, die Spieler nicht. Siehe BUG-12.

---

## 3. Die Fehler im Einzelnen

### BUG-01: Eine Karte lässt sich nach Ablauf des Wochenfensters abgeben

**Schwere:** Hoch
**Bereich:** Backend / Wettkampfintegrität
**Umgebung:** Testserver 5181, Mitglied `drei@example.com`
**Konfiguration:** Saison aktiv, Woche 1 mit Kurs, Entwurfskarte innerhalb des Fensters angelegt

**Vorbedingung:** Eine Karte existiert als Entwurf (`status = draft`).

**Schritte:**
1. In der laufenden Woche eine Karte anfangen (`POST /api/rounds`).
2. Foto hochladen, Zähler wählen.
3. Das Wochenfenster läuft ab (im Test: Admin setzt den Einreichetermin auf gestern — im
   Betrieb genügt es abzuwarten).
4. `PATCH /api/rounds/<id>` mit `{ holes: {...}, submit: true }`.

**Erwartet:** Status 400, „Diese Woche ist vorbei.“ — SPEC 1: „Der Upload muss innerhalb des
Fensters passieren.“
**Tatsächlich:** Status 200, die Karte steht auf `submitted` und zählt in der Tabelle.

**Reproduktionsrate:** 10 von 10.

**Beleg:** Testfall TC-08.
```
FAIL  TC-08  Karte nach Ablauf des Fensters abgeben
      erwartet: Status 400 — die Woche ist vorbei
      tatsächlich: Fenster verschoben: 200 · Abgabe: Status 200 · Karte steht jetzt auf "submitted"
```

**Ursache:** Das Wochenfenster wird nur in `api/rounds/index.ts` beim *Anfangen* einer Karte
geprüft. `api/rounds/[id]/index.ts` (PATCH, inklusive `submit: true`) prüft weder
`week.starts_at`/`ends_at` noch `week.status = 'closed'`.

**Tragweite:** Wer am Sonntag um 23:55 eine leere Karte anfängt, kann sie Tage später
eintragen und abgeben — nachdem er die Ergebnisse aller anderen gesehen hat. Dasselbe gilt
nach einer Ablehnung: die Karte fällt auf `draft` zurück und lässt sich ohne Frist neu
eintragen.

**Vorschlag:** In `api/rounds/[id]/index.ts` dieselbe Fensterprüfung wie beim Anfangen
ausführen, für `holes` **und** `submit`, mit der bekannten Ausnahme für den Admin. Für den
Sonderfall „abgelehnt, Frist vorbei“ braucht es eine bewusste Regel (Nachfrist durch den
Admin oder 0 Punkte) — SPEC 4 sagt dazu bisher nichts.

---

### BUG-02: Die Eichphase wird beim Start einer Runde nicht angewendet

**Schwere:** Hoch
**Bereich:** Handicap
**Konfiguration:** Verfahren **CONGU** (im Admin-Menü umschaltbar, SPEC 6), Eichphase 3 Wochen,
Startwert 12.0

**Schritte:**
1. Admin stellt in den Einstellungen `engine: congu` ein.
2. Spieler spielt Woche 1 (Startwert 12.0), Karte wird bestätigt — schlechte Runde, 0 Punkte.
3. Spieler fängt die Karte für **Woche 2** an.

**Erwartet:** Woche 2 wird auf dem Startwert **12.0** gespielt — SPEC 6: „Woche 1 bis 3 ist
Eichphase: gespielt wird auf dem Startwert. Ab Woche 4 gilt das gemessene Indoor-Handicap.“
**Tatsächlich:** Woche 2 wird mit Index **16.0** gespielt (Playing Handicap 16).

**Reproduktionsrate:** 10 von 10.

**Beleg:** Harness 3; in der Oberfläche steht auf dem Wochenbildschirm
„du spielst 16 Schläge vor (Handicap 16.0)“.
```
Runde W1 angefangen mit Index 12, Playing 12
Handicap nach Woche 1: Start 12 → Indoor 16
Woche 2 wird gespielt mit Index: 16 (Playing Handicap 16)
FAIL — Woche 2 wird nicht auf dem Startwert gespielt
```

**Ursache:** `api/rounds/index.ts` nimmt `indoor_handicap ?? starting_handicap`. Die Funktion,
die die Regel umsetzt — `indexForWeek()` in `src/core/handicapEngine.ts` — wird **nirgends im
Produktionscode aufgerufen**, nur in ihrem eigenen Unit-Test:
```
src/core/handicapEngine.test.ts:217  expect(indexForWeek(12.3, steps, 1, whs)).toBe(12.3)
src/core/handicapEngine.ts:206       export function indexForWeek(
```
Unter WHS (Standard) fällt das nicht auf, weil sich vor drei Runden ohnehin nichts bewegt.
Unter CONGU greift es ab der ersten bestätigten Runde — und ebenso, sobald der Admin in den
Wochen 1–3 ein Handicap von Hand setzt.

**Vorschlag:** Beim Anlegen der Runde den Wert aus `indexForWeek(starting, steps,
week.number, settings)` einfrieren statt des aktuellen `indoor_handicap`. Dazu in
`recomputeHandicap` die Schritte ohnehin schon vorhanden — sie liegen in `handicap_events`.

---

### BUG-03: Die Seed-Skripte zeigen auf die Liga-Datenbank und löschen sie

**Schwere:** Hoch (Datenverlust)
**Bereich:** Werkzeuge / Betrieb

**Befund:** `scripts/seed-playoffs.mjs` und `scripts/seed-demo.mjs` laden `.env.local` —
also die **echte** Datenbank `wintigolf` — und beginnen mit:
```js
dotenv.config({ path: '.env.local' })
...
await sql`DELETE FROM seasons`
```
`README.md` führt `node scripts/seed-playoffs.mjs --force` in derselben Befehlstabelle wie
`npm run dev`. Nur `seed-test.mjs` nimmt `.env.test` und prüft zusätzlich, dass die Adresse
`wintigolf_test` enthält.

**Erwartet:** Ein Skript, das alle Saisons löscht, kann die Liga-Datenbank gar nicht treffen.
**Tatsächlich:** `--force` genügt; danach sind Saison, Runden, Belege, Handicap-Verlauf und
Badges der Liga weg (`ON DELETE CASCADE` an `seasons`).

**Reproduktionsrate:** nicht ausgeführt — der Befund steht im Code und wurde bewusst **nicht**
gegen die Liga-Datenbank nachgestellt.

**Vorschlag:** Dieselbe Sicherung wie in `seed-test.mjs` in beide Skripte einbauen
(Abbruch, wenn die Adresse nicht `wintigolf_test` enthält), und in der README dazuschreiben,
dass sie nur gegen die Testdatenbank laufen.

---

### BUG-04: Das Handicap bewegt sich 4.0 in einer einzigen Runde

**Schwere:** Mittel
**Bereich:** Handicap

**Schritte:** wie BUG-02, Schritt 1–2.

**Erwartet:** höchstens ±2.0 — SPEC 6, Schutzschrauben: „maximal ±2.0 Bewegung pro Runde“.
**Tatsächlich:** 12.0 → 16.0, also +4.0 nach einer Runde.

**Beleg:** Harness 3: `Bewegung in einer Runde: 4.0`; in der Tabelle steht beim Spieler
„HCP 12.0 → 16.0 · 1 Runde“.

**Ursache:** `src/core/handicapEngine.ts` multipliziert die Grenze in der Eichphase mit
`calibrationFactor` (Standard **2**):
```ts
const maxMove = settings.maxMovePerRound * (inCalibration ? settings.calibrationFactor : 1)
```
Diese Schraube steht nirgends in `SPEC.md`, und SPEC sagt ausdrücklich: „Was hier nicht steht,
wird nicht gebaut, ohne dass es vorher hier landet.“

**Vorschlag:** Entweder `calibrationFactor` auf 1 stellen, oder die Regel in SPEC 6 aufnehmen
(„in der Eichphase doppelte Bewegung“) — dann gehört sie auch auf die Regelseite der App.

**Entschieden und umgesetzt (11.11.):** keines von beiden ganz, sondern asymmetrisch — in der
Eichphase darf das Handicap doppelt so schnell **sinken** (bis −4.0), aber nur um 2.0
**steigen**. Siehe Abschnitt 2b.

---

### BUG-05: Ein Loch kann 7 Stableford-Punkte geben

**Schwere:** Mittel
**Bereich:** Scoring

**Konfiguration:** Playing Handicap 25 auf einem Par-72-Kurs, Loch 1 Par 4, Stroke-Index 1
(also 2 Vorgabeschläge).

**Schritte:** Hole-in-One auf Loch 1 eintragen (brutto 1).

**Erwartet:** höchstens 6 Punkte — SPEC 5: „Doppelbogey oder schlechter 0 · Bogey 1 · Par 2 ·
Birdie 3 · Eagle 4 · Albatros 5 · darüber 6.“
**Tatsächlich:** 7 Punkte (netto −1).

**Beleg:** Testfall TC-12.
```
FAIL  TC-12  Stableford-Obergrenze (SPEC 5)
      tatsächlich: Playing Handicap 25, Loch 1 (Par 4, 2 Vorgabeschläge, brutto 1) → 7 Punkte, netto -1
```

**Ursache:** `stablefordPoints()` in `src/core/scoring.ts` rechnet `max(0, par − netto + 2)`
ohne Obergrenze.

**Tragweite:** gering in der Häufigkeit, aber es ist genau die Runde, die eine Woche
entscheidet — und der Wert wandert über `points` direkt in Tabelle, Power Rankings und (unter
CONGU) ins Handicap.

**Vorschlag:** `Math.min(6, ...)` ergänzen — oder den Deckel in SPEC 5 streichen, falls er
nicht gewollt ist. Ein Test für „Hole-in-One mit zwei Vorgabeschlägen“ gehört dazu.

---

### BUG-06: Unsinnige IDs geben HTTP 500

**Schwere:** Mittel
**Bereich:** Backend

**Schritte:**
1. `POST /api/rounds` mit `{ "weekId": "nicht-eine-uuid" }`
2. `GET /api/rounds/nicht-eine-uuid`

**Erwartet:** 400 oder 404 mit einer verständlichen Meldung.
**Tatsächlich:** beide Male **500** „Da ist bei uns etwas schiefgelaufen.“ (Postgres bricht
beim Cast auf `uuid` ab; der Fehler landet im `catch` von `handler()`.)

**Beleg:** Testfall TC-18.

**Tragweite:** Ein alter oder abgetippter Link sieht für den Spieler aus wie ein Serverausfall,
und im Log liegt ein Fehler, der keiner ist.

**Vorschlag:** In `api/_lib/http.ts` eine `uuidParam()`-Hilfe, die auf das UUID-Muster prüft
und sonst `HttpError(400)` wirft; überall dort verwenden, wo heute `param()` direkt in ein
`::uuid` fliesst.

---

### BUG-07: Die Zähler-Auswahl ist weiss auf weiss

**Schwere:** Mittel
**Bereich:** Oberfläche

**Schritte:** Karte eintragen → nach unten zum Abschnitt „Zähler“.

**Erwartet:** lesbare Auswahl im dunklen Grundton (SPEC 15).
**Tatsächlich:** Das `<select>` behält den weissen Browser-Hintergrund, die Schriftfarbe ist
aber auf fast weiss gesetzt — der gewählte Name ist praktisch unsichtbar.

**Beleg:** berechneter Stil im laufenden Bild:
```json
{"bg":"rgb(255, 255, 255)","color":"rgb(233, 239, 234)","border":"rgb(118, 118, 118)"}
```
Kontrast rund 1.05:1 — weit unter den 4.5:1, die lesbar heisst.

**Tragweite:** Der Zähler ist Pflicht beim Abgeben; wer die Auswahl nicht lesen kann, wählt
im Zweifel den Falschen. Betrifft jedes `<select>` mit dieser Klasse.

**Vorschlag:** `background-color` und `color` am `select` gemeinsam setzen (und
`option { background: … }` für Windows-Chrome mitgeben).

---

### BUG-08: Der Zähler muss nicht mitgespielt haben

**Schwere:** Mittel
**Bereich:** Wettkampfintegrität

**Befund:** `api/rounds/[id]/index.ts` prüft beim Setzen von `markerId` nur, dass die Person
aktiv in der Saison ist — nicht, dass sie in derselben Runde dabei war. SPEC 4 verlangt
„einen Zähler **aus den Mitspielern**“ und „Alleine spielen ist nicht erlaubt“.

**Erwartet:** Als Zähler kommt nur in Frage, wer nachweislich mitgespielt hat.
**Tatsächlich:** Jedes beliebige aktive Mitglied lässt sich wählen; zwei Spieler können sich
gegenseitig Karten bestätigen, ohne je zusammen gespielt zu haben.

**Tragweite:** Die Bestätigung ist die einzige Kontrolle über die Richtigkeit einer Karte.
Ohne Bezug zum Flight ist sie eine Formalität.

**Vorschlag:** Den Zähler an den Termin (`slots`) binden, an dem die Runde hängt — SPEC 10
sieht genau das vor („Eine eingereichte Runde hängt am Termin“). Mindestens: auf Spieler
einschränken, die in derselben Woche eine Karte haben, und sonst eine Begründung verlangen.

---

### BUG-09: „Noch keine Runde gespielt“, während die Tabelle lädt

**Schwere:** Niedrig
**Bereich:** Oberfläche

**Schritte:** Anmelden, Liga-Bildschirm ansehen.

**Erwartet:** ein Ladezustand.
**Tatsächlich:** Für rund zwei Sekunden steht „Noch keine Runde gespielt.“, obwohl Runden
gespielt sind; danach erscheint die Tabelle. `src/screens/Liga.tsx:143` prüft
`table.length === 0` und unterscheidet nicht zwischen „leer“ und „noch nicht geladen“.

**Vorschlag:** `ranks === null` als Ladezustand behandeln.

**Nebenbefund (ohne eigene Nummer):** Der Rundenbildschirm brauchte beim ersten Aufruf
rund 7 Sekunden bis zur Eingabemaske, und `/api/standings` wurde dreimal hintereinander
geholt. Im Dev-Modus verdoppelt React StrictMode Effekte — im Produktionsbuild gegenprüfen,
bevor daraus ein Befund wird.

---

### BUG-10: Ab dem Halbfinal wählt der falsche Spieler den Kurs

**Schwere:** Hoch
**Bereich:** Playoffs / Wettkampfintegrität
**Umgebung:** Testserver auf der getrennten QA-Datenbank, acht Spieler, Top-8-Bracket,
Setzliste Alpha (1) bis Hotel (8)

**Vorbedingung:** Die Viertelfinals sind gespielt und bestätigt.

**Schritte:**
1. Playoffs starten (Top 8). Die Viertelfinals stehen auf 1–8, 4–5, 3–6, 2–7.
2. Die Favoriten gewinnen: 1, 4, 3 und 2 kommen weiter.
3. Halbfinal 2 lautet damit **Charlie (3) gegen Bravo (2)**.
4. Charlie — die **tiefer** gesetzte Nummer 3 — trägt über `POST /api/courses` mit
   `matchId` den Kurs ein.

**Erwartet:** Status 403. SPEC 8: „Den Kurs wählt der **höher gesetzte** Spieler“ — das wäre
die Nummer 2.
**Tatsächlich:** Status 201, der Kurs steht. Die App weist die Nummer 3 selbst als Wähler aus
(`pickerId`).

**Reproduktionsrate:** 2 von 2 Durchgängen, in beiden Szenarien derselbe Zustand.

**Beleg:** Testfälle TC-23 und TC-24 aus `scripts/qa/qa4-playoffs.mjs`.
```
FAIL  TC-23  Setznummern stehen auch im Halbfinal
      tatsächlich: Slot 1: home null / away null · Slot 2: home null / away null
FAIL  TC-24  Im Halbfinal wählt der höher gesetzte Spieler den Kurs (SPEC 8)
      erwartet: Setznummer 3 darf nicht → 403 (wählen darf 2)
      tatsächlich: Status 201 · Kurs wurde angelegt
      App meldet als Wähler: Setznummer 3
```

**Ursache:** `startPlayoffs()` legt nur die **erste** Runde mit `home_seed`/`away_seed` an; die
späteren Paarungen entstehen als leere Plätze. `fillNextRounds()` trägt dort anschliessend nur
`home_id` und `away_id` nach, nicht die Setznummern. Beide Stellen, die über die Kurswahl
entscheiden, fallen ohne Setznummer auf den Heim-Slot zurück:

```ts
// api/_lib/playoffs.ts, view()
pickerId: row.home_seed !== null && row.away_seed !== null
  ? (row.home_seed <= row.away_seed ? row.home_id : row.away_id)
  : row.home_id,

// api/courses/index.ts
const picker = match.home_seed !== null && match.away_seed !== null && match.away_seed < match.home_seed
  ? match.away_id : match.home_id
```

Im Heim-Slot steht der Sieger des früheren Viertelfinal-Slots — und das ist nicht der höher
gesetzte Spieler. Im Halbfinal 2 trifft der Sieger aus 3–6 (Heim) auf den Sieger aus 2–7
(Gast): setzt sich die 2 durch, wie erwartet, wählt trotzdem der andere. Dasselbe gilt im
Final und nach jedem Upset im oberen Viertelfinal.

**Tragweite:** Der Kursvorteil ist in dieser Liga das einzige Privileg der besseren Platzierung
im Playoff. Es fällt nicht auf, weil die Bracket-Ansicht ab dem Halbfinal gar keine
Setznummern mehr anzeigt — auch sie liest `seed`.

**Vorschlag:** In `fillNextRounds()` die Setznummer des Siegers mitschreiben (sie steht im
Viertelfinal-Match, aus dem er kommt). Dann greifen Kurswahl, Anzeige und jede spätere Regel
wieder auf die echte Setzliste zu, und der Rückfall auf den Heim-Slot bleibt nur für den Fall,
dass wirklich keine Nummer bekannt ist.

**Status: behoben am 12.11.** Die Setznummer reist mit, und die Kurswahl ist zugleich aus
dem Feld genommen worden — im Playoff trägt der Admin den Kurs ein. Einzelheiten und Beleg
in Abschnitt 2d.

---

### BUG-11: Sobald der Final entschieden ist, lässt sich nichts mehr korrigieren

**Schwere:** Mittel
**Bereich:** Playoffs / Verwaltung

**Vorbedingung:** Der Final ist entschieden, die Saison steht damit auf `finished`.

**Schritte:**
1. Final zu Ende spielen (oder im Stechen entscheiden).
2. Als **Admin** `PATCH /api/matches/<final>` mit `{ "winnerId": "<der andere>" }` schicken.

**Erwartet:** Status 200. SPEC 9 zählt ausdrücklich auf, dass der Admin Karten bestätigt und
korrigiert und Matches entscheidet; SPEC 8 gibt ihm das Überschreiben eines Weiterkommens.
**Tatsächlich:** Status 400, „Es läuft keine Saison.“

**Reproduktionsrate:** 2 von 2.

**Beleg:** Testfall TC-30 aus `scripts/qa/qa5-playoff-rest.mjs`.
```
FAIL  TC-30  Der Admin korrigiert ein Playoff-Resultat nach dem Final
      tatsächlich: Status 400 · Es läuft keine Saison. · Saison: finished
```

**Ursache:** `advanceBracket()` setzt die Saison auf `finished`, sobald der Final einen Sieger
hat. `api/matches/[id].ts` beginnt aber mit `currentSeason()`, und das sucht nur nach
`draft`, `active` oder `playoffs`:

```sql
WHERE status IN ('draft','active','playoffs')
```

Der Final schliesst damit im selben Moment die Tür hinter sich zu, in dem er entschieden wird.

**Tragweite:** Genau am empfindlichsten Punkt der Saison. Wird im Stechen der falsche Name
eingetragen — in diesem Durchgang ist mir das selbst passiert —, steht der falsche Champion
für immer fest. Betroffen ist alles, was an `currentSeason()` hängt, also auch
`/api/admin/players`: nach dem Final sind auch Handicaps und Spielerzustände eingefroren.
Die Kartenkorrektur (`/api/rounds/[id]`) arbeitet dagegen über `seasonById()` und bleibt
möglich.

**Vorschlag:** In `api/matches/[id].ts` die Saison über das Match auflösen (`season_id` steht
in der Zeile) statt über `currentSeason()`, oder `currentSeason()` für Admin-Zugriffe um
`finished` erweitern. Dasselbe Muster lohnt eine kurze Durchsicht überall dort, wo
`currentSeason()` einen Schreibzugriff bewacht.

**Status: behoben am 12.11.** Beides umgesetzt — und die Tür geht gar nicht mehr von selbst
zu: der entschiedene Final beendet die Saison nicht, das macht der Admin von Hand.
Einzelheiten und Beleg in Abschnitt 2d.

---

### BUG-12: Die abgeschlossene Saison verschwindet aus der Verwaltung

**Schwere:** Mittel
**Bereich:** Verwaltung / Saisonzustand
**Umgebung:** Oberfläche auf `http://localhost:5183` (QA-Datenbank), angemeldet als Admin

**Schritte:**
1. Als Admin in die Verwaltung gehen, Saison im Zustand `playoffs`.
2. „Saison abschliessen“ drücken.

**Erwartet:** Die Saison steht als „abgeschlossen“ da, mit dem Knopf „Archivieren“ — so ist
der Bildschirm auch geschrieben.
**Tatsächlich:** Die Verwaltung bietet „Saison anlegen“ an. Die abgeschlossene Saison ist
weg, und mit ihr jeder Weg zum Archivieren, zur Spielerliste und zu den Wochen.

**Reproduktionsrate:** 100 %.

**Ursache:** `api/seasons/index.ts` holt die Saison über `currentSeason()` — dieselbe
Abfrage wie bei BUG-11, dieselbe Lücke:

```sql
WHERE status IN ('draft','active','playoffs')
```

Die Oberfläche hat für `finished` einen eigenen Zweig mit dem Archivieren-Knopf. Der konnte
nie erscheinen, weil `data.season` in genau diesem Zustand `null` ist. Das galt schon
vorher: der Final machte die Saison selber zu, und ab da war die Verwaltung leer.

**Tragweite:** Archivieren ist der Übergang in die nächste Saison — dabei werden die
Indoor-Handicaps übernommen. Ohne diesen Knopf müsste der Zustand von Hand in der Datenbank
gesetzt werden.

**Behoben am 12.11.:** `show()` nimmt für Admins `adminSeason()`, für alle anderen
`currentSeason()`. Der Admin sieht die abgeschlossene Saison also weiter, die Spieler nicht
— für sie ist die Liga vorbei, bis die nächste anfängt.

**Nachgeprüft in der Oberfläche:** abschliessen → „abgeschlossen“ mit „Archivieren“ und
„Doch noch einmal öffnen“ → öffnen → wieder „Playoffs“.

---

## 4. Was geprüft wurde und hielt

| ID | Testfall | Ergebnis |
| --- | --- | --- |
| TC-01 | Runde anfangen, Playing Handicap aus Index/Slope/CR/Par | PASS |
| TC-02 | Abgeben ohne Foto wird abgelehnt | PASS |
| TC-03 | Sich selbst als Zähler wählen wird abgelehnt | PASS |
| TC-04 | Zähler ausserhalb der Saison wird abgelehnt | PASS |
| TC-05 | 0 Schläge, 21 Schläge, Loch 19 werden abgelehnt | PASS |
| TC-06 | Ein Versuch pro Woche: zweites Anfangen gibt dieselbe Karte | PASS |
| TC-07 | Stableford auf Par 5 mit einem Vorgabeschlag | PASS |
| TC-08 | Abgabe nach Deadline | **FAIL — BUG-01** |
| TC-09 | Bestätigen durch den gewählten Zähler | PASS |
| TC-10 | Eigene Karte nach Bestätigung ändern → 409 | PASS |
| TC-11 | Zweimal bestätigen → 409 | PASS |
| TC-12 | Stableford-Obergrenze 6 | **FAIL — BUG-05** |
| TC-13 | Kurs 5199 m → 400, doppelter Stroke-Index → 400, gleicher Name → 409 | PASS |
| TC-14 | Überlappende Wochenfenster → 409 | PASS |
| TC-15 | Saison mit abgegebener Karte löschen → 409 | PASS |
| TC-16 | Unbekannte Adresse und falsches Passwort geben dieselbe Antwort | PASS |
| TC-17 | Registrierung ohne gültigen Liga-Code → 400 | PASS |
| TC-18 | Unsinnige IDs → sauberer Fehler | **FAIL — BUG-06** |
| TC-H1 | Eichphase: Woche 2 auf dem Startwert | **FAIL — BUG-02** |
| TC-H2 | Bewegung höchstens ±2.0 pro Runde | **FAIL — BUG-04** |
| TC-19 | Playoffs starten: Bracket 1–8, 4–5, 3–6, 2–7 (Top 8) | PASS |
| TC-20 | Kurs im Viertelfinal: beide Spieler bekommen 403 | PASS (nach dem Fix von BUG-10) |
| TC-20b | Der Admin trägt den Playoff-Kurs ein (viermal 201) | PASS |
| TC-21 | Matchplay-Resultat aus den Karten gerechnet (alle vier 3&2) | PASS |
| TC-22 | Sieger treffen in der eigenen Bracket-Hälfte zusammen | PASS |
| TC-23 | Setznummern stehen auch im Halbfinal | PASS (vorher FAIL — BUG-10) |
| TC-24 | Kurs im Halbfinal: beide Spieler bekommen 403 | PASS (vorher FAIL — BUG-10) |
| TC-25 | Sieger in den Final, Verlierer ins Spiel um Platz 3 | PASS |
| TC-26 | Schläge nach vollem Handicap-Unterschied (20 gegen 10 → 7&5) | PASS |
| TC-27 | Gleichstand nach 18 Löchern: kein Sieger, wartet aufs Stechen | PASS |
| TC-28 | Stechen trägt nur ein, wer mitspielt (Unbeteiligter → 403) | PASS |
| TC-29 | Stechen entscheidet, Champion steht, Saison bleibt offen | PASS |
| TC-30 | Admin korrigiert ein Playoff-Resultat nach dem Final | PASS (vorher FAIL — BUG-11) |
| TC-31 | Saison abschliessen: Spieler 403, Admin 200 | PASS |
| TC-32 | Finalist in abgeschlossener Saison: 400 | PASS |
| UI-01 | Anmelden, Liga-Bildschirm, Tabelle | PASS (mit BUG-09) |
| UI-02 | Wochenbildschirm: Kurs, Regeln, Countdown, „0 von 3 abgegeben“ | PASS |
| UI-03 | Score-Eingabe: Stepper, Brutto-Summe gross, Punkte je Loch | PASS |
| UI-04 | „Abgeben“ bleibt gesperrt ohne Foto und Zähler (Opacity 0.45, `not-allowed`) | PASS |
| UI-05 | Zähler-Auswahl lesbar | **FAIL — BUG-07** |
| UI-06 | Keine Fehler in der Browser-Konsole | PASS |
| UI-07 | Playoff-Bracket: „Kurs eintragen“ nur beim Admin, nicht beim Spieler | PASS |
| UI-08 | Saison abschliessen, archivieren, wieder öffnen | PASS (vorher FAIL — BUG-12) |

Ausserdem grün: die vorhandenen 128 Unit-Tests (`npm test`) und `npm run typecheck`.

Bemerkenswert sauber gelöst: die Fensterprüfung beim Anfangen einer Karte, der Schutz gegen
das Löschen einer gespielten Saison, das Ersetzen eines Kurses mit bereits abgegebenen Karten,
die Gleichbehandlung von unbekannter Adresse und falschem Passwort, und dass eine Ablehnung
die Lochliste wirklich leert.

---

## 5. Was dieser Durchgang nicht abdeckt

- **Playoffs** sind seit dem 12. November durchgespielt (Abschnitte 2c und 2d) — bis auf
  zwei Punkte: das **kampflose Weiterkommen**, wenn ein Match nicht zustande kommt
  (`walkover`), und ein Playoff mit **Top 4** statt Top 8. Beim Walkover ist die Setznummer
  neuerdings auch in den späteren Runden bekannt; dass er den Richtigen weiterschickt, ist
  damit wahrscheinlicher, aber nicht geprüft.
- **Terminplaner** (4 Zusagen, Slotdauer, Überlappung, .ics-Export).
- **Clubhaus** (Themen, Antworten, Reaktionen, Kommentare an der Karte).
- **Mails** (Brevo war im Test abgeschaltet, `MAIL_IN_DEV=0`): Erinnerung um 06:00,
  Bestätigungsanfrage, Ablehnung, Passwort zurücksetzen. Auch der Cron-Weg
  (`api/cron/reminders.ts`, `CRON_SECRET`) ist ungeprüft.
- **Badges**, **Scorecard aus dem Foto lesen** (`api/_lib/readScorecard.ts`),
  **GolfCourseAPI**-Abfrage inklusive Tagesbudget.
- **PWA / Offline**, Installation auf dem Handy.
- **Gleichzeitigkeit**: zwei Geräte an derselben Karte, zwei Admins an denselben
  Einstellungen, zweimal dasselbe Abgeben im selben Moment.
- **Saison 2 / Archiv**, Liga pausieren und Wochen verschieben mit bereits gespielten Wochen.
- **Nachzügler und Ausgeschiedene** (`joinedWeek`, `status = withdrawn`) in Tabelle und
  Playoff-Seeding.

---

## 6. Empfehlung

**Vor dem Start der Liga zu beheben:** BUG-03 (Datenverlust-Falle), BUG-01 (Deadline) und
BUG-02 (Eichphase) — **am 11. November erledigt**, siehe Abschnitt 2b.

**Vor Woche 1 zu klären waren:** BUG-04 und BUG-05, beides Abweichungen zwischen SPEC und
Code, die rückwirkend nicht mehr sauber zu korrigieren gewesen wären — **am 11. November
aufgelöst**, BUG-04 mit einer bewussten Regeländerung in SPEC 6.

**Vor den Playoffs zu beheben waren:** BUG-10 und BUG-11 — **am 12. November erledigt**,
siehe Abschnitt 2d, beide mit einer bewussten Regeländerung in SPEC 8: den Kurs trägt im
Playoff der Admin ein, und die Saison endet erst, wenn der Admin sie abschliesst.

**Reihenfolge der Behebung:** ~~BUG-03 → BUG-01 → BUG-02 → BUG-04 → BUG-05~~ (11.11.) →
~~BUG-10 → BUG-11 → BUG-12~~ (12.11.) → BUG-07 → BUG-06 → BUG-08 → BUG-09.

**Freigabereife:** Die Grundwege — Konto, Saison, Woche, Kurs, Karte, Bestätigung, Tabelle —
tragen, und seit dem 12. November auch der Playoff-Weg von der Setzliste bis zum Champion:
Bracket, Matchplay-Rechnung, Vorgabeschläge, Stechen und Saisonabschluss stimmen. Offen sind
nur noch die vier kleineren Befunde BUG-06 bis BUG-09 — keiner davon rührt an ein Resultat.
Grundsaison und Playoffs halte ich damit für spielbar; ungetestet bleibt im Playoff das
kampflose Weiterkommen und ein Bracket mit Top 4.

---

## 7. Wie die Tests laufen

```bash
npm run db:test            # Testdatenbank anlegen, Schema einspielen
node scripts/seed-test.mjs # drei Konten, Entwurfs-Saison, zehn Wochen
npm run dev:test           # Dev-Server auf Port 5181 gegen die Testdatenbank
```

Die drei Harness-Skripte dieses Durchgangs liegen in `scripts/qa/` und sprechen nur
`http://localhost:5181` an — die Liga-Datenbank können sie nicht erreichen. Sie lassen sich
nach einer Behebung unverändert erneut laufen lassen:

```bash
node scripts/seed-test.mjs && node scripts/qa/qa1.mjs   # Aufbau + Grundprüfungen
node scripts/qa/qa2.mjs                                 # Regression für BUG-01, BUG-05, BUG-06
node scripts/seed-test.mjs && node scripts/qa/qa3.mjs   # Regression für BUG-02, BUG-04
```

Der Playoff-Durchgang läuft gegen eine **zweite** Testdatenbank, damit er sich nicht mit dem
Durchklicken in `wintigolf_test` ins Gehege kommt — der Durchgang dauert gut zehn Minuten und
muss seine eigenen Daten die ganze Zeit wiederfinden:

```bash
node scripts/qa/make-qa-db.mjs                          # legt wintigolf_qa an, schreibt .env.qa
npx vite --mode qa --port 5190                          # Dev-Server auf dieser Datenbank
```

```bash
node scripts/qa/seed-playoffs8.mjs && QA_BASE=http://localhost:5190 node scripts/qa/qa4-playoffs.mjs
```

`qa4-playoffs.mjs favoriten` spielt dasselbe Bracket mit den Favoriten-Siegern 1, 4, 3, 2 —
das ist die Stellung, in der BUG-10 sichtbar wurde. `qa5-playoff-rest.mjs` setzt direkt auf
den Lauf von `qa4` auf: es korrigiert in der **abgeschlossenen** Saison das Final-Resultat
(TC-30), prüft, dass ein Spieler das nicht kann (TC-32), und legt für das Stechen durch einen
Unbeteiligten (TC-28) eine frische Saison an. Reihenfolge also:

```bash
node scripts/qa/seed-playoffs8.mjs && node scripts/qa/qa4-playoffs.mjs
node scripts/qa/qa5-playoff-rest.mjs
```
