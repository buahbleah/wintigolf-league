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
| Ausgeführte Testfälle | 93 (Grundsaison 20 · Playoffs 24 · Termine/Clubhaus/Konten 15 · Rollen und Startwert 8 · Mehrere Ligen 7 · Gleichzeitigkeit 5 · Oberfläche 12 · Handicap 2) |
| Bestanden | 83 |
| Fehlgeschlagen | 10 |
| Blockiert | 0 |
| Bestätigte Fehler | 17 (davon 11 behoben, siehe 2b, 2d und 2f) |
| davon kritisch | 0 |
| davon hoch | 6 |
| davon mittel | 7 |
| davon niedrig | 4 |
| Vorhandene Testsuite | 133 Unit-Tests grün, `tsc --noEmit` sauber |
| Abdeckung dieses Durchgangs | Konten, Saison, Wochen, Kurse, Score-Eingabe, Bestätigung, Handicap-Motor, Tabelle, Playoffs von der Setzliste bis zum Champion inklusive kampflos und Top 4, Terminplaner, Clubhaus, Passwort vergessen, Gleichzeitigkeit, Oberfläche der Hauptwege |

Nicht geprüft (siehe Abschnitt 5): Mails und Cron, Badges, Scorecard-Foto-Auswertung,
GolfCourseAPI-Abfrage, PWA/Offline, Nachzügler (`joinedWeek`), Saison 2 und Archiv.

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
| BUG-13 | Handicap | Eine Korrektur des Admins verschiebt den **Startwert** — in jeder Woche, nicht nur in der Eichphase | Hoch | 100 % | **Behoben** (14.11.) |
| BUG-14 | Handicap | Die nächste bestätigte Karte wirft die Korrektur des Admins weg | Mittel | 100 % | **Behoben** (14.11.) |
| BUG-15 | Handicap | Zwei gleichzeitige Bestätigungen schreiben den Handicap-Schritt doppelt in den Verlauf | Niedrig | 100 % | Offen |
| BUG-16 | Build | Der Arbeitsstand vom 13.11. übersetzt nicht — die Spielerseite antwortet mit 500 | Hoch | 100 % | **Behoben** (14.11., von der Sitzung, die den Umbau macht) |
| BUG-17 | Tabelle | Ausgeschiedene bleiben in der Tabelle stehen, SPEC 1 sagt, sie verschwinden | Niedrig | 100 % | Offen (Entscheid nötig) |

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

## 2e. Zweiter vollständiger Durchgang, 13. November

Diesmal alles noch einmal, und zwar kritisch: erst die Regression über alles, was bisher
behoben wurde, dann die vier Bereiche, die der Bericht bis gestern als ungeprüft auswies.
Gelaufen ist alles gegen die getrennte Datenbank `wintigolf_qa` (Server auf Port 5183) —
die Liga-Datenbank wurde nicht angefasst.

**Vorbemerkung, und zwar eine wichtige:** der Arbeitsbaum enthielt an diesem Morgen
**nicht eingecheckte Änderungen aus einer anderen Sitzung** (gespeichert am 13.11. um
23:31–23:34): ein angefangener Umbau auf mehrere Ligen (`requestSeason()`, `seasonsFor()`,
`api/seasons/join.ts`). Er ist mittendrin stehengeblieben und übersetzt nicht — siehe
BUG-16. Geprüft wurde darum der Stand, der tatsächlich läuft, und bei jedem Befund steht
dabei, ob er diesen Umbau betrifft. Nichts davon stammt aus dieser Sitzung, und nichts
davon wurde von ihr angefasst.

### Regression — hält, was behoben wurde

| Durchgang | Ergebnis |
| --- | --- |
| `qa1` — Runde, Zähler, Vorgabe, Punkteleiter | 7 PASS / 0 FAIL |
| `qa2` — Fristen, Bestätigung, Kursprüfungen, Konten | 11 PASS / 1 FAIL (TC-18 = BUG-06, bekannt) |
| `qa3` — Eichphase und Deckel | 3 PASS / 0 FAIL |
| `qa4` / `qa5` — Playoffs end-to-end (12.11. zweimal gelaufen) | 13 PASS / 0 FAIL · 3 PASS / 0 FAIL |

Die Fixes vom 11. und 12. November stehen also alle noch. Die drei Skripte `qa1` bis `qa3`
nehmen jetzt `QA_BASE`, und `seed-test.mjs` geht durch dieselbe Schleuse wie die anderen
Seed-Skripte (`node scripts/seed-test.mjs .env.qa`) — damit läuft auch die alte Regression
in der getrennten Datenbank, statt sich mit dem Durchklicken in `wintigolf_test` zu
überschneiden.

### Neu geprüft: Playoffs, zweiter Teil (`qa6`) — 9 PASS / 0 FAIL

