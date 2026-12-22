# Wintigolf League — Spezifikation

Eine Liga für Indoor-Golf am Simulator (Garmin R50 mit GSPro). Zehn Wochen,
jede Woche ein anderer Kurs, Netto-Stableford gegen ein Handicap, das sich nach
jeder Runde bewegt. Danach Playoffs im Matchplay, best of three über drei
Neuner.

Dieses Dokument ist die Abmachung. Was hier steht, wird gebaut; was hier nicht
steht, wird nicht gebaut, ohne dass es vorher hier landet. Die Regelseite der
App speist sich aus denselben Werten.

---

## 1. Saison und Wochen

- Eine Saison hat **10 Spielwochen**, danach die Playoffs.
- Jede Woche hat ein eigenes Start- und Enddatum, frei verschiebbar. Pausen
  über Feiertage sind damit möglich, und der Admin kann die ganze Liga
  **pausieren** — alle Folgewochen rücken automatisch nach.
- Standardfenster: **Montag 00:00 bis Sonntag 23:59** (Europe/Zurich). Der
  Upload muss innerhalb des Fensters passieren.
- **Zwei Wochen gleichzeitig offen** (Einstellung `openWeeks`, Standard 2):
  Jede Woche läuft 14 Tage, es beginnt aber trotzdem jede Woche eine neue — die
  Fenster überlappen sich um eine Woche. Wer einen Kurs nicht schafft, holt ihn
  in der Folgewoche nach und spielt dann eben zwei Plätze. Der Takt bleibt: Woche
  3 beginnt sieben Tage nach Woche 2, egal wie lange die noch läuft. Die letzte
  Woche ragt dadurch über das Saisonende hinaus — gewollt, sonst hätte
  ausgerechnet sie als einzige kein Nachholfenster. Bei `openWeeks: 1` löst
  wie früher eine Woche die andere ab.
- Der Admin kann **Beginn und Einreichetermin jeder Woche auf die Minute
  setzen** und die ganze Saison auf einen anderen Start verschieben — auch
  wenn sie schon läuft. Die Wochen müssen dabei in der Reihenfolge ihrer
  Nummern stehen (Woche 3 beginnt nach Woche 2 und endet vor Woche 4), und ein
  Fenster lässt keine Karte draussen, die schon abgegeben wurde. Überlappen
  dürfen sie, solange `openWeeks` grösser als 1 ist — zu welcher Woche eine
  Runde gehört, entscheidet nicht der Zeitpunkt, sondern die Karte selbst: der
  Spieler wählt die Woche beim Anlegen.
- **Verpasste Woche = 0 Punkte.** Gewertet werden die **besten 8 von 10**
  Wochen, die zwei schlechtesten fallen weg.
- Eine Runde zählt nur über **18 Löcher**. Neun-Loch-Runden gibt es nicht.
- **Ein Versuch pro Woche.** Es zählt die erste abgeschlossene Runde.
- Wer in einer Woche später dazustösst, bekommt für die verpassten Wochen 0
  Punkte und spielt normal mit. Der Admin kann einen Nachzügler alternativ
  **ab einer bestimmten Woche** aufnehmen, dann zählen nur die restlichen.
- Scheidet jemand mitten in der Saison aus, markiert der Admin ihn als
  ausgeschieden: er verschwindet aus Tabelle und Playoff-Seeding, bleibt aber
  im Archiv mit allen gespielten Runden erhalten.

## 2. Kurse

- Jeder Spieler bestimmt **eine** Woche den Kurs. Welche Woche wem gehört,
  legt der Admin fest.
- **Deadline für die Kurswahl:** Sonntag 23:59 vor der eigenen Woche. Wer nicht
  liefert, dem wählt der Admin einen Kurs.
- Ein Kurs darf **pro Saison nur einmal** vorkommen.
- Pro Kurs wird erfasst: Name, gespieltes Tee, **Par und Stroke-Index für alle
  18 Löcher**, **Course Rating**, **Slope Rating** und die Länge in Metern.
- **Kurslänge muss zwischen 5200 und 6300 Metern liegen** (Grenzen im
  Admin-Menü änderbar). Die App lehnt einen Kurs ausserhalb ab.
