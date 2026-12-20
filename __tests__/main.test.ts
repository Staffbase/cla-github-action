import { jest } from '@jest/globals'
import * as github from '@actions/github'
import { resetEnv, setInput } from './testHelpers/env'
import { setContext } from './testHelpers/context'

const mockedGetClas = jest.fn<() => Promise<void>>()
const mockedLockPullRequest = jest.fn<() => Promise<void>>()
const mockedUnlockPullRequest = jest.fn<() => Promise<void>>()

jest.unstable_mockModule('../src/pullrequest/pullRequestLock', () => ({
  lockPullRequest: mockedLockPullRequest,
  unlockPullRequest: mockedUnlockPullRequest
}))
jest.unstable_mockModule('../src/setupClaCheck', () => ({
  setupClaCheck: mockedGetClas
}))

const { run } = await import('../src/main')

describe('Pull request event', () => {
  beforeEach(() => {
    resetEnv()
    mockedGetClas.mockReset()
    mockedLockPullRequest.mockReset()
    mockedUnlockPullRequest.mockReset()
    setInput('lock-pullrequest-aftermerge', 'true')
    setContext({
      owner: 'ibakshay',
      repo: 'auto-assign',
      issueNumber: 1,
      actor: 'ibakshay',
      eventName: 'pull_request',
      workflow: 'CLA Assistant',
      payload: {
        action: 'closed',
        number: '1',
        pull_request: {
          number: 1,
          title: 'test',
          merged: true,
          locked: false,
          user: {
            login: 'ibakshay'
          }
        },
        repository: {
          name: 'auto-assign',
          owner: {
            login: 'ibakshay'
          }
        }
      }
    })
  })

  afterEach(resetEnv)

  test('the lockPullRequest  method should be called if there is a pull request merge/closed', async () => {
    await run()
    expect(mockedLockPullRequest).toHaveBeenCalled()
  })

  test('the checkcla  method should not called if there is a pull request merge/closed', async () => {
    await run()
    expect(mockedGetClas).not.toHaveBeenCalled()
  })

  test('the lockPullRequest method should not be called if the pull request was closed without merging', async () => {
    github.context.payload.pull_request!.merged = false
    await run()
    expect(mockedLockPullRequest).not.toHaveBeenCalled()
    expect(mockedGetClas).not.toHaveBeenCalled()
  })

  test('the unlockPullRequest method should be called if a locked pull request is reopened', async () => {
    github.context.payload.action = 'reopened'
    github.context.payload.pull_request!.locked = true
    await run()
    expect(mockedUnlockPullRequest).toHaveBeenCalled()
    expect(mockedGetClas).toHaveBeenCalled()
  })

  test('the unlockPullRequest method should not be called if an unlocked pull request is reopened', async () => {
    github.context.payload.action = 'reopened'
    await run()
    expect(mockedUnlockPullRequest).not.toHaveBeenCalled()
    expect(mockedGetClas).toHaveBeenCalled()
  })

  test('the unlockPullRequest method should not be called if lock-pullrequest-aftermerge is disabled', async () => {
    setInput('lock-pullrequest-aftermerge', 'false')
    github.context.payload.action = 'reopened'
    github.context.payload.pull_request!.locked = true
    await run()
    expect(mockedUnlockPullRequest).not.toHaveBeenCalled()
    expect(mockedGetClas).toHaveBeenCalled()
  })

  test('the checkcla method should be called on a merged/closed pull request if lock-pullrequest-aftermerge is disabled', async () => {
    setInput('lock-pullrequest-aftermerge', 'false')
    await run()
    expect(mockedLockPullRequest).not.toHaveBeenCalled()
    expect(mockedGetClas).toHaveBeenCalled()
  })

  test('an issue_comment event without a pull_request payload runs the CLA check without locking or unlocking', async () => {
    github.context.eventName = 'issue_comment'
    github.context.payload.action = 'created'
    delete github.context.payload.pull_request
    await run()
    expect(mockedLockPullRequest).not.toHaveBeenCalled()
    expect(mockedUnlockPullRequest).not.toHaveBeenCalled()
    expect(mockedGetClas).toHaveBeenCalled()
  })

  test('the lockPullRequest  method should not be called if there is a pull request opened', async () => {
    github.context.payload.action = 'opened'
    await run()

    expect(mockedLockPullRequest).not.toHaveBeenCalled()
  })

  test('the checkcla  method should  be called if there is a pull request opened', async () => {
    github.context.payload.action = 'opened'
    await run()
    expect(mockedGetClas).toHaveBeenCalled()
  })

  test('the lockPullRequest  method should not be called if there is a pull request sync', async () => {
    github.context.payload.action = 'synchronize'

    await run()

    expect(mockedLockPullRequest).not.toHaveBeenCalled()
  })

  test('the checkcla  method should  be called if there is a pull request sync', async () => {
    github.context.payload.action = 'synchronize'
    await run()
    expect(mockedGetClas).toHaveBeenCalled()
  })
})
