import { describe, expect, it } from 'vitest'
import {
  conguDelta,
  finalIndex,
  indexForWeek,
  averageWindow,
  indexFromAverage,
  indexFromDifferentials,
  indexToPlay,
  replaySeason,
} from './handicapEngine'
import { DEFAULT_SETTINGS, type LeagueSettings } from './settings'

const whs: LeagueSettings = { ...DEFAULT_SETTINGS, engine: 'whs' }
const congu: LeagueSettings = { ...DEFAULT_SETTINGS, engine: 'congu' }

function rounds(values: { week: number; points: number; diff: number }[]) {
  return values.map((v) => ({ weekNumber: v.week, points: v.points, differential: v.diff }))
}

describe('WHS-Tabelle für kurze Historien', () => {
  it('rechnet schon ab der ersten Runde wie bei dreien', () => {
    expect(indexFromDifferentials([12.0])).toBe(10)
    expect(indexFromDifferentials([12.0, 14.0])).toBe(10)
  })

  it('gibt ohne Runde gar nichts', () => {
    expect(indexFromDifferentials([])).toBeNull()
  })

  it('nimmt bei drei Runden das tiefste minus 2.0', () => {
    expect(indexFromDifferentials([18.0, 14.0, 16.0])).toBe(12)
  })

  it('nimmt bei vier Runden das tiefste minus 1.0', () => {
    expect(indexFromDifferentials([18.0, 14.0, 16.0, 20.0])).toBe(13)
  })

  it('nimmt bei fünf Runden das tiefste ohne Abzug', () => {
    expect(indexFromDifferentials([18, 14, 16, 20, 22])).toBe(14)
  })

  it('nimmt bei sechs Runden den Schnitt der zwei tiefsten minus 1.0', () => {
    // tiefste zwei: 14 und 15 → 14.5 − 1.0
    expect(indexFromDifferentials([18, 14, 16, 20, 22, 15])).toBe(13.5)
  })

  it('nimmt bei acht Runden den Schnitt der zwei tiefsten ohne Abzug', () => {
    expect(indexFromDifferentials([18, 14, 16, 20, 22, 15, 19, 21])).toBe(14.5)
  })

  it('nimmt bei zehn Runden den Schnitt der drei tiefsten', () => {
    // tiefste drei: 14, 15, 16 → 15.0
    expect(indexFromDifferentials([18, 14, 16, 20, 22, 15, 19, 21, 23, 17])).toBe(15)
  })

  it('schaut nie weiter zurück als zwanzig Runden', () => {
    const many = [...Array(25)].map((_, i) => (i < 5 ? 2 : 20))
    // Die fünf sehr guten Runden sind aus dem Fenster gefallen.
    expect(indexFromDifferentials(many)).toBe(20)
  })
})