- Course Rating und Slope kommen aus GSPro. Fehlen sie dort, holt die App sie
  über die GolfCourseAPI für den echten Kurs. Gibt es auch dort nichts, muss
  ein anderer Kurs gewählt werden — eine Woche ohne echtes Rating wird nicht
  gespielt.
- Sobald eine Woche freigeschaltet ist, sehen alle die Kursvorschau mit Par,
  Stroke-Index und den verbindlichen Einstellungen.

## 3. Spielregeln am Simulator

Diese Werte stehen in der App bei jeder Woche und sind im Admin-Menü änderbar:

| Regel | Wert |
| --- | --- |
| Gimmie-Distanz | 1.2 m |
| Tee-Positionen | keine Änderungen, alle spielen dasselbe Tee |
| Wind | aus |
| Green Speed / Firmness | Standard |
| Mulligans | keine |
| Proberunden auf dem Wochenkurs | nicht erlaubt |
| Alleine spielen | nicht erlaubt (siehe 4) |

Ein Loch, das nicht fertig gespielt wird, gibt **0 Punkte**. Wird eine Runde
abgebrochen, geben alle Restlöcher 0 Punkte — die Runde zählt trotzdem als
eingereicht.

## 4. Runde einreichen und bestätigen

- Gespielt wird **immer zu zweit bis zu viert**, nie allein.
- Jeder trägt seine **eigene** Karte ein, Loch 1 bis 18, und lädt ein Foto des
  GSPro-Abschlussbildschirms hoch. Ein Foto genügt, wenn alle Namen darauf
  sichtbar sind.
- Beim Eintragen zeigt die App die Brutto-Summe gross an, damit Tippfehler
  sofort auffallen. Die Karte ist als Entwurf speicherbar, man kann also schon
  während der Runde Loch für Loch eintragen.
- Jeder wählt beim Einreichen einen **Zähler** aus den Mitspielern. Der
  bekommt die Karte samt Foto zur Freigabe.
- **Abgelehnt** heisst: die Karte muss neu eingetragen werden.
- Solange niemand bestätigt hat, erscheint die Runde als **unbestätigt** — sie
  zählt vorläufig in der Tabelle und ist als unbestätigt markiert. Der Admin
  kann anhand des Fotos selber bestätigen.
- Findet jemand in einer Woche keinen Mitspieler, gibt es 0 Punkte. Der Admin
  kann im Einzelfall eine **Einzelrunde freigeben** und sie selber bestätigen.
- Korrigiert der Admin eine bestätigte Karte, wird das sichtbar als **"vom
  Admin korrigiert"** markiert und das Handicap neu gerechnet.
- Alle Mitglieder sehen jede Karte Loch für Loch samt Foto.

## 5. Netto-Stableford

```
Course Handicap  = Handicap Index x (Slope / 113) + (Course Rating - Par)
Playing Handicap = Course Handicap x 100 %
```

Die Schläge werden nach **Stroke-Index** auf die Löcher verteilt. Punkte pro
Loch nach Netto-Ergebnis: Doppelbogey oder schlechter 0 · Bogey 1 · Par 2 ·
Birdie 3 · Eagle 4 · Albatros 5 · darüber 6.

Wer exakt auf sein Handicap spielt, kommt auf 36 Punkte — unabhängig vom Par
des Kurses. Deshalb ist das die Bezugsgrösse für alles Weitere.

## 6. Handicap

Jeder Spieler hat zwei Werte: sein **Outdoor-Handicap** (selber eingetragen,
für alle sichtbar, reine Information) und sein **Indoor-Handicap** (das, auf
das gespielt wird).

- Das Indoor-Handicap startet bei **50 % des Outdoor-Handicaps**.
- Bearbeitbar ist es, bis die **erste Runde der Saison startet**. Danach
  ändert es nur noch das System; der Admin kann eingreifen, sichtbar markiert.
- **Der Startwert** — der Wert, mit dem jemand in die Saison geht — bleibt für
  den Admin änderbar, **solange für diese Person keine Karte angefangen ist**.
  Das gilt pro Person, nicht pro Liga: ein Nachzügler oder ein Tippfehler lässt
  sich auch in Woche 7 noch richtigstellen, solange der Mensch noch nicht
  gespielt hat. Mit der ersten angefangenen Karte steht er fest, denn jede
  Runde hält ihr eigenes Handicap.
