/**
 * Legt eine **zweite** Testdatenbank an: `wintigolf_qa`, mit Schema, und
 * schreibt `.env.qa` dafür.
 *
 *   node scripts/qa/make-qa-db.mjs
 *   npx vite --mode qa --port 5182
 *
 * Warum noch eine: `wintigolf_test` ist die Datenbank zum Durchklicken, und wer
 * dort ein Schaufenster einrichtet, löscht alles Vorherige. Ein QA-Durchgang,
 * der eine halbe Stunde läuft und zwischendrin seine eigenen Daten wiederfinden
 * muss, braucht darum eine eigene. Angelegt wird nur, nie gelöscht.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { neon } from '@neondatabase/serverless'
import dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const QA_DB = 'wintigolf_qa'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL fehlt (.env.local).')
  process.exit(1)
}

const withDatabase = (connection, name) => {
  const parsed = new URL(connection)
  parsed.pathname = `/${name}`
  return parsed.toString()
}

const admin = neon(url)
const existing = await admin`SELECT 1 FROM pg_database WHERE datname = ${QA_DB}`
if (!existing.length) {
  await admin.query(`CREATE DATABASE ${QA_DB}`)
  console.log(`${QA_DB} angelegt.`)
} else {
  console.log(`${QA_DB} gibt es schon.`)
}

const qaUrl = withDatabase(url, QA_DB)
const qa = neon(qaUrl)

const schema = readFileSync(join(root, 'db', 'schema.sql'), 'utf8')
const statements = schema
  .split('\n')
  .filter((line) => !line.trimStart().startsWith('--'))
  .join('\n')
  .split(';')
  .map((s) => s.trim())
  .filter(Boolean)

for (const statement of statements) {
  try {
    await qa.query(statement)
  } catch (err) {
    console.error('\nFehlgeschlagen:\n' + statement.slice(0, 160) + '\n' + err.message)
    process.exit(1)
  }
}

const tables = await qa`
  SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'
`
console.log(`Schema eingespielt: ${tables[0].n} Tabellen.`)

writeFileSync(
  join(root, '.env.qa'),
  [
    '# Von scripts/qa/make-qa-db.mjs erzeugt. Zweite Testdatenbank, nur für',
    '# QA-Durchgänge. Von Git ausgeschlossen.',
    `DATABASE_URL=${qaUrl}`,
    'MAIL_IN_DEV=0',
    '',
  ].join('\n'),
)
console.log('.env.qa geschrieben — `npx vite --mode qa --port 5182` arbeitet damit.')
