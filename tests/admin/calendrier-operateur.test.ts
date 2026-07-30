import { describe, it, expect } from 'vitest'
import { calendrierOperateur } from '@/lib/admin/calendrier-operateur'
import { ROUNDS, DATE_RECAP, DATE_PURGE } from '@/lib/arena'

/**
 * Les trois tours se lancent à la main, aucune tâche planifiée ne les
 * déclenche, et rien nulle part ne le rappelle : ce panneau EST le rappel.
 * S'il annonce « à venir » le 16 août au soir, il n'a servi à rien.
 *
 * Les dates sont prises à midi UTC : à minuit, un décalage de fuseau ferait
 * basculer d'un jour et rendrait le test intermittent selon l'heure à
 * laquelle on le lance.
 */
const midi = (iso: string) => new Date(`${iso}T12:00:00Z`)

const AUCUN: { label: string; status: string }[] = []
const etape = (etapes: ReturnType<typeof calendrierOperateur>, cle: string) =>
  etapes.find((e) => e.cle === cle)!

describe('calendrier de l’opérateur', () => {
  it('liste les trois tours puis les deux tâches planifiées, dans l’ordre', () => {
    const etapes = calendrierOperateur(AUCUN, midi('2026-08-01'))
    expect(etapes.map((e) => e.cle)).toEqual([...ROUNDS.map((r) => r.label), 'recap', 'purge'])
    expect(etape(etapes, 'recap').date).toBe(DATE_RECAP)
    expect(etape(etapes, 'purge').date).toBe(DATE_PURGE)
  })

  it('annonce un tour à venir tant que sa date n’est pas là', () => {
    const etapes = calendrierOperateur(AUCUN, midi('2026-08-01'))
    expect(etape(etapes, 'J-14')).toMatchObject({ voyant: 'attente', libelle: 'À venir' })
  })

  it('réclame le tour le jour même — c’est tout l’intérêt du panneau', () => {
    const etapes = calendrierOperateur(AUCUN, midi('2026-08-09'))
    expect(etape(etapes, 'J-14')).toMatchObject({ voyant: 'action', libelle: 'À lancer' })
    // Les suivants ne réclament rien : un seul appel à l'action à la fois.
    expect(etape(etapes, 'J-7').voyant).toBe('attente')
    expect(etape(etapes, 'J-3').voyant).toBe('attente')
  })

  it('continue de réclamer un tour dont la date est passée', () => {
    // Le cas qui coûte cher : la date est passée, personne n'a cliqué, et
    // rien n'insiste.
    const etapes = calendrierOperateur(AUCUN, midi('2026-08-12'))
    expect(etape(etapes, 'J-14').libelle).toBe('À lancer')
  })

  it('cesse de réclamer un tour une fois lancé', () => {
    const etapes = calendrierOperateur(
      [{ label: 'J-14', status: 'done' }],
      midi('2026-08-12'),
    )
    expect(etape(etapes, 'J-14')).toMatchObject({ voyant: 'fait', libelle: 'Lancé' })
  })

  it('réclame encore un tour réservé puis libéré après un échec', () => {
    // `ecrireOuLibererLeTour` remet un tour en échec à `pending`. Le traiter
    // comme lancé le ferait disparaître du rappel alors qu'il n'est jamais
    // parti — exactement le silence que ce panneau existe pour rompre.
    const etapes = calendrierOperateur(
      [{ label: 'J-14', status: 'pending' }],
      midi('2026-08-12'),
    )
    expect(etape(etapes, 'J-14')).toMatchObject({ voyant: 'action', libelle: 'À lancer' })
  })

  it('ne réclame jamais le récap ni la purge : ce sont des tâches planifiées', () => {
    const apres = calendrierOperateur(AUCUN, midi('2026-08-25'))
    expect(etape(apres, 'recap').voyant).not.toBe('action')
    expect(etape(apres, 'purge').voyant).not.toBe('action')
    expect(etape(apres, 'recap').libelle).toBe('Planifié')
  })

  it('n’oublie aucun tour quand tous sont passés', () => {
    const etapes = calendrierOperateur(AUCUN, midi('2026-08-21'))
    const aLancer = etapes.filter((e) => e.libelle === 'À lancer').map((e) => e.cle)
    expect(aLancer).toEqual(['J-14', 'J-7', 'J-3'])
  })
})
