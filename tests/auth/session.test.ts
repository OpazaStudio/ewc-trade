import { describe, it, expect } from 'vitest'
import { signerSession, verifierSession, optionsCookie } from '@/lib/auth/session'

const SECRET = 'secret-de-test-suffisamment-long-1234'
const ID = '3f2504e0-4f89-11d3-9a0c-0305e82c3301'
const DEMAIN = new Date('2026-08-01T00:00:00Z')
const AVANT = new Date('2026-07-31T00:00:00Z')
const APRES = new Date('2026-08-02T00:00:00Z')

describe('session signée', () => {
  it('fait un aller-retour', () => {
    const c = signerSession(ID, DEMAIN, SECRET)
    expect(verifierSession(c, SECRET, AVANT)).toBe(ID)
  })

  it('rejette une signature falsifiée', () => {
    const c = signerSession(ID, DEMAIN, SECRET)
    const falsifie = c.replace(ID, '00000000-0000-0000-0000-000000000000')
    expect(verifierSession(falsifie, SECRET, AVANT)).toBeNull()
  })

  it('rejette un autre secret', () => {
    const c = signerSession(ID, DEMAIN, SECRET)
    expect(verifierSession(c, 'autre-secret', AVANT)).toBeNull()
  })

  it('rejette une session expirée', () => {
    const c = signerSession(ID, DEMAIN, SECRET)
    expect(verifierSession(c, SECRET, APRES)).toBeNull()
  })

  it('rejette une valeur malformée', () => {
    expect(verifierSession('nimporte-quoi', SECRET, AVANT)).toBeNull()
    expect(verifierSession('', SECRET, AVANT)).toBeNull()
    expect(verifierSession('a.b', SECRET, AVANT)).toBeNull()
  })

  it('pose un cookie HttpOnly, Secure, SameSite=Lax', () => {
    const o = optionsCookie(DEMAIN)
    expect(o.httpOnly).toBe(true)
    expect(o.sameSite).toBe('lax')
    expect(o.secure).toBe(true)
    expect(o.path).toBe('/')
  })
})
