import { describe, expect, it } from 'vitest'
import {
  countingWeeks,
  placementPoints,
  placementValue,
  powerRankings,
  standings,
  type PlayerInput,
} from './standings'

function player(
  name: string,
  results: [number, number][],
  extra: Partial<PlayerInput> = {},
): PlayerInput {
  return {
    userId: name.toLowerCase(),
    name,
    avatarUrl: null,
    indoorHandicap: 12,
    joinedWeek: 1,
    status: 'active',
    results: results.map(([weekNumber, points]) => ({ weekNumber, points, confirmed: true })),
    ...extra,
  }
}

describe('Tabelle', () => {
  it('zählt alle Wochen, solange weniger gespielt sind als gewertet werden', () => {
    const table = standings(
      [player('Anna', [[1, 34], [2, 38]]), player('Beat', [[1, 40], [2, 30]])],
      { weeks: 10, droppedWeeks: 2, closedWeeks: [1, 2] },
    )
    expect(table[0].name).toBe('Anna')
    expect(table[0].total).toBe(72)
    expect(table[1].total).toBe(70)
    expect(table[0].droppedWeeks).toEqual([])
  })

  /*
   * Das Streichresultat wächst mit den gespielten Wochen. Vorher griff es erst
   * am Saisonende: Wer in Woche 2 nicht konnte, schleppte seine null Punkte
   * bis Woche 10 mit, obwohl sie dort weggefallen wären — die Tabelle zeigte
   * eine Reihenfolge, die so nie zustande gekommen wäre.
   */
  describe('Streichresultat während der Saison', () => {
    it('zählt in Woche 3 die besten zwei', () => {
      expect(countingWeeks({ weeks: 4, droppedWeeks: 1, closedWeeks: [], startedWeeks: 3 })).toBe(2)
    })

    it('zählt in Woche 4 die besten drei', () => {
      expect(countingWeeks({ weeks: 4, droppedWeeks: 1, closedWeeks: [], startedWeeks: 4 })).toBe(3)
    })

    it('lässt ohne Angabe alles wie bisher', () => {
      expect(countingWeeks({ weeks: 10, droppedWeeks: 2, closedWeeks: [] })).toBe(8)
    })

    it('fällt nie unter eine Woche', () => {
      expect(countingWeeks({ weeks: 4, droppedWeeks: 1, closedWeeks: [], startedWeeks: 1 })).toBe(1)
    })

    it('streicht die verpasste Woche sofort, nicht erst am Schluss', () => {
      // Woche 1 nicht abgegeben, Woche 2 und 3 gespielt. In Woche 3 zählen zwei.
      const table = standings([player('Anna', [[2, 36], [3, 34]])], {
        weeks: 4,
        droppedWeeks: 1,
        closedWeeks: [1, 2, 3],
        startedWeeks: 3,
      })
      expect(table[0].droppedWeeks).toEqual([1])
      expect(table[0].countedWeeks).toEqual([2, 3])
      expect(table[0].total).toBe(70)
    })

    it('streicht bei drei gespielten Runden die schlechteste', () => {
      const table = standings([player('Beat', [[1, 30], [2, 36], [3, 34]])], {
        weeks: 4,
        droppedWeeks: 1,
        closedWeeks: [1, 2, 3],
        startedWeeks: 3,
      })
      expect(table[0].droppedWeeks).toEqual([1])
      expect(table[0].total).toBe(70)
    })

    it('stellt den Verpasser mit dem Mitspieler gleich', () => {
      const table = standings(
        [player('Anna', [[2, 36], [3, 34]]), player('Beat', [[1, 30], [2, 36], [3, 34]])],
        { weeks: 4, droppedWeeks: 1, closedWeeks: [1, 2, 3], startedWeeks: 3 },
      )
      expect(table[0].total).toBe(table[1].total)
    })

    it('nimmt einem spät Dazugekommenen nichts weg', () => {
      // Erst ab Woche 3 dabei, also nur ein Ergebnis — das zählt.
      const table = standings([player('Carla', [[3, 32]], { joinedWeek: 3 })], {
        weeks: 4,
        droppedWeeks: 1,
        closedWeeks: [1, 2, 3],
        startedWeeks: 3,
      })
      expect(table[0].total).toBe(32)
      expect(table[0].droppedWeeks).toEqual([])
    })
  })

  it('streicht am Ende die schlechtesten Wochen', () => {
    const results: [number, number][] = [
      [1, 30], [2, 40], [3, 38], [4, 20], [5, 36],
      [6, 35], [7, 39], [8, 41], [9, 33], [10, 37],
    ]
    const table = standings([player('Anna', results)], {
      weeks: 10,
      droppedWeeks: 2,
      closedWeeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    })
    // Gestrichen werden die 20 aus Woche 4 und die 30 aus Woche 1.
    expect(table[0].droppedWeeks).toEqual([1, 4])
    expect(table[0].total).toBe(299)
    expect(table[0].countedWeeks).toHaveLength(8)
  })

  it('wertet eine verpasste Woche als null Punkte, sobald sie vorbei ist', () => {
    const table = standings([player('Anna', [[1, 34]])], {
      weeks: 10,
      droppedWeeks: 2,
      closedWeeks: [1, 2],
    })
    expect(table[0].byWeek[2]).toBe(0)
    expect(table[0].total).toBe(34)
    expect(table[0].played).toBe(1)
  })

  it('lässt eine laufende Woche offen statt sie als null zu werten', () => {
    const table = standings([player('Anna', [[1, 34]])], {
      weeks: 10,
      droppedWeeks: 2,
      closedWeeks: [1],
    })
    expect(table[0].byWeek[2]).toBeNull()
    expect(table[0].total).toBe(34)
  })

  it('rechnet einem Nachzügler die Wochen vor seinem Einstieg nicht an', () => {
    const table = standings(
      [player('Spät', [[3, 38]], { joinedWeek: 3 })],
      { weeks: 10, droppedWeeks: 2, closedWeeks: [1, 2, 3] },
    )
    expect(table[0].byWeek[1]).toBeNull()
    expect(table[0].byWeek[2]).toBeNull()
    expect(table[0].total).toBe(38)
  })

  it('zählt Wochensiege, auch geteilte', () => {
    const table = standings(
      [
        player('Anna', [[1, 40], [2, 30]]),
        player('Beat', [[1, 40], [2, 35]]),
        player('Carla', [[1, 30], [2, 35]]),
      ],
      { weeks: 10, droppedWeeks: 2, closedWeeks: [1, 2] },
    )
    const wins = Object.fromEntries(table.map((r) => [r.name, r.weekWins]))
    expect(wins).toEqual({ Anna: 1, Beat: 2, Carla: 1 })
  })

  it('entscheidet bei Gleichstand nach der besseren Einzelrunde', () => {
    const table = standings(
      [player('Anna', [[1, 30], [2, 40]]), player('Beat', [[1, 35], [2, 35]])],
      { weeks: 10, droppedWeeks: 2, closedWeeks: [1, 2] },
    )
    expect(table[0].name).toBe('Anna')
    expect(table[0].rank).toBe(1)
    expect(table[1].rank).toBe(2)
  })

  it('entscheidet danach nach Wochensiegen und dann nach dem Handicap', () => {
    const table = standings(
      [
        player('Anna', [[1, 35], [2, 35]], { indoorHandicap: 14 }),
        player('Beat', [[1, 35], [2, 35]], { indoorHandicap: 8 }),
      ],
      { weeks: 10, droppedWeeks: 2, closedWeeks: [1, 2] },
    )
    // Gleiche Punkte, gleiche beste Runde, gleiche Wochensiege → tieferes Handicap.
    expect(table[0].name).toBe('Beat')
    // Und der gleiche Rang, weil sich die Kriterien nicht unterscheiden.
    expect(table[0].rank).toBe(1)
    expect(table[1].rank).toBe(1)
  })

  it('stellt Ausgeschiedene ans Ende', () => {
    const table = standings(
      [
        player('Weg', [[1, 44]], { status: 'withdrawn' }),
        player('Da', [[1, 20]]),
      ],
      { weeks: 10, droppedWeeks: 2, closedWeeks: [1] },
    )
    expect(table[0].name).toBe('Da')
  })

  it('weist unbestätigte Karten aus', () => {
    const anna = player('Anna', [[1, 34]])
    anna.results[0].confirmed = false
    const table = standings([anna], { weeks: 10, droppedWeeks: 2, closedWeeks: [1] })
    expect(table[0].unconfirmed).toBe(1)
  })
})