- **Ein Eingriff des Admins setzt den Motor neu an.** Ab der nächsten Runde
  gilt der gesetzte Wert; die Runden davor bleiben im Verlauf stehen, zählen
  für die Messung aber nicht mehr mit. Der Motor misst ab der ersten Runde nach
  dem Eingriff wieder selber, bewegt den gesetzten Wert aber wie immer um
  höchstens die erlaubte Spanne. Nur so hält eine Korrektur — nähme er die alten
  Runden weiter, zöge er das Handicap binnen dreier Runden dorthin zurück, wo es
  vorher stand, und genau das wollte der Admin ja nicht.
- Jede Runde speichert fest, mit welchem Handicap sie gespielt wurde. Eine
  spätere Änderung rechnet nie eine alte Runde um.
- **Keine Eichphase** (`calibrationWeeks: 0`): Woche 1 spielt jeder auf dem
  Startwert, weil es noch keine Runde gibt; ab Woche 2 gilt das gemessene
  Indoor-Handicap, nach jeder Runde neu.

  Die Eichphase war die Antwort darauf, dass das Handicap beim WHS nach einer
  einzigen Runde irgendwo stehen konnte — also liess man es ein paar Wochen
  nicht gelten. Beim Schnitt tun die Startrunden diese Arbeit: Nach Runde 1
  bewegt sich das Handicap höchstens ein Drittel in Richtung des Gemessenen,
  und über `maxMovePerRound` kommt es ohnehin nie hinaus.

  Was sie dagegen wirklich tat, war die Korrektur verzögern. Nachgerechnet,
  zehn Wochen, Startwert 12, tatsächliches Niveau 25 — gespielt wird auf:

  | | W1 | W2 | W3 | W4 | W5 |
  | --- | --- | --- | --- | --- | --- |
  | Eichphase 3 | 12 | 12 | 12 | 18 | 20 |
  | ohne | 12 | 14 | 16 | 18 | 20 |

  Drei von zehn Wochen mit falscher Vorgabe, und die zählen voll für die
  Tabelle. Umgekehrt trägt eine zu grosszügige Schätzung dreissig Prozent der
  Saison. Der doppelte Senkungsfaktor fällt mit weg: beim Schnitt greift er
  kaum noch — dieselben drei Runden enden mit und ohne ihn auf demselben Wert,
  Abweichung höchstens ein Zehntel.
- Eine **gespielte** Runde passt das Handicap an, auch wenn sie später als
  Streichresultat aus der Tabelle fällt. Eine **verpasste** Woche ändert
  nichts. Playoff-Runden zählen fürs Handicap mit — die **Entscheidungsneun**
  nicht: Neun Löcher gegen ein Rating für achtzehn ergeben kein Differential,
  das etwas bedeutet.

### Verfahren A — Schnitt der letzten Runden (Standard)

Nach jeder Runde:

```
Differential = (113 / Slope) x (korrigiertes Brutto - Course Rating)
```

Das korrigierte Brutto deckelt jedes Loch bei **Netto-Doppelbogey**, ein
Totalschaden verzerrt also nichts.

Das Indoor-Handicap ist der **Schnitt der letzten 5 Differentials**. Am Anfang
füllen **3 gedachte Startrunden auf dem Startwert** das Fenster auf; jede
gespielte Karte verdrängt eine davon. Nach drei Runden zählen nur noch echte.
Beide Zahlen stehen im Admin-Menü.

Warum nicht die WHS-Tabelle (Verfahren B): Die nimmt bei kurzer Historie das
*eine tiefste* Differential minus 2.0. Damit ist das Handicap "beste Runde
minus zwei" — eine Traumrunde bestimmt zwanzig Runden lang, wo einer steht,
und jede normale Runde danach ändert gar nichts. Eine zweite Runde zählt erst
ab Runde sechs mit, drei erst ab Runde neun. Über vier oder zehn Wochen kommt
man aus dieser Lage nie heraus. Beim Schnitt wiegt jede Runde gleich viel, ein
Ausreisser wiegt einen Anteil statt alles, und mit dem Fenster verliert er mit
der Zeit auch den.