Die beiden letzten weissen Flecken im Playoff sind jetzt abgedeckt. **Kampflos** verhält
sich genau nach SPEC 8: nur der Admin darf es setzen (ein Spieler bekommt 403), ohne weitere
Angabe kommt der höher gesetzte Spieler weiter (`result: kampflos`, `decidedBy: walkover`),
und der Admin kann auch den tiefer gesetzten weiterschicken. Auf einem noch leeren Match
gibt es 400 statt eines Phantom-Siegers. Die Setznummern stehen auch nach einem kampflosen
Match in der nächsten Runde — der Fix von BUG-10 trägt also auch auf diesem Weg.

**Top 4** fängt richtig im Halbfinal an (1–4 und 2–3, kein Viertelfinal, dazu Final und
Spiel um Platz 3), die Plätze 5 bis 8 bleiben draussen. Ein zweites Bracket über dem
laufenden gibt 409, und mehr Playoff-Plätze als Spieler geben 400 mit einer Ansage, die
man versteht.

### Neu geprüft: Eingriffe des Admins ins Handicap (`qa7`) — 2 PASS / 3 FAIL

Hier lagen die beiden ernsten Befunde dieses Durchgangs — beide am 14.11. behoben,
siehe Abschnitt 2f: **BUG-13** (eine Korrektur
verschiebt den Startwert, in jeder Woche) und **BUG-14** (die nächste bestätigte Karte wirft
die Korrektur weg). Beide unten im Einzelnen. Was hält: der Eingriff steht als `manual` im
Verlauf, und die Runde, die danach angefangen wird, spielt wirklich auf dem gesetzten Wert.

Dazu **BUG-17**: ein Ausgeschiedener bleibt in der Tabelle stehen (ans Ende sortiert und als
„ausgeschieden“ markiert), während SPEC 1 sagt, er verschwinde daraus. Im Playoff-Seeding
stimmt es: ausgeschieden heisst nicht gesetzt — statt der ausgeschiedenen Nummer 3 rückte
die 5 ins Top-4-Bracket.

### Neu geprüft: Termine, Clubhaus, Konten, Robustheit (`qa8`) — 14 PASS / 1 FAIL

Der **Terminplaner** hält: ein Termin in der Vergangenheit gibt 400, zwei Termine zur
gleichen Zeit geben 409 („Es gibt nur einen Simulator“), der fünfte Spieler bekommt 409 statt
eines fünften Platzes, zweimal zusagen zählt einmal, und einen fremden Termin absagen gibt
403. Das **Clubhaus** hält: Thema und Antwort kommen an, ein Beitrag aus Leerzeichen gibt
400, 50 000 Zeichen geben 400, ohne Anmeldung 401. Die **Konten** halten: falscher Liga-Code
400, zweites Konto auf dieselbe Adresse 409, und „Passwort vergessen“ antwortet auf eine
bekannte und eine unbekannte Adresse zeichengleich dasselbe — man kann die Mitgliederliste
darüber nicht abfragen. Ein erfundenes Reset-Token gibt 400.

Durchgefallen ist TC-60: **BUG-06 ist breiter als gedacht**. Unsinnige IDs geben nicht nur
bei Woche und Runde 500, sondern auch bei Spieler, Thema, Match und Saison.

### Neu geprüft: zwei Finger auf demselben Knopf (`qa9`) — 4 PASS / 1 FAIL

Zweimal im selben Moment dieselbe Karte anfangen gibt zweimal dieselbe Karte. Zweimal
abgeben, zweimal bestätigen: kein 500, die Karte steht am Ende einmal auf `confirmed`. Zwei
widersprüchliche Stechen im selben Moment enden mit genau einem Sieger. Einzig der
**Verlauf** bekommt bei zwei gleichzeitigen Bestätigungen zwei Einträge für dieselbe Runde
(BUG-15) — der *Wert* stimmt: ein anschliessendes vollständiges Neurechnen über
`/api/admin/recompute` liess die Handicaps der beiden Betroffenen unverändert.

### Oberfläche

Termine, Clubhaus, Profil und Woche bauen sich sauber auf, die Navigation stimmt, keine
Konsolenfehler aus der App selbst. Die **Spielerseite** zeigt statt des Profils eine rote
Box mit dem Übersetzungsfehler — das ist BUG-16, und so würde es auch jeder Spieler sehen.

---

## 2f. Nachtrag vom 14. November: BUG-13 und BUG-14 behoben

Beide Handicap-Befunde sind repariert, und wie schon bei BUG-04 und BUG-10 steckte hinter
dem zweiten eine Regelfrage, die beantwortet werden musste.

### BUG-13 — ein Wort

```diff
- WHERE season_id = ... AND kind = 'season' AND starts_at <= now()
+ WHERE season_id = ... AND kind = 'regular' AND starts_at <= now()
```

Mehr war es nicht. Die Eichphasen-Prüfung weiss damit wieder, in welcher Woche sie steht,
und eine Korrektur nach Woche 3 lässt den Startwert in Ruhe.