describe('Power Rankings', () => {
  it('gewichtet die Form höher als den Schnitt', () => {
    const steigend = player('Steigend', [[1, 20], [2, 24], [3, 40], [4, 42], [5, 44]])
    const fallend = player('Fallend', [[1, 44], [2, 42], [3, 30], [4, 26], [5, 24]])
    const power = powerRankings([steigend, fallend])
    expect(power[0].name).toBe('Steigend')
    expect(power[0].trend).toBeGreaterThan(0)
    expect(power[1].trend).toBeLessThan(0)
  })

  it('rechnet Form aus den letzten drei Runden', () => {
    const power = powerRankings([player('Anna', [[1, 10], [2, 10], [3, 30], [4, 30], [5, 30]])])
    expect(power[0].form).toBe(30)
    expect(power[0].previousForm).toBe(10) // Runde 1 und 2, es gibt nur zwei
    expect(power[0].average).toBe(22)
  })

  it('lässt den Trend offen, wenn es noch keine Vorgeschichte gibt', () => {
    const power = powerRankings([player('Neu', [[1, 30]])])
    expect(power[0].trend).toBeNull()
    expect(power[0].spread).toBe(0)
  })

  it('misst die Verlässlichkeit über die Streuung', () => {
    const ruhig = powerRankings([player('Ruhig', [[1, 34], [2, 35], [3, 36]])])[0]
    const wild = powerRankings([player('Wild', [[1, 20], [2, 50], [3, 35]])])[0]
    expect(ruhig.spread).toBeLessThan(wild.spread)
  })

  it('lässt Ausgeschiedene und Spieler ohne Runde weg', () => {
    const power = powerRankings([
      player('Weg', [[1, 40]], { status: 'withdrawn' }),
      player('Leer', []),
      player('Da', [[1, 30]]),
    ])
    expect(power.map((p) => p.name)).toEqual(['Da'])
  })
})