describe('Eine Saison durchrechnen, WHS', () => {
  it('bewegt sich schon nach der ersten Runde', () => {
    const steps = replaySeason(
      12.3,
      rounds([
        { week: 1, points: 34, diff: 15 },
        { week: 2, points: 36, diff: 13 },
      ]),
      whs,
    )
    // Runde 1: 15 − 2.0 = 13.0, das sind 0.7 mehr und damit innerhalb der
    // Spanne. Runde 2: das tiefere Differential zählt, 13 − 2.0 = 11.0.
    expect(steps.map((s) => s.after)).toEqual([13, 11])
    expect(steps[0].reason).toContain('Schnitt der besten')
  })

  it('deckelt auch die erste Runde auf die erlaubte Spanne', () => {
    const steps = replaySeason(
      12.3,
      rounds([
        { week: 1, points: 30, diff: 20 },
        { week: 2, points: 30, diff: 21 },
        { week: 3, points: 28, diff: 22 },
      ]),
      whs,
    )
    // Gemessen wären 20 − 2 = 18.0, das sind 5.7 mehr. Nach oben gilt auch in
    // der Eichphase die einfache Spanne von 2.0 — eine schlechte Runde soll ein
    // Handicap nicht aufblähen. Also in Zweierschritten bis dorthin.
    expect(steps[0].after).toBe(14.3)
    expect(steps[0].reason).toContain('auf +2.0 gedeckelt')
    expect(steps.map((s) => s.after)).toEqual([14.3, 16.3, 18])
  })

  /**
   * Die Eichphase ist nur nach unten schneller: wer besser ist als geschätzt,
   * kommt in drei Wochen dorthin, wo er wirklich spielt. Nach oben bleibt es
   * bei der normalen Spanne.
   */
  it('lässt das Handicap in der Eichphase doppelt so schnell sinken', () => {
    const steps = replaySeason(
      20,
      rounds([
        { week: 1, points: 40, diff: 8 },
        { week: 2, points: 40, diff: 8 },
        { week: 3, points: 40, diff: 8 },
      ]),
      { ...whs, calibrationWeeks: 3 },
    )
    expect(steps[2].before - steps[2].after).toBeCloseTo(4, 5)
    expect(steps[2].reason).toContain('auf −4.0 gedeckelt')
  })

  it('deckelt nach der Eichphase in beide Richtungen gleich', () => {
    const rise = replaySeason(
      12.3,
      rounds([
        { week: 4, points: 30, diff: 20 },
        { week: 5, points: 30, diff: 21 },
        { week: 6, points: 28, diff: 22 },
      ]),
      whs,
    )
    expect(rise[2].after - rise[2].before).toBeLessThanOrEqual(2)
  })

  it('zieht bei einer aussergewöhnlichen Runde zusätzlich ab', () => {
    const steps = replaySeason(
      20,
      rounds([
        { week: 4, points: 36, diff: 20 },
        { week: 5, points: 36, diff: 20 },
        { week: 6, points: 50, diff: 8 },
      ]),
      { ...whs, maxMovePerRound: 20, calibrationWeeks: 0 },
    )
    // Tiefstes 8 minus 2 (drei Runden) = 6.0, und weil die Runde 12 besser war
    // als das Handicap davor, nochmals 2.0 weniger.
    expect(steps[2].after).toBe(4)
    expect(steps[2].reason).toContain('−2.0')
  })

  it('lässt das Handicap nie weit über den Tiefstwert der Saison steigen', () => {
    const steps = replaySeason(
      10,
      rounds([
        { week: 4, points: 40, diff: 8 },
        { week: 5, points: 40, diff: 8 },
        { week: 6, points: 40, diff: 8 },
        { week: 7, points: 10, diff: 30 },
        { week: 8, points: 10, diff: 30 },
        { week: 9, points: 10, diff: 30 },
      ]),
      { ...whs, calibrationWeeks: 0, maxMovePerRound: 10 },
    )
    const low = Math.min(...steps.map((s) => s.after))
    const last = steps[steps.length - 1].after
    expect(last).toBeLessThanOrEqual(low + whs.softCap)
  })

  /**
   * Der Fall, für den das Verfahren überhaupt gewählt wurde: Startwert zu tief
   * geschätzt. Nach ein paar Runden muss das Handicap dort sein, wo gespielt
   * wird — der Soft Cap darf eine Fehlschätzung nicht festschreiben.
   */
  it('holt einen zu tief geschätzten Startwert wieder ein', () => {
    const steps = replaySeason(
      8,
      rounds([
        { week: 1, points: 24, diff: 26 },
        { week: 2, points: 23, diff: 27 },
        { week: 3, points: 25, diff: 25 },
        { week: 4, points: 24, diff: 26 },
        { week: 5, points: 26, diff: 24 },
        { week: 6, points: 25, diff: 25 },
      ]),
      whs,
    )
    // Es klettert jede Runde weiter nach oben, statt vom Soft Cap bei einem
    // falschen Startwert festgehalten zu werden — in Zweierschritten, denn
    // nach oben gilt die normale Spanne auch in der Eichphase. Und es fängt
    // sofort an, nicht erst ab der dritten Runde.
    expect(steps[steps.length - 1].after).toBe(20)
    expect(steps.map((s) => s.after)).toEqual([10, 12, 14, 16, 18, 20])

    // Und nach ein paar Runden mehr steht es dort, wo gespielt wird.
    const longer = replaySeason(
      8,
      rounds(
        [...Array(10)].map((_, i) => ({ week: i + 1, points: 25, diff: 25 })),
      ),
      whs,
    )
    expect(longer[longer.length - 1].after).toBeGreaterThanOrEqual(22)
  })

  it('bleibt in den Grenzen', () => {
    const steps = replaySeason(
      54,
      rounds([
        { week: 4, points: 0, diff: 60 },
        { week: 5, points: 0, diff: 60 },
        { week: 6, points: 0, diff: 60 },
      ]),
      { ...whs, calibrationWeeks: 0, maxMovePerRound: 50 },
    )
    expect(steps[2].after).toBeLessThanOrEqual(54)
  })
})