Schutzschrauben:

- maximal **±2.0** Bewegung pro Runde
- Grenzen: maximal 54.0, minimal −4.0
- **kein Soft Cap** und **keine Exceptional Score Reduction**. Beide sind
  Antworten auf die Schlagseite des WHS; beim Schnitt richteten sie Schaden an.
  Der Soft Cap nagelte einen an seinen besten Monat, obwohl der Schnitt längst
  woanders steht — das Verfahren soll in beide Richtungen gleich schnell sein.
  Die Exceptional Score Reduction zählte eine gute Runde doppelt, einmal im
  Schnitt und einmal als Abzug.

Das Fenster ist die eine Schraube, die wirklich etwas ändert. Über zehn Wochen:

| Fenster | Zappeln pro Woche | wer sich von 12 auf 5 verbessert, steht in W10 bei | Traumrunde wieder draussen ab |
| --- | --- | --- | --- |
| 3 | 0.5 | 5.7 | Woche 7 |
| 4 | 0.4 | 6.1 | Woche 7 |
| 5 | 0.2 | 6.6 | Woche 8 |
| 6 | 0.3 | 7.1 | Woche 9 |

### Verfahren B — WHS Score Differentials

Das Indoor-Handicap ist der Schnitt der tiefsten Differentials nach der
WHS-Tabelle für kurze Historien.

Die offizielle Tabelle beginnt bei drei Runden; darunter gibt es nach WHS gar
kein Handicap. Hier zählen die erste und die zweite Runde nach derselben Regel
wie die dritte. Über eine Saison von vier oder zehn Wochen wäre der offizielle
Einstieg zu spät: Nach Woche 1 hat jeder genau eine Runde, und es bewegte sich
wochenlang nichts.

| Runden | verwendet | Korrektur |
| --- | --- | --- |
| 1–3 | tiefstes 1 | −2.0 |
| 4 | tiefstes 1 | −1.0 |
| 5 | tiefstes 1 | — |
| 6 | Schnitt der 2 tiefsten | −1.0 |
| 7–8 | Schnitt der 2 tiefsten | — |
| 9–11 | Schnitt der 3 tiefsten | — |
| 12–14 | Schnitt der 4 tiefsten | — |
| 15–16 | Schnitt der 5 tiefsten | — |
| 17–18 | Schnitt der 6 tiefsten | — |
| 19 | Schnitt der 7 tiefsten | — |
| 20 | Schnitt der 8 tiefsten | — |

Schutzschrauben:

- maximal **±2.0** Bewegung pro Runde
- **Ist eine Eichphase gesetzt, darf das Handicap dort doppelt so schnell
  sinken — bis −4.0 —, aber nicht schneller steigen.** Wer am Simulator besser
  ist als geschätzt, ist so schneller dort, wo er wirklich spielt; eine einzige
  Katastrophenrunde in Woche 1 bläht dagegen kein Handicap auf. Standard sind
  0 Eichwochen, der Faktor greift dann nirgends. Beides steht im Admin-Menü.
- **Soft Cap**: das Handicap steigt nie mehr als **3.0** über den Tiefstwert
  der Saison
- **Exceptional Score Reduction**: ein Differential 7.0 bis 9.9 besser als das
  aktuelle Handicap gibt zusätzlich −1.0, ab 10.0 besser −2.0
- Grenzen: maximal 54.0, minimal −4.0

### Verfahren C — CONGU symmetrisch

Pufferzone 35 bis 37 Punkte, keine Änderung. Über 37: −0.2 pro Punkt darüber.
Unter 35: +0.2 pro Punkt darunter. Gedeckelt bei ±2.0 pro Runde.

Alle drei Verfahren sind eingebaut und im Admin-Menü umschaltbar, inklusive aller
Zahlenwerte. Eine Umschaltung wirkt nur auf künftige Runden.

## 7. Tabelle und Rankings

