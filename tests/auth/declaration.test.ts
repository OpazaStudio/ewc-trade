import { describe, it, expect } from 'vitest'
import { validerDeclaration } from '@/app/declarer/valider'

const valide = {
  email: 'ethan@test.fr', categorie: 'GOLD', porte: 'O',
  rang: '14', place: '8', pseudo: 'ethan', flexible: 'on',
}

describe('validation de la déclaration', () => {
  it('accepte une déclaration correcte', () => {
    const r = validerDeclaration(valide)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.valeurs.email).toBe('ethan@test.fr')
      expect(r.valeurs.rang).toBe(14)
      expect(r.valeurs.isFlexible).toBe(true)
    }
  })

  it('normalise l’email en minuscules et sans espaces', () => {
    const r = validerDeclaration({ ...valide, email: '  Ethan@Test.FR ' })
    expect(r.ok && r.valeurs.email).toBe('ethan@test.fr')
  })

  it('refuse une porte inconnue', () => {
    expect(validerDeclaration({ ...valide, porte: 'Q' }).ok).toBe(false)
  })

  it('refuse une catégorie inconnue', () => {
    expect(validerDeclaration({ ...valide, categorie: 'PLATINUM' }).ok).toBe(false)
  })

  it('refuse un rang ou une place non numériques ou nuls', () => {
    expect(validerDeclaration({ ...valide, rang: 'abc' }).ok).toBe(false)
    expect(validerDeclaration({ ...valide, rang: '0' }).ok).toBe(false)
    expect(validerDeclaration({ ...valide, place: '-3' }).ok).toBe(false)
  })

  it('refuse un email sans arobase', () => {
    expect(validerDeclaration({ ...valide, email: 'pasunemail' }).ok).toBe(false)
  })

  it('accepte un pseudo vide et le rend nul', () => {
    const r = validerDeclaration({ ...valide, pseudo: '   ' })
    expect(r.ok && r.valeurs.pseudo).toBeNull()
  })

  it('tronque un pseudo trop long', () => {
    const r = validerDeclaration({ ...valide, pseudo: 'x'.repeat(200) })
    expect(r.ok && r.valeurs.pseudo?.length).toBe(40)
  })

  it('traite l’absence de case flexible comme false', () => {
    const r = validerDeclaration({ ...valide, flexible: undefined })
    expect(r.ok && r.valeurs.isFlexible).toBe(false)
  })
})