describe('CONGU', () => {
  it('ändert innerhalb der Pufferzone nichts', () => {
    expect(conguDelta(35, congu)).toBe(0)
    expect(conguDelta(36, congu)).toBe(0)
    expect(conguDelta(37, congu)).toBe(0)
  })

  it('kürzt über der Pufferzone je Punkt', () => {
    expect(conguDelta(40, congu)).toBe(-0.6)
  })

  it('erhöht unter der Pufferzone je Punkt', () => {
    expect(conguDelta(30, congu)).toBe(1)
  })

  it('rechnet eine Saison Schritt für Schritt durch', () => {
    const steps = replaySeason(
      12.3,
      rounds([
        { week: 4, points: 42, diff: 10 },
        { week: 5, points: 33, diff: 18 },
        { week: 6, points: 36, diff: 14 },
      ]),
      congu,
    )
    expect(steps[0].after).toBe(11.3) // −1.0
    expect(steps[1].after).toBe(11.7) // +0.4
    expect(steps[2].after).toBe(11.7) // Pufferzone
  })

  it('bewegt sich in der Eichphase doppelt so weit', () => {
    const steps = replaySeason(
      12.3,
      rounds([{ week: 1, points: 60, diff: 2 }]),
      { ...congu, maxMovePerRound: 1, calibrationWeeks: 3 },
    )
    // −4.6 wären es, gedeckelt auf 1.0 × Faktor 2.
    expect(steps[0].after).toBe(10.3)
  })
})