- **Saisontabelle**: Summe der Netto-Stableford-Punkte der besten 8 Wochen.
- **Zweite Wertung — Platzpunkte**: dieselbe Saison, anders gezählt. Pro Woche
  gibt es `3 + 12 × (geschlagene Spieler) / (Teilnehmer − 1)` — Tagessieger 15,
  Tagesletzter 3, nicht angetreten 0. Ein Umschalter im Tabellenkopf; die Saison
  wertet weiter nach Stableford.

  Zwei Dinge macht das anders. Erstens zählt jede Woche gleich viel, egal ob der
  Kurs 40 oder 25 Punkte hergibt und ob eine Traumrunde dabei war: ein Sieg mit
  37 ist so viel wert wie einer mit 49. Zweitens fällt die Teilnehmerzahl aus
  der Rechnung, weil der Anteil des geschlagenen Feldes zählt und nicht der
  Platz. Eine feste Leiter (15/12/10/8…) kann das nicht — dort zahlt der letzte
  Platz bei sechs Spielern sechs Punkte und bei elf nur einen, ein dünner Abend
  wird zur Goldgrube, und wer immer dabei ist, sammelt fast von selbst die halbe
  Siegerpunktzahl ein.

  Die 3 ist die Stellschraube: Sie entscheidet, was ein Abend wert ist, an dem
  man Letzter wird. Bei 0 wäre Antreten so viel wert wie Fernbleiben, bei 6 käme
  ein dreifacher Letzter auf die halbe Siegerpunktzahl. Mit 3 sind es in der
  Preseason knapp ein Viertel.

  Streichresultate, Wochensiege und Gleichstandsregeln rechnen danach
  unverändert weiter — die Umrechnung sitzt davor.
- **Gleichstand**: bessere Einzelrunde → mehr Wochensiege → tieferes
  Indoor-Handicap.
- **Wochenansicht**: Rangliste der Woche, wer noch nicht abgegeben hat, wer
  noch einen Mitspieler sucht, Countdown bis zur Deadline.
- **Power Rankings**: Form der letzten 3 Runden, Schnitt, Konstanz, Trendpfeil.
- **Verlaufsgrafik** der Tabelle über die Wochen, **Handicap-Verlauf** pro
  Spieler, **Loch-für-Loch-Vergleich** der Woche.
- **Profil**: Name, Foto, Indoor- und Outdoor-Handicap, Schlägerdistanzen,
  Schnitt, beste Runde, Eagles, Birdies, Badges, alle gespielten Runden.

## 8. Playoffs

- Nach Woche 10. Teilnehmerzahl im Admin-Menü: **Top 2**, **Top 4**, **Top 6**
  oder **Top 8**.
- Seeding nach Saisontabelle, Bracket so, dass 1 und 2 sich frühestens im
  Finale treffen (bei acht: 1–8, 4–5, 3–6, 2–7).
- **Top 6 mit Freilos**: Platz 1 und 2 setzen die erste Runde aus und steigen
  direkt im Halbfinal ein. Platz 3 bis 6 spielen über Kreuz um die zwei freien
  Plätze: **3 gegen 6** und **4 gegen 5**.
  - Wer im Halbfinal auf wen trifft, entscheidet nicht die Bracket-Position,
    sondern das **Handicap**: Von den zwei Aufsteigern spielt der mit dem
    **höheren** Indoor-Handicap gegen die Nummer 1, der andere gegen die
    Nummer 2. Gerechnet wird mit dem Handicap von jetzt, nicht mit dem vom
    Saisonstart. Ohne Handicap gilt man als der Schwächere; bei Gleichstand
    entscheidet die schlechtere Setznummer.
  - Das ist der zweite Teil der Belohnung fürs Freilos: ausgeruht und gegen
    den, der auf dem Papier weiter weg ist.
- **Eine Woche pro Playoff-Runde**, gleiche Deadline-Logik. Playoff-Wochen
  bekommen dasselbe längere Fenster wie die Grundsaison (`openWeeks`), laufen
  aber **nacheinander** statt überlappend — der Halbfinal kann nicht beginnen,
  solange der Viertelfinal offen ist.

### Der Modus: best of three über drei Neuner

- Ein Playoff-Match ist **Matchplay über drei Neuner**, nicht über achtzehn
  Löcher am Stück:
  1. **Front 9** des ersten Platzes
  2. **Back 9** desselben Platzes
  3. **Front oder Back eines zweiten Platzes** — nur, wenn es nach den ersten
     zwei nicht 2:0 steht
