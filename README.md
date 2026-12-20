# CLA Assistant GitHub Action (Staffbase Fork)

> [!NOTE]
> Staffbase's fork of [iainmcgin/cla-github-action](https://github.com/iainmcgin/cla-github-action)
> (originally forked from [contributor-assistant/github-action](https://github.com/contributor-assistant/github-action),
> archived upstream 2026-03-23). Maintained for Staffbase's public repositories and
> **not** intended as a general-purpose community successor.

Enforces Contributor License Agreement (CLA) or Developer Certificate of Origin (DCO)
signing on pull requests via PR comments, storing signatures in a JSON file on an
unprotected branch (recommended: `signatures`; action default: `master`) or in a remote repository.

## Key hardening over upstream

- Preserves unlinked commit authors instead of falling back to committers on cherry-picks.
- Verifies `Co-authored-by:` noreply `<id>+<login>` pairs against GitHub (capped at 50 unique lookups per PR) and restricts allowlist login/glob matching (such as `*[bot]`) to verified GitHub accounts; email matching requires `@` in the pattern.
- Matches workflow reruns by `head_sha`, `head_repository.id`, and PR association so forks sharing a branch name (e.g. `main`) cannot rerun each other's checks.
- Allows fully allowlisted PRs to pass when bootstrapping a missing signatures file.
- Prior history is documented in [CHANGELOG.md](./CHANGELOG.md).

## Usage

For Staffbase repositories, prefer the reusable workflow in
[`Staffbase/gha-workflows`](https://github.com/Staffbase/gha-workflows#cla-assistant).

### Direct workflow example (`.github/workflows/cla.yml`)

> [!IMPORTANT]
> **Prerequisite (public repositories):** GitHub blocks `pull_request_target` by default
> in affected public repositories. Ensure an Actions event policy explicitly allows
> `pull_request_target` for `.github/workflows/cla.yml`.

```yaml
name: "CLA Assistant"

on:
  issue_comment:
    types: [created]
  pull_request_target:
    types: [opened, closed, reopened, synchronize]

permissions:
  actions: write
  contents: write # can be 'read' when storing signatures in a remote repository
  pull-requests: write

jobs:
  CLAAssistant:
    if: >-
      (github.event.issue.pull_request && (
        contains(github.event.comment.body, 'recheck') ||
        contains(github.event.comment.body, 'I have read the CLA Document and I hereby sign the CLA')
      )) || github.event_name == 'pull_request_target'
    runs-on: ubuntu-slim
    concurrency:
      group: cla-signatures
      cancel-in-progress: false
      queue: max
    steps:
      - name: "CLA Assistant"
        # Always pin to a full 40-character commit SHA.
        uses: Staffbase/cla-github-action@e7da5722925f1b47988c43cc4a97332724542a21 # v3.3.0
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        with:
          path-to-signatures: 'signatures/version1/cla.json'
          path-to-document: 'https://github.com/<owner>/<repo>/blob/main/CLA.md'
          branch: 'signatures' # must not be protected
          allowlist: 'noreply@anthropic.com,noreply@opencode.ai,copilot@noreply.github.com,*[bot]'
```

To find the latest commit SHA to pin:

```bash
git ls-remote https://github.com/Staffbase/cla-github-action.git refs/heads/master
```

## How it works

1. On PR `opened`, `reopened`, or `synchronize`, the action checks all commit authors, co-authors, and the PR opener against the allowlist and the signatures JSON file.
2. If anyone has not signed, the action posts or updates a PR comment and fails the check.
3. Contributors sign by commenting `I have read the CLA Document and I hereby sign the CLA` (or re-trigger with `recheck`). The action records their signature on the configured signatures branch and reruns the failed `pull_request_target` check.
4. When a PR is closed and merged, the action optionally locks the PR conversation (`lock-pullrequest-aftermerge: true`) so signature comments cannot be edited or deleted.

## Environment variables

| Name | Requirement | Description |
| --- | --- | --- |
| `GITHUB_TOKEN` | required | Built-in GitHub Actions token (`${{ secrets.GITHUB_TOKEN }}`). Sufficient when signatures are stored in the same repository. |
| `PERSONAL_ACCESS_TOKEN` | optional | Only required when storing signatures in a remote repository (`remote-organization-name` / `remote-repository-name`). |

## Inputs

| Name | Requirement | Description | Default |
| --- | --- | --- | --- |
| `path-to-document` | required | Full URL to the CLA or DCO document to sign. | — |
| `path-to-signatures` | optional | Path to the signatures JSON file on `branch`. | `./signatures/cla.json` |
| `branch` | optional | Unprotected branch where signatures are stored. | `master` |
| `allowlist` | optional | Comma-separated logins/globs (matched only against verified GitHub accounts) and email patterns containing `@`. | `""` |
| `remote-organization-name` | optional | Remote org/owner for storing signatures in another repository. | `""` |
| `remote-repository-name` | optional | Remote repository name for storing signatures. | `""` |
| `create-file-commit-message` | optional | Commit message when creating the signatures file. | — |
| `signed-commit-message` | optional | Commit message template when recording a signature (`$contributorName`, `$pullRequestNo`, `$owner`, `$repo`). | — |
| `custom-notsigned-prcomment` | optional | Custom PR comment asking unsigned contributors to sign. | — |
| `custom-pr-sign-comment` | optional | Custom signing phrase contributors comment to accept the CLA. | — |
| `custom-allsigned-prcomment` | optional | Custom PR comment when all contributors have signed. | — |
| `lock-pullrequest-aftermerge` | optional | Lock the PR conversation after merge to preserve signature comments. | `true` |
| `suggest-recheck` | optional | Include a `recheck` hint in the bot comment. | `true` |
| `use-dco-flag` | optional | Run in DCO mode instead of CLA mode. | `false` |
| `require-opener-as-author` | optional | Fail if the PR opener is not an author or co-author of any commit in the PR. | `true` |

## Outputs

| Name | Description |
| --- | --- |
| `opener_not_in_commits` | Set to `'true'` when the PR opener is not an author or co-author of any commit in the PR (emitted regardless of `require-opener-as-author`). |

## Development

Dependencies are resolved from Google Artifact Registry (`.npmrc`):

```bash
export NODE_AUTH_TOKEN=$(gcloud auth print-access-token)
npm ci
npm run build   # compiles TypeScript and bundles dist/index.js
npm run lint    # prettier + knip + publint
npm test        # unit, integration, and bundled dist smoke tests
```
