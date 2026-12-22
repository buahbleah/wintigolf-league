import type { LeagueSettings } from './settings.js'

/**
 * Der Handicap-Motor.
 *
 * Zwei Verfahren, umschaltbar, beide aus denselben Daten:
 *
 * **WHS** rechnet aus jeder Runde ein Score Differential — was die Schlagzahl
 * gegen Rating und Slope wert war — und nimmt den Schnitt der tiefsten. Das ist
 * das Verfahren, mit dem die USGA einen Golfer von null auf ein Handicap bringt,
 * und genau das ist die Lage indoor: niemand weiss am Anfang, was er auf der
 * Matte wirklich spielt. Es korrigiert in beide Richtungen gleich schnell.
 *
 * **CONGU** schaut nur auf die Stableford-Punkte gegen eine Pufferzone. Leichter
 * zu erklären, aber ungenauer, weil es den Kurs nur über die Punkte sieht.
 *
 * Beide rechnen immer die *ganze* Geschichte neu durch, Runde für Runde. Das
 * macht das Ergebnis unabhängig davon, in welcher Reihenfolge Bestätigungen
 * eintreffen, und eine nachträgliche Korrektur rechnet sauber durch — ohne dass
 * eine gespielte Runde ihr eigenes Handicap verlöre, denn das steht in der Runde.
 */

/** Was eine Runde für den Motor beisteuert. */
export interface HandicapRound {
  /** Spielwoche, für die Eichphase. */
  weekNumber: number
  /** Netto-Stableford-Punkte der Runde. */
  points: number
  /** Score Differential nach WHS. */
  differential: number
}

export interface HandicapStep {
  weekNumber: number
  before: number
  after: number
  differential: number
  /** Was den Ausschlag gab — für die Anzeige im Verlauf. */
  reason: string
}

/**
 * Ein Eingriff des Admins, mitten in der Saison.
 *
 * Er setzt den Motor neu an: ab hier gilt der gesetzte Wert, und gemessen wird
 * wieder von vorne. Die Runden davor bleiben im Verlauf stehen, zählen für die
 * Messung aber nicht mehr mit.
 *
 * Das ist die einzige Lesart, die hält. Nähme der Motor die alten Runden
 * weiter, zöge er das Handicap binnen dreier Runden dorthin zurück, wo es vor
 * der Korrektur stand — und der Admin korrigiert ja gerade deshalb, weil diese
 * Runden das Falsche sagen.
 */
export interface ManualCorrection {
  /** Der Wert, den der Admin gesetzt hat. */
  value: number
  /** Nach wie vielen Runden er gesetzt wurde. 0 heisst: vor allen. */
  afterRounds: number
}

/**
 * Die WHS-Tabelle für kurze Historien (Rule 5.2a): wie viele der tiefsten
 * Differentials zählen und was danach noch abgezogen wird.
 *
 * Nach WHS beginnt die Tabelle bei drei Runden; darunter gibt es dort gar kein
 * Handicap. Für eine Liga über vier oder zehn Wochen ist das zu spät: nach
 * Woche 1 hat jeder genau eine Runde, und es bewegte sich wochenlang nichts.
 * Darum zählen hier die erste und die zweite Runde nach derselben Regel wie
 * die dritte — tiefstes Differential minus 2.0. Das Handicap steht damit ab
 * der ersten bestätigten Karte und wandert von da an weiter.
 */
