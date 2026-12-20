import * as github from '@actions/github'
import { _resetOctokitClientsForTests } from '../../src/octokit'

interface TestContext {
  owner: string
  repo: string
  issueNumber: number
  actor: string
  eventName: string
  workflow: string
  payload: any
}

const defaults: TestContext = {
  owner: 'acme',
  repo: 'widgets',
  issueNumber: 42,
  actor: 'alice',
  eventName: 'pull_request_target',
  workflow: 'cla-check',
  payload: {}
}

/** Overwrite the @actions/github context properties with test values. */
export function setContext(overrides: Partial<TestContext> = {}): TestContext {
  const ctx = { ...defaults, ...overrides }
  github.context.actor = ctx.actor
  github.context.eventName = ctx.eventName
  github.context.workflow = ctx.workflow
  github.context.payload = ctx.payload
  Object.defineProperty(github.context, 'repo', {
    value: { owner: ctx.owner, repo: ctx.repo },
    configurable: true
  })
  Object.defineProperty(github.context, 'issue', {
    value: { owner: ctx.owner, repo: ctx.repo, number: ctx.issueNumber },
    configurable: true
  })
  return ctx
}

/** Reset cached Octokit clients so a test-owned GITHUB_TOKEN is picked up. */
export function reloadOctokit(): void {
  _resetOctokitClientsForTests()
}
