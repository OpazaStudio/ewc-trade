import { describe, it, expect } from 'vitest'
import { prochaineEtape, isoJourParis, libelleEtape } from '@/lib/rounds/calendrier'
import { ROUNDS, DATE_RECAP, DATE_EVENEMENT } from '@/lib/arena'

/**
 * Ces tests verrouillent deux choses que le tableau de bord ne peut pas se
 * permettre de rater : la bascule d'une échéance à la suivante (annoncer le
 * mauvais tour est pire que ne rien annoncer), et la résolution du jour en
 * Europe/Paris (un serveur en UTC basculerait à 2 h du matin, heure
 * française, en plein milieu d'un délai de réponse).
 *
 * Chaque attente est dérivée de `lib/arena.ts`, jamais recopiée : un
 * changement de date dans la configuration doit faire échouer ici plutôt que
 * de laisser l'interface annoncer une date que le moteur ne respecte plus.
 */

/** Instant à midi, heure de Paris, pour un jour ISO donné. */
function midiParis(iso: string): Date {
  return new Date(`${iso}T12:00:00+02:00`)
}

/** Veille et lendemain d'un jour ISO, sans arithmétique de fuseau. */
function decalerJours(iso: string, jours: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + jours)
  return d.toISOString().slice(0, 10)
}

describe('isoJourParis', () => {
  it('résout le jour dans le fuseau de Paris, pas en UTC', () => {
    // 00 h 30 le 23 août à Paris = 22 h 30 le 22 août en UTC.
    // Un serveur qui lirait l'UTC annoncerait la veille.
    const justeApresMinuitAParis = new Date('2026-08-22T22:30:00Z')
    expect(isoJourParis(justeApresMinuitAParis)).toBe('2026-08-23')
  })

  it('ne bascule pas avant minuit heure de Paris', () => {
    // 23 h 30 le 22 août à Paris = 21 h 30 le 22 août en UTC.
    const justeAvantMinuitAParis = new Date('2026-08-22T21:30:00Z')
    expect(isoJourParis(justeAvantMinuitAParis)).toBe('2026-08-22')
  })
})

describe('prochaineEtape', () => {
  it('annonce le premier tour bien avant qu’il arrive', () => {
    const etape = prochaineEtape(midiParis(decalerJours(ROUNDS[0].date, -30)))
    expect(etape).toEqual({
      type: 'tour',
      label: ROUNDS[0].label,
      date: ROUNDS[0].date,
      delaiHeures: ROUNDS[0].delaiHeures,
    })
  })

  it('annonce encore le tour du jour pendant toute sa journée', () => {
    // Le calcul tourne ce jour-là : annoncer déjà le tour suivant ferait
    // croire que celui du jour est passé sans rien produire.
    const etape = prochaineEtape(midiParis(ROUNDS[0].date))
    expect(etape).toMatchObject({ type: 'tour', label: ROUNDS[0].label })
  })

  it('passe au tour suivant le lendemain', () => {
    const etape = prochaineEtape(midiParis(decalerJours(ROUNDS[0].date, 1)))
    expect(etape).toMatchObject({ type: 'tour', label: ROUNDS[1].label })
  })

  it('passe au dernier tour après l’avant-dernier', () => {
    const etape = prochaineEtape(midiParis(decalerJours(ROUNDS[1].date, 1)))
    expect(etape).toMatchObject({ type: 'tour', label: ROUNDS[2].label })
  })

  it('bascule sur le récapitulatif une fois tous les tours passés', () => {
    const etape = prochaineEtape(midiParis(decalerJours(ROUNDS[2].date, 1)))
    expect(etape).toEqual({ type: 'recap', date: DATE_RECAP })
  })

  it('annonce encore le récapitulatif le jour même', () => {
    expect(prochaineEtape(midiParis(DATE_RECAP))).toEqual({ type: 'recap', date: DATE_RECAP })
  })

  it('bascule sur l’événement au lendemain du récapitulatif', () => {
    const etape = prochaineEtape(midiParis(decalerJours(DATE_RECAP, 1)))
    expect(etape).toEqual({ type: 'evenement', date: DATE_EVENEMENT })
  })

  it('annonce encore l’événement le jour même', () => {
    expect(prochaineEtape(midiParis(DATE_EVENEMENT))).toEqual({
      type: 'evenement',
      date: DATE_EVENEMENT,
    })
  })

  it('se déclare terminé au lendemain de l’événement', () => {
    const etape = prochaineEtape(midiParis(decalerJours(DATE_EVENEMENT, 1)))
    expect(etape).toEqual({ type: 'termine' })
  })
})

describe('libelleEtape', () => {
  it('reprend le délai de réponse réel du tour, jamais une valeur en dur', () => {
    // Le dernier tour n'a que 24 h, contre 48 h pour les deux premiers :
    // annoncer 48 h partout serait faux exactement là où c'est le plus serré.
    const dernier = ROUNDS[2]
    const libelle = libelleEtape({
      type: 'tour',
      label: dernier.label,
      date: dernier.date,
      delaiHeures: dernier.delaiHeures,
    })
    expect(libelle.detail).toContain(`${dernier.delaiHeures} h`)
    expect(dernier.delaiHeures).toBe(24)
  })

  it('formate la date en français long', () => {
    const libelle = libelleEtape({
      type: 'tour',
      label: ROUNDS[0].label,
      date: ROUNDS[0].date,
      delaiHeures: ROUNDS[0].delaiHeures,
    })
    // 2026-08-09 est un dimanche.
    expect(libelle.titre).toBe('Prochain calcul : dimanche 9 août')
  })

  it('dit explicitement qu’il n’y a rien à faire entre deux tours', () => {
    const libelle = libelleEtape({
      type: 'tour',
      label: ROUNDS[0].label,
      date: ROUNDS[0].date,
      delaiHeures: ROUNDS[0].delaiHeures,
    })
    expect(libelle.detail).toContain('Rien à faire')
  })

  it('couvre les quatre états sans en laisser un sans libellé', () => {
    const etapes = [
      { type: 'tour', label: ROUNDS[0].label, date: ROUNDS[0].date, delaiHeures: 48 },
      { type: 'recap', date: DATE_RECAP },
      { type: 'evenement', date: DATE_EVENEMENT },
      { type: 'termine' },
    ] as const

    for (const etape of etapes) {
      const libelle = libelleEtape(etape)
      expect(libelle.titre.length).toBeGreaterThan(0)
      expect(libelle.detail.length).toBeGreaterThan(0)
    }
  })
})
