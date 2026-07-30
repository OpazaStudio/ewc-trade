import { describe, it, expect } from 'vitest'
import { computeMatching } from '@/lib/matching/engine'
import { PORTES } from '@/lib/arena'
import type { MatchInput } from '@/lib/matching/types'
// Ajout (revue coordinateur) : types nécessaires aux cas ci-dessous, en plus
// de `MatchInput` déjà importé verbatim depuis le brief — ligne séparée pour
// ne pas toucher à l'import d'origine.
import type { MatchParticipant, MatchGroup } from '@/lib/matching/types'

function grandJeu(): MatchInput {
  const participants = []
  const groups = []
  for (let g = 0; g < 200; g++) {
    groups.push({ id: `g${g}`, preferredPorte: null })
    for (let m = 0; m < 4; m++) {
      participants.push({
        id: `p${g}-${m}`,
        categorie: (['GOLD', 'SILVER', 'BRONZE'] as const)[g % 3],
        porte: PORTES[(g * 7 + m * 3) % PORTES.length],
        groupId: `g${g}`,
        isFlexible: false,
      })
    }
  }
  for (let j = 0; j < 300; j++) {
    participants.push({
      id: `j${j}`,
      categorie: (['GOLD', 'SILVER', 'BRONZE'] as const)[j % 3],
      porte: PORTES[j % PORTES.length],
      groupId: null,
      isFlexible: true,
    })
  }
  return { participants, groups }
}

