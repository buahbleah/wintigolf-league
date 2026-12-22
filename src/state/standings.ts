import { useCallback, useEffect, useState } from 'react'
import { api } from '@/net/api'
import { useSession } from '@/state/session'
import type { PowerRow, StandingRow } from '@/core/standings'

export interface StandingsData {
  season: {
    id: string
    name: string
    status: string
    weeks: number
    droppedWeeks: number
    countingWeeks: number
    closedWeeks: number[]
    engine: 'whs' | 'congu' | 'average'
  } | null
  table: StandingRow[]
  /** Dieselbe Saison nach Platzpunkten. */
  placement: StandingRow[]
  power: PowerRow[]
}

/** Tabelle und Power Rankings, gerechnet auf dem Server. */
export function useStandings(userId: string | null) {
  const { seasonId } = useSession()
  const [data, setData] = useState<StandingsData | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!userId) {
      setData(null)
      setLoading(false)
      return
    }
    try {
      setData(await api.get<StandingsData>('/api/standings'))
    } catch {
      /*
       * Eine gescheiterte Abfrage wirft nicht weg, was schon da ist.
       *
       * Vorher stand hier setData(null), und das log: die Tabelle verschwand
       * und an ihrer Stelle stand "Noch keine Runde gespielt" — mitten in der
       * Saison, nur weil eine Anfrage nicht durchkam. Zwei Abfragen kurz
       * hintereinander reichten dafür; die zweite scheiterte, die erste hatte
       * die Tabelle längst geliefert.
       */
    } finally {
      setLoading(false)
    }
  }, [userId, seasonId])

  /*
   * Beim Wechsel der Liga — oder des Kontos — ist die alte Tabelle nicht bloss
   * veraltet, sondern die falsche. Darum hier leeren, und nur hier: `reload()`
   * von Hand lässt stehen, was da ist, damit eine misslungene Abfrage nicht
   * mitten in der Saison «Noch keine Runde gespielt» auf den Schirm schreibt.
   */
  useEffect(() => {
    setData(null)
    setLoading(true)
    void load()
  }, [load])

  return { data, loading, reload: load }
}
