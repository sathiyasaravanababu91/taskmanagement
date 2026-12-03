#!/usr/bin/env node
/**
 * Post review findings to an Azure DevOps pull request as inline comment threads.
 *
 * Reads a verdict JSON file produced by the Copilot review step and POSTs one
 * thread per finding to:
 *
 *   {collectionUri}{project}/_apis/git/repositories/{repoId}/pullRequests/{prId}/threads
 *
 * Why a script and not the model: the reviewer is given no write tools at all. It
 * emits JSON, this posts it. The blast radius of a confused model is then a badly
 * worded comment, never an arbitrary API call — and the payloads are testable with
 * --dry-run before anything reaches a PR.
 *
 * Usage:
 *   node post-review-to-ado.mjs --verdict .zerovity-review/verdict.json [--dry-run]
 *
 * Environment (all supplied by the ADO agent except the token, which must be
 * mapped explicitly in YAML):
 *   SYSTEM_ACCESSTOKEN                 build identity OAuth token
 *   SYSTEM_TEAMFOUNDATIONCOLLECTIONURI https://dev.azure.com/{org}/
 *   SYSTEM_TEAMPROJECT                 project name
 *   BUILD_REPOSITORY_ID                repository GUID
 *   SYSTEM_PULLREQUEST_PULLREQUESTID   PR number
 */

import { readFileSync } from 'node:fs'
import { argv, env, exit } from 'node:process'

const API_VERSION = '7.1'

/** ADO comment thread status codes. 1 = active, 4 = closed. */
const THREAD_ACTIVE = 1
/** ADO comment types. 1 = text. */
const COMMENT_TEXT = 1

const SEVERITY_ORDER = ['critical', 'high', 'medium', 'low', 'info']

function parseArgs() {
  const args = { verdict: '.zerovity-review/verdict.json', dryRun: false }

  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === '--verdict') args.verdict = argv[++i]
    else if (argv[i] === '--dry-run') args.dryRun = true
    else if (argv[i] === '--help') {
      console.log('usage: post-review-to-ado.mjs [--verdict FILE] [--dry-run]')
      exit(0)
    } else {
      fail(`Unknown argument: ${argv[i]}`)
    }
  }

  return args
}

function fail(message) {
  // ADO surfaces this as a build error rather than a silent wall of stderr.
  console.error(`##vso[task.logissue type=error]${message}`)
  exit(1)
}

function requireEnv(name, { dryRun }) {
  const value = env[name]
  if (value) return value

  if (dryRun) return `<${name}>`
  fail(
    name === 'SYSTEM_ACCESSTOKEN'
      ? 'SYSTEM_ACCESSTOKEN is empty. Map it explicitly: `env: SYSTEM_ACCESSTOKEN: $(System.AccessToken)` — the agent does not expose it to scripts automatically.'
      : `${name} is not set. This script expects to run in an ADO pull-request build.`,
  )
}

/**
 * Validates the reviewer's output. A model that drifts from the schema should
 * fail loudly here, not post malformed comments.
 */
function loadVerdict(path) {
  let raw
  try {
    raw = readFileSync(path, 'utf8')
  } catch {
    fail(`Cannot read verdict file: ${path}`)
  }

  let verdict
  try {
    verdict = JSON.parse(raw)
  } catch (error) {
    fail(`Verdict file is not valid JSON: ${error.message}`)
  }

  const allowed = ['approve', 'comment', 'request_changes']
  if (!allowed.includes(verdict.verdict)) {
    fail(`verdict must be one of ${allowed.join(', ')} — got ${JSON.stringify(verdict.verdict)}`)
  }

  if (!Array.isArray(verdict.findings)) {
    fail('verdict.findings must be an array')
  }

  verdict.findings.forEach((f, i) => {
    if (typeof f.file !== 'string' || f.file === '') fail(`findings[${i}].file is required`)
    if (typeof f.summary !== 'string' || f.summary === '') fail(`findings[${i}].summary is required`)
    if (f.line !== undefined && !Number.isInteger(f.line)) fail(`findings[${i}].line must be an integer`)
  })

  return verdict
}

function severityRank(severity) {
  const index = SEVERITY_ORDER.indexOf(String(severity ?? 'info').toLowerCase())
  return index === -1 ? SEVERITY_ORDER.length : index
}

function renderComment(finding) {
  const severity = String(finding.severity ?? 'info').toUpperCase()
  const lines = [`**${severity}** — ${finding.summary}`]

  if (finding.detail) lines.push('', finding.detail)
  if (finding.suggestion) lines.push('', '**Suggested fix**', '', '```suggestion', finding.suggestion, '```')
  if (finding.rule) lines.push('', `_Rule: ${finding.rule}_`)

  return lines.join('\n')
}

