/**
 * Die Adresse der Testdatenbank — und nur die.
 *
 * Die Seed-Skripte fangen mit `DELETE FROM seasons` an. Gegen die Liga gelaufen
 * wäre das die Saison samt Runden, Belegen, Handicap-Verlauf und Abzeichen,
 * alles an einem Abend weg und über `ON DELETE CASCADE` nicht mehr einzufangen.
 *
 * Darum nehmen sie `.env.test` statt `.env.local` und fragen hier nach. Steht
 * dort etwas anderes als `wintigolf_test`, laufen sie gar nicht erst los.
 */
import dotenv from 'dotenv'

/**
 * Die Datenbanken, in denen ein Skript aufräumen darf. `wintigolf` — die Liga —
 * steht hier bewusst nicht, und dabei bleibt es.
 */
const ERLAUBT = new Set(['wintigolf_test', 'wintigolf_qa'])

export function testDatabaseUrl(envFile = '.env.test') {
  dotenv.config({ path: envFile, override: true })
  const url = process.env.DATABASE_URL

  if (!url) {
    console.error(`In ${envFile} steht keine DATABASE_URL. Erst \`npm run db:test\` laufen lassen.`)
    process.exit(1)
  }

  let name
  try {
    name = new URL(url).pathname.replace(/^\//, '')
  } catch {
    console.error(`Die DATABASE_URL aus ${envFile} ist keine gültige Adresse.`)
    process.exit(1)
  }

  if (!ERLAUBT.has(name)) {
    console.error(
      `Abbruch: Dieses Skript löscht Saisons und läuft nur gegen ${[...ERLAUBT].join(' oder ')}.\n` +
        `Die Adresse in ${envFile} zeigt aber auf "${name}".`,
    )
    process.exit(1)
  }

  return url
}
