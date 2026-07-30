import { describe, it, expect } from 'vitest'
import { genererCode, normaliserCode, ALPHABET_CODE } from '@/lib/groups/code'

describe('code de groupe', () => {
  it('exclut les caractères ambigus', () => {
    expect(ALPHABET_CODE).not.toContain('I')
    expect(ALPHABET_CODE).not.toContain('O')
    expect(ALPHABET_CODE).not.toContain('0')
    expect(ALPHABET_CODE).not.toContain('1')
    expect(ALPHABET_CODE).toHaveLength(24)
  })

  it('génère quatre caractères de l’alphabet', () => {
    for (let i = 0; i < 200; i++) {
      const c = genererCode()
      expect(c).toHaveLength(4)
      for (const ch of c) expect(ALPHABET_CODE).toContain(ch)
    }
  })

  it('ne se répète pas trop vite', () => {
    const codes = new Set(Array.from({ length: 500 }, genererCode))
    expect(codes.size).toBeGreaterThan(490)
  })

  it('normalise la casse et les espaces', () => {
    expect(normaliserCode(' abcd ')).toBe('ABCD')
  })

  it('rejette un code de mauvaise longueur ou hors alphabet', () => {
    expect(normaliserCode('ABC')).toBeNull()
    expect(normaliserCode('ABCDE')).toBeNull()
    expect(normaliserCode('ABCI')).toBeNull()
    expect(normaliserCode('')).toBeNull()
  })
})