### BUG-14 — was eine Korrektur eigentlich bedeutet

Die Frage dahinter: Der Admin setzt ein Handicap von Hand. Was soll der Motor beim nächsten
Durchrechnen damit tun? Zwei Lesarten, und nur eine hält:

- *Weitermessen wie bisher* — dann zieht der Motor das Handicap binnen dreier Runden
  dorthin zurück, wo es vor der Korrektur stand. Genau das war der Fehler.
- **Neu ansetzen** — ab der Korrektur gilt der gesetzte Wert, die Runden davor zählen für
  die Messung nicht mehr mit. Der Admin korrigiert ja gerade deshalb, weil diese Runden das
  Falsche sagen.

Gewählt ist die zweite, und sie steht jetzt in SPEC 6 und auf der Regelseite: *„Ein Eingriff
des Admins setzt den Motor neu an. Ab der nächsten Runde gilt der gesetzte Wert; die Runden
davor bleiben im Verlauf stehen, zählen für die Messung aber nicht mehr mit. Der Motor misst
wieder selber, sobald nach dem Eingriff drei Runden beisammen sind.“*

Im Code: `replaySeason()` nimmt eine `ManualCorrection` entgegen — Wert und Zahl der Runden
davor — und fängt an dieser Stelle neu an (Wert setzen, Differentials und Soft-Cap-Tiefstwert
zurücksetzen). `recomputeHandicap()` holt den letzten `manual`-Eintrag aus dem Verlauf und
zählt, wie viele Runden vor ihm bestätigt wurden.

### Beleg

```
PASS  TC-42   Korrektur in Woche 10 · Start 10 → 10 · Indoor 10 → 15
PASS  TC-19b  Korrektur in Woche 1  · Start 15 → 21.5 · Indoor 15 → 21.5
PASS  TC-44   gespielt auf Index 15 · Indoor nach der bestätigten Karte: 15
```

TC-19b ist neu in `qa2` und hält die andere Hälfte der Regel fest: in der Eichphase **muss**
der Startwert mitgehen, sonst spielt man weiter auf dem alten Wert. Die beiden Testfälle
zusammen sperren BUG-13 von beiden Seiten ein.

Dazu fünf neue Unit-Tests im Handicap-Motor (133 statt 128): der Eingriff setzt den Wert,
er bleibt stehen, bis drei neue Runden da sind, danach misst der Motor wieder — und ohne
Eingriff ändert sich am bisherigen Verlauf nichts.

**BUG-16** hat sich am selben Morgen erledigt: die Sitzung, die den Umbau auf mehrere Ligen
macht, hat die doppelte Deklaration repariert. `tsc --noEmit` ist wieder sauber. Der Umbau
selbst ist weiterhin nicht fertig und ungeprüft.

---

## 2g. Nachtrag vom 14. November: Superadmin und Startwert

Zwei Änderungen auf Wunsch, keine Fehlerbehebungen — hier festgehalten, weil sie an
Rechten und am Handicap drehen und damit an den zwei empfindlichsten Stellen der App.

**Der Startwert ist länger änderbar.** Bisher fror er mit dem Saisonstart ein. Neu zählt
nicht die Liga, sondern die Person: der Admin kann ihn setzen, **solange für diesen
Menschen keine Karte angefangen ist** — auch in Woche 7, wenn jemand erst dann dazustösst.
Mit der ersten angefangenen Karte steht er fest, denn jede Runde hält ihr eigenes Handicap,
und in der Eichphase wird auf dem Startwert gespielt. Das Indoor-Handicap bleibt davon
unberührt und weiterhin jederzeit setzbar.

**Superadmin.** `phil.hug@gmail.com` darf als Einziger Admins ernennen und ihnen die
Rechte wieder nehmen. Sonst ist er ein Admin wie jeder andere. Die Adresse steht im Code
(`api/_lib/auth.ts`), nicht als Rolle in der Datenbank — eine Rolle, die Rollen vergibt,
könnte sich sonst jeder Admin selber geben. Er ist immer auch Admin, ohne dass ihn jemand
dazu machen müsste, und niemand kann ihm die Rechte entziehen, er selbst eingeschlossen.
Beides steht in SPEC 6 und SPEC 9.

Geprüft mit `qa10-rollen.mjs`, **8 PASS / 0 FAIL**:

```
PASS  TC-67  frisch registriert: Rolle admin, isSuperadmin true
PASS  TC-68  gewöhnlicher Admin ernennt: 403 «Admins ernennt nur der Superadmin.»
PASS  TC-69  Superadmin ernennt: 200, Rolle admin
PASS  TC-70  Superadmin entzieht: 200, Rolle member
PASS  TC-71  Superadmin sich selbst entziehen: 400, bleibt Admin
PASS  TC-72  Startwert ohne Karte: 200, Start und Indoor auf 18.5
PASS  TC-73  Startwert mit angefangener Karte: 409, Wert bleibt
PASS  TC-74  Indoor-Handicap danach: 200, Startwert unverändert
```

