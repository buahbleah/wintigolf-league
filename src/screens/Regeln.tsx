import { navigate } from '@/state/router'
import type { LeagueData } from '@/state/league'
import { countingWeeks, ROUND_LABELS } from '@/core/settings'
import { DEFAULT_PLACEMENT } from '@/core/standings'

/**
 * Die Regelseite.
 *
 * Sie wird nicht gepflegt, sondern aus den Einstellungen gelesen: was hier
 * steht, ist genau das, womit die App rechnet. Darum kann sie auch nicht
 * veralten — und darum gibt es keine Diskussion darüber, was abgemacht war.
 */
export function Regeln({ data }: { data: LeagueData }) {
  const settings = data.season?.settings
  if (!settings) {
    return (
      <div className="page">
        <div className="empty">
          <p>Die Regeln stehen fest, sobald eine Saison angelegt ist.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <div className="page-head">
        <span className="eyebrow">Regeln</span>
        <h1>So wird gespielt</h1>
        <p className="lede">
          Direkt aus den Einstellungen der Liga — was hier steht, rechnet die App auch so.
        </p>
      </div>

      <div className="card stack">
        <div className="card-title">
          <h3>Am Simulator</h3>
          <span className="chip chip--green">verbindlich</span>
        </div>
        <Rule label="Gimmie" value={`${settings.gimmieMetres} m`} />
        <Rule label="Wind" value={settings.wind} />
        <Rule label="Green Speed" value={settings.greenSpeed} />
        <Rule label="Firmness" value={settings.firmness} />
        <Rule label="Tee" value="für alle gleich, keine Änderungen" />
        <Rule label="Mulligans" value={settings.mulligans ? 'erlaubt' : 'keine'} />
        <Rule
          label="Proberunden auf dem Wochenkurs"
          value={settings.practiceRounds ? 'erlaubt' : 'nicht erlaubt'}
        />
        <Rule label="Allein spielen" value="nicht erlaubt" />
      </div>

      <div className="card stack">
        <div className="card-title">
          <h3>Die Woche</h3>
        </div>
        <Rule label="Spielwochen" value={`${settings.weeks}`} />
        <Rule
          label="Gewertet"
          value={`die besten ${countingWeeks(settings)} — ${settings.droppedWeeks} Streichresultate`}
        />
        <Rule label="Tabelle" value="Netto-Stableford, aufaddiert" />
        <Rule
          label="Zweite Wertung"
          value={`Platzpunkte: ${DEFAULT_PLACEMENT.base} fürs Antreten, ${DEFAULT_PLACEMENT.spread} nach Anteil des geschlagenen Feldes — Tagessieger ${DEFAULT_PLACEMENT.base + DEFAULT_PLACEMENT.spread}, Tagesletzter ${DEFAULT_PLACEMENT.base}, unabhängig von der Teilnehmerzahl. Läuft neben der Tabelle her und entscheidet nichts.`}
        />
        <Rule
          label="Fenster"
          value={
            settings.openWeeks > 1
              ? `${settings.openWeeks} Wochen gleichzeitig offen — jede Woche läuft ${settings.openWeeks * 7} Tage, und es beginnt trotzdem jede Woche eine neue. Wer eine verpasst, holt sie in der nächsten nach und spielt dann zwei Plätze.`
              : 'eine Woche nach der anderen'
          }
        />
        <Rule label="Abgabeschluss" value={`Sonntag ${settings.deadlineHour}:59`} />
        <Rule label="Verpasste Woche" value="null Punkte" />
        <Rule label="Versuche" value="einer — es zählt die erste abgeschlossene Runde" />
        <Rule label="Runde" value="achtzehn Löcher, sonst zählt sie nicht" />
        <Rule
          label="Loch ohne Ergebnis"
          value="null Punkte, die Runde bleibt gültig"
        />
      </div>

      <div className="card stack">
        <div className="card-title">
          <h3>Der Kurs</h3>
        </div>
        <Rule label="Wer wählt" value="jede Woche ein anderer Spieler" />
        <Rule
          label="Frist"
          value={`soll ${settings.coursePickLeadDays} Tag${settings.coursePickLeadDays === 1 ? '' : 'e'} vor Wochenbeginn stehen — nachtragen geht bis die Woche vorbei ist`}
        />
        <Rule label="Länge" value={`${settings.minLengthM} bis ${settings.maxLengthM} Meter`} />
        <Rule
          label="Derselbe Kurs zweimal"
          value={settings.allowDuplicateCourses ? 'erlaubt' : 'nicht in derselben Saison'}
        />
        <Rule label="Rating und Slope" value="aus GSPro, notfalls aus der Kursdatenbank" />
      </div>

      <div className="card stack">
        <div className="card-title">
          <h3>Karte und Bestätigung</h3>
        </div>
        <Rule label="Eintragen" value="jeder seine eigene Karte, Loch für Loch" />
        <Rule label="Beleg" value="Foto des Abschlussbildschirms, Pflicht" />
        <Rule label="Zähler" value="ein Mitspieler bestätigt oder lehnt ab" />
        <Rule label="Abgelehnt" value="die Karte wird neu eingetragen, nicht nachgebessert" />
        <Rule
          label="Einzelrunde"
          value={
            settings.soloRoundsAllowed
              ? 'nur mit Freigabe des Admins'
              : 'gibt es nicht'
          }
        />
      </div>

      <div className="card stack">
        <div className="card-title">
          <h3>Handicap</h3>
          <span className="chip">
            {settings.engine === 'average' ? 'Schnitt' : settings.engine === 'whs' ? 'WHS' : 'CONGU'}
          </span>
        </div>
        <Rule
          label="Startwert"
          value={`${Math.round(settings.startFactor * 100)} % des Handicaps draussen`}
        />
        <Rule
          label="Eichphase"
          value={
            settings.calibrationWeeks < 1
              ? 'keine — ab Woche 2 gilt das gerechnete Handicap'
              : settings.calibrationWeeks === 1
                ? `nur Woche 1 auf dem Startwert, Senkung läuft ${settings.calibrationFactor}-fach`
                : `Woche 1 bis ${settings.calibrationWeeks} auf dem Startwert, Senkung läuft ${settings.calibrationFactor}-fach`
          }
        />
        <Rule label="Allowance" value={`${settings.allowancePct} % des Course Handicap`} />
        {settings.engine === 'average' ? (
          <>
            <Rule
              label="Verfahren"
              value={`Schnitt der letzten ${settings.handicapWindow} Runden — jede Runde zählt gleich viel`}
            />
            <Rule
              label="Startrunden"
              value={`${settings.seedRounds} gedachte Runden auf dem Startwert; jede gespielte Karte verdrängt eine davon`}
            />
          </>
        ) : settings.engine === 'whs' ? (
          <>
            <Rule
              label="Verfahren"
              value="Score Differential je Runde, Schnitt der besten — nach WHS"
            />
            <Rule
              label="Aussergewöhnliche Runde"
              value={`ab ${settings.exceptionalMinor} Schläge besser −1.0, ab ${settings.exceptionalMajor} besser −2.0`}
            />
          </>
        ) : (
          <>
            <Rule
              label="Pufferzone"
              value={`${settings.bufferLow} bis ${settings.bufferHigh} Punkte — keine Änderung`}
            />
            <Rule
              label="Darüber und darunter"
              value={`−${settings.conguCutPerPoint} bzw. +${settings.conguRisePerPoint} pro Punkt`}
            />
          </>
        )}
        <Rule
          label="Grösste Bewegung"
          value={
            settings.calibrationWeeks < 1
              ? `±${settings.maxMovePerRound} pro Runde`
              : `±${settings.maxMovePerRound} pro Runde, in der Eichphase bis −${(
                  settings.maxMovePerRound * settings.calibrationFactor
                ).toFixed(1)}`
          }
        />
        {settings.engine !== 'average' && (
          <Rule
            label="Soft Cap"
            value={`höchstens ${settings.softCap} über dem tiefsten gemessenen Handicap`}
          />
        )}
        <Rule label="Grenzen" value={`${settings.minIndex} bis ${settings.maxIndex}`} />
        <Rule
          label="Gespielte Runde"
          value="behält ihr Handicap — eine Anpassung wirkt nur nach vorne"
        />
        <Rule
          label="Eingriff des Admins"
          value="gilt ab der nächsten Runde; gemessen wird danach wieder von vorne"
        />
      </div>

      <div className="card stack">
        <div className="card-title">
          <h3>Playoffs</h3>
        </div>
        <Rule
          label="Teilnehmer"
          value={`die besten ${settings.playoffSize} der Tabelle`}
        />
        <Rule
          label="Runden"
          value={
            settings.playoffSize >= 6
              ? `${ROUND_LABELS.quarter}, ${ROUND_LABELS.semi}, ${ROUND_LABELS.final}`
              : settings.playoffSize >= 4
                ? `${ROUND_LABELS.semi}, ${ROUND_LABELS.final}`
                : ROUND_LABELS.final
          }
        />
        {settings.playoffSize === 6 && (
          <>
            <Rule
              label="Freilos"
              value="Platz 1 und 2 steigen direkt im Halbfinal ein. Platz 3 bis 6 spielen die erste Runde: 3 gegen 6, 4 gegen 5."
            />
            <Rule
              label="Halbfinal-Paarung"
              value="Von den zwei Aufsteigern trifft der mit dem höheren Handicap auf die Nummer 1, der andere auf die Nummer 2."
            />
          </>
        )}
        <Rule
          label="Modus"
          value="Matchplay, best of three über drei Neuner: Front und Back eines Platzes, und wenn es dann 1:1 steht, eine dritte Neun auf einem zweiten Platz. Zwei gewonnene Neuner reichen — die dritte wird dann gar nicht gespielt."
        />
        <Rule
          label="Vorgabe"
          value="pro Neun der halbe Handicap-Unterschied, nach dem Stroke-Index dieser neun Löcher"
        />
        <Rule label="Geteilte Neun" value="zählt für niemanden" />
        <Rule label="Kurswahl" value="beide Plätze trägt der Admin ein" />
        <Rule label="Gleichstand nach allen drei" value="Stechen ab Loch 1" />
        <Rule
          label="Spiel um Platz 3"
          value={settings.thirdPlace ? 'wird gespielt' : 'gibt es nicht'}
        />
        <Rule label="Overall Winner" value="der Sieger des Finals" />
      </div>

      <div className="card stack">
        <div className="card-title">
          <h3>Termine</h3>
        </div>
        <Rule label="Plätze pro Termin" value={`${settings.maxPlayersPerSlot}`} />
        <Rule
          label="Dauer"
          value={`${settings.hoursPerPlayer} h pro Person, mindestens ${settings.minSlotHours} h`}
        />
        <Rule label="Überschneidungen" value="keine — es gibt einen Simulator" />
      </div>

      <button className="btn btn--quiet" onClick={() => navigate('/')}>
        Zurück zur Liga
      </button>
    </div>
  )
}

function Rule({ label, value }: { label: string; value: string }) {
  return (
    <div className="rule">
      <span className="muted small">{label}</span>
      <strong>{value}</strong>
    </div>
  )
}
