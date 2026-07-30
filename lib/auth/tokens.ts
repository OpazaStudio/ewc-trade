import { randomBytes, createHash } from 'node:crypto'

export const DUREE_TOKEN_MINUTES = 30

/** Le token part par email ; seul son hash est stocké. */
export function genererToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url')
  return { token, hash: hasherToken(token) }
}

export function hasherToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}