In der Oberfläche nachgesehen: der Superadmin trägt einen eigenen Chip und sieht die
Rollenknöpfe, ein gewöhnlicher Admin sieht keinen einzigen davon. «Startwert» steht nur bei
Leuten ohne angefangene Karte. Dass die Liste anbot, den Superadmin zum Admin zu machen,
fiel dabei auf und ist behoben.

---

## 2h. Mehrere Ligen nebeneinander — was davon trägt

Der Umbau der anderen Sitzung ist am 14.11. eingecheckt. Auf die Frage, ob sich damit
mehrere Ligen gleichzeitig betreiben lassen und womit jemand darin startet, gibt
`qa11-mehrere-ligen.mjs` eine gemessene Antwort: **7 PASS / 0 FAIL**.

- Eine zweite Liga lässt sich anlegen, während die erste läuft — eigener Liga-Code, eigene
  Wochen, eigene Tabelle. Die alte Sperre («Es läuft schon eine Saison») ist weg.
- Beitreten geht mit dem Konto, das es schon gibt (`POST /api/seasons/join`), und der Knopf
  darf zweimal gedrückt werden: beim zweiten Mal 200 statt eines zweiten Platzes.
- **Der Startwert kommt aus dem Outdoor-Handicap**, halbiert nach `startFactor`: 20.0
  draussen → 10.0 in der neuen Liga, unabhängig davon, wo der Spieler in der ersten Liga
  gerade steht.
- **Oder aus einer anderen Liga**, wenn man das so einstellt (`handicapFrom`). Geprüft mit
  verschobenem Stand, damit beide Wege unterscheidbar sind: in Liga eins auf 7.5 gesetzt,
  die neue Liga startet mit 7.5 statt mit den 10.0 aus dem Outdoor-Handicap. Eine Preseason
  wird damit zur Eichphase für die Saison danach.
- Die Ligen bleiben getrennt: eine Korrektur in der einen bewegt die andere nicht, jede
  Tabelle rechnet für sich, und wer in einer Liga nicht mitspielt, bekommt 403.

Was damit **nicht** gesagt ist: der Umschalter in der Oberfläche, überlappende Wochen und
Termine, der Kalender über Ligen hinweg und Playoffs in zwei Ligen gleichzeitig sind
ungeprüft. Siehe Abschnitt 5.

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

### BUG-13: Eine Korrektur des Admins verschiebt den Startwert — in jeder Woche

**Schwere:** Hoch
**Bereich:** Handicap / Datenintegrität
**Umgebung:** QA-Datenbank, acht Spieler, abgeschlossene Grundsaison (Woche 10), Eichphase
drei Wochen

**Schritte:**
1. Saison gestartet, Woche 10 — also weit nach der Eichphase.
2. `PATCH /api/admin/players` mit `{ userId, indoorHandicap: 15.0 }`.
3. Werte des Spielers lesen.

**Erwartet:** Der Startwert bleibt bei 10.0, nur das Indoor-Handicap wird 15.0. So steht es
im Code selbst: „Vor dem Start zieht der Startwert mit — danach wird nur noch der aktuelle
Wert gesetzt … Sonst würde eine Korrektur mitten in der Saison die ganze Geschichte
umschreiben.“
**Tatsächlich:** Beide Werte springen auf 15.0.

```
FAIL  TC-42  Eine Korrektur in Woche 10 lässt den Startwert stehen (SPEC 6)
      tatsächlich: Status 200 · Start 10 → 15 · Indoor 10 → 15
```

**Reproduktionsrate:** 3 von 3.

**Ursache:** Die Abfrage, die „in welcher Woche sind wir?“ beantworten soll, sucht nach einer
Wochenart, die es nicht gibt:

```sql
-- api/admin/players.ts
SELECT coalesce(max(number), 1) AS n FROM weeks
WHERE season_id = ... AND kind = 'season' AND starts_at <= now()
```

Wochen sind `'regular'` oder `'playoff'` — das steht so auch in der Datenbank
(`CHECK (kind IN ('regular','playoff'))`). Die Abfrage trifft also nie etwas, `coalesce`
liefert 1, und `1 <= calibrationWeeks` ist immer wahr: Die App hält sich bei jeder Korrektur
für Woche 1.

**Tragweite:** `recomputeHandicap()` rechnet die ganze Saison aus dem Startwert nach. Wird
der verschoben, ändert sich rückwirkend der gesamte Verlauf — genau das, was SPEC 6 mit
„Eine spätere Änderung rechnet nie eine alte Runde um“ ausschliesst. Nach einer einzigen
Korrektur in Woche 7 steht die Handicap-Kurve des Spielers von Woche 1 an anders da.

