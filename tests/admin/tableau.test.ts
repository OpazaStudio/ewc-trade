import { describe, it, expect } from 'vitest'
import {
  resumerEtat,
  referenceAnonyme,
  estEligible,
  SITUATIONS,
  type ParticipantAdmin,
  type GroupeAdmin,
} from '@/lib/admin/tableau'

/**
 * Un participant vérifié, non réglé, non flexible, par défaut sans groupe et
 * assis à la porte qu'il a déclarée. Chaque test ne surcharge que ce qu'il
 * met à l'épreuve — sans quoi la donnée qui compte se perd au milieu de sept
 * champs identiques.
 */
function p(id: string, sur: Partial<ParticipantAdmin> = {}): ParticipantAdmin {
  const porte = sur.porteDeclaree ?? 'K'
  return {
    id,
    categorie: 'GOLD',
    porteDeclaree: porte,
    porteEffective: porte,
    groupId: null,
    verifie: true,
    regle: false,
    flexible: false,
    ...sur,
  }
}

const g = (id: string, verrouille = false): GroupeAdmin => ({ id, verrouille })

describe('situations : la partition des participants', () => {
  it('couvre tout le monde exactement une fois', () => {
    const participants = [
      p('a', { groupId: 'g1' }),
      p('b', { groupId: 'g2' }),
      p('c', { flexible: true }),
      p('d'),
      p('e', { verifie: false }),
      p('f', { regle: true }),
    ]
    const tableau = resumerEtat(participants, [g('g1', true), g('g2')])

    const somme = tableau.situations.reduce((total, s) => total + s.total, 0)
    expect(somme).toBe(participants.length)
    expect(tableau.total).toBe(participants.length)
    expect(tableau.situations.map((s) => s.situation)).toEqual([...SITUATIONS])
  })

  it('reproduit la clause d’éligibilité du lancement de tour', () => {
    // Les deux seules manières d'entrer dans un tour, telles que
    // `chargerParticipantsEligibles` les écrit : groupe verrouillé, ou seul
    // et flexible.
    const tableau = resumerEtat(
      [
        p('membre-verrouille', { groupId: 'g1' }),
        p('solo-flexible', { flexible: true }),
        p('membre-non-verrouille', { groupId: 'g2' }),
        p('solo-rigide'),
      ],
      [g('g1', true), g('g2')],
    )

    const compte = new Map(tableau.situations.map((s) => [s.situation, s.total]))
    expect(compte.get('eligible-groupe')).toBe(1)
    expect(compte.get('eligible-flexible')).toBe(1)
    expect(compte.get('groupe-non-verrouille')).toBe(1)
    expect(compte.get('seul-non-flexible')).toBe(1)
    expect(tableau.eligibles).toBe(2)
  })

  it('sort du matching une place réglée, même dans un groupe verrouillé', () => {
    // `groups.lockedAt` fait entrer, `participants.settledAt` fait sortir :
    // les deux vont dans des sens opposés, et le second gagne.
    const tableau = resumerEtat([p('a', { groupId: 'g1', regle: true })], [g('g1', true)])
    const compte = new Map(tableau.situations.map((s) => [s.situation, s.total]))
    expect(compte.get('regle')).toBe(1)
    expect(compte.get('eligible-groupe')).toBe(0)
    expect(tableau.eligibles).toBe(0)
  })

  it('écarte un participant non vérifié avant toute autre considération', () => {
    const tableau = resumerEtat(
      [p('a', { groupId: 'g1', verifie: false, flexible: true })],
      [g('g1', true)],
    )
    const compte = new Map(tableau.situations.map((s) => [s.situation, s.total]))
    expect(compte.get('non-verifie')).toBe(1)
    expect(tableau.eligibles).toBe(0)
  })

  it('ne compte comme éligibles que les deux situations qui le sont', () => {
    expect(SITUATIONS.filter(estEligible)).toEqual(['eligible-groupe', 'eligible-flexible'])
  })
})