const WHS_TABLE: Record<number, { take: number; adjust: number }> = {
  1: { take: 1, adjust: -2 },
  2: { take: 1, adjust: -2 },
  3: { take: 1, adjust: -2 },
  4: { take: 1, adjust: -1 },
  5: { take: 1, adjust: 0 },
  6: { take: 2, adjust: -1 },
  7: { take: 2, adjust: 0 },
  8: { take: 2, adjust: 0 },
  9: { take: 3, adjust: 0 },
  10: { take: 3, adjust: 0 },
  11: { take: 3, adjust: 0 },
  12: { take: 4, adjust: 0 },
  13: { take: 4, adjust: 0 },
  14: { take: 4, adjust: 0 },
  15: { take: 5, adjust: 0 },
  16: { take: 5, adjust: 0 },
  17: { take: 6, adjust: 0 },
  18: { take: 6, adjust: 0 },
  19: { take: 7, adjust: 0 },
  20: { take: 8, adjust: 0 },
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

/** Der Index aus einer Reihe von Differentials, nach WHS. */
export function indexFromDifferentials(differentials: number[]): number | null {
  if (differentials.length === 0) return null
  const recent = differentials.slice(-20)
  const rule = WHS_TABLE[Math.min(recent.length, 20)]
  const lowest = [...recent].sort((a, b) => a - b).slice(0, rule.take)
  const average = lowest.reduce((sum, d) => sum + d, 0) / lowest.length
  return round1(average + rule.adjust)
}

/**
 * Welche Werte beim Schnitt-Verfahren im Fenster stehen.
 *
 * Jeder beginnt mit `seedRounds` gedachten Runden auf seinem Startwert; jede
 * echte Karte verdrängt eine davon. Sind genug echte da, zählen nur noch die
 * letzten `windowSize`.
 *
 * Warum überhaupt Startrunden: Ohne sie wäre das Handicap nach der ersten Karte
 * genau diese eine Karte — ein Abend entschiede über die halbe Saison. Mit
 * ihnen startet jeder bei seiner Schätzung und bewegt sich von dort weg, je
 * mehr echte Runden da sind.
 */
export function averageWindow(
  differentials: number[],
  seedValue: number,
  windowSize: number,
  seedRounds: number,
): number[] {
  const real = differentials.slice(-Math.max(1, windowSize))
  const missing = Math.max(0, seedRounds - differentials.length)
  return [...real, ...Array(missing).fill(seedValue)]
}

/**
 * Der Index aus dem Schnitt der letzten Runden.
 *
 * Der Gegenentwurf zur WHS-Tabelle: dort zählt bei kurzer Historie die *eine*
 * tiefste Runde minus 2.0, und damit ist das Handicap "beste Runde minus zwei"
 * — eine Traumrunde bestimmt zwanzig Runden lang, wo einer steht, und jede
 * normale Runde danach ändert gar nichts. Über vier oder zehn Wochen kommt man
 * aus dieser Lage nie heraus, weil die Tabelle erst ab Runde sechs eine zweite
 * Runde mitzählt.
 *
 * Der Schnitt hat diese Schlagseite nicht: Jede Runde wiegt gleich viel, ein
 * Ausreisser wiegt einen Anteil statt alles, und mit dem Fenster verliert er
 * mit der Zeit auch den.
 */
export function indexFromAverage(
  differentials: number[],
  seedValue: number,
  windowSize: number,
  seedRounds: number,
): number | null {
  if (differentials.length === 0) return null
  const window = averageWindow(differentials, seedValue, windowSize, seedRounds)
  return round1(window.reduce((sum, d) => sum + d, 0) / window.length)
}

/**
 * Die ganze Saison eines Spielers durchrechnen.
 *
 * Gibt für jede Runde einen Schritt zurück: Handicap davor, danach, und warum.
 * Der letzte Schritt ist das aktuelle Handicap.
 */
export function replaySeason(
  startingIndex: number,
  rounds: HandicapRound[],
  settings: LeagueSettings,
  correction?: ManualCorrection | null,
): HandicapStep[] {
  const steps: HandicapStep[] = []
  let current = startingIndex
  const differentials: number[] = []

  /**
   * Der Tiefstwert, gegen den der Soft Cap misst: das tiefste *gemessene*
   * Handicap, also der tiefste Zielwert, den die Runden je ergeben haben — nicht
   * der geschätzte Startwert und nicht ein Zwischenstand auf dem Weg dorthin.
   *
   * Das ist der Unterschied zwischen einem Netz und einer Fessel. Wer zu tief
   * geschätzt startet, klettert mit jeder Runde weiter nach oben, bis das
   * Handicap dort ist, wo wirklich gespielt wird. Wer dagegen nachweislich gut
   * gespielt hat und dann einen Totalabend hinlegt, wird davon nicht aufgebläht.
   */
  let lowTarget: number | null = null

  /**
   * Der Wert, auf dem die gedachten Startrunden des Schnitt-Verfahrens liegen.
   *
   * Normalerweise der Startwert. Hat der Admin aber eingegriffen, ist *sein*
   * Wert die neue Schätzung — die Messung fängt von vorne an, und die
   * Startrunden müssen mitziehen, sonst zöge die alte Schätzung das Handicap
   * durch die Hintertür zurück.
   */
  let seedBase = startingIndex

  for (const [index, round] of rounds.entries()) {
    /* Hier hat der Admin eingegriffen: Wert setzen, Messung neu anfangen. */
    if (correction && index === correction.afterRounds) {
      current = correction.value
      differentials.length = 0
      lowTarget = null
      seedBase = correction.value
    }

    const before = current
    differentials.push(round.differential)

    /**
     * In der Eichphase darf das Handicap schneller *sinken*, aber nicht
     * schneller steigen.
     *
     * Wer am Simulator besser ist als geschätzt, soll nicht die halbe Saison
     * auf einem zu hohen Wert spielen — nach unten greift darum der Faktor.
     * Nach oben nicht: eine einzige Katastrophenrunde in Woche 1 würde sonst
     * ein Handicap aufblähen, das dann wochenlang zu viele Schläge gibt. Ein
     * zu tief geratener Startwert wandert eben in Zweierschritten nach oben.
     */
    const inCalibration = round.weekNumber <= settings.calibrationWeeks
    const maxRise = settings.maxMovePerRound
    const maxFall = settings.maxMovePerRound * (inCalibration ? settings.calibrationFactor : 1)

    let target: number
    let reason: string

    if (settings.engine === 'congu') {
      const delta = conguDelta(round.points, settings)
      target = before + delta
      reason =
        delta === 0
          ? `${round.points} Punkte, in der Pufferzone`
          : delta < 0
            ? `${round.points} Punkte, über der Pufferzone`
            : `${round.points} Punkte, unter der Pufferzone`
    } else if (settings.engine === 'average') {
      const window = averageWindow(
        differentials,
        seedBase,
        settings.handicapWindow,
        settings.seedRounds,
      )
      const seeds = window.length - Math.min(differentials.length, settings.handicapWindow)
      target = indexFromAverage(
        differentials,
        seedBase,
        settings.handicapWindow,
        settings.seedRounds,
      )!
      reason =
        `Differential ${round.differential.toFixed(1)} · Schnitt aus ${window.length} Runden` +
        (seeds > 0 ? ` (${window.length - seeds} gespielt, ${seeds} Startrunden)` : '')
    } else {
      const measured = indexFromDifferentials(differentials)
      if (measured === null) {
        /* Ohne ein einziges Differential lässt sich nichts messen. Das kann in
           dieser Schleife nicht vorkommen — die laufende Runde ist immer dabei
           —, aber die Funktion darf null liefern, also steht der Fall hier. */
        steps.push({
          weekNumber: round.weekNumber,
          before,
          after: before,
          differential: round.differential,
          reason: `Differential ${round.differential.toFixed(1)} — noch zu wenige Runden`,
        })
        continue
      }
      target = measured
      reason = `Differential ${round.differential.toFixed(1)} · Schnitt der besten`

      // Aussergewöhnlich gute Runde: zusätzlich nach unten. Das ist die
      // eingebaute Antwort des WHS auf ein geschontes Handicap.
      const better = before - round.differential
      if (better >= settings.exceptionalMajor) {
        target -= 2
        reason += ` · ${better.toFixed(1)} besser als das Handicap, −2.0`
      } else if (better >= settings.exceptionalMinor) {
        target -= 1
        reason += ` · ${better.toFixed(1)} besser als das Handicap, −1.0`
      }
    }

    /**
     * Soft Cap gegen den Tiefstwert aus den Runden davor — aber nur beim WHS.
     *
     * Dort ist er nötig, weil der Zielwert aus der *besten* Runde kommt: ohne
     * ihn bliese ein einzelner Totalabend ein nachweislich tiefes Handicap auf.
     * Beim Schnitt gibt es diese Gefahr nicht, ein Ausreisser wiegt dort
     * ohnehin nur seinen Anteil. Dafür würde der Deckel echten Schaden
     * anrichten: Wer eine gute Phase hatte und danach nachlässt, bliebe an
     * seinem besten Monat festgenagelt, obwohl der Schnitt längst woanders
     * steht. Das Verfahren soll in beide Richtungen gleich schnell sein.
     */
    const capped =
      settings.engine === 'average' || lowTarget === null
        ? target
        : Math.min(target, lowTarget + settings.softCap)
    if (capped < target) reason += ' · Soft Cap'
    lowTarget = lowTarget === null ? target : Math.min(lowTarget, target)

    // Und nie mehr als die erlaubte Bewegung in einer Runde.
    let next = capped
    if (next - before > maxRise) {
      next = before + maxRise
      reason += ` · auf +${maxRise.toFixed(1)} gedeckelt`
    } else if (before - next > maxFall) {
      next = before - maxFall
      reason += ` · auf −${maxFall.toFixed(1)} gedeckelt`
    }

    next = round1(Math.min(settings.maxIndex, Math.max(settings.minIndex, next)))
    current = next


    steps.push({
      weekNumber: round.weekNumber,
      before: round1(before),
      after: current,
      differential: round.differential,
      reason,
    })
  }

  return steps
}

/**
 * Das Handicap, auf dem ein Spieler nach dieser Rechnung steht.
 *
 * Der letzte Schritt — ausser der Admin hat nach der letzten Runde eingegriffen.
 * Dann gilt sein Wert, und zwar so lange, bis wieder gespielt wird.
 */
export function finalIndex(
  startingIndex: number,
  steps: HandicapStep[],
  correction?: ManualCorrection | null,
): number {
  if (correction && correction.afterRounds >= steps.length) return correction.value
  return steps.length ? steps[steps.length - 1].after : startingIndex
}

/** Die Bewegung nach CONGU: Punkte gegen die Pufferzone. */
export function conguDelta(points: number, settings: LeagueSettings): number {
  if (points > settings.bufferHigh) {
    return -round1((points - settings.bufferHigh) * settings.conguCutPerPoint)
  }
  if (points < settings.bufferLow) {
    return round1((settings.bufferLow - points) * settings.conguRisePerPoint)
  }
  return 0
}

/**
 * Das Handicap, auf das in einer Woche gespielt wird.
 *
 * In der Eichphase ist das der Startwert — erst danach zählt das Gemessene.
 * Deshalb kann eine Runde aus Woche 2 das Handicap für Woche 4 beeinflussen,
 * ohne dass sich an Woche 2 selbst etwas ändert.
 *
 * Das ist die eine Stelle, an der diese Regel steht. Wer eine Karte anlegt,
 * fragt hier — nicht beim aktuellen Wert in der Datenbank, denn der ist in der
 * Eichphase bereits weitergewandert.
 */
export function indexToPlay(
  startingIndex: number,
  currentIndex: number | null,
  weekNumber: number,
  settings: LeagueSettings,
): number {
  if (weekNumber <= settings.calibrationWeeks) return startingIndex
  return currentIndex ?? startingIndex
}

/** Dieselbe Regel, angewendet auf einen durchgerechneten Verlauf. */
export function indexForWeek(
  startingIndex: number,
  steps: HandicapStep[],
  weekNumber: number,
  settings: LeagueSettings,
): number {
  const before = steps.filter((s) => s.weekNumber < weekNumber)
  const current = before.length ? before[before.length - 1].after : null
  return indexToPlay(startingIndex, current, weekNumber, settings)
}
