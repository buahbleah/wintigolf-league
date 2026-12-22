/**
 * Wann eine Woche beginnt und wann sie zu Ende ist.
 *
 * Die Termine einer Liga halten selten so, wie sie im Oktober gesetzt wurden:
 * der Simulator ist belegt, jemand ist krank, zwischen den Feiertagen geht
 * ohnehin nichts. Darum darf der Admin jede Woche einzeln verschieben.
 *
 * Was er dabei nicht darf, steht hier. Drei Dinge halten die Saison zusammen:
 *
 * Eine Woche endet nach ihrem Beginn, und die Wochen stehen in der Reihenfolge
 * ihrer Nummern: Woche 3 beginnt nach Woche 2 und endet vor Woche 4.
 *
 * Überlappen dürfen sie, wenn die Liga mehrere Wochen gleichzeitig offen hält
 * (`openWeeks`). Hier stand früher, dass sie das nie dürfen, weil sonst nicht
 * mehr entscheidbar wäre, zu welcher Woche eine Runde gehört. Das stimmt so
 * nicht: Eine Runde trägt ihre Woche selbst, der Spieler wählt sie beim
 * Anlegen der Karte. Entschieden wird es also nicht aus dem Zeitpunkt, und
 * zwei offene Fenster heissen schlicht, dass zwei Kurse zur Wahl stehen.
 *
 * Bei `openWeeks: 1` bleibt es beim Alten — dort löst eine Woche die andere
 * ab, und ein Fenster, das in das benachbarte ragt, ist ein Versehen.
 *
 * Und das Fenster lässt keine Karte draussen stehen, die schon abgegeben wurde.
 * Eine Runde wird in ihrer Woche gespielt; ein Termin, der das nachträglich
 * umdeutet, macht aus einer gültigen Karte eine, die es nie hätte geben dürfen.
 * Darum wird so eine Verschiebung abgewiesen und nicht stillschweigend gemacht.
 */

import { formatDay, zurichIsoDate, zurichTime } from './dates.js'

export class WeekWindowError extends Error {}

export interface Neighbour {
  number: number
  startsAt: Date
  endsAt: Date
}

export interface WindowCheck {
  number: number
  startsAt: Date
  endsAt: Date
  /** Die Woche davor, falls es eine gibt. */
  previous?: Neighbour | null
  /** Die Woche danach, falls es eine gibt. */
  next?: Neighbour | null
  /** Wann Karten dieser Woche abgegeben wurden. */
  cardTimes?: (Date | null | undefined)[]
  /** Wie viele Wochen die Liga gleichzeitig offen hält. 1 heisst: keine Überlappung. */
  openWeeks?: number
}

const HOUR = 3_600_000
const MAX_DAYS = 120

export function checkWeekWindow(check: WindowCheck): void {
  const { number, startsAt, endsAt } = check

  if (!(startsAt instanceof Date) || Number.isNaN(startsAt.getTime())) {
    throw new WeekWindowError(`Woche ${number}: Der Beginn ist kein Datum.`)
  }
  if (!(endsAt instanceof Date) || Number.isNaN(endsAt.getTime())) {
    throw new WeekWindowError(`Woche ${number}: Der Einreichetermin ist kein Datum.`)
  }

  const span = endsAt.getTime() - startsAt.getTime()
  if (span <= 0) {
    throw new WeekWindowError(
      `Woche ${number}: Der Einreichetermin liegt vor dem Beginn der Woche.`,
    )
  }
  if (span < HOUR) {
    throw new WeekWindowError(`Woche ${number} wäre kürzer als eine Stunde.`)
  }
  if (span > MAX_DAYS * 24 * HOUR) {
    throw new WeekWindowError(`Woche ${number} würde über ${MAX_DAYS} Tage dauern.`)
  }

  const überlappend = (check.openWeeks ?? 1) > 1

  const previous = check.previous
  if (previous) {
    if (startsAt.getTime() <= previous.startsAt.getTime()) {
      throw new WeekWindowError(
        `Woche ${number} würde beginnen, bevor Woche ${previous.number} begonnen hat.`,
      )
    }
    if (!überlappend && startsAt.getTime() < previous.endsAt.getTime()) {
      throw new WeekWindowError(
        `Woche ${number} würde beginnen, bevor Woche ${previous.number} eingereicht ist.`,
      )
    }
  }

  const next = check.next
  if (next) {
    if (endsAt.getTime() >= next.endsAt.getTime()) {
      throw new WeekWindowError(
        `Woche ${number} würde nach Woche ${next.number} enden.`,
      )
    }
    if (!überlappend && endsAt.getTime() > next.startsAt.getTime()) {
      throw new WeekWindowError(
        `Woche ${number} würde noch laufen, wenn Woche ${next.number} schon begonnen hat.`,
      )
    }
  }

  for (const time of check.cardTimes ?? []) {
    if (!time) continue
    if (time.getTime() < startsAt.getTime() || time.getTime() > endsAt.getTime()) {
      throw new WeekWindowError(
        `In Woche ${number} liegt bereits eine Karte vom ${formatStamp(time)}. Das neue Fenster würde sie ausschliessen.`,
      )
    }
  }
}

/** '16. November, 20:14' — nur zum Erklären, warum etwas abgelehnt wurde. */
function formatStamp(at: Date): string {
  return `${formatDay(zurichIsoDate(at))}, ${zurichTime(at)}`
}
