import { useEffect, useState } from 'react'
import { api, ApiError } from '@/net/api'
import { navigate } from '@/state/router'
import { useSession } from '@/state/session'
import { DEFAULT_SETTINGS } from '@/core/settings'
import type { LeaguePlayer } from '@/state/league'
import { addDays, formatRange, nextWeekday, weekdayOf, zurichIsoDate } from '@/core/dates'

/**
 * Eine Liga eröffnen.
 *
 * Nur das Nötigste: Name, Startmontag, Anzahl Wochen, Streichresultate,
 * Spielerzahl. Alles Weitere steht in den Einstellungen und lässt sich danach
 * drehen — hier soll niemand vierzig Schrauben sehen, bevor es losgeht.
 *
 * Dazu kommt, seit mehrere Ligen nebeneinander laufen können, die Frage nach
 * der Vorgängerin: woher das Starthandicap kommt und wer mitkommt. Beides
 * stand früher nicht zur Wahl — eine neue Saison zog stillschweigend jeden
 * herein, der je in einer abgeschlossenen stand, mit dem Handicap von dort.
 * Für eine Preseason neben der Hauptliga wäre das in beiden Teilen falsch.
 */
export function SeasonSetup({ onDone }: { onDone: () => void }) {
  const { seasons } = useSession()
  const today = zurichIsoDate(new Date())
  const [name, setName] = useState(`Saison ${new Date().getFullYear()}/${String((new Date().getFullYear() + 1) % 100).padStart(2, '0')}`)
  const [startDate, setStartDate] = useState(nextWeekday(today, 1))
  const [weeks, setWeeks] = useState(DEFAULT_SETTINGS.weeks)
  const [dropped, setDropped] = useState(DEFAULT_SETTINGS.droppedWeeks)
  const [maxPlayers, setMaxPlayers] = useState(DEFAULT_SETTINGS.maxPlayers)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /* Die Liga, aus der übernommen wird — leer heisst: von vorne. */
  const [source, setSource] = useState('')
  const [takeHandicaps, setTakeHandicaps] = useState(true)
  const [candidates, setCandidates] = useState<LeaguePlayer[]>([])
  const [picked, setPicked] = useState<string[]>([])
  const [loadingPlayers, setLoadingPlayers] = useState(false)

  const mondayWarning = weekdayOf(startDate) !== 1
  const lastDay = addDays(startDate, weeks * 7 - 1)

  /*
   * Die Spieler der gewählten Vorgängerin, zum Anhaken. Voreingestellt sind
   * alle angehakt: wer eine Liga fortsetzt, will meistens dieselbe Runde, und
   * einzelne abzuwählen ist weniger Arbeit, als alle zu suchen.
   */
  useEffect(() => {
    if (!source) {
      setCandidates([])
      setPicked([])
      return
    }
    let stale = false
    setLoadingPlayers(true)
    api
      .get<{ players?: LeaguePlayer[] }>(`/api/seasons?season=${encodeURIComponent(source)}`)
      .then((res) => {
        if (stale) return
        const list = (res.players ?? []).filter((p) => p.status === 'active')
        setCandidates(list)
        setPicked(list.map((p) => p.id))
      })
      .catch(() => {
        if (!stale) setCandidates([])
      })
      .finally(() => {
        if (!stale) setLoadingPlayers(false)
      })
    return () => {
      stale = true
    }
  }, [source])

  function toggle(id: string) {
    setPicked((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]))
  }

  async function create() {
    setBusy(true)
    setError(null)
    try {
      await api.post('/api/seasons', {
        name,
        startDate,
        settings: {
          weeks,
          droppedWeeks: dropped,
          maxPlayers,
          handicapFrom: source && takeHandicaps ? source : 'outdoor',
        },
        carryPlayers: source ? picked : [],
      })
      onDone()
      navigate('/admin/wochen')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Das hat nicht geklappt.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <span className="eyebrow">Verwaltung</span>
        <h1>Liga anlegen</h1>
        <p className="lede">
          Danach bekommst du den Liga-Code zum Weitergeben, und jeder Spieler kriegt seine Woche.
          {seasons.length > 0 && ' Eine laufende Liga stört nicht — beide laufen nebeneinander.'}
        </p>
      </div>

      <div className="card stack">
        <div className="field">
          <label htmlFor="sname">Name der Saison</label>
          <input id="sname" value={name} onChange={(e) => setName(e.target.value)} />
        </div>

        <div className="field">
          <label htmlFor="sstart">Erster Spieltag</label>
          <input
            id="sstart"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
          {mondayWarning ? (
            <span className="field-error">
              Eine Spielwoche läuft von Montag bis Sonntag — such bitte einen Montag.
            </span>
          ) : (
            <span className="hint">Woche 1: {formatRange(startDate, addDays(startDate, 6))}</span>
          )}
        </div>

        <div className="trio">
          <div className="field">
            <label htmlFor="sweeks">Wochen</label>
            <input
              id="sweeks"
              type="number"
              min={2}
              max={30}
              value={weeks}
              onChange={(e) => setWeeks(Number(e.target.value))}
            />
          </div>
          <div className="field">
            <label htmlFor="sdrop">Streichresultate</label>
            <input
              id="sdrop"
              type="number"
              min={0}
              max={Math.max(0, weeks - 1)}
              value={dropped}
              onChange={(e) => setDropped(Number(e.target.value))}
            />
          </div>
          <div className="field">
            <label htmlFor="smax">Spieler</label>
            <input
              id="smax"
              type="number"
              min={2}
              max={60}
              value={maxPlayers}
              onChange={(e) => setMaxPlayers(Number(e.target.value))}
            />
          </div>
        </div>

        {seasons.length > 0 && (
          <div className="field">
            <label htmlFor="ssource">Aus welcher Liga übernehmen?</label>
            <select id="ssource" value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">Von vorne — niemand, nichts</option>
              {seasons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <span className="hint">
              Ohne Übernahme startet jeder mit seinem halbierten Outdoor-Handicap und tritt über
              den Liga-Code bei.
            </span>
          </div>
        )}

        {source && (
          <div className="stack">
            <label className="switch-row">
              <span>
                Handicaps von dort übernehmen
                <span className="hint">
                  Wer dort gespielt hat, startet mit seinem Endstand statt mit der Schätzung aus
                  dem Outdoor-Handicap. Wer dort fehlt, kommt wie immer herein.
                </span>
              </span>
              <input
                type="checkbox"
                role="switch"
                checked={takeHandicaps}
                onChange={(e) => setTakeHandicaps(e.target.checked)}
              />
            </label>

            <div className="field">
              <label>Wer kommt mit?</label>
              {loadingPlayers ? (
                <span className="spinner" />
              ) : candidates.length === 0 ? (
                <span className="hint">In dieser Liga spielt noch niemand.</span>
              ) : (
                <div className="stack stack--tight">
                  {candidates.map((p) => (
                    <label className="check" key={p.id}>
                      <input
                        type="checkbox"
                        checked={picked.includes(p.id)}
                        onChange={() => toggle(p.id)}
                      />
                      <span>
                        {p.name}
                        {p.indoorHandicap !== null && (
                          <span className="hint">Handicap {p.indoorHandicap.toFixed(1)}</span>
                        )}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="notice">
          {weeks} Wochen bis {formatRange(addDays(lastDay, -6), lastDay)} · es zählen die besten{' '}
          {Math.max(1, weeks - dropped)} · höchstens {maxPlayers} Spieler
          {source && picked.length > 0 ? ` · ${picked.length} übernommen` : ''}
        </div>

        {error && <div className="notice notice--error">{error}</div>}

        <button
          className="btn btn--primary btn--block"
          onClick={create}
          disabled={busy || mondayWarning || !name.trim()}
        >
          {busy ? <span className="spinner" /> : null}
          Liga anlegen
        </button>
        <p className="muted small center">
          Die Liga startet als Entwurf. Gestartet wird sie erst, wenn alle da sind — dann frieren
          die Handicaps ein.
        </p>
      </div>
    </div>
  )
}