/**
 * ADO requires filePath to be repo-root-relative and to start with a slash.
 * Copilot tends to emit paths without one.
 */
function normalisePath(file) {
  return file.startsWith('/') ? file : `/${file}`
}

function buildThread(finding) {
  const thread = {
    comments: [{ parentCommentId: 0, content: renderComment(finding), commentType: COMMENT_TEXT }],
    status: THREAD_ACTIVE,
  }

  // Without threadContext the comment lands on the PR overview rather than a line.
  // That is the right fallback for a file-level finding with no line number.
  if (Number.isInteger(finding.line)) {
    thread.threadContext = {
      filePath: normalisePath(finding.file),
      rightFileStart: { line: finding.line, offset: 1 },
      rightFileEnd: { line: finding.line, offset: 1 },
    }
  } else {
    thread.threadContext = { filePath: normalisePath(finding.file) }
  }

  return thread
}

function buildSummaryThread(verdict, findings) {
  const counts = findings.reduce((acc, f) => {
    const key = String(f.severity ?? 'info').toLowerCase()
    acc[key] = (acc[key] ?? 0) + 1
    return acc
  }, {})

  const breakdown = SEVERITY_ORDER.filter((s) => counts[s]).map((s) => `${counts[s]} ${s}`).join(', ')

  const body = [
    '### Automated review',
    '',
    `**Verdict:** \`${verdict.verdict}\``,
    `**Findings:** ${findings.length}${breakdown ? ` (${breakdown})` : ''}`,
    '',
    verdict.summary ?? '',
    '',
    '_Posted by the Copilot review pipeline. Not a substitute for human review._',
  ].join('\n')

  return {
    comments: [{ parentCommentId: 0, content: body, commentType: COMMENT_TEXT }],
    status: THREAD_ACTIVE,
  }
}

async function postThread(baseUrl, token, thread, { dryRun }) {
  if (dryRun) {
    console.log(JSON.stringify(thread, null, 2))
    return { ok: true, id: 'dry-run' }
  }

  const response = await fetch(`${baseUrl}?api-version=${API_VERSION}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(thread),
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    return { ok: false, status: response.status, body: text.slice(0, 400) }
  }

  const created = await response.json()
  return { ok: true, id: created.id }
}

async function main() {
  const args = parseArgs()
  const verdict = loadVerdict(args.verdict)

  const collectionUri = requireEnv('SYSTEM_TEAMFOUNDATIONCOLLECTIONURI', args).replace(/\/?$/, '/')
  const project = requireEnv('SYSTEM_TEAMPROJECT', args)
  const repositoryId = requireEnv('BUILD_REPOSITORY_ID', args)
  const pullRequestId = requireEnv('SYSTEM_PULLREQUEST_PULLREQUESTID', args)
  const token = requireEnv('SYSTEM_ACCESSTOKEN', args)

  const baseUrl =
    `${collectionUri}${encodeURIComponent(project)}/_apis/git/repositories/` +
    `${encodeURIComponent(repositoryId)}/pullRequests/${encodeURIComponent(pullRequestId)}/threads`

  const findings = [...verdict.findings].sort((a, b) => severityRank(a.severity) - severityRank(b.severity))

  console.log(`Verdict: ${verdict.verdict}`)
  console.log(`Findings: ${findings.length}`)
  console.log(`Target: ${args.dryRun ? '(dry run — nothing will be posted)' : baseUrl}`)
  console.log('')

  let posted = 0
  let failed = 0

  for (const thread of [buildSummaryThread(verdict, findings), ...findings.map(buildThread)]) {
    const result = await postThread(baseUrl, token, thread, args)

    if (result.ok) {
      posted += 1
    } else {
      failed += 1
      // A rejected thread is usually a stale file path or a missing permission.
      // Warn rather than abort so the remaining findings still land.
      console.error(
        `##vso[task.logissue type=warning]Thread rejected (HTTP ${result.status}): ${result.body}`,
      )
    }
  }

  console.log(`\nPosted ${posted} thread(s); ${failed} rejected.`)

  if (failed > 0 && !args.dryRun) {
    console.error(
      '##vso[task.logissue type=warning]Some threads were rejected. The usual cause is the build identity lacking "Contribute to pull requests" on this repository.',
    )
  }

  // Lets the pipeline gate on the verdict without parsing logs.
  console.log(`##vso[task.setvariable variable=ReviewVerdict;isOutput=true]${verdict.verdict}`)

  if (verdict.verdict === 'request_changes') {
    console.error('##vso[task.logissue type=error]Review requested changes.')
    exit(1)
  }
}

main().catch((error) => fail(error.stack ?? String(error)))
