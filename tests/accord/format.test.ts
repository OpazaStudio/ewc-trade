import { describe, it, expect } from 'vitest'
import { formaterPlace, libelleParticipant, formaterDateAccord } from '@/app/accord/format'

describe('formaterPlace', () => {
  it('formate porte, rang et place en minuscules pour s’insérer dans une phrase', () => {
    expect(formaterPlace('K', 4, 12)).toBe('porte K, rang 4, place 12')
  })
})

describe('libelleParticipant', () => {
  it('retourne le pseudo quand il existe', () => {
    expect(libelleParticipant('Marine', 2)).toBe('Marine')
  })

  it('replie sur « Participant N » (base 1) quand il n’y a pas de pseudo', () => {
    expect(libelleParticipant(null, 3)).toBe('Participant 3')
  })

  it('ne retombe jamais sur l’email ou un autre identifiant personnel', () => {
    const libelle = libelleParticipant(null, 1)
    expect(libelle).not.toContain('@')
  })
})

describe('formaterDateAccord', () => {
  it('formate en français complet, heure de Paris, sur l’exemple vérifié dans cet environnement', () => {
    // Vérifié directement dans cet environnement Node (ICU complet) :
    // Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeStyle: 'short',
    // timeZone: 'Europe/Paris' }).format(new Date('2026-08-10T16:30:00Z'))
    // → "lundi 10 août 2026 à 18:30" (CEST, UTC+2).
    expect(formaterDateAccord(new Date('2026-08-10T16:30:00Z'))).toBe(
      'lundi 10 août 2026 à 18:30',
    )
  })

  it('n’ajoute pas d’ordinal pour le premier jour du mois', () => {
    expect(formaterDateAccord(new Date('2026-08-01T07:05:00Z'))).toBe('samedi 1 août 2026 à 09:05')
  })

  it('complète les heures et minutes à un chiffre par un zéro', () => {
    expect(formaterDateAccord(new Date('2026-08-23T22:00:00Z'))).toBe(
      'lundi 24 août 2026 à 00:00',
    )
  })
})