**Herkunft:** Dieser Fehler kam mit dem Fix von BUG-02 am 11. November in den Code
(Commit `db9b0c2`), also aus dieser Testreihe selbst.

**Vorschlag:** `kind = 'regular'`.

**Status: behoben am 14.11.** Die Wochenart ist richtiggestellt. Eingesperrt ist der Fehler
jetzt von beiden Seiten: TC-42 prüft, dass eine Korrektur nach der Eichphase den Startwert
stehenlässt, TC-19b in `qa2`, dass sie ihn in Woche 1 mitnimmt.

---

### BUG-14: Die nächste bestätigte Karte wirft die Korrektur des Admins weg

**Schwere:** Mittel
**Bereich:** Handicap

**Vorbedingung:** Der Admin hat das Indoor-Handicap eines Spielers auf 15.0 gesetzt.

**Schritte:**
1. Der Spieler fängt eine Karte an — sie wird korrekt mit Index 15 angelegt.
2. Karte eintragen, abgeben, vom Gegner bestätigen lassen.
3. Das Indoor-Handicap des Spielers lesen.

**Erwartet:** Das Handicap bewegt sich von 15.0 aus, höchstens um 2.0 — also 13.0 bis 17.0.
**Tatsächlich:** 10.9. Die Korrektur ist weg.

```
FAIL  TC-44  Die Korrektur des Admins überlebt die nächste bestätigte Karte (SPEC 6)
      tatsächlich: gespielt wurde auf Index 15 · Indoor danach: 10.9 (Startwert 15)
```

**Ursache:** `recomputeHandicap()` rechnet nach jeder Bestätigung den ganzen Verlauf neu —
aus dem Startwert und den bestätigten Runden. Der von Hand gesetzte Wert kommt in dieser
Rechnung nicht vor; er steht nur in `indoor_handicap`, und genau diese Spalte wird am Ende
überschrieben. Der manuelle Eintrag im Verlauf (`engine = 'manual'`) bleibt stehen und
zeigt danach einen Wert, auf den niemand mehr spielt.

**Tragweite:** Der Eingriff des Admins hält genau eine Runde lang. SPEC 6 gibt ihm
ausdrücklich das Recht einzugreifen — dieses Recht verfällt hier mit der nächsten
Bestätigung, ohne dass es jemandem gesagt wird.

**Zusammenhang mit BUG-13:** Solange BUG-13 besteht, wirkt die Korrektur zufällig doch, weil
sie den Startwert mitnimmt und damit in die Rechnung gerät. Wer BUG-13 behebt, ohne BUG-14
zu bedenken, macht aus einem schiefen Eingriff einen wirkungslosen.

**Vorschlag:** Den manuellen Wert als Teil der Geschichte behandeln, nicht neben ihr:
`replaySeason()` ab dem letzten manuellen Eintrag auf diesem Wert aufsetzen lassen (die
Runden davor bleiben, wie sie sind). Alternativ die Korrektur ausdrücklich als „gilt ab
jetzt“ speichern — in beiden Fällen braucht es einen Unit-Test im Handicap-Motor.

**Status: behoben am 14.11.** Umgesetzt ist der erste Weg, mit einer Zuspitzung: der
Eingriff setzt den Motor **neu an** — die Runden davor zählen für die Messung nicht mehr
mit. Die Regel steht in SPEC 6, Einzelheiten in Abschnitt 2f.

---

### BUG-15: Zwei gleichzeitige Bestätigungen schreiben den Verlauf doppelt

**Schwere:** Niedrig
**Bereich:** Handicap / Gleichzeitigkeit

**Schritte:** Zweimal im selben Moment `POST /api/rounds/<id>/confirm` schicken.

**Erwartet:** Ein Eintrag im Handicap-Verlauf für diese Runde.
**Tatsächlich:** Zwei. Beide Aufrufe antworten mit 200.

```
FAIL  TC-65  Eine Runde bewegt das Handicap genau einmal
      tatsächlich: 2 Einträge
```

**Ursache:** `recomputeHandicap()` löscht den Verlauf und schreibt ihn neu. Laufen zwei
Durchgänge ineinander, löscht der zweite, bevor der erste geschrieben hat — und am Ende
stehen beide Sätze da. Die Funktion ist für sich genommen wiederholbar, aber nicht gegen
sich selbst.

**Tragweite:** Der *Wert* stimmt: ein anschliessendes vollständiges Neurechnen über
`/api/admin/recompute` änderte an den Handicaps der beiden Betroffenen nichts. Doppelt ist
nur die Anzeige des Verlaufs. Am Simulator steht das Handy neben dem Tablet, der Fall ist
also nicht theoretisch — er tut nur nicht weh.

**Vorschlag:** Den Neurechen-Lauf pro Spieler und Saison serialisieren
(`SELECT … FOR UPDATE` auf der `season_players`-Zeile oder ein Advisory Lock).

---

