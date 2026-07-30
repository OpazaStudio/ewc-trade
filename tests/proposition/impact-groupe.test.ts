import { describe, it, expect } from 'vitest'
import { calculerImpactGroupe } from '@/app/proposition/[id]/impact-groupe'

describe('calculerImpactGroupe', () => {
  it('compte les coéquipiers déjà à la porte visée et ajoute le participant lui-même', () => {
    const impact = calculerImpactGroupe(
      [
        { categorie: 'GOLD', porte: 'K' },
        { categorie: 'GOLD', porte: 'K' },
        { categorie: 'GOLD', porte: 'O' },
      ],
      'GOLD',
      'K',
    )
    expect(impact).toEqual({ membresAvant: 2, membresApres: 3 })
  })

  it('part de zéro si personne du groupe n’est encore à la porte visée', () => {
    const impact = calculerImpactGroupe([{ categorie: 'GOLD', porte: 'O' }], 'GOLD', 'K')
    expect(impact).toEqual({ membresAvant: 0, membresApres: 1 })
  })

  it('ignore les coéquipiers d’une autre catégorie même à la bonne porte', () => {
    const impact = calculerImpactGroupe(
      [
        { categorie: 'SILVER', porte: 'K' },
        { categorie: 'BRONZE', porte: 'K' },
      ],
      'GOLD',
      'K',
    )
    expect(impact).toEqual({ membresAvant: 0, membresApres: 1 })
  })

  it('gère un groupe où le participant est seul (liste vide)', () => {
    const impact = calculerImpactGroupe([], 'GOLD', 'K')
    expect(impact).toEqual({ membresAvant: 0, membresApres: 1 })
  })

  it('membresApres est toujours membresAvant + 1', () => {
    const membres = Array.from({ length: 5 }, () => ({ categorie: 'BRONZE' as const, porte: 'X' }))
    const impact = calculerImpactGroupe(membres, 'BRONZE', 'X')
    expect(impact.membresApres).toBe(impact.membresAvant + 1)
    expect(impact.membresAvant).toBe(5)
  })
})