describe('dispersion par porte', () => {
  it('compte la place réellement occupée, jamais celle du billet', () => {
    // Le piège central : un accord n'écrit jamais sur `participants.porte`.
    // Compter la porte déclarée afficherait « rien n'a bougé » sur la page
    // même qui existe pour montrer que quelque chose bouge.
    const tableau = resumerEtat(
      [p('a', { porteDeclaree: 'K', porteEffective: 'O', regle: true })],
      [],
    )
    expect(tableau.portes).toEqual([
      { porte: 'O', parCategorie: { GOLD: 1, SILVER: 0, BRONZE: 0 }, total: 1 },
    ])
  })

  it('sépare les catégories sur une même porte', () => {
    const tableau = resumerEtat(
      [
        p('a', { porteDeclaree: 'K' }),
        p('b', { porteDeclaree: 'K', categorie: 'SILVER' }),
        p('c', { porteDeclaree: 'K', categorie: 'SILVER' }),
      ],
      [],
    )
    expect(tableau.portes).toEqual([
      { porte: 'K', parCategorie: { GOLD: 1, SILVER: 2, BRONZE: 0 }, total: 3 },
    ])
  })

  it('n’invente pas de ligne pour une porte vide', () => {
    const tableau = resumerEtat([p('a', { porteDeclaree: 'K' })], [])
    expect(tableau.portes).toHaveLength(1)
  })

  it('reste invariant sous un échange : un cycle permute, il ne crée rien', () => {
    // Deux places qui s'échangent entre K et O laissent K et O avec
    // exactement le même total. Ce n'est pas un défaut d'affichage, c'est la
    // propriété du mécanisme — et la raison pour laquelle la preuve que ça
    // marche se lit sur les groupes, pas sur cette table.
    const avant = resumerEtat(
      [p('a', { porteDeclaree: 'K' }), p('b', { porteDeclaree: 'O' })],
      [],
    )
    const apres = resumerEtat(
      [
        p('a', { porteDeclaree: 'K', porteEffective: 'O', regle: true }),
        p('b', { porteDeclaree: 'O', porteEffective: 'K', regle: true }),
      ],
      [],
    )
    expect(apres.portes).toEqual(avant.portes)
  })
})

describe('groupes : un lot par couple groupe × catégorie', () => {
  it('sépare les catégories d’un même groupe', () => {
    // Un échange ne franchit jamais une catégorie : compter ensemble l'Or et
    // l'Argent d'un même groupe ferait passer pour un échec une règle du jeu.
    const tableau = resumerEtat(
      [
        p('a', { groupId: 'g1', porteDeclaree: 'K' }),
        p('b', { groupId: 'g1', porteDeclaree: 'K', categorie: 'SILVER' }),
      ],
      [g('g1')],
    )
    expect(tableau.groupes).toHaveLength(2)
    // Deux lots d'un seul membre : listés, mais hors du compte de réussite.
    expect(tableau.groupes.every((l) => l.etat === 'seul')).toBe(true)
    expect(tableau.regroupement).toMatchObject({ lots: 0, reunis: 0, seuls: 2 })
  })

  it('ne compte pas comme réussite un groupe que personne n’a encore rejoint', () => {
    // Le cas qui gonflerait le taux exactement quand il ne se passe rien :
    // quelqu'un crée un groupe, poste le code sur Discord, personne n'a
    // rejoint. Un lot d'un membre est toujours derrière une seule porte.
    const tableau = resumerEtat(
      [
        p('seul', { groupId: 'g1', porteDeclaree: 'K' }),
        p('a', { groupId: 'g2', porteDeclaree: 'K' }),
        p('b', { groupId: 'g2', porteDeclaree: 'M' }),
        p('c', { groupId: 'g2', porteDeclaree: 'O' }),
      ],
      [g('g1'), g('g2')],
    )
    expect(tableau.regroupement).toMatchObject({ lots: 1, reunis: 0, seuls: 1 })
    expect(tableau.groupes.find((l) => l.membres === 1)!.etat).toBe('seul')
  })

  it('ignore les participants sans groupe', () => {
    const tableau = resumerEtat([p('a'), p('b', { groupId: 'g1' })], [g('g1')])
    expect(tableau.groupes).toHaveLength(1)
    expect(tableau.groupes[0].membres).toBe(1)
  })

  it('déclare réuni un lot derrière une seule porte effective', () => {
    const tableau = resumerEtat(
      [
        p('a', { groupId: 'g1', porteDeclaree: 'K' }),
        p('b', { groupId: 'g1', porteDeclaree: 'O' }),
      ],
      [g('g1')],
    )
    expect(tableau.groupes[0].etat).toBe('disperse')
    expect(tableau.groupes[0].portesEffectives).toEqual(['K', 'O'])
    expect(tableau.regroupement.reunis).toBe(0)
  })

  it('voit un lot qui s’est rapproché sans être encore réuni', () => {
    // Le résultat normal d'un tour intermédiaire : de trois portes à deux.
    // L'afficher comme un statu quo montrerait le site inerte au milieu de
    // la campagne, sur son travail le plus visible.
    const tableau = resumerEtat(
      [
        p('a', { groupId: 'g1', porteDeclaree: 'K' }),
        p('b', { groupId: 'g1', porteDeclaree: 'M', porteEffective: 'K', regle: true }),
        p('c', { groupId: 'g1', porteDeclaree: 'O' }),
      ],
      [g('g1')],
    )
    const lot = tableau.groupes[0]
    expect(lot.portesDeclarees).toEqual(['K', 'M', 'O'])
    expect(lot.portesEffectives).toEqual(['K', 'O'])
    expect(lot.etat).toBe('disperse')
    expect(lot.portesChangees).toBe(true)
    expect(tableau.regroupement).toMatchObject({ reunis: 0, parEchange: 0, enProgres: 1 })
  })

  it('ne signale aucun mouvement quand deux membres du lot ont juste permuté', () => {
    // Les deux ont changé de siège, mais le groupe est exactement là où il
    // était : afficher « K · O → K · O » serait une flèche qui ne dit rien,
    // et compter ça comme un progrès promettrait une convergence absente.
    const tableau = resumerEtat(
      [
        p('a', { groupId: 'g1', porteDeclaree: 'K', porteEffective: 'O', regle: true }),
        p('b', { groupId: 'g1', porteDeclaree: 'O', porteEffective: 'K', regle: true }),
      ],
      [g('g1')],
    )
    const lot = tableau.groupes[0]
    expect(lot.portesDeclarees).toEqual(lot.portesEffectives)
    expect(lot.portesChangees).toBe(false)
    expect(tableau.regroupement.enProgres).toBe(0)
  })

  it('ne déclare pas en mouvement un lot que rien n’a déplacé', () => {
    const tableau = resumerEtat(
      [
        p('a', { groupId: 'g1', porteDeclaree: 'K' }),
        p('b', { groupId: 'g1', porteDeclaree: 'O' }),
      ],
      [g('g1')],
    )
    expect(tableau.groupes[0].portesChangees).toBe(false)
    expect(tableau.regroupement.enProgres).toBe(0)
  })

  it('attribue à l’échange un lot réuni qui était dispersé sur le billet', () => {
    // C'est LE chiffre qui répond à « est-ce que ça marche ».
    const tableau = resumerEtat(
      [
        p('a', { groupId: 'g1', porteDeclaree: 'K' }),
        p('b', { groupId: 'g1', porteDeclaree: 'O', porteEffective: 'K', regle: true }),
      ],
      [g('g1')],
    )
    const lot = tableau.groupes[0]
    expect(lot.portesDeclarees).toEqual(['K', 'O'])
    expect(lot.portesEffectives).toEqual(['K'])
    expect(lot.etat).toBe('reuni')
    expect(lot.reuniParEchange).toBe(true)
    expect(tableau.regroupement).toMatchObject({ lots: 1, reunis: 1, parEchange: 1 })
  })

  it('ne crédite pas l’échange d’un lot déjà réuni au départ', () => {
    const tableau = resumerEtat(
      [
        p('a', { groupId: 'g1', porteDeclaree: 'K' }),
        p('b', { groupId: 'g1', porteDeclaree: 'K' }),
      ],
      [g('g1')],
    )
    expect(tableau.groupes[0].reuniParEchange).toBe(false)
    expect(tableau.regroupement.parEchange).toBe(0)
  })

  it('remonte les lots les plus dispersés en tête', () => {
    const tableau = resumerEtat(
      [
        p('reuni', { groupId: 'g1', porteDeclaree: 'K' }),
        p('deux-a', { groupId: 'g2', porteDeclaree: 'K' }),
        p('deux-b', { groupId: 'g2', porteDeclaree: 'O' }),
        p('trois-a', { groupId: 'g3', porteDeclaree: 'K' }),
        p('trois-b', { groupId: 'g3', porteDeclaree: 'O' }),
        p('trois-c', { groupId: 'g3', porteDeclaree: 'T' }),
      ],
      [g('g1'), g('g2'), g('g3')],
    )
    expect(tableau.groupes.map((l) => l.portesEffectives.length)).toEqual([3, 2, 1])
  })

  it('compte les membres déjà réglés du lot', () => {
    const tableau = resumerEtat(
      [
        p('a', { groupId: 'g1', regle: true }),
        p('b', { groupId: 'g1' }),
      ],
      [g('g1')],
    )
    expect(tableau.groupes[0]).toMatchObject({ membres: 2, regles: 1 })
  })

  it('reporte le verrouillage du groupe', () => {
    const tableau = resumerEtat([p('a', { groupId: 'g1' })], [g('g1', true)])
    expect(tableau.groupes[0].verrouille).toBe(true)
  })
})