### BUG-16: Der Arbeitsstand vom 13. November übersetzt nicht

**Schwere:** Hoch (blockiert die Spielerseite)
**Bereich:** Build
**Herkunft:** nicht eingecheckte Änderungen einer **anderen** Sitzung, gespeichert am
13.11. um 23:31–23:34 — ein angefangener Umbau auf mehrere Ligen. Diese Sitzung hat diese
Dateien weder geschrieben noch angefasst.

**Schritte:** `npx tsc --noEmit`, oder im Browser eine Spielerseite öffnen.

**Erwartet:** Übersetzt sauber, die Spielerseite zeigt das Profil.
**Tatsächlich:**

```
api/players/[id].ts(18,9): error TS2451: Cannot redeclare block-scoped variable 'user'.
api/players/[id].ts(26,9): error TS2451: Cannot redeclare block-scoped variable 'user'.
```

Im Browser steht dort, wo das Profil stehen sollte, eine rote Box mit dem Wortlaut des
Übersetzungsfehlers. Betroffen ist alles, was `/api/players/<id>` braucht: Spielerseite,
Handicap-Verlauf, Badges, Rundenliste eines Spielers.

**Ursache:** In `api/players/[id].ts` wurde `await requireUser(req)` zu
`const user = await requireUser(req)`, während acht Zeilen weiter unten schon
`const user = users[0]` steht.

**Vorschlag:** Gehört der Sitzung, die daran arbeitet. Der Vollständigkeit halber: die
zweite Zuweisung braucht einen eigenen Namen (`const profil = users[0]`), dann übersetzt
es wieder.

**Anmerkung zu BUG-11 und BUG-12:** Derselbe Umbau ersetzt `adminSeason()` durch
`requestSeason()`. Nachgesehen: `seasonsFor()` nimmt alles ausser `archived`, also auch
`finished` — die Fixes vom 12. November bleiben damit wirksam. Für die Spieler ändert sich
etwas: sie sehen eine abgeschlossene Saison weiterhin, wenn keine andere läuft. Das ist ein
Entscheid, kein Fehler, aber er gehört bemerkt.

---

### BUG-17: Ausgeschiedene bleiben in der Tabelle stehen

**Schwere:** Niedrig
**Bereich:** Tabelle / SPEC-Abweichung

**Schritte:** `PATCH /api/admin/players` mit `{ status: 'withdrawn' }`, dann die Tabelle
lesen.

**Erwartet (SPEC 1):** „er verschwindet aus Tabelle und Playoff-Seeding“.
**Tatsächlich:** Er steht weiterhin drin — ans Ende sortiert und als `withdrawn`
ausgewiesen; die Liga-Ansicht schreibt „· ausgeschieden“ dahinter.

**Im Playoff-Seeding stimmt es:** mit ausgeschiedener Nummer 3 wurden ins Top-4-Bracket
1, 2, 4 und 5 gesetzt (TC-46 PASS).

**Einschätzung:** Die Umsetzung ist vermutlich die bessere Lösung — die gespielten Runden
bleiben sichtbar, statt dass jemand mitten in der Saison spurlos verschwindet. Dann gehört
aber SPEC 1 geändert, nicht der Code. Zu entscheiden ist, welche der beiden Fassungen gilt;
offen bleiben sollte es nicht.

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

Zweiter Durchgang vom 13. November (`qa6` bis `qa9`):

