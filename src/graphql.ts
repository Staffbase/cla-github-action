import { octokit } from './octokit'
import { context } from '@actions/github'
import { Committer } from './interfaces'
import { errorMessage, errorStatus } from './shared/errors'
import { parseCoAuthors } from './shared/coAuthors'

interface GraphQLUser {
  id?: string
  databaseId?: number
  login?: string
}
interface GraphQLActor {
  email?: string
  name?: string
  login?: string
  databaseId?: number
  user?: GraphQLUser | null
}
interface GraphQLCommit {
  message?: string
  author?: GraphQLActor
  committer?: GraphQLActor
}
interface GraphQLEdge {
  node: { commit: GraphQLCommit }
  cursor: string
}
interface GraphQLResponse {
  repository: {
    pullRequest: {
      commits: {
        totalCount: number
        edges: GraphQLEdge[]
        pageInfo: { endCursor: string | null; hasNextPage: boolean }
      }
    }
  }
}

const GITHUB_ACTIONS_BOT_ID = 41898282
const COMMITS_QUERY = `
query($owner:String! $name:String! $number:Int! $cursor:String){
    repository(owner: $owner, name: $name) {
        pullRequest(number: $number) {
            commits(first: 100, after: $cursor) {
                totalCount
                edges {
                    node {
                        commit {
                            message
                            author {
                                email
                                name
                                user { id databaseId login }
                            }
                            committer {
                                name
                                user { id databaseId login }
                            }
                        }
                    }
                    cursor
                }
                pageInfo { endCursor hasNextPage }
            }
        }
    }
}`

const MAX_NOREPLY_LOOKUPS = 50

async function verifyCoAuthorNoreply(
  login: string,
  expectedId: number,
  cache: Map<string, { id: number; login: string } | null>
): Promise<{ id: number; login: string } | null> {
  const key = login.toLowerCase()
  if (!cache.has(key)) {
    // Cap unique user lookups per PR so untrusted commit trailers cannot exhaust API quota.
    if (cache.size >= MAX_NOREPLY_LOOKUPS) return null
    try {
      const res = await octokit.rest.users.getByUsername({ username: login })
      cache.set(key, { id: res.data.id, login: res.data.login })
    } catch (err) {
      if (errorStatus(err) === 404) {
        cache.set(key, null)
        return null
      }
      throw err
    }
  }
  const user = cache.get(key)
  return user && user.id === expectedId ? user : null
}

export default async function getCommitters(): Promise<Committer[]> {
  try {
    const seenKeys = new Set<string>()
    const committers: Committer[] = []
    const verifiedUsers = new Map<
      string,
      { id: number; login: string } | null
    >()

    function addCommitter(c: Committer): void {
      const key = `${c.id}:${c.email ?? ''}:${c.name}`
      if (!seenKeys.has(key)) {
        seenKeys.add(key)
        committers.push(c)
      }
    }

    let cursor: string | null = null
    let hasNextPage = true

    while (hasNextPage) {
      const response = (await octokit.graphql(COMMITS_QUERY, {
        owner: context.repo.owner,
        name: context.repo.repo,
        number: context.issue.number,
        cursor
      })) as GraphQLResponse

      const page = response.repository.pullRequest.commits
      for (const edge of page.edges) {
        const commit = edge.node.commit
        // Preserve the commit author even when unlinked — do not fall back to
        // commit.committer.user, which would misattribute cherry-picked commits.
        const actor = commit.author ?? commit.committer
        const linkedUser = actor?.user
        const isLinked = Boolean(linkedUser?.databaseId)
        addCommitter({
          name: linkedUser?.login || actor?.name || actor?.email || '',
          id: linkedUser?.databaseId || 0,
          pullRequestNo: context.issue.number,
          ...(isLinked ? {} : { email: actor?.email })
        })

        // Co-authored-by: trailers on the commit message count toward the
        // committer set. Verify noreply <id>+<login> pairs against GitHub so a
        // forged trailer cannot pair a real user's id with a spoofed login.
        for (const coAuthor of parseCoAuthors(commit.message || '')) {
          const verified =
            coAuthor.noreplyId && coAuthor.noreplyLogin
              ? await verifyCoAuthorNoreply(
                  coAuthor.noreplyLogin,
                  coAuthor.noreplyId,
                  verifiedUsers
                )
              : null
          if (verified) {
            addCommitter({
              name: verified.login,
              id: verified.id,
              pullRequestNo: context.issue.number
            })
          } else {
            addCommitter({
              name: coAuthor.name,
              id: 0,
              pullRequestNo: context.issue.number,
              email: coAuthor.email
            })
          }
        }
      }
      cursor = page.pageInfo.endCursor
      hasNextPage = page.pageInfo.hasNextPage
    }

    return committers.filter(c => c.id !== GITHUB_ACTIONS_BOT_ID)
  } catch (e) {
    throw new Error(
      `graphql call to get the committers details failed: ${errorMessage(e)}`
    )
  }
}
