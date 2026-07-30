import { describe, it, expect } from 'vitest'
import { deriverEtatProposition } from '@/app/proposition/[id]/etat'

describe('deriverEtatProposition', () => {
  it('propose encore une réponse tant que la proposition est en attente', () => {
    const etat = deriverEtatProposition({
      statutProposition: 'pending',
      statutCycle: 'pending',
      accordId: null,
    })
    expect(etat).toEqual({ type: 'en_attente' })
  })

  it('signale l’attente des autres si j’ai accepté et que le cycle est encore en attente', () => {
    const etat = deriverEtatProposition({
      statutProposition: 'accepted',
      statutCycle: 'pending',
      accordId: null,
    })
    expect(etat).toEqual({ type: 'accepte_en_attente' })
  })

  it('confirme l’échange si un accord existe pour moi dans ce cycle', () => {
    const etat = deriverEtatProposition({
      statutProposition: 'accepted',
      statutCycle: 'executed',
      accordId: 'accord-1',
    })
    expect(etat).toEqual({ type: 'accepte_confirme', accordId: 'accord-1' })
  })

  it('priorise l’accord sur le statut du cycle quand les deux sont présents', () => {
    // Ne devrait pas arriver en pratique (un accord implique un cycle
    // exécuté), mais l'existence d'un accord est le signal le plus direct :
    // il ne doit jamais être court-circuité par une lecture du statut du cycle.
    const etat = deriverEtatProposition({
      statutProposition: 'accepted',
      statutCycle: 'cancelled',
      accordId: 'accord-1',
    })
    expect(etat).toEqual({ type: 'accepte_confirme', accordId: 'accord-1' })
  })

  it('signale une acceptation caduque si le cycle a été annulé sans accord', () => {
    // L'asymétrie documentée dans task-13-report.md : une jambe `accepted`
    // peut appartenir à un cycle `cancelled` (refus ou expiration d'une
    // jambe sœur, ou incohérence de catégorie détectée à l'exécution).
    const etat = deriverEtatProposition({
      statutProposition: 'accepted',
      statutCycle: 'cancelled',
      accordId: null,
    })
    expect(etat).toEqual({ type: 'accepte_annule' })
  })

  it('signale un refus sans jamais dire qui a refusé', () => {
    const etat = deriverEtatProposition({
      statutProposition: 'refused',
      statutCycle: 'cancelled',
      accordId: null,
    })
    expect(etat).toEqual({ type: 'refusee' })
  })

  it('signale un refus même avec un respondedAt hérité d’une acceptation antérieure', () => {
    // Cas réel : refuser() cascade `status: 'refused'` vers les jambes sœurs
    // SANS toucher leur `respondedAt` — un participant qui avait accepté
    // peut donc porter un `respondedAt` non nul tout en étant `refused`.
    // La fonction ne reçoit même pas `respondedAt` : elle ne peut pas, et ne
    // doit pas, tenter d'attribuer le refus à qui que ce soit.
    const etat = deriverEtatProposition({
      statutProposition: 'refused',
      statutCycle: 'cancelled',
      accordId: null,
    })
    expect(etat).toEqual({ type: 'refusee' })
  })

  it('signale une expiration', () => {
    const etat = deriverEtatProposition({
      statutProposition: 'expired',
      statutCycle: 'cancelled',
      accordId: null,
    })
    expect(etat).toEqual({ type: 'expiree' })
  })

  it('lève sur un statut de proposition inconnu plutôt que de deviner', () => {
    expect(() =>
      deriverEtatProposition({
        statutProposition: 'n-importe-quoi',
        statutCycle: 'pending',
        accordId: null,
      }),
    ).toThrow('Statut de proposition inattendu : "n-importe-quoi".')
  })
})
