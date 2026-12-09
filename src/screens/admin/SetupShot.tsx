import { useRef, useState } from 'react'
import { api, ApiError } from '@/net/api'
import { shrinkToDataUrl } from '@/core/images'
import type { Season } from '@/state/league'

/**
 * Das Bild der Simulator-Einstellungen, hinterlegt vom Admin.
 *
 * Die Regelseite sagt, was gilt — Gimmie 1.2 m, Wind aus, Greens Standard.
 * Am Simulator steht man aber vor einem Menü und nicht vor der Regelseite,
 * und dann stellt jeder nach eigenem Gutdünken ein. Ein Screenshot der
 * richtigen Einstellungen beendet das: so sieht es aus, so stell es ein.
 */
export function SetupShot({ season, onChange }: { season: Season; onChange: () => void }) {
  const kamera = useRef<HTMLInputElement>(null)
  const galerie = useRef<HTMLInputElement>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /* Zählt hoch, sobald ein neues Bild oben ist: sonst zeigt der Browser das
     alte aus seinem Zwischenspeicher. */
  const [stand, setStand] = useState(() => Date.now())
  const [vorhanden, setVorhanden] = useState(true)

  const adresse = `/api/seasons/setup-shot?season=${encodeURIComponent(season.id)}&v=${stand}`

  async function hochladen(event: React.ChangeEvent<HTMLInputElement>) {
    const datei = event.target.files?.[0]
    if (!datei) return
    setBusy(true)
    setError(null)
    try {
      const bild = await shrinkToDataUrl(datei, 1600)
      await api.post(`/api/seasons/setup-shot?season=${encodeURIComponent(season.id)}`, {
        image: bild,
        note: note.trim() || undefined,
      })
      setStand(Date.now())
      setVorhanden(true)
      onChange()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Das Bild liess sich nicht laden.')
    } finally {
      setBusy(false)
      event.target.value = ''
    }
  }

  async function wegnehmen() {
    setBusy(true)
    setError(null)
    try {
      await api.del(`/api/seasons/setup-shot?season=${encodeURIComponent(season.id)}`)
      setVorhanden(false)
      onChange()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Das hat nicht geklappt.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card stack">
      <div className="card-title">
        <h3>Simulator-Einstellungen</h3>
      </div>
      <p className="muted small">
        Ein Bild deiner Einstellungen in GSPro — Gimmie, Wind, Greens, Tee. Alle sehen es bei der
        Woche und stellen danach ein, damit die Karten vergleichbar bleiben.
      </p>

      {vorhanden && (
        <img
          className="setup-shot"
          src={adresse}
          alt="Die Einstellungen am Simulator"
          onError={() => setVorhanden(false)}
        />
      )}

      <div className="field">
        <label htmlFor="setupnote">Notiz dazu</label>
        <input
          id="setupnote"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="z. B. «Tee Gelb für alle, Wind aus»"
        />
        <span className="hint">Wird mit dem nächsten Bild gespeichert.</span>
      </div>

      {error && <div className="notice notice--error">{error}</div>}

      <div className="row">
        <button className="btn btn--ghost" onClick={() => kamera.current?.click()} disabled={busy}>
          Foto aufnehmen
        </button>
        <button className="btn btn--ghost" onClick={() => galerie.current?.click()} disabled={busy}>
          Aus der Galerie
        </button>
        {vorhanden && (
          <button
            className="btn btn--quiet"
            onClick={wegnehmen}
            disabled={busy}
            style={{ color: 'var(--red)' }}
          >
            Wegnehmen
          </button>
        )}
      </div>

      <input
        ref={kamera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={hochladen}
      />
      <input ref={galerie} type="file" accept="image/*" hidden onChange={hochladen} />
    </div>
  )
}