describe('moteur, à l’échelle', () => {
  it('traite 1100 participants en moins de deux secondes', () => {
    const debut = performance.now()
    const cycles = computeMatching(grandJeu())
    expect(performance.now() - debut).toBeLessThan(2000)
    expect(cycles.length).toBeGreaterThan(0)
  })

  it('respecte la partition à l’échelle', () => {
    const ids = computeMatching(grandJeu()).flatMap((c) => c.moves.map((m) => m.participantId))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('reste déterministe à l’échelle', () => {
    expect(computeMatching(grandJeu())).toEqual(computeMatching(grandJeu()))
  })

  it('gère une entrée vide', () => {
    expect(computeMatching({ participants: [], groups: [] })).toEqual([])
  })
})

// Ajouté suite à la revue du coordinateur : les fixtures 2, 7, 9, 11, 12 ont
// un `attendu` vide ou quasi vide, donc elles ne déclenchent que les cinq
// tests structurels génériques de fixtures.test.ts — qui sont tous satisfaits
// à vide par un moteur qui ne renverrait jamais rien. Rien ne prouvait donc
// que l'étape 4 (cycles à trois) fonctionne réellement. Les cas ci-dessous
// comblent ce trou, sans toucher à fixtures.ts ni à fixtures.test.ts.
describe('moteur, cycles à trois et gardes-fous', () => {
  it('résout un cycle à trois pur, sans aucune paire miroir possible', () => {
    // Trois groupes, trois portes K, M, P. Chaque groupe a une majorité nette
    // (2 contre 1) à sa cible, donc pas d'ambiguïté sur choisirCible. La seule
    // demande de chaque groupe boucle sur la suivante : K→M, M→P, P→K — un
    // triangle qu'aucune paire directe ne peut résoudre (b.to === a.from ne
    // tient jamais pour ces trois demandes prises deux à deux).
    const participants: MatchParticipant[] = [
      { id: 's1a', categorie: 'GOLD', porte: 'M', groupId: 'g1', isFlexible: false },
      { id: 's1b', categorie: 'GOLD', porte: 'M', groupId: 'g1', isFlexible: false },
      { id: 'k1', categorie: 'GOLD', porte: 'K', groupId: 'g1', isFlexible: false },
      { id: 's2a', categorie: 'GOLD', porte: 'P', groupId: 'g2', isFlexible: false },
      { id: 's2b', categorie: 'GOLD', porte: 'P', groupId: 'g2', isFlexible: false },
      { id: 'm1', categorie: 'GOLD', porte: 'M', groupId: 'g2', isFlexible: false },
      { id: 's3a', categorie: 'GOLD', porte: 'K', groupId: 'g3', isFlexible: false },
      { id: 's3b', categorie: 'GOLD', porte: 'K', groupId: 'g3', isFlexible: false },
      { id: 'p1', categorie: 'GOLD', porte: 'P', groupId: 'g3', isFlexible: false },
    ]
    const groups: MatchGroup[] = [
      { id: 'g1', preferredPorte: null },
      { id: 'g2', preferredPorte: null },
      { id: 'g3', preferredPorte: null },
    ]

    const cycles = computeMatching({ participants, groups })

    expect(cycles).toHaveLength(1)
    expect(cycles[0].length).toBe(3)
    expect(cycles[0].categorie).toBe('GOLD')

    const arrivees = new Map(cycles[0].moves.map((m) => [m.participantId, m.toPorte]))
    expect(arrivees.get('k1')).toBe('M')
    expect(arrivees.get('m1')).toBe('P')
    expect(arrivees.get('p1')).toBe('K')

    const bouges = new Set(cycles[0].moves.map((m) => m.participantId))
    expect(bouges.size).toBe(3)
    for (const id of ['s1a', 's1b', 's2a', 's2b', 's3a', 's3b']) {
      expect(bouges.has(id)).toBe(false)
    }
  })

  it('ne forme jamais de cycle à quatre : un anneau sur quatre portes reste bloqué', () => {
    // Anneau A→B→C→D→A, chaque groupe majoritaire (2 contre 1) à sa cible.
    // Aucune paire directe (aucun retour immédiat) et aucun triplet ne ferme
    // ce graphe : les quatre triangles possibles parmi {A,B,C,D} manquent
    // chacun une arête. Le moteur ne sait produire que des cycles de 2 ou 3 ;
    // ici aucun des deux n'existe, donc rien ne doit bouger.
    const participants: MatchParticipant[] = [
      { id: 'w1s1', categorie: 'GOLD', porte: 'B', groupId: 'g1', isFlexible: false },
      { id: 'w1s2', categorie: 'GOLD', porte: 'B', groupId: 'g1', isFlexible: false },
      { id: 'w1m', categorie: 'GOLD', porte: 'A', groupId: 'g1', isFlexible: false },
      { id: 'w2s1', categorie: 'GOLD', porte: 'C', groupId: 'g2', isFlexible: false },
      { id: 'w2s2', categorie: 'GOLD', porte: 'C', groupId: 'g2', isFlexible: false },
      { id: 'w2m', categorie: 'GOLD', porte: 'B', groupId: 'g2', isFlexible: false },
      { id: 'w3s1', categorie: 'GOLD', porte: 'D', groupId: 'g3', isFlexible: false },
      { id: 'w3s2', categorie: 'GOLD', porte: 'D', groupId: 'g3', isFlexible: false },
      { id: 'w3m', categorie: 'GOLD', porte: 'C', groupId: 'g3', isFlexible: false },
      { id: 'w4s1', categorie: 'GOLD', porte: 'A', groupId: 'g4', isFlexible: false },
      { id: 'w4s2', categorie: 'GOLD', porte: 'A', groupId: 'g4', isFlexible: false },
      { id: 'w4m', categorie: 'GOLD', porte: 'D', groupId: 'g4', isFlexible: false },
    ]
    const groups: MatchGroup[] = [
      { id: 'g1', preferredPorte: null },
      { id: 'g2', preferredPorte: null },
      { id: 'g3', preferredPorte: null },
      { id: 'g4', preferredPorte: null },
    ]

    const cycles = computeMatching({ participants, groups })

    expect(cycles).toHaveLength(0)
    for (const c of cycles) expect(c.length).toBeLessThanOrEqual(3)
  })

  it('ne gaspille pas un joker quand une demande réelle peut faire l’échange', () => {
    // kk et mm forment un échange direct classique (étape 3a). Un joker posé
    // sur M pourrait tout aussi bien servir la demande K→M (étape 3b) — mais
    // 3a s'exécute intégralement avant 3b : la demande réelle doit l'emporter,
    // et le joker doit rester intact, disponible pour un autre cycle.
    const participants: MatchParticipant[] = [
      { id: 'g1a', categorie: 'GOLD', porte: 'M', groupId: 'g1', isFlexible: false },
      { id: 'g1b', categorie: 'GOLD', porte: 'M', groupId: 'g1', isFlexible: false },
      { id: 'kk', categorie: 'GOLD', porte: 'K', groupId: 'g1', isFlexible: false },
      { id: 'g2a', categorie: 'GOLD', porte: 'K', groupId: 'g2', isFlexible: false },
      { id: 'g2b', categorie: 'GOLD', porte: 'K', groupId: 'g2', isFlexible: false },
      { id: 'mm', categorie: 'GOLD', porte: 'M', groupId: 'g2', isFlexible: false },
      { id: 'jkr', categorie: 'GOLD', porte: 'M', groupId: null, isFlexible: true },
    ]
    const groups: MatchGroup[] = [
      { id: 'g1', preferredPorte: null },
      { id: 'g2', preferredPorte: null },
    ]

    const cycles = computeMatching({ participants, groups })
    const bouges = new Set(cycles.flatMap((c) => c.moves.map((m) => m.participantId)))

    expect(cycles).toHaveLength(1)
    expect(cycles[0].length).toBe(2)
    expect(bouges.has('kk')).toBe(true)
    expect(bouges.has('mm')).toBe(true)
    expect(bouges.has('jkr')).toBe(false)
  })

  it('ne propose jamais un solo non-flexible sans groupe, même sur une porte très demandée', () => {
    // `bystander` n'a pas de groupe et n'est pas flexible : il n'entre ni dans
    // les demandes (réservées aux membres d'un groupe) ni dans les jokers
    // (réservés aux flexibles sans groupe). La porte M est pourtant active :
    // kk s'y installe via le joker jkr. bystander doit rester invisible au
    // moteur malgré cette activité juste à côté de lui.
    const participants: MatchParticipant[] = [
      { id: 'h1a', categorie: 'GOLD', porte: 'M', groupId: 'g1', isFlexible: false },
      { id: 'h1b', categorie: 'GOLD', porte: 'M', groupId: 'g1', isFlexible: false },
      { id: 'kk', categorie: 'GOLD', porte: 'K', groupId: 'g1', isFlexible: false },
      { id: 'jkr', categorie: 'GOLD', porte: 'M', groupId: null, isFlexible: true },
      { id: 'bystander', categorie: 'GOLD', porte: 'M', groupId: null, isFlexible: false },
    ]
    const groups: MatchGroup[] = [{ id: 'g1', preferredPorte: null }]

    const cycles = computeMatching({ participants, groups })
    const bouges = new Set(cycles.flatMap((c) => c.moves.map((m) => m.participantId)))

    expect(bouges.has('kk')).toBe(true)
    expect(bouges.has('bystander')).toBe(false)
  })
})
