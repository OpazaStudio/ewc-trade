import { describe, it, expect } from 'vitest'
import { PORTES, CATEGORIES, isPorte, isCategorie, libelleCategorie, ROUNDS } from '@/lib/arena'

describe('config arène', () => {
  it('compte 23 portes', () => {
    expect(PORTES).toHaveLength(23)
  })

  it('ne contient pas la porte Q', () => {
    expect(PORTES).not.toContain('Q')
  })

  it('contient les portes du parterre', () => {
    expect(PORTES).toEqual(expect.arrayContaining(['X', 'Y', 'Z']))
  })

  it('ne contient aucun doublon', () => {
    expect(new Set(PORTES).size).toBe(PORTES.length)
  })

  it('reconnaît une porte valide et rejette le reste', () => {
    expect(isPorte('O')).toBe(true)
    expect(isPorte('Q')).toBe(false)
    expect(isPorte('o')).toBe(false)
    expect(isPorte('')).toBe(false)
  })

  it('expose exactement trois catégories', () => {
    expect(CATEGORIES).toEqual(['GOLD', 'SILVER', 'BRONZE'])
    expect(isCategorie('GOLD')).toBe(true)
    expect(isCategorie('OR')).toBe(false)
  })

  it('affiche les catégories en français', () => {
    expect(libelleCategorie('GOLD')).toBe('Or')
    expect(libelleCategorie('SILVER')).toBe('Argent')
    expect(libelleCategorie('BRONZE')).toBe('Bronze')
  })

  it('définit trois tours, dans l’ordre chronologique, le dernier à 24 h', () => {
    expect(ROUNDS).toHaveLength(3)
    expect(ROUNDS.map((r) => r.label)).toEqual(['J-14', 'J-7', 'J-3'])
    expect(ROUNDS.map((r) => r.date)).toEqual(['2026-08-09', '2026-08-16', '2026-08-20'])
    expect(ROUNDS.map((r) => r.delaiHeures)).toEqual([48, 48, 24])
  })

  it('laisse au moins 24 h entre la fin du dernier tour et le récap J-1', () => {
    const dernier = ROUNDS[2]
    const expiration = new Date(`${dernier.date}T12:00:00Z`)
    expiration.setHours(expiration.getHours() + dernier.delaiHeures)
    expect(expiration < new Date('2026-08-22T12:00:00Z')).toBe(true)
  })
})
