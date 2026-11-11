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

const TEST_DB = 'wintigolf_test'

export function testDatabaseUrl() {
  dotenv.config({ path: '.env.test' })
  const url = process.env.DATABASE_URL

  if (!url) {
    console.error('In .env.test steht keine DATABASE_URL. Erst `npm run db:test` laufen lassen.')
    process.exit(1)
  }

  let name
  try {
    name = new URL(url).pathname.replace(/^\//, '')
  } catch {
    console.error('Die DATABASE_URL aus .env.test ist keine gültige Adresse.')
    process.exit(1)
  }

  if (name !== TEST_DB) {
    console.error(
      `Abbruch: Dieses Skript löscht Saisons und läuft nur gegen "${TEST_DB}".\n` +
        `Die Adresse in .env.test zeigt aber auf "${name}".`,
    )
    process.exit(1)
  }

  return url
}