describe('référence anonyme', () => {
  const UUID = '9f2b1c44-0d3e-4a71-8b6c-2e5f1a7d90c3'

  it('est stable d’un appel à l’autre', () => {
    expect(referenceAnonyme(UUID)).toBe(referenceAnonyme(UUID))
  })

  it('distingue deux groupes', () => {
    expect(referenceAnonyme(UUID)).not.toBe(
      referenceAnonyme('11111111-2222-3333-4444-555555555555'),
    )
  })

  it('ne laisse pas transparaître l’identifiant', () => {
    const reference = referenceAnonyme(UUID)
    expect(reference).toHaveLength(6)
    expect(reference).toMatch(/^[0-9a-f]{6}$/)
    expect(UUID).not.toContain(reference)
  })

  it('n’apparaît jamais avec le code du groupe : la fonction ne le connaît pas', () => {
    // Le code à quatre lettres est un droit d'entrée, pas une étiquette :
    // `resumerEtat` ne le reçoit même pas en argument. Ce test échouera le
    // jour où quelqu'un l'ajoutera à `GroupeAdmin`.
    const tableau = resumerEtat([p('a', { groupId: UUID })], [{ id: UUID, verrouille: false }])
    expect(Object.keys(tableau.groupes[0])).not.toContain('code')
    expect(JSON.stringify(tableau)).not.toContain('TRVK')
  })
})