- **Zwei gewonnene Neuner entscheiden.** Steht es nach Front und Back 2:0, ist
  das Match fertig und die dritte Neun wird gar nicht gespielt.
- Eine **geteilte Neun zählt für niemanden**. 1:0 bei zwei geteilten Neunern
  gewinnt die Serie; 0:0 nach allen dreien geht ins Stechen.
- Front und Back stehen auf **einer** Achtzehner-Karte des ersten Platzes
  (Segment `main`), die beide ohnehin eintragen. Die Entscheidungsneun ist
  eine **eigene Neun-Karte** des zweiten Platzes (Segment `decider`) — darum
  darf es in einer Playoff-Woche ausnahmsweise zwei Karten pro Spieler geben.
- Beide tragen ihre eigene Karte ein und bestätigen sich gegenseitig wie immer;
  das Resultat jeder Neun (z. B. "3&2") **rechnet die App Loch für Loch selber
  aus**.
- Schläge: pro Neun der **halbe Handicap-Unterschied**, kaufmännisch gerundet,
  verteilt nach dem Stroke-Index **dieser neun Löcher** (1 bis 9 umgerechnet).
  Über achtzehn Löcher am Stück wäre es der volle Unterschied — auf der halben
  Runde bekäme der Schwächere sonst die ganzen Schläge.
- Den Kurs trägt im Playoff der **Admin** ein, beide: den für Front und Back,
  und — erst wenn es ihn braucht — den zweiten für die Entscheidungsneun. Es
  müssen **verschiedene Plätze** sein. Dieselben Kursregeln wie in der Saison.
  Anders als in der Grundsaison wählt den Kurs nicht ein Spieler: ab dem
  Halbfinal steht erst kurz vorher fest, wer antritt.
- Die **Setznummer reist mit** — wer weiterkommt, behält sie bis in den Final.
- Gleichstand nach allen drei Neunern: **Stechen ab Loch 1**.
- Kommt ein Match nicht zustande, kommt der höher gesetzte Spieler weiter; der
  Admin kann das überschreiben.
- **Spiel um Platz 3**: Schalter im Admin-Menü.
- **Overall Winner** ist der Sieger des Finals. Der Erste der Grundsaison wird
  separat als **Grundsaison-Sieger** ausgewiesen.
- Der entschiedene Final macht den Champion fest, **beendet die Saison aber
  nicht**. Abgeschlossen wird sie vom Admin von Hand — bis dahin lässt sich
  jedes Resultat noch korrigieren. Eine abgeschlossene Saison kann der Admin
  wieder öffnen; erst das **Archivieren** macht sie endgültig zu.

## 9. Konten und Rollen

- Registrierung mit **E-Mail und Passwort**, Zugang nur mit **Liga-Code**
  (Einladungslink `…/join/<code>`).
- **Passwort vergessen** per Mail.
- **Admin** darf: Saison und Wochen anlegen und verschieben, Liga pausieren,
  Kurse zuteilen und korrigieren, Karten bestätigen und korrigieren,
  Handicaps setzen, Einzelrunden freigeben, Spieler ausschliessen, alle
  Einstellungen ändern, die Saison abschliessen und archivieren.
- **Superadmin** ist `phil.hug@gmail.com`. Er darf alles, was ein Admin darf,
  und als Einziger **Admins ernennen und ihnen die Rechte wieder nehmen**. Das
  ist der ganze Unterschied. Er ist immer auch Admin, ohne dass ihn jemand dazu
  machen müsste, und niemand kann ihm die Rechte entziehen. Die Adresse steht
  im Code (`api/_lib/auth.ts`), nicht als Rolle in der Datenbank — eine Rolle,
  die Rollen vergibt, könnte sich sonst jeder Admin selber geben.
- Was der Admin darf, hört **nicht** mit dem Final auf. In einer
  abgeschlossenen Saison kommt er weiterhin an Matches, Karten und Handicaps;
  für die Spieler ist dort Schluss.
- Erster Admin: `info@crossfitgleis10.ch`.

## 10. Terminplaner