describe('Welches Handicap in welcher Woche gilt', () => {
  /* Eine Liga *mit* Eichphase — die Vorgabe ist seit dem Schnitt-Verfahren 0,
     und genau diese Tests prüfen ja die Wochen, in denen sie greift. */
  const whsEich: LeagueSettings = { ...whs, calibrationWeeks: 3 }
  const steps = replaySeason(
    12.3,
    rounds([
      { week: 1, points: 30, diff: 20 },
      { week: 2, points: 30, diff: 21 },
      { week: 3, points: 28, diff: 22 },
      { week: 4, points: 34, diff: 17 },
    ]),
    whsEich,
  )

  it('spielt in der Eichphase auf dem Startwert', () => {
    expect(indexForWeek(12.3, steps, 1, whsEich)).toBe(12.3)
    expect(indexForWeek(12.3, steps, 3, whsEich)).toBe(12.3)
  })

  it('spielt ohne Eichphase ab Woche 2 auf dem gerechneten Wert', () => {
    expect(indexForWeek(12.3, steps, 1, whs)).toBe(12.3)
    expect(indexForWeek(12.3, steps, 2, whs)).toBe(steps[0].after)
    expect(indexToPlay(12, 16, 2, whs)).toBe(16)
  })

  it('spielt danach auf dem gemessenen Wert', () => {
    expect(indexForWeek(12.3, steps, 4, whsEich)).toBe(steps[2].after)
    expect(indexForWeek(12.3, steps, 5, whsEich)).toBe(steps[3].after)
  })

  /**
   * Das ist der Weg, den der Server nimmt, wenn eine Karte angelegt wird: er
   * hat den Startwert und den aktuellen Stand, nicht den ganzen Verlauf. Die
   * Regel muss dieselbe sein — sonst wird in der Eichphase auf einem Wert
   * gespielt, der sich schon bewegt hat.
   */
  it('nimmt in der Eichphase den Startwert, auch wenn der aktuelle schon gewandert ist', () => {
    expect(indexToPlay(12, 16, 1, whsEich)).toBe(12)
    expect(indexToPlay(12, 16, 3, whsEich)).toBe(12)
    expect(indexToPlay(12, 16, 3, { ...congu, calibrationWeeks: 3 })).toBe(12)
  })

  it('nimmt ab Woche 4 den aktuellen Wert', () => {
    expect(indexToPlay(12, 16, 4, whsEich)).toBe(16)
    expect(indexToPlay(12, 9.4, 10, whsEich)).toBe(9.4)
  })

  it('fällt ohne aktuellen Wert auf den Startwert zurück', () => {
    expect(indexToPlay(12, null, 7, whs)).toBe(12)
  })

  it('behandelt Playoff-Wochen wie die Zeit nach der Eichphase', () => {
    expect(indexToPlay(12, 16, 11, whs)).toBe(16)
  })

  it('deckt sich mit der Regel über den ganzen Verlauf', () => {
    for (const week of [1, 2, 3, 4, 5]) {
      const before = steps.filter((s) => s.weekNumber < week)
      const current = before.length ? before[before.length - 1].after : null
      expect(indexForWeek(12.3, steps, week, whs)).toBe(indexToPlay(12.3, current, week, whs))
    }
  })
})

describe('Ein Eingriff des Admins', () => {
  /* Zehn Runden, die klar auf ein tiefes Handicap zeigen. */
  const zehn = rounds(
    [...Array(10)].map((_, i) => ({ week: i + 1, points: 36, diff: 8 })),
  )

  it('setzt das Handicap ab der nächsten Runde auf den gesetzten Wert', () => {
    const ohne = replaySeason(10, zehn, whs)
    const gemessen = ohne[ohne.length - 1].after

    const mit = replaySeason(10, zehn, whs, { value: 15, afterRounds: 10 })
    // Die zehn Runden davor rechnen gleich — der Eingriff kam danach.
    expect(mit.map((s) => s.after)).toEqual(ohne.map((s) => s.after))
    expect(finalIndex(10, mit, { value: 15, afterRounds: 10 })).toBe(15)
    expect(gemessen).not.toBe(15)
  })

  it('setzt nach dem Eingriff auf dem gesetzten Wert an', () => {
    const elf = [...zehn, { weekNumber: 11, points: 36, differential: 8 }]
    const steps = replaySeason(10, elf, whs, { value: 15, afterRounds: 10 })
    /* Die elfte Runde ist nach dem Eingriff die erste und zählt jetzt sofort:
       8 − 2.0 = 6.0. Von 15 herunter sind das neun Punkte, erlaubt sind zwei. */
    expect(steps[10].before).toBe(15)
    expect(steps[10].after).toBe(13)
    expect(steps[10].reason).toContain('gedeckelt')
  })

  it('misst nach dem Eingriff nur noch die neuen Runden — ohne die alten', () => {
    const dreizehn = [
      ...zehn,
      { weekNumber: 11, points: 20, differential: 26 },
      { weekNumber: 12, points: 20, differential: 26 },
      { weekNumber: 13, points: 20, differential: 26 },
    ]
    const steps = replaySeason(10, dreizehn, whs, { value: 15, afterRounds: 10 })
    /* Nur die neuen Differentials zählen: 26 − 2.0 = 24, gedeckelt auf +2.0
       pro Runde, also 15 → 17 → 19 → 21. Die alten Achter dürfen nicht mehr
       mitreden. */
    expect(steps.slice(10).map((s) => s.after)).toEqual([17, 19, 21])
    expect(steps[12].reason).toContain('gedeckelt')
  })

  it('wirkt auch, wenn er vor allen Runden steht', () => {
    const steps = replaySeason(10, zehn, whs, { value: 20, afterRounds: 0 })
    expect(steps[0].before).toBe(20)
  })

  it('ändert ohne Eingriff nichts am bisherigen Verlauf', () => {
    expect(replaySeason(10, zehn, whs, null).map((s) => s.after)).toEqual(
      replaySeason(10, zehn, whs).map((s) => s.after),
    )
  })
})

