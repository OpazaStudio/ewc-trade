import { describe, it, expect } from 'vitest'
import { genererToken, hasherToken, DUREE_TOKEN_MINUTES } from '@/lib/auth/tokens'

describe('magic tokens', () => {
  it('génère un token assez long et url-safe', () => {
    const { token } = genererToken()
    expect(token.length).toBeGreaterThanOrEqual(32)
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/)
  })

  it('ne génère jamais deux fois le même token', () => {
    const tokens = new Set(Array.from({ length: 500 }, () => genererToken().token))
    expect(tokens.size).toBe(500)
  })

  it('renvoie un hash qui n’est pas le token en clair', () => {
    const { token, hash } = genererToken()
    expect(hash).not.toBe(token)
    expect(hash).toHaveLength(64) // sha256 en hexadécimal
  })

  it('hache de façon déterministe', () => {
    const { token, hash } = genererToken()
    expect(hasherToken(token)).toBe(hash)
  })

  it('donne des hashs différents pour des tokens différents', () => {
    expect(hasherToken('a')).not.toBe(hasherToken('b'))
  })

  it('expire en 30 minutes', () => {
    expect(DUREE_TOKEN_MINUTES).toBe(30)
  })
})
