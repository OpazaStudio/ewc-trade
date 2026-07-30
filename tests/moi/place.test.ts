import { describe, it, expect } from 'vitest'
import { deriverAffichagePlace, type AccordPourAffichage } from '@/app/moi/place'

const billet = { porte: 'O', rang: 14, place: 3 }

const accord = (over: Partial<AccordPourAffichage> = {}): AccordPourAffichage => ({
  assignedPorte: 'K',
  assignedRang: 9,
  assignedPlace: 21,
  createdAt: new Date('2026-08-10T12:00:00Z'),
  ...over,
})

describe('deriverAffichagePlace', () => {
  it('un seul bloc quand il n’y a aucun accord', () => {
    const affichage = deriverAffichagePlace(billet, [])
    expect(affichage).toEqual({ deuxBlocs: false, billet })
  })

  it('deux blocs avec un seul accord : la place du billet et celle où s’asseoir', () => {
    const affichage = deriverAffichagePlace(billet, [accord()])
    expect(affichage).toEqual({
      deuxBlocs: true,
      billet,
      ouSAsseoir: { porte: 'K', rang: 9, place: 21 },
    })
  })

  it('avec deux accords, ne retient que le plus récent (accord le plus récent en second)', () => {
    const ancien = accord({
      assignedPorte: 'B', assignedRang: 1, assignedPlace: 1,
      createdAt: new Date('2026-08-01T00:00:00Z'),
    })
    const recent = accord({
      assignedPorte: 'Z', assignedRang: 5, assignedPlace: 2,
      createdAt: new Date('2026-08-15T00:00:00Z'),
    })
    const affichage = deriverAffichagePlace(billet, [ancien, recent])
    expect(affichage).toEqual({
      deuxBlocs: true,
      billet,
      ouSAsseoir: { porte: 'Z', rang: 5, place: 2 },
    })
  })

  it('avec deux accords, ne retient que le plus récent (accord le plus récent en premier)', () => {
    // Même scénario que le test précédent, ordre d'entrée inversé : le
    // résultat ne doit pas dépendre de la position dans le tableau, seulement
    // de `createdAt` — sans ce test, une implémentation qui retiendrait
    // simplement le premier ou le dernier élément de la liste passerait le
    // test précédent pour la mauvaise raison.
    const ancien = accord({
      assignedPorte: 'B', assignedRang: 1, assignedPlace: 1,
      createdAt: new Date('2026-08-01T00:00:00Z'),
    })
    const recent = accord({
      assignedPorte: 'Z', assignedRang: 5, assignedPlace: 2,
      createdAt: new Date('2026-08-15T00:00:00Z'),
    })
    const affichage = deriverAffichagePlace(billet, [recent, ancien])
    expect(affichage).toEqual({
      deuxBlocs: true,
      billet,
      ouSAsseoir: { porte: 'Z', rang: 5, place: 2 },
    })
  })
})
