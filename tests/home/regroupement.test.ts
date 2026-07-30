import { describe, it, expect } from 'vitest'
import { compterRegroupes, type ParticipantRegroupement } from '@/lib/home/regroupement'

const p = (
  id: string,
  groupId: string | null,
  categorie: ParticipantRegroupement['categorie'],
  porteEffective: string,
): ParticipantRegroupement => ({ id, groupId, categorie, porteEffective })

describe('compterRegroupes', () => {
  it('compte deux membres du même groupe et de la même catégorie qui partagent leur porte', () => {
    const total = compterRegroupes([
      p('a', 'g1', 'GOLD', 'O'),
      p('b', 'g1', 'GOLD', 'O'),
    ])
    expect(total).toBe(2)
  })

  it('ne compte pas deux membres du même groupe et de la même porte mais de catégories différentes', () => {
    const total = compterRegroupes([
      p('a', 'g1', 'GOLD', 'O'),
      p('b', 'g1', 'SILVER', 'O'),
    ])
    expect(total).toBe(0)
  })

  it('ne compte pas deux membres du même groupe dans des portes différentes', () => {
    const total = compterRegroupes([
      p('a', 'g1', 'GOLD', 'O'),
      p('b', 'g1', 'GOLD', 'K'),
    ])
    expect(total).toBe(0)
  })

  it('compte un regroupement partiel : deux personnes sur trois, la troisième ailleurs', () => {
    const total = compterRegroupes([
      p('a', 'g1', 'GOLD', 'O'),
      p('b', 'g1', 'GOLD', 'O'),
      p('c', 'g1', 'GOLD', 'K'),
    ])
    expect(total).toBe(2)
  })

  it('compte les trois membres d’un groupe entièrement réuni', () => {
    const total = compterRegroupes([
      p('a', 'g1', 'GOLD', 'O'),
      p('b', 'g1', 'GOLD', 'O'),
      p('c', 'g1', 'GOLD', 'O'),
    ])
    expect(total).toBe(3)
  })

  it('ne compte jamais un participant sans groupe, même s’il partage porte et catégorie avec un autre', () => {
    const total = compterRegroupes([
      p('a', null, 'GOLD', 'O'),
      p('b', null, 'GOLD', 'O'),
    ])
    expect(total).toBe(0)
  })

  it('ne mélange pas deux groupes distincts qui partagent une porte et une catégorie', () => {
    const total = compterRegroupes([
      p('a', 'g1', 'GOLD', 'O'),
      p('b', 'g2', 'GOLD', 'O'),
    ])
    expect(total).toBe(0)
  })

  it('ne compte pas un membre seul dans son groupe', () => {
    expect(compterRegroupes([p('a', 'g1', 'GOLD', 'O')])).toBe(0)
  })

  it('renvoie 0 pour une liste vide', () => {
    expect(compterRegroupes([])).toBe(0)
  })

  it('gère plusieurs groupes et catégories à la fois sans les confondre', () => {
    const total = compterRegroupes([
      p('a', 'g1', 'GOLD', 'O'),
      p('b', 'g1', 'GOLD', 'O'),
      p('c', 'g1', 'SILVER', 'K'), // seul dans sa catégorie au sein du groupe g1
      p('d', 'g2', 'GOLD', 'O'), // groupe différent : ne compte jamais avec a/b malgré porte+catégorie identiques
      p('e', 'g2', 'GOLD', 'O'),
    ])
    // a+b regroupés (2) + d+e regroupés (2) + c seul (0) = 4
    expect(total).toBe(4)
  })

  it('un groupe multi-catégories dont chaque catégorie est réunie séparément compte tout le monde', () => {
    const total = compterRegroupes([
      p('a', 'g1', 'GOLD', 'O'),
      p('b', 'g1', 'GOLD', 'O'),
      p('c', 'g1', 'BRONZE', 'K'),
      p('d', 'g1', 'BRONZE', 'K'),
    ])
    expect(total).toBe(4)
  })
})