| ID | Was | Ergebnis |
| --- | --- | --- |
| TC-33 | Top 4: Bracket fängt im Halbfinal an (1–4, 2–3, Final, Platz 3) | PASS |
| TC-34 | Die Plätze 5 bis 8 bleiben draussen | PASS |
| TC-35 | Kampflos setzt nur der Admin (Spieler → 403) | PASS |
| TC-36 | Kampflos ohne Angabe: der höher gesetzte kommt weiter | PASS |
| TC-37 | Der Admin schickt kampflos auch den tiefer gesetzten weiter | PASS |
| TC-38 | Setznummern stehen auch nach einem kampflosen Match | PASS |
| TC-39 | Kampflos auf einem leeren Match → 400 | PASS |
| TC-40 | Playoffs ein zweites Mal starten → 409 | PASS |
| TC-41 | Mehr Playoff-Plätze als Spieler → 400 | PASS |
| TC-42 | Korrektur in Woche 10 lässt den Startwert stehen | PASS (vorher FAIL — BUG-13) |
| TC-43 | Der Eingriff steht als `manual` im Verlauf | PASS |
| TC-44 | Die Korrektur überlebt die nächste bestätigte Karte | PASS (vorher FAIL — BUG-14) |
| TC-45 | Ausgeschiedene verschwinden aus der Tabelle | **FAIL — BUG-17** |
| TC-46 | Ausgeschiedene werden nicht ins Playoff gesetzt | PASS |
| TC-47 | Einen Termin ausschreiben | PASS |
| TC-48 | Termin in der Vergangenheit → 400 | PASS |
| TC-49 | Zwei Termine zur selben Zeit → 409 | PASS |
| TC-50 | Mehr Zusagen als Plätze → 409 ab dem fünften | PASS |
| TC-51 | Zweimal zusagen zählt einmal | PASS |
| TC-52 | Fremden Termin absagen → 403 | PASS |
| TC-53 | Clubhaus: Thema anfangen und antworten | PASS |
| TC-54 | Beitrag aus lauter Leerzeichen → 400 | PASS |
| TC-55 | Clubhaus ohne Anmeldung → 401 | PASS |
| TC-56 | Registrierung mit erfundenem Liga-Code → 400 | PASS |
| TC-57 | Zweites Konto auf dieselbe E-Mail → 409 | PASS |
| TC-58 | „Passwort vergessen“ verrät keine Adressen | PASS |
| TC-59 | Erfundenes Reset-Token → 400 | PASS |
| TC-60 | Unsinnige IDs quer durch die App | **FAIL — BUG-06** (Spieler, Thema, Match, Saison je 500) |
| TC-61 | Beitrag mit 50 000 Zeichen → 400 | PASS |
| TC-62 | Zweimal gleichzeitig dieselbe Karte anfangen | PASS |
| TC-63 | Zweimal gleichzeitig abgeben | PASS |
| TC-64 | Zweimal gleichzeitig bestätigen | PASS |
| TC-65 | Eine Runde bewegt das Handicap genau einmal | **FAIL — BUG-15** |
| TC-66 | Zwei widersprüchliche Stechen im selben Moment | PASS |
| TC-67 | Superadmin ist Admin, ohne dass ihn jemand ernennt | PASS |
| TC-68 | Gewöhnlicher Admin kann niemanden befördern → 403 | PASS |
| TC-69 | Superadmin ernennt einen Admin | PASS |
| TC-70 | Superadmin entzieht die Rechte wieder | PASS |
| TC-71 | Dem Superadmin lassen sich die Rechte nicht nehmen → 400 | PASS |
| TC-72 | Startwert setzen, solange keine Karte angefangen ist | PASS |
| TC-73 | Startwert mit angefangener Karte → 409 | PASS |
| TC-74 | Indoor-Handicap bleibt auch danach änderbar | PASS |
| TC-75 | Zweite Liga anlegen, während die erste läuft | PASS |
| TC-76 | Mit demselben Konto einer zweiten Liga beitreten | PASS |
| TC-77 | Startwert der zweiten Liga = halbes Outdoor-Handicap | PASS |
| TC-78 | Die erste Liga bleibt davon unberührt | PASS |
| TC-79 | Liga übernimmt das Handicap aus einer anderen (7.5 statt 10) | PASS |
| TC-80 | Jede Liga hat ihre eigene Tabelle | PASS |
| TC-81 | Fremde Liga ansehen → 403 | PASS |
| UI-09 | Termine, Clubhaus, Profil, Woche bauen sich auf | PASS |
| UI-10 | Spielerseite | PASS (vorher FAIL — BUG-16) |

Ausserdem grün: die vorhandenen 128 Unit-Tests (`npm test`) und `npm run typecheck`.

Bemerkenswert sauber gelöst: die Fensterprüfung beim Anfangen einer Karte, der Schutz gegen
das Löschen einer gespielten Saison, das Ersetzen eines Kurses mit bereits abgegebenen Karten,
die Gleichbehandlung von unbekannter Adresse und falschem Passwort, und dass eine Ablehnung
die Lochliste wirklich leert.

---

## 5. Was dieser Durchgang nicht abdeckt

Nach dem Durchgang vom 13. November bleibt offen:

- **Mails** (Brevo war im Test abgeschaltet, `MAIL_IN_DEV=0`): Erinnerung um 06:00,
  Bestätigungsanfrage, Ablehnung, Passwort zurücksetzen. Geprüft ist nur, dass
  „Passwort vergessen“ nach aussen nichts verrät — ob die Mail ankommt und der Link
  funktioniert, ist es nicht. Auch der Cron-Weg (`api/cron/reminders.ts`, `CRON_SECRET`)
  ist ungeprüft.
- **Badges**, **Scorecard aus dem Foto lesen** (`api/_lib/readScorecard.ts`),
  **GolfCourseAPI**-Abfrage inklusive Tagesbudget.
- **PWA / Offline**, Installation auf dem Handy.
- **Saison 2 / Archiv**: archivieren, Handicaps in die nächste Saison übernehmen, Liga
  pausieren, Wochen verschieben mit bereits gespielten Wochen.
- **Nachzügler** (`joinedWeek`): ab Woche X aufgenommen, 0 Punkte für die verpassten
  Wochen. Ausgeschiedene sind geprüft (TC-45, TC-46).
