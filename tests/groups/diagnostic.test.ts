import { describe, it, expect } from 'vitest'
import { diagnostiquer, type MembreDiagnostic } from '@/lib/groups/diagnostic'

const m = (
  id: string, categorie: MembreDiagnostic['categorie'], porte: string,
): MembreDiagnostic => ({ id, pseudo: id, categorie, porte, rang: 1, place: 1 })

describe('diagnostic de groupe', () => {
  it('annonce un groupe déjà réuni', () => {
    const d = diagnostiquer([m('a', 'GOLD', 'O'), m('b', 'GOLD', 'O')])
    expect(d.parCategorie[0].deja).toBe(true)
    expect(d.categoriesMultiples).toBe(false)
    expect(d.messages.join(' ')).toContain('déjà')
  })

  it('identifie la porte majoritaire', () => {
    const d = diagnostiquer([
      m('a', 'GOLD', 'O'), m('b', 'GOLD', 'O'), m('c', 'GOLD', 'K'),
    ])
    expect(d.parCategorie[0].porteMajoritaire).toBe('O')
    expect(d.parCategorie[0].membresDansMajoritaire).toBe(2)
    expect(d.parCategorie[0].deja).toBe(false)
  })

  it('départage une égalité par ordre alphabétique', () => {
    const d = diagnostiquer([m('a', 'GOLD', 'K'), m('b', 'GOLD', 'B')])
    expect(d.parCategorie[0].porteMajoritaire).toBe('B')
  })

  it('signale un groupe multi-catégories sans détour', () => {
    const d = diagnostiquer([m('a', 'GOLD', 'O'), m('b', 'SILVER', 'K')])
    expect(d.categoriesMultiples).toBe(true)
    expect(d.messages.join(' ')).toContain('jamais')
  })

  it('ne promet jamais des sièges côte à côte', () => {
    const d = diagnostiquer([m('a', 'GOLD', 'O'), m('b', 'GOLD', 'K')])
    const texte = d.messages.join(' ').toLowerCase()
    expect(texte).not.toContain('côte à côte')
    expect(texte).not.toContain('à côté')
  })

  it('gère un groupe vide et un groupe d’une personne', () => {
    expect(diagnostiquer([]).parCategorie).toHaveLength(0)
    const d = diagnostiquer([m('a', 'GOLD', 'O')])
    expect(d.parCategorie[0].deja).toBe(true)
  })

  it('accorde au singulier pour une personne seule', () => {
    const d = diagnostiquer([m('a', 'GOLD', 'O')])
    const texte = d.messages.join(' ')
    expect(texte).toContain('votre place est déjà')
    expect(texte).not.toContain('vos 1')
  })

  it('accorde au pluriel pour trois personnes déjà réunies', () => {
    const d = diagnostiquer([m('a', 'GOLD', 'O'), m('b', 'GOLD', 'O'), m('c', 'GOLD', 'O')])
    expect(d.messages.join(' ')).toContain('vos 3 places sont déjà')
  })

  it('ne dit rien pour un groupe vide', () => {
    expect(diagnostiquer([]).messages).toHaveLength(0)
  })
})
