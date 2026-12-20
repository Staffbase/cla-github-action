import { context } from '@actions/github'
import { octokit } from './octokit'

import * as core from '@actions/core'

// Note: why this  re-run of the last failed CLA workflow status check is explained this issue https://github.com/cla-assistant/github-action/issues/39
export async function reRunLastWorkFlowIfRequired() {
  // This rerun is only needed for issue_comment events (contributor signs
  // by commenting). For pull_request and pull_request_target, the current
  // run itself posts the fresh check status so there's nothing to refresh.
  if (
    context.eventName === 'pull_request' ||
    context.eventName === 'pull_request_target'
  ) {
    core.debug(`rerun not required for event ${context.eventName}`)
    return
  }

  const head = await getPullRequestHead()
  if (!head.sha || !head.repoId) {
    core.debug('PR head sha or repository id missing; skipping workflow rerun')
    return
  }
  const workflowId = await getSelfWorkflowId()
  const runs = await listWorkflowRunsForPullRequest(head, workflowId)

  const matchingRun = runs.data.workflow_runs.find(
    run =>
      run.head_sha === head.sha &&
      run.head_repository?.id === head.repoId &&
      (!run.pull_requests?.length ||
        run.pull_requests.some(pr => pr.number === context.issue.number))
  )
  if (runs.data.total_count > 0 && matchingRun) {
    const run = matchingRun.id

    const isLastWorkFlowFailed: boolean = await checkIfLastWorkFlowFailed(run)
    if (isLastWorkFlowFailed) {
      core.debug(`Rerunning build run ${run}`)
      await reRunWorkflow(run).catch(error =>
        core.error(`Error occurred when re-running the workflow: ${error}`)
      )
    }
  }
}

interface PullRequestHead {
  ref: string
  sha?: string | undefined
  repoId?: number | undefined
}

async function getPullRequestHead(): Promise<PullRequestHead> {
  const pullRequest = await octokit.rest.pulls.get({
    owner: context.repo.owner,
    repo: context.repo.repo,
    pull_number: context.issue.number
  })

  return {
    ref: pullRequest.data.head.ref,
    sha: pullRequest.data.head.sha,
    repoId: pullRequest.data.head.repo?.id
  }
}

async function getSelfWorkflowId(): Promise<number> {
  const perPage = 30
  let hasNextPage = true

  for (let page = 1; hasNextPage === true; page++) {
    const workflowList = await octokit.rest.actions.listRepoWorkflows({
      owner: context.repo.owner,
      repo: context.repo.repo,
      per_page: perPage,
      page
    })

    if (workflowList.data.total_count < page * perPage) {
      hasNextPage = false
    }

    const workflow = workflowList.data.workflows.find(
      w => w.name == context.workflow
    )

    if (workflow) {
      return workflow.id
    }
  }

  throw new Error(
    `Unable to locate this workflow's ID in this repository, can't trigger job..`
  )
}

async function listWorkflowRunsForPullRequest(
  head: PullRequestHead,
  workflowId: number
): Promise<{
  data: {
    total_count: number
    workflow_runs: Array<{
      id: number
      head_sha?: string
      head_repository?: { id?: number } | null
      pull_requests?: Array<{ number: number }> | null
    }>
  }
}> {
  core.debug(`listing workflow runs on branch ${head.ref}`)
  // GitHub returns runs newest-first, so page 1 contains the most recent run.
  // Filter by head_sha when available so two forks using the same branch name
  // (e.g. main) cannot rerun each other's CLA check.
  const runs = await octokit.rest.actions.listWorkflowRuns({
    owner: context.repo.owner,
    repo: context.repo.repo,
    branch: head.ref,
    ...(head.sha ? { head_sha: head.sha } : {}),
    workflow_id: workflowId,
    event: 'pull_request_target',
    per_page: 100
  })
  return runs
}

async function reRunWorkflow(run: number): Promise<any> {
  // Personal Access token with repo scope is required to access this api - https://github.community/t/bug-rerun-workflow-api-not-working/126742
  await octokit.rest.actions.reRunWorkflow({
    owner: context.repo.owner,
    repo: context.repo.repo,
    run_id: run
  })
}

async function checkIfLastWorkFlowFailed(run: number): Promise<boolean> {
  const response: any = await octokit.rest.actions.getWorkflowRun({
    owner: context.repo.owner,
    repo: context.repo.repo,
    run_id: run
  })

  return response.data.conclusion == 'failure'
}