describe('Platzpunkte', () => {
  const opts = { weeks: 3, droppedWeeks: 0, closedWeeks: [1, 2, 3] }

  it('zahlt dem Sieger 15 und dem Letzten 3, egal wie gross das Feld ist', () => {
    for (const feld of [2, 3, 6, 8, 11, 20]) {
      expect(placementValue(0, feld)).toBe(15)
      expect(placementValue(feld - 1, feld)).toBe(3)
    }
  })

  it('verteilt dazwischen nach Anteil des geschlagenen Feldes', () => {
    // Bei sechs Spielern schlaegt der Zweite vier von fuenf: 3 + 12 × 4/5.
    expect(placementValue(1, 6)).toBe(12.6)
    expect(placementValue(2, 6)).toBe(10.2)
    expect(placementValue(3, 6)).toBe(7.8)
    expect(placementValue(4, 6)).toBe(5.4)
    // Bei elf ist derselbe Platz mehr wert, weil mehr dahinter liegen.
    expect(placementValue(3, 11)).toBe(11.4)
  })

  it('gibt dem einzigen Teilnehmer die volle Punktzahl', () => {
    expect(placementValue(0, 1)).toBe(15)
  })

  /**
   * Der Kern des Vorschlags: Eine feste Leiter zahlt dem Letzten bei sechs
   * Spielern mehr als bei elf, und damit wird ein duenner Abend zur Goldgrube.
   */
  it('macht einen duennen Abend nicht wertvoller als einen vollen', () => {
    const duenn = placementPoints(
      [player('A', [[1, 40]]), player('B', [[1, 30]]), player('C', [[1, 20]])],
      1,
    )
    const voll = placementPoints(
      [
        player('A', [[1, 40]]),
        player('B', [[1, 38]]),
        player('C', [[1, 36]]),
        player('D', [[1, 34]]),
        player('E', [[1, 32]]),
        player('F', [[1, 20]]),
      ],
      1,
    )
    expect(duenn[2].results[0].points).toBe(3)
    expect(voll[5].results[0].points).toBe(3)
  })

  it('belohnt Antreten gegenueber Fernbleiben', () => {
    const table = standings(
      placementPoints(
        [
          player('Immerda', [[1, 20], [2, 20], [3, 20]]),
          player('Fehltoft', [[1, 45]]),
          player('Sieger', [[1, 50], [2, 50], [3, 50]]),
        ],
        3,
      ),
      opts,
    )
    const immerda = table.find((r) => r.userId === 'immerda')!
    const fehltoft = table.find((r) => r.userId === 'fehltoft')!
    // Dreimal Letzter: 3 + 3 + 3. Einmal Zweiter, dann nichts: 9 + 0 + 0.
    expect(immerda.total).toBe(9)
    expect(fehltoft.total).toBe(9)
    // Und wer gar nie Letzter wird, liegt klar darueber.
    expect(table[0].total).toBe(45)
  })

  /**
   * Die Gegenprobe zur Sorge, dass ein dreifacher Letzter noch mitspielt: ein
   * Viertel der Siegerpunkte, nicht die Haelfte.
   */
  it('laesst einen dreifachen Letzten nicht in Siegesnaehe kommen', () => {
    const table = standings(
      placementPoints(
        [
          player('Sieger', [[1, 50], [2, 50], [3, 50]]),
          player('Mitte', [[1, 35], [2, 35], [3, 35]]),
          player('Letzter', [[1, 10], [2, 10], [3, 10]]),
        ],
        3,
      ),
      opts,
    )
    const letzter = table.find((r) => r.userId === 'letzter')!
    expect(letzter.total / table[0].total).toBeCloseTo(0.2, 5)
  })

  it('belohnt eine Traumrunde nicht staerker als einen knappen Sieg', () => {
    const knapp = placementPoints([player('A', [[1, 37]]), player('B', [[1, 36]])], 1)
    const haushoch = placementPoints([player('A', [[1, 49]]), player('B', [[1, 36]])], 1)
    expect(knapp[0].results[0].points).toBe(15)
    expect(haushoch[0].results[0].points).toBe(15)
  })

  it('teilt bei Gleichstand die belegten Plaetze', () => {
    // Zwei auf Platz 2 und 3 von vier: (11 + 7) / 2.
    const feld = placementPoints(
      [
        player('A', [[1, 40]]),
        player('B', [[1, 30]]),
        player('C', [[1, 30]]),
        player('D', [[1, 20]]),
      ],
      1,
    )
    expect(feld[1].results[0].points).toBe(9)
    expect(feld[2].results[0].points).toBe(9)
    expect(feld[0].results[0].points).toBe(15)
    expect(feld[3].results[0].points).toBe(3)
  })

  it('laesst Wochen ohne Karte unberuehrt', () => {
    const feld = placementPoints([player('A', [[1, 40]]), player('B', [[2, 30]])], 2)
    expect(feld[0].results).toHaveLength(1)
    expect(feld[1].results).toHaveLength(1)
    // Jeder war in seiner Woche allein und damit Sieger.
    expect(feld[0].results[0].points).toBe(15)
    expect(feld[1].results[0].points).toBe(15)
  })

  it('rechnet Streichresultate auf den umgerechneten Punkten', () => {
    const table = standings(
      placementPoints(
        [
          player('A', [[1, 40], [2, 40], [3, 10]]),
          player('B', [[1, 30], [2, 30], [3, 30]]),
        ],
        3,
      ),
      { ...opts, droppedWeeks: 1 },
    )
    const a = table.find((r) => r.userId === 'a')!
    // Woche 3 verloren, also gestrichen: zwei Siege bleiben.
    expect(a.droppedWeeks).toEqual([3])
    expect(a.total).toBe(30)
  })

  it('summiert ohne Fliesskomma-Schwanz', () => {
    const table = standings(
      placementPoints(
        [
          player('A', [[1, 40], [2, 30], [3, 35]]),
          player('B', [[1, 35], [2, 40], [3, 30]]),
          player('C', [[1, 30], [2, 35], [3, 40]]),
          player('D', [[1, 20], [2, 20], [3, 20]]),
          player('E', [[1, 10], [2, 10], [3, 10]]),
          player('F', [[1, 5], [2, 5], [3, 5]]),
        ],
        3,
      ),
      opts,
    )
    for (const row of table) expect(Number.isInteger(row.total * 10)).toBe(true)
  })
})