describe('Schnitt-Verfahren', () => {
  const schnitt: LeagueSettings = { ...DEFAULT_SETTINGS, engine: 'average' }

  it('füllt das Fenster am Anfang mit Startrunden auf', () => {
    expect(averageWindow([6], 12, 5, 3)).toEqual([6, 12, 12])
    expect(averageWindow([6, 18], 12, 5, 3)).toEqual([6, 18, 12])
    expect(averageWindow([6, 18, 9], 12, 5, 3)).toEqual([6, 18, 9])
  })

  it('nimmt den Schnitt über das Fenster', () => {
    // (6 + 12 + 12) / 3
    expect(indexFromAverage([6], 12, 5, 3)).toBe(10)
    // (6 + 18 + 12) / 3
    expect(indexFromAverage([6, 18], 12, 5, 3)).toBe(12)
    // (6 + 18 + 9) / 3
    expect(indexFromAverage([6, 18, 9], 12, 5, 3)).toBe(11)
  })

  it('gibt ohne Runde gar nichts', () => {
    expect(indexFromAverage([], 12, 5, 3)).toBeNull()
  })

  it('lässt alte Runden aus dem Fenster fallen', () => {
    // Die 20 ist die sechstletzte und zählt bei Fenster 5 nicht mehr mit.
    expect(indexFromAverage([20, 10, 10, 10, 10, 10], 12, 5, 3)).toBe(10)
  })

  it('hält das Handicap, wenn einer immer gleich spielt', () => {
    const steps = replaySeason(
      12,
      rounds([1, 2, 3, 4, 5].map((w) => ({ week: w, points: 36, diff: 12 }))),
      schnitt,
    )
    expect(steps.map((s) => s.after)).toEqual([12, 12, 12, 12, 12])
  })

  it('wandert dorthin, wo einer wirklich spielt, sobald die Startrunden weg sind', () => {
    // (6+12+12)/3 = 10 · (6+6+12)/3 = 8 · (6+6+6)/3 = 6
    const steps = replaySeason(
      12,
      rounds([1, 2, 3].map((w) => ({ week: w, points: 40, diff: 6 }))),
      schnitt,
    )
    expect(steps.map((s) => s.after)).toEqual([10, 8, 6])
  })

  it('lässt eine Traumrunde mit der Zeit an Gewicht verlieren', () => {
    const steps = replaySeason(
      12,
      rounds([
        { week: 1, points: 50, diff: 2 },
        { week: 2, points: 36, diff: 12 },
        { week: 3, points: 36, diff: 12 },
        { week: 4, points: 36, diff: 12 },
        { week: 5, points: 36, diff: 12 },
        { week: 6, points: 36, diff: 12 },
      ]),
      schnitt,
    )
    // Ziel (2+12+12)/3 = 8.7, aber hoechstens 2.0 pro Runde: 12 -> 10 -> 8.7.
    // Danach (2+12+12+12)/4 = 9.5 · /5 = 10 · und dann faellt die 2 aus dem Fenster.
    expect(steps.map((s) => s.after)).toEqual([10, 8.7, 8.7, 9.5, 10, 12])
  })

  it('kennt keinen Soft Cap — wer nachlässt, steigt auch wieder', () => {
    const steps = replaySeason(
      10,
      rounds([
        { week: 1, points: 50, diff: 2 },
        { week: 2, points: 50, diff: 2 },
        { week: 3, points: 50, diff: 2 },
        { week: 4, points: 20, diff: 20 },
        { week: 5, points: 20, diff: 20 },
        { week: 6, points: 20, diff: 20 },
        { week: 7, points: 20, diff: 20 },
        { week: 8, points: 20, diff: 20 },
      ]),
      schnitt,
    )
    expect(steps.map((s) => s.after)).toEqual([8, 6, 4, 6, 8, 10, 12, 14])
    // Beim WHS wuerde der Soft Cap bei 2.0 + 3.0 zumachen; hier nicht.
    expect(steps[steps.length - 1].after).toBeGreaterThan(2 + schnitt.softCap)
    expect(steps.some((s) => s.reason.includes('Soft Cap'))).toBe(false)
  })

  it('zieht für eine aussergewöhnliche Runde nichts zusätzlich ab', () => {
    // (5+20+20)/3 = 15, aber hoechstens 2.0 nach unten — ohne Eichphase.
    const steps = replaySeason(20, rounds([{ week: 1, points: 48, diff: 5 }]), schnitt)
    expect(steps[0].after).toBe(18)
    expect(steps[0].reason).not.toContain('besser als das Handicap')
  })

  it('deckelt nach oben auf 2.0, auch mit Eichphase', () => {
    // (30+12+12)/3 = 18, erlaubt sind +2.0 — der Eichfaktor greift nur nach unten.
    const steps = replaySeason(12, rounds([{ week: 1, points: 12, diff: 30 }]), {
      ...schnitt,
      calibrationWeeks: 3,
    })
    expect(steps[0].after).toBe(14)
    expect(steps[0].reason).toContain('auf +2.0 gedeckelt')
  })

  it('schreibt in die Begründung, woraus der Schnitt kommt', () => {
    const steps = replaySeason(
      12,
      rounds([
        { week: 1, points: 36, diff: 12 },
        { week: 2, points: 36, diff: 12 },
        { week: 3, points: 36, diff: 12 },
      ]),
      schnitt,
    )
    expect(steps[0].reason).toContain('Schnitt aus 3 Runden (1 gespielt, 2 Startrunden)')
    expect(steps[2].reason).toContain('Schnitt aus 3 Runden')
    expect(steps[2].reason).not.toContain('Startrunden')
  })

  it('setzt mit einer Korrektur des Admins auch die Startrunden neu an', () => {
    const steps = replaySeason(
      20,
      rounds([
        { week: 1, points: 44, diff: 4 },
        { week: 2, points: 36, diff: 10 },
      ]),
      schnitt,
      { value: 10, afterRounds: 1 },
    )
    // (4+20+20)/3 = 14.7, gedeckelt auf -2.0
    expect(steps[0].after).toBe(18)
    // Ab hier liegen die Startrunden auf den gesetzten 10, nicht mehr auf 20.
    expect(steps[1].after).toBe(10)
  })

  it('folgt der Form schneller, je kleiner das Fenster', () => {
    const verlauf = rounds(
      [12.5, 12, 11, 10.5, 9.5, 8.5, 7.5, 6.5, 5.5, 5].map((d, i) => ({
        week: i + 1,
        points: 36,
        diff: d,
      })),
    )
    const mitDrei = finalIndex(12, replaySeason(12, verlauf, { ...schnitt, handicapWindow: 3 }))
    const mitFuenf = finalIndex(12, replaySeason(12, verlauf, schnitt))
    const mitZehn = finalIndex(12, replaySeason(12, verlauf, { ...schnitt, handicapWindow: 10 }))
    expect(mitDrei).toBeLessThan(mitFuenf)
    expect(mitFuenf).toBeLessThan(mitZehn)
  })
})
