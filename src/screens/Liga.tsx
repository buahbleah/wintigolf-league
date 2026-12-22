import { useState } from 'react'
import { navigate } from '@/state/router'
import { useSession } from '@/state/session'
import { openWeeksNow, weekState, type LeagueData } from '@/state/league'
import { useStandings } from '@/state/standings'
import { formatRange, timeLeft, zurichIsoDate } from '@/core/dates'
import { Mark } from '@/ui/Brand'
import { initials } from '@/screens/Profile'
import { Trend } from '@/ui/Trend'
import { LineChart } from '@/ui/Chart'

/**
 * Die Liga — der Startbildschirm.
 *
 * Oben steht, was gerade dran ist, darunter die Tabelle. Beides auf einem
 * Schirm, weil das die zwei Fragen sind, mit denen jemand die App öffnet: was
 * muss ich spielen, und wo stehe ich.
 */
export function Liga({ data, loading }: { data: LeagueData | null; loading: boolean }) {
  const { state } = useSession()
  const user = state.user!
  const { data: ranks } = useStandings(user.id)
  /* Welche der beiden Wertungen gerade dasteht. Die Original-Tabelle ist
     die der Saison; die Platzpunkte laufen daneben her. */
  const [wertung, setWertung] = useState<'stableford' | 'platz'>('stableford')

  if (loading) {
    return (
      <div className="page center">
        <span className="spinner" style={{ margin: '0 auto' }} />
      </div>
    )
  }

  if (!data?.season) {
    return (
      <div className="page">
        <div className="page-head">
          <span className="eyebrow">Liga</span>
          <h1>Noch keine Saison</h1>
        </div>
        <div className="card card--accent stack">
          <Mark size={40} />
          {user.role === 'admin' ? (
            <>
              <h3>Du bist Admin</h3>
              <p className="muted small">
                Als Nächstes wird die Saison angelegt: zehn Wochen, die Spieler bekommen den
                Liga-Code, und jeder bestimmt eine Woche den Kurs.
              </p>
              <button className="btn btn--primary" onClick={() => navigate('/admin/saison')}>
                Saison anlegen
              </button>
            </>
          ) : (
            <>
              <h3>Gleich geht es los</h3>
              <p className="muted small">
                Sobald der Admin die Saison angelegt hat, erscheinen hier die Tabelle und die
                Woche, die gerade läuft.
              </p>
            </>
          )}
        </div>
      </div>
    )
  }

  const { season, weeks, players } = data
  /* Hält die Liga zwei Wochen gleichzeitig offen, stehen hier auch zwei
     Kacheln — sonst wüsste niemand, dass der Kurs von letzter Woche noch
     nachzuholen ist. */
  const laufende = openWeeksNow(weeks)
  const myOpenWeeks = weeks.filter((w) => w.picker?.id === user.id && !w.course)
  /* Die Saisontabelle bleibt die Saisontabelle. `table` ist, was gerade
     angezeigt wird — der Verlauf darunter folgt derselben Wahl. */
  const offiziell = ranks?.table ?? []
  const table = wertung === 'platz' ? (ranks?.placement ?? []) : offiziell
  const hatPlatzpunkte = (ranks?.placement ?? []).length > 0
  const power = ranks?.power ?? []
  const mine = table.find((row) => row.userId === user.id)

  return (
    <div className="page">
      <div className="page-head">
        <span className="eyebrow">{season.name}</span>
        <h1>Liga</h1>
        <p className="lede">
          {/* Die Zahl, die gerade gilt — das Streichresultat wächst mit den
              gespielten Wochen, und die Tabelle darunter rechnet so. */}
          {season.settings.weeks} Wochen · die besten{' '}
          {ranks?.season?.countingWeeks ??
            Math.max(1, season.settings.weeks - season.settings.droppedWeeks)}{' '}
          zählen ·{' '}
          {players.filter((p) => p.status === 'active').length} Spieler
          {season.status === 'draft' && ' · noch nicht gestartet'}
          {season.pausedAt && ' · pausiert'}
        </p>
      </div>

      {myOpenWeeks.length > 0 && (
        <div className="card card--accent stack">
          <div className="card-title">
            <h3>Du bist mit dem Kurs dran</h3>
            <span className="chip chip--green">Woche {myOpenWeeks[0].number}</span>
          </div>
          <p className="muted small">
            Trag Par, Stroke-Index, Rating und Slope aus GSPro ein. Danach sehen alle, worauf
            gespielt wird.
          </p>
          <button className="btn btn--primary" onClick={() => navigate(`/kurs/${myOpenWeeks[0].id}`)}>
            Kurs eintragen
          </button>
        </div>
      )}

      {(season.status === 'playoffs' || season.status === 'finished') && (
        <button className="card week-teaser card--accent" onClick={() => navigate('/playoffs')}>
          <span className="week-no">🏆</span>
          <span className="stack stack--tight" style={{ flex: 1, gap: 2, textAlign: 'left' }}>
            <strong>{season.status === 'finished' ? 'Die Saison ist entschieden' : 'Die Playoffs laufen'}</strong>
            <span className="muted small">Bracket und Matchplay ansehen</span>
          </span>
          <span className="chip chip--green">Playoffs</span>
        </button>
      )}

      {laufende.map((week) => {
        const state = weekState(week)
        return (
          <button
            key={week.id}
            className="card week-teaser"
            onClick={() => navigate('/woche')}
          >
            <span className="week-no">{week.number}</span>
            <span className="stack stack--tight" style={{ flex: 1, gap: 2, textAlign: 'left' }}>
              <strong>{week.course ? week.course.name : 'Kurs noch offen'}</strong>
              <span className="muted small">
                {state === 'open'
                  ? timeLeft(week.endsAt)
                  : formatRange(
                      zurichIsoDate(new Date(week.startsAt)),
                      zurichIsoDate(new Date(week.endsAt)),
                    )}
                {' · '}
                {week.submitted} abgegeben
              </span>
            </span>
            <span className={state === 'open' ? 'chip chip--green' : 'chip'}>
              {state === 'open' ? 'läuft' : 'kommt'}
            </span>
          </button>
        )
      })}

      {/* ------------------------------------------------------- Tabelle */}
      <div className="card">
        <div className="card-title">
          <h3>Tabelle</h3>
          {hatPlatzpunkte ? (
            <div className="segmented">
              <button
                className={wertung === 'stableford' ? 'is-on' : undefined}
                onClick={() => setWertung('stableford')}
              >
                Stableford
              </button>
              <button
                className={wertung === 'platz' ? 'is-on' : undefined}
                onClick={() => setWertung('platz')}
              >
                Platzpunkte
              </button>
            </div>
          ) : (
            <span className="muted small">Netto-Stableford</span>
          )}
        </div>

        {table.length === 0 ? (
          <p className="muted small">Noch keine Runde gespielt.</p>
        ) : (
          <div className="table">
            {table.map((row) => (
              <button
                key={row.userId}
                className={`table-row${row.userId === user.id ? ' is-me' : ''}`}
                onClick={() => navigate(`/spieler/${row.userId}`)}
              >
                <span className="rank">{row.rank}</span>
                <span className="avatar">
                  {row.avatarUrl ? <img src={row.avatarUrl} alt="" /> : initials(row.name)}
                </span>
                <span className="table-name">
                  <strong>{row.name}</strong>
                  <span className="muted small">
                    {row.indoorHandicap === null ? 'kein Handicap' : `HCP ${row.indoorHandicap.toFixed(1)}`}
                    {row.played > 0 && ` · ${row.played} ${row.played === 1 ? 'Runde' : 'Runden'}`}
                    {row.unconfirmed > 0 && ' · unbestätigt'}
                    {row.status === 'withdrawn' && ' · ausgeschieden'}
                  </span>
                </span>
                <span className="table-total num">{row.total}</span>
              </button>
            ))}
          </div>
        )}

        {wertung === 'platz' && (
          <p className="muted small">
            Drei Punkte fürs Antreten, zwölf nach Anteil des geschlagenen Feldes.
            Tagessieger 15, Tagesletzter 3, nicht angetreten 0 — unabhängig davon, wie
            viele gespielt haben. Die Saison wertet weiter nach Netto-Stableford.
          </p>
        )}

        {mine && mine.droppedWeeks.length > 0 && (
          <p className="muted small">
            Bei dir gestrichen: Woche {mine.droppedWeeks.join(' und ')}.
          </p>
        )}
      </div>

      {/* --------------------------------------------------- Verlauf */}
      {ranks?.season && table.some((row) => row.played > 1) && (
        <div className="card">
          <div className="card-title">
            <h3>Verlauf</h3>
            <span className="muted small">Punkte, aufaddiert</span>
          </div>
          <LineChart
            weeks={ranks.season.weeks}
            lines={table.map((row) => {
              let sum = 0
              return {
                id: row.userId,
                name: row.name,
                points: Array.from({ length: ranks.season!.weeks }, (_, i) => {
                  const value = row.byWeek[i + 1]
                  if (value === null || value === undefined) return null
                  sum = Math.round((sum + value) * 10) / 10
                  return sum
                }),
                emphasis:
                  row.userId === user.id ? 'me' : row.rank === 1 ? 'top' : 'rest',
              }
            })}
          />
          <p className="muted small">
            Grün ist deine Linie, Gold die Spitze. Eine Linie beginnt dort, wo jemand die erste
            Runde abgegeben hat.
          </p>
        </div>
      )}

      {/* ------------------------------------------------ Power Rankings */}
      {power.length > 1 && (
        <div className="card">
          <div className="card-title">
            <h3>Power Rankings</h3>
            <button className="btn btn--quiet" onClick={() => navigate('/power')}>
              alle
            </button>
          </div>
          <p className="muted small">Form der letzten drei Runden, nicht die Saisonsumme.</p>
          <div className="table">
            {power.slice(0, 3).map((row) => (
              <button
                key={row.userId}
                className="table-row"
                onClick={() => navigate(`/spieler/${row.userId}`)}
              >
                <span className="rank">{row.rank}</span>
                <span className="avatar">
                  {row.avatarUrl ? <img src={row.avatarUrl} alt="" /> : initials(row.name)}
                </span>
                <span className="table-name">
                  <strong>{row.name}</strong>
                  <span className="muted small">
                    Form {row.form.toFixed(1)} · Schnitt {row.average.toFixed(1)}
                  </span>
                </span>
                <Trend value={row.trend} />
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-title">
          <h3>Alle Wochen</h3>
        </div>
        <div className="list">
          {weeks.map((week) => {
            const s = weekState(week)
            return (
              <div className="list-item" key={week.id}>
                <span className="week-no">{week.number}</span>
                <span className="stack stack--tight" style={{ flex: 1, gap: 0 }}>
                  <strong>{week.course ? week.course.name : 'Kurs offen'}</strong>
                  <span className="muted small">
                    {formatRange(
                      zurichIsoDate(new Date(week.startsAt)),
                      zurichIsoDate(new Date(week.endsAt)),
                    )}
                    {week.picker && ` · ${week.picker.name}`}
                  </span>
                </span>
                {s === 'open' && <span className="chip chip--green">läuft</span>}
                {s === 'closed' && <span className="chip">vorbei</span>}
              </div>
            )
          })}
        </div>
      </div>

      {season.joinCode && (
        <div className="card stack">
          <div className="card-title">
            <h3>Liga-Code</h3>
            <span className="chip chip--green">zum Weitergeben</span>
          </div>
          <div className="join-code">{season.joinCode}</div>
          <p className="muted small">
            Einladungslink: <code>{window.location.origin}/#/beitreten/{season.joinCode}</code>
          </p>
          <div className="row">
            <button className="btn btn--ghost" onClick={() => navigate('/admin/wochen')}>
              Wochen
            </button>
            <button className="btn btn--ghost" onClick={() => navigate('/admin/einstellungen')}>
              Einstellungen
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