- Jeder kann einen Termin ausschreiben (Datum, Uhrzeit, Spielwoche), die
  anderen sagen zu — damit steht der Flight.
- **Maximal 4 Zusagen** pro Termin, der fünfte sieht "voll".
- **Slotdauer** = eine Stunde pro zugesagter Person, mindestens 2 Stunden,
  pro Termin von Hand korrigierbar. Überlappende Termine werden blockiert, es
  gibt nur einen Simulator.
- Export als **.ics** und als Google-Calendar-Link.
- Eine eingereichte Runde hängt am Termin — im Nachhinein ist sichtbar, wer
  wann mit wem gespielt hat.

## 11. Clubhaus

- **Forum**: jeder kann ein Thema eröffnen und antworten.
- Automatisch ein Thread pro Spielwoche.
- **Kommentare und Emoji-Reaktionen direkt an jeder Karte.**
- Keine privaten 1:1-Nachrichten.

## 12. Badges

Eagle · Hole-in-One · Wochensieg (mit Zähler) · grösster Handicap-Cut · beste
Runde der Saison · Albatros · erste Runde · alle 10 Wochen gespielt.

## 13. Benachrichtigungen

- **Mail über Brevo** bei: Erinnerung um 06:00, wenn der Abgabeschluss in
  weniger als 24 Stunden ist und die Karte noch fehlt; "eine Karte wartet auf
  deine Bestätigung"; "deine Karte wurde abgelehnt"; Passwort zurücksetzen.
  Eine Einladungsmail gibt es nicht — eingeladen wird über den Beitrittslink.
- **In der App** ein Benachrichtigungs-Center (Glocke mit Badge) für Zusagen,
  Bestätigungen, Kommentare und Forumsantworten.
- Echte Push-Nachrichten später, wenn gewünscht.

## 14. Technik

- React + Vite, TypeScript, als PWA installierbar, Dark Mode als Standard.
- API als Vercel Node Functions, Daten in **Neon Postgres** (eigene Datenbank
  `wintigolf` im bestehenden Neon-Projekt).
- Screenshots in **Vercel Blob**.
- Mails über die **Brevo-API**, Absender `info@crossfitgleis10.ch`
  (Domain ist authentifiziert und verifiziert).
- Course Rating und Slope notfalls über die **GolfCourseAPI**, Ergebnisse
  werden dauerhaft in Postgres gespeichert, damit das Tageskontingent reicht.
- Deutsch (Schweizer Schreibweise), Zeitzone Europe/Zurich.
- Repository: `github.com/buahbleah/wintigolf-league` (privat), Deployment
  über Vercel bei jedem Push auf `main`.
- Der angezeigte Name der App und der Liga ist jederzeit in den Einstellungen
  änderbar.
- Saison 2 lässt sich als neue Saison starten; Saison 1 bleibt als Archiv
  erhalten, das Indoor-Handicap wird als Startwert übernommen.

## 15. Gestaltung

Eine **eigene Identität**, bewusst getrennt von CrossFit Gleis 10 — keine
Gym-Farben, kein Gym-Logo.

- **Dunkel als Grundton**, nicht nur als Option: gespielt wird in einem
  abgedunkelten Raum, und die App wird dort am Simulator bedient.
- **Fairway-Grün als einziger Akzent**, sparsam eingesetzt — für das, was
  gerade zählt: der eigene Rang, der bestätigte Status, der Knopf, der dran
  ist.
- Grosse Zahlen, ruhige Flächen, wenig Linien. Eine Scorecard muss man mit
  einem Blick lesen können, nicht studieren.
- Score-Eingabe für den Daumen: grosse Felder, schnelles Tippen, automatisch
  weiter zum nächsten Loch.

## 16. Etappen

1. Gerüst, Login, Registrierung mit Liga-Code, Profile
2. Saison, Wochen, Kurswahl und Kursdaten
3. Score-Eingabe, Foto-Upload, Bestätigung durch den Zähler
4. Netto-Stableford, Handicap-Motor, Tabelle, Power Rankings
5. Terminplaner, Clubhaus, Benachrichtigungen, Badges
6. Playoffs, Siegerseite, Archiv
7. Design-Feinschliff und Deployment
