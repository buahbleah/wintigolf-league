import { useState } from 'react'
import { api, ApiError } from '@/net/api'
import { useSession } from '@/state/session'
import type { Season } from '@/state/league'

/**
 * Startwerte aus einer anderen Liga übernehmen.
 *
 * Der Übergang von der Preseason in die Saison: dort hat sich ein Handicap
 * erspielt, das näher an der Wahrheit liegt als die halbierte Schätzung aus
 * dem Outdoor-Wert. Beim Eröffnen stand es noch nicht fest, also wird es hier
 * nachgeholt, wenn es so weit ist.
 */
export function AdoptHandicaps({ season, onDone }: { season: Season; onDone: () => void }) {
  const { seasons } = useSession()
  const andere = seasons.filter((s) => s.id !== season.id)
  const [quelle, setQuelle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ergebnis, setErgebnis] = useState<
    { from: string; matched: number; changed: { name: string; von: number | null; auf: number }[] } | null
  >(null)

  if (andere.length === 0) return null

  async function übernehmen() {
    setBusy(true)
    setError(null)
    setErgebnis(null)
    try {
      setErgebnis(
        await api.post(`/api/admin/adopt-handicaps?season=${encodeURIComponent(season.id)}`, {
          fromSeasonId: quelle,
        }),
      )
      onDone()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Das hat nicht geklappt.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card stack">
      <div className="card-title">
        <h3>Startwerte übernehmen</h3>
      </div>
      <p className="muted small">
        Holt den Stand aus einer anderen Liga als Startwert hierher — etwa am Ende einer Preseason.
        Wer dort nicht mitgespielt hat, bleibt, wie er ist. Gespielte Runden ändern sich nicht:
        jede hält das Handicap fest, mit dem sie gespielt wurde.
      </p>

      <div className="field">
        <label htmlFor="quelle">Aus welcher Liga?</label>
        <select id="quelle" value={quelle} onChange={(e) => setQuelle(e.target.value)}>
          <option value="">Liga wählen</option>
          {andere.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {error && <div className="notice notice--error">{error}</div>}
      {ergebnis && (
        <div className="notice">
          {ergebnis.changed.length === 0
            ? `Aus ${ergebnis.from}: ${ergebnis.matched} Spieler gefunden, nichts zu ändern.`
            : `Aus ${ergebnis.from} übernommen: ${ergebnis.changed
                .map((c) => `${c.name} ${c.von ?? '—'} → ${c.auf}`)
                .join(' · ')}`}
        </div>
      )}

      <button
        className="btn btn--ghost btn--block"
        onClick={übernehmen}
        disabled={busy || !quelle}
      >
        {busy ? <span className="spinner" /> : null}
        Startwerte übernehmen
      </button>
    </div>
  )
}
