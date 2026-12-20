import { Committer } from './interfaces'

import * as input from './shared/getInputs'

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function isAllowListed(value: string): boolean {
  const allowListPatterns = input.getAllowListItem().split(',')
  return allowListPatterns.some(rawPattern => {
    const pattern = rawPattern.trim()
    if (pattern.includes('*')) {
      const regex = escapeRegExp(pattern).split('\\*').join('.*')
      return new RegExp(`^${regex}$`).test(value)
    }
    return pattern === value
  })
}

export function checkAllowList(committers: Committer[]): Committer[] {
  return committers.filter(committer => {
    if (!committer) return false
    // Only match login/name patterns (such as *[bot]) against verified GitHub
    // accounts (id > 0); unlinked commits can only match explicit email entries.
    if (committer.id > 0 && isAllowListed(committer.name)) return false
    if (committer.email && isAllowListed(committer.email)) return false
    return true
  })
}