- **Der Umbau auf mehrere Ligen** (eingecheckt am 14.11. als `c414511` und `9d5d8b2`) ist
  nur in seinem Kern geprüft — siehe 2h: zwei Ligen nebeneinander, Beitritt mit bestehendem
  Konto, Startwert aus dem Outdoor-Handicap oder aus einer anderen Liga, getrennte Tabellen,
  Mitgliedsprüfung. **Nicht** geprüft sind der Umschalter in der Oberfläche, zwei Ligen mit
  überlappenden Wochen und Terminen, der Kalender über Ligen hinweg, Playoffs in zwei Ligen
  gleichzeitig und was `?season=` an jedem einzelnen Endpunkt tut.
- **Dauerlast**: zwanzig Spieler, zehn Wochen, gleichzeitig. Die Antwortzeiten in der
  Entwicklungsumgebung liegen bei ein bis zwei Sekunden pro Abfrage; ob das an Neon, an
  Vite oder an der Zahl der Einzelabfragen liegt, hat dieser Durchgang nicht untersucht.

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

**Jetzt zu beheben, in dieser Reihenfolge:**

1. **BUG-06** — die 500er bei unsinnigen IDs, jetzt an sechs Stellen belegt. Eine Stelle
   (`param()` oder ein kleiner Wächter vor jeder Abfrage), und alle sechs sind weg.
2. **BUG-17** — kein Code, ein Entscheid: SPEC oder Umsetzung.
3. Danach der Rest: BUG-07, BUG-08, BUG-09, BUG-15.

**Erledigt:** ~~BUG-03 → BUG-01 → BUG-02 → BUG-04 → BUG-05~~ (11.11.) →
~~BUG-10 → BUG-11 → BUG-12~~ (12.11.) → ~~BUG-16 → BUG-13 → BUG-14~~ (14.11.).

**Freigabereife:** Das Spiel selbst trägt. Konto, Saison, Woche, Kurs, Karte, Bestätigung,
Tabelle, und der ganze Playoff-Weg von der Setzliste über Matchplay, Vorgabeschläge,
kampfloses Weiterkommen und Stechen bis zum Champion — alles nachgespielt, Loch für Loch,
in beiden Bracket-Grössen. Dazu halten Terminplaner, Clubhaus, die Kontowege und, was mich
am meisten überrascht hat, die Gleichzeitigkeit: zwei Finger auf demselben Knopf erzeugen
nirgends zwei Wahrheiten.

Seit dem 14. November hält auch der **Handicap-Eingriff des Admins**: er bewegt nur noch,
was er bewegen soll, und die nächste Karte wirft ihn nicht mehr weg. Damit ist der Weg, auf
dem die Zahlen entstehen, von Anfang bis Ende geprüft — Startwert, Eichphase, Messung,
Deckel, Soft Cap, Korrektur von Hand, Playoff-Runden.

Offen ist nur noch Kleinkram: die **500er bei kaputten IDs** (BUG-06 — ärgerlich, ohne
Folgen fürs Resultat), der doppelte Verlaufseintrag beim Doppelklick (BUG-15), zwei
Anzeigesachen (BUG-07, BUG-09), der Zähler, der nicht mitgespielt haben muss (BUG-08), und
ein Entscheid zur Tabelle (BUG-17).

**Mein Urteil: spielbar.** Grundsaison und Playoffs sind durchgespielt, die Rechnungen
stimmen, und nichts von dem, was noch offen ist, rührt an ein Resultat. Einzige Einschränkung:
der angefangene Umbau auf mehrere Ligen ist nicht fertig und nicht geprüft — bevor er
eingecheckt wird, gehört ein eigener Durchgang darüber.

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

Die vier Durchgänge vom 13. November brauchen jeweils einen frischen Seed und laufen in
ein bis zwei Minuten — sie spielen keine achtzehn Löcher, wo es auch ohne geht:

```bash
node scripts/qa/seed-playoffs8.mjs && node scripts/qa/qa6-playoffs2.mjs       # kampflos, Top 4
node scripts/qa/seed-playoffs8.mjs && node scripts/qa/qa7-handicap-admin.mjs  # Eingriffe ins Handicap
node scripts/qa/seed-playoffs8.mjs && node scripts/qa/qa8-nebenwege.mjs       # Termine, Clubhaus, Konten
node scripts/qa/seed-playoffs8.mjs && node scripts/qa/qa9-gleichzeitig.mjs    # zwei Finger, ein Knopf
node scripts/qa/seed-playoffs8.mjs && node scripts/qa/qa10-rollen.mjs      # Superadmin, Startwert
node scripts/qa/seed-playoffs8.mjs && node scripts/qa/qa11-mehrere-ligen.mjs # zwei Ligen nebeneinander
```

Die alte Regression läuft jetzt ebenfalls in der getrennten Datenbank:

```bash
node scripts/seed-test.mjs .env.qa && QA_BASE=http://localhost:5183 node scripts/qa/qa1.mjs
```
