#!/usr/bin/env node
/**
 * Pull the verdict JSON out of whatever the Copilot CLI printed.
 *
 * The reviewer is given no write tools at all — not even a shell that can
 * redirect — so it cannot create a file. It prints its answer instead, and this
 * recovers the JSON from that output.
 *
 * Models wrap JSON in prose, in ```json fences, or print several objects while
 * thinking. So: scan for every brace-balanced object, keep the ones that look
 * like a verdict, and take the last — a model that corrects itself puts the
 * final answer last.
 *
 * Usage:
 *   node extract-verdict.mjs --input stdout.txt --output verdict.json
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { argv, exit } from 'node:process'

function parseArgs() {
  const args = { input: '', output: '' }

  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === '--input') args.input = argv[++i]
    else if (argv[i] === '--output') args.output = argv[++i]
    else {
      console.error(`Unknown argument: ${argv[i]}`)
      exit(2)
    }
  }

  if (!args.input || !args.output) {
    console.error('usage: extract-verdict.mjs --input FILE --output FILE')
    exit(2)
  }

  return args
}

/**
 * Every brace-balanced substring, scanned with string/escape awareness so a
 * brace inside a JSON string value does not throw the balance off.
 */
function balancedObjects(text) {
  const found = []

  for (let start = 0; start < text.length; start += 1) {
    if (text[start] !== '{') continue

    let depth = 0
    let inString = false
    let escaped = false

    for (let i = start; i < text.length; i += 1) {
      const ch = text[i]

      if (escaped) {
        escaped = false
        continue
      }
      if (ch === '\\') {
        escaped = true
        continue
      }
      if (ch === '"') {
        inString = !inString
        continue
      }
      if (inString) continue

      if (ch === '{') depth += 1
      else if (ch === '}') {
        depth -= 1
        if (depth === 0) {
          found.push(text.slice(start, i + 1))
          // Skip past this object; nested ones are not separate candidates.
          start = i
          break
        }
      }
    }
  }

  return found
}

function looksLikeVerdict(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof value.verdict === 'string' &&
    Array.isArray(value.findings)
  )
}

const args = parseArgs()

let raw
try {
  raw = readFileSync(args.input, 'utf8')
} catch {
  console.error(`##vso[task.logissue type=error]Cannot read Copilot output: ${args.input}`)
  exit(1)
}

const candidates = balancedObjects(raw)
  .map((text) => {
    try {
      return JSON.parse(text)
    } catch {
      return null
    }
  })
  .filter(looksLikeVerdict)

if (candidates.length === 0) {
  console.error(
    '##vso[task.logissue type=error]No verdict JSON found in the Copilot output. ' +
      'The raw output is in the copilot-review artifact.',
  )
  // A tail is usually enough to see what went wrong without flooding the log.
  console.error('--- last 1500 chars of output ---')
  console.error(raw.slice(-1500))
  exit(1)
}

const verdict = candidates[candidates.length - 1]
writeFileSync(args.output, `${JSON.stringify(verdict, null, 2)}\n`)

console.log(
  `Extracted verdict "${verdict.verdict}" with ${verdict.findings.length} finding(s)` +
    (candidates.length > 1 ? ` (${candidates.length} candidates; took the last)` : ''),
)
