import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { api, setRequestSeason } from '@/net/api'
import type { MeResponse, SeasonSummary, User } from '@/core/types'

/**
 * Wer angemeldet ist, was gerade läuft, und welche Liga gemeint ist.
 *
 * Die App fragt das einmal beim Start und danach nach jeder Änderung, die etwas
 * daran dreht. Alles andere lädt jeder Screen selber.
 *
 * Seit mehrere Ligen nebeneinander laufen können, gehört die Wahl hierher und
 * nicht in einen Screen: sie gilt für alles, was danach geladen wird, und sie
 * muss stehen, bevor die erste Abfrage rausgeht.
 */

interface SessionValue {
  state: MeResponse
  loading: boolean
  /** Alle Ligen, die dieser Mensch sehen darf. */
  seasons: SeasonSummary[]
  /** Die gewählte Liga — oder null, solange es keine gibt. */
  seasonId: string | null
  chooseSeason: (id: string) => void
  refresh: () => Promise<void>
  setUser: (user: User) => void
  signOut: () => Promise<void>
}

const empty: MeResponse = { user: null }
const Ctx = createContext<SessionValue>({
  state: empty,
  loading: true,
  seasons: [],
  seasonId: null,
  chooseSeason: () => {},
  refresh: async () => {},
  setUser: () => {},
  signOut: async () => {},
})

/**
 * Die Wahl überlebt das Schliessen der App.
 *
 * Wer die Preseason spielt und die Januar-Liga nur beobachtet, will nicht bei
 * jedem Start neu umschalten. Lässt der Browser nichts speichern — privates
 * Fenster, abgeschaltete Daten —, fällt die App auf die oberste Liga zurück;
 * das ist unbequem, aber nie falsch.
 */
const MERKE = 'wintigolf.liga'

function gemerkt(): string | null {
  try {
    return localStorage.getItem(MERKE)
  } catch {
    return null
  }
}

/** Die gemerkte Liga, falls es sie noch gibt — sonst die oberste. */
function waehle(list: SeasonSummary[]): string | null {
  const merk = gemerkt()
  if (merk && list.some((s) => s.id === merk)) return merk
  return list[0]?.id ?? null
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<MeResponse>(empty)
  const [loading, setLoading] = useState(true)
  const [seasonId, setSeasonId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const next = await api.get<MeResponse>('/api/auth/me')
      const list = next.seasons ?? (next.season ? [next.season] : [])
      /*
       * Erst der API-Schicht sagen, welche Liga gilt, dann den Zustand setzen.
       * Andersherum liefe die erste Abfrage eines Screens ohne Liga los und
       * bekäme die oberste statt der gewählten.
       */
      const chosen = waehle(list)
      setRequestSeason(chosen)
      setSeasonId(chosen)
      setState(next)
    } catch {
      setRequestSeason(null)
      setSeasonId(null)
      setState(empty)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Wenn die App aus dem Hintergrund zurückkommt, kann in der Zwischenzeit eine
  // Karte bestätigt oder eine Woche freigeschaltet worden sein.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refresh])

  const chooseSeason = useCallback((id: string) => {
    try {
      localStorage.setItem(MERKE, id)
    } catch {
      /* Dann gilt die Wahl eben nur für diesen Besuch. */
    }
    setRequestSeason(id)
    setSeasonId(id)
  }, [])

  const value = useMemo<SessionValue>(
    () => ({
      state,
      loading,
      seasons: state.seasons ?? (state.season ? [state.season] : []),
      seasonId,
      chooseSeason,
      refresh,
      setUser: (user: User) => setState((prev) => ({ ...prev, user })),
      signOut: async () => {
        await api.post('/api/auth/logout')
        setRequestSeason(null)
        setSeasonId(null)
        setState(empty)
      },
    }),
    [state, loading, seasonId, chooseSeason, refresh],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useSession(): SessionValue {
  return useContext(Ctx)
}

/** Kurzform für Screens, die ohne angemeldeten Spieler gar nicht erscheinen. */
export function useUser(): User {
  const { state } = useSession()
  if (!state.user) throw new Error('Dieser Screen erscheint nur angemeldet.')
  return state.user
}
