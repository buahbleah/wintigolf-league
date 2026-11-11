/**
 * Druckt docs/handbuch.html als PDF.
 *
 * Gesetzt wird das Handbuch in HTML, weil es dort korrigierbar bleibt: eine
 * falsche Zahl ist eine Zeile und kein neues Dokument. Gedruckt wird mit
 * Chrome, der ohnehin auf jedem Rechner liegt — kein weiteres Werkzeug, keine
 * Abhängigkeit im Projekt.
 *
 *   node scripts/make-handbuch.mjs
 */

import { execFileSync } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const quelle = resolve(root, 'docs/handbuch.html')
const ziel = resolve(root, 'docs/Wintigolf-League-Handbuch.pdf')

/** Die Orte, an denen Chrome unter Windows liegt. */
const kandidaten = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean)

const chrome = kandidaten.find((p) => existsSync(p))
if (!chrome) {
  console.error('Kein Chrome gefunden. Pfad in CHROME_PATH setzen.')
  process.exit(1)
}

execFileSync(
  chrome,
  [
    '--headless',
    '--disable-gpu',
    '--no-sandbox',
    '--no-pdf-header-footer',
    '--generate-pdf-document-outline',
    `--print-to-pdf=${ziel}`,
    pathToFileURL(quelle).href,
  ],
  { stdio: 'inherit' },
)

const kb = Math.round(statSync(ziel).size / 1024)
console.log(`${ziel}  (${kb} KB)`)
