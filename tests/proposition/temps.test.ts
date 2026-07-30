import { describe, it, expect } from 'vitest'
import { formaterTempsRestant, valeurTempsRestant } from '@/app/proposition/temps'

const MAINTENANT = new Date('2026-08-10T12:00:00Z')

describe('formaterTempsRestant', () => {
  it('affiche les jours et les heures quand plus d’un jour reste', () => {
    const expiresAt = new Date('2026-08-12T15:00:00Z') // 2j 3h
    expect(formaterTempsRestant(expiresAt, MAINTENANT)).toBe(
      'Il te reste 2 jours et 3 heures pour répondre.',
    )
  })

  it('accorde « 1 jour » au singulier, sans heures si le compte tombe juste', () => {
    const expiresAt = new Date('2026-08-11T12:00:00Z') // exactement 1j
    expect(formaterTempsRestant(expiresAt, MAINTENANT)).toBe('Il te reste 1 jour pour répondre.')
  })

  it('affiche les heures et les minutes sous un jour', () => {
    const expiresAt = new Date('2026-08-10T17:45:00Z') // 5h45
    expect(formaterTempsRestant(expiresAt, MAINTENANT)).toBe(
      'Il te reste 5 heures et 45 minutes pour répondre.',
    )
  })

  it('accorde « 1 heure » au singulier, sans minutes si le compte tombe juste', () => {
    const expiresAt = new Date('2026-08-10T13:00:00Z') // exactement 1h
    expect(formaterTempsRestant(expiresAt, MAINTENANT)).toBe('Il te reste 1 heure pour répondre.')
  })

  it('affiche seulement les minutes sous une heure', () => {
    const expiresAt = new Date('2026-08-10T12:30:00Z') // 30 min
    expect(formaterTempsRestant(expiresAt, MAINTENANT)).toBe(
      'Il te reste 30 minutes pour répondre.',
    )
  })

  it('accorde « 1 minute » au singulier', () => {
    const expiresAt = new Date('2026-08-10T12:01:00Z')
    expect(formaterTempsRestant(expiresAt, MAINTENANT)).toBe('Il te reste 1 minute pour répondre.')
  })

  it('signale moins d’une minute sans jamais dire « 0 minute »', () => {
    const expiresAt = new Date('2026-08-10T12:00:30Z') // 30 secondes
    const texte = formaterTempsRestant(expiresAt, MAINTENANT)
    expect(texte).toBe("Il te reste moins d'une minute pour répondre.")
    expect(texte).not.toContain('0 minute')
  })

  it('signale un délai dépassé à l’instant exact d’expiration', () => {
    expect(formaterTempsRestant(MAINTENANT, MAINTENANT)).toBe('Le délai pour répondre est dépassé.')
  })

  it('signale un délai dépassé pour une expiration déjà passée', () => {
    const expiresAt = new Date('2026-08-09T12:00:00Z')
    expect(formaterTempsRestant(expiresAt, MAINTENANT)).toBe('Le délai pour répondre est dépassé.')
  })
})

describe('valeurTempsRestant — la valeur affichée par l’écran de l’instrument', () => {
  it('réduit un délai en jours à une valeur, pas à une phrase', () => {
    // L'afficheur d'un instrument montre « combien », jamais une phrase :
    // celle-ci vit dans la ligne de détail, sous la valeur.
    const expiresAt = new Date('2026-08-11T18:00:00Z') // 1 j 06 h
    expect(valeurTempsRestant(expiresAt, MAINTENANT)).toBe('1 j 06 h')
  })

  it('garde une largeur constante en descendant sous les 10 heures', () => {
    // Sans les deux chiffres, la valeur se décalerait à chaque bascule et
    // l'écran donnerait l'impression de vaciller.
    const neufHeuresCinq = new Date('2026-08-10T21:05:00Z')
    const neufHeuresQuarante = new Date('2026-08-10T21:40:00Z')
    expect(valeurTempsRestant(neufHeuresCinq, MAINTENANT)).toBe('9 h 05')
    expect(valeurTempsRestant(neufHeuresQuarante, MAINTENANT)).toBe('9 h 40')
    expect(valeurTempsRestant(neufHeuresCinq, MAINTENANT)).toHaveLength(
      valeurTempsRestant(neufHeuresQuarante, MAINTENANT).length,
    )
  })

  it('passe aux minutes seules sous l’heure', () => {
    expect(valeurTempsRestant(new Date('2026-08-10T12:12:00Z'), MAINTENANT)).toBe('12 min')
  })

  it('ne dit jamais « 0 min »', () => {
    const valeur = valeurTempsRestant(new Date('2026-08-10T12:00:30Z'), MAINTENANT)
    expect(valeur).toBe('moins d’1 min')
    expect(valeur).not.toContain('0 min')
  })

  it('signale un délai dépassé sans phrase', () => {
    expect(valeurTempsRestant(MAINTENANT, MAINTENANT)).toBe('Délai dépassé')
  })

  it('reste assez court pour tenir sur une ligne d’afficheur', () => {
    // Le pire cas est le délai maximal du produit : 48 h.
    const quaranteHuitHeures = new Date('2026-08-12T12:00:00Z')
    expect(valeurTempsRestant(quaranteHuitHeures, MAINTENANT).length).toBeLessThanOrEqual(14)
  })
})
