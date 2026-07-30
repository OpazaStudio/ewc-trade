import type { MatchInput, MatchParticipant, MatchGroup } from './types'

export interface Fixture {
  nom: string
  entree: MatchInput
  /** Ce que le moteur doit produire, décrit en intention plutôt qu'en structure exacte. */
  attendu: {
    nbCycles?: number
    /** ids qui doivent apparaître dans un cycle */
    deplaces?: string[]
    /** ids qui ne doivent apparaître dans aucun cycle */
    immobiles?: string[]
    /** contraintes participant → porte d'arrivée */
    arrivees?: Record<string, string>
  }
}

function p(
  id: string,
  porte: string,
  opts: Partial<Omit<MatchParticipant, 'id' | 'porte'>> = {},
): MatchParticipant {
  return { id, porte, categorie: 'GOLD', groupId: null, isFlexible: false, ...opts }
}

function g(id: string, preferredPorte: string | null = null): MatchGroup {
  return { id, preferredPorte }
}

export const FIXTURES: Fixture[] = [
  {
    nom: '1. paire directe : une demande B→A rencontre une demande A→B',
    entree: {
      groups: [g('g1'), g('g2')],
      participants: [
        // g1 : A et B à égalité → cible A (alphabétique). a2 demande B→A.
        p('a1', 'A', { groupId: 'g1' }), p('a2', 'B', { groupId: 'g1' }),
        // g2 : deux membres en B, un en A → cible B. b3 demande A→B.
        p('b1', 'B', { groupId: 'g2' }), p('b2', 'B', { groupId: 'g2' }),
        p('b3', 'A', { groupId: 'g2' }),
      ],
    },
    attendu: {
      nbCycles: 1,
      deplaces: ['a2', 'b3'],
      immobiles: ['a1', 'b1', 'b2'],
      arrivees: { a2: 'A', b3: 'B' },
    },
  },
  {
    nom: '2. cycle à trois : K→M, M→P, P→K',
    entree: {
      groups: [g('g1'), g('g2'), g('g3')],
      participants: [
        p('x1', 'K', { groupId: 'g1' }), p('x2', 'M', { groupId: 'g1' }),
        p('y1', 'M', { groupId: 'g2' }), p('y2', 'P', { groupId: 'g2' }),
        p('z1', 'P', { groupId: 'g3' }), p('z2', 'K', { groupId: 'g3' }),
      ],
      // g1 cible K, g2 cible M, g3 cible K … voir le test : on vérifie qu'un
      // cycle de longueur 3 apparaît quand aucun échange direct n'est possible.
    },
    attendu: {},
  },
  {
    nom: '3. aucun appariement possible : personne ne bouge',
    entree: {
      groups: [g('g1')],
      participants: [
        p('a', 'A', { groupId: 'g1' }), p('b', 'B', { groupId: 'g1' }),
      ],
    },
    attendu: { nbCycles: 0, immobiles: ['a', 'b'] },
  },
  {
    nom: '4. groupe déjà réuni : ignoré',
    entree: {
      groups: [g('g1')],
      participants: [
        p('a', 'O', { groupId: 'g1' }), p('b', 'O', { groupId: 'g1' }),
        p('c', 'O', { groupId: 'g1' }),
      ],
    },
    attendu: { nbCycles: 0, immobiles: ['a', 'b', 'c'] },
  },
  {
    nom: '5. groupe multi-catégories : aucun cycle ne mélange les catégories',
    entree: {
      groups: [g('g1'), g('g2')],
      participants: [
        p('or1', 'O', { groupId: 'g1' }), p('or2', 'K', { groupId: 'g1' }),
        p('ar1', 'K', { groupId: 'g1', categorie: 'SILVER' }),
        p('joker', 'K', { isFlexible: true }),
        p('jokerAr', 'O', { isFlexible: true, categorie: 'SILVER' }),
      ],
    },
    // or2 (GOLD, en K) veut O ; le joker GOLD est en K, pas en O → pas d'appariement direct.
    // Le joker SILVER est en O mais ne peut PAS servir un GOLD.
    attendu: { immobiles: ['ar1'] },
  },
  {
    nom: '6. solo flexible en joker : débloque un groupe',
    entree: {
      groups: [g('g1')],
      participants: [
        p('m1', 'O', { groupId: 'g1' }), p('m2', 'O', { groupId: 'g1' }),
        p('m3', 'K', { groupId: 'g1' }),
        p('joker', 'O', { isFlexible: true }),
      ],
    },
    // g1 cible O (2 membres). m3 va de K vers O, le joker part en K.
    attendu: { nbCycles: 1, deplaces: ['m3', 'joker'], arrivees: { m3: 'O', joker: 'K' } },
  },
  {
    nom: '7. partition : un participant très demandé n’apparaît que dans un cycle',
    entree: {
      groups: [g('g1'), g('g2'), g('g3')],
      participants: [
        p('a1', 'A', { groupId: 'g1' }), p('a2', 'B', { groupId: 'g1' }),
        p('b1', 'A', { groupId: 'g2' }), p('b2', 'B', { groupId: 'g2' }),
        p('c1', 'A', { groupId: 'g3' }), p('c2', 'B', { groupId: 'g3' }),
        p('joker', 'A', { isFlexible: true }),
      ],
    },
    attendu: {},
  },
  {
    nom: '8. porte cible : le groupe O,O,K,K reçoit bien une proposition',
    entree: {
      groups: [g('g1')],
      participants: [
        p('m1', 'O', { groupId: 'g1' }), p('m2', 'O', { groupId: 'g1' }),
        p('m3', 'K', { groupId: 'g1' }), p('m4', 'K', { groupId: 'g1' }),
        p('joker', 'K', { isFlexible: true }),
      ],
    },
    // 2 contre 2 : l'égalité se départage alphabétiquement, donc la cible est K,
    // et non O. Les demandes vont de O vers K. Le joker doit donc être en K
    // pour pouvoir servir. m1 passe avant m2 (tri par identifiant à gain égal).
    // C'est le cas qui bloquait avec le critère littéral « réduire le nombre de
    // portes distinctes » : le groupe reste à deux portes, mais passe de 2 à 3
    // personnes réunies.
    attendu: {
      nbCycles: 1,
      deplaces: ['m1', 'joker'],
      immobiles: ['m2', 'm3', 'm4'],
      arrivees: { m1: 'K', joker: 'O' },
    },
  },
  {
    nom: '9. participant settled ou groupe non verrouillé : absent de l’entrée',
    entree: { groups: [], participants: [] },
    // Le filtrage est fait par l'appelant (lib/rounds/run.ts), pas par le moteur.
    // Ce cas est testé en Task 12.
    attendu: { nbCycles: 0 },
  },
  {
    nom: '10. position effective : le moteur ne voit que `porte`',
    entree: {
      groups: [g('g1')],
      participants: [
        p('a', 'M', { groupId: 'g1' }), p('b', 'M', { groupId: 'g1' }),
      ],
    },
    // `porte` est déjà la position effective quand le moteur la reçoit.
    attendu: { nbCycles: 0 },
  },
  {
    nom: '11. contrainte de catégorie : deux paires miroir dans deux catégories',
    entree: {
      groups: [g('g1'), g('g2'), g('g3'), g('g4')],
      participants: [
        p('or1', 'A', { groupId: 'g1' }), p('or2', 'B', { groupId: 'g1' }),
        p('or3', 'B', { groupId: 'g2' }), p('or4', 'A', { groupId: 'g2' }),
        p('ar1', 'A', { groupId: 'g3', categorie: 'SILVER' }),
        p('ar2', 'B', { groupId: 'g3', categorie: 'SILVER' }),
        p('ar3', 'B', { groupId: 'g4', categorie: 'SILVER' }),
        p('ar4', 'A', { groupId: 'g4', categorie: 'SILVER' }),
      ],
    },
    attendu: {},
  },
  {
    nom: '12. annulation partielle : hors périmètre du moteur',
    entree: { groups: [], participants: [] },
    // Testé en Task 13 : le moteur ne connaît pas les réponses.
    attendu: { nbCycles: 0 },
  },
  {
    nom: '13. porte préférée minoritaire : O,O,K préférant K vise bien K',
    entree: {
      groups: [g('g1', 'K')],
      participants: [
        p('m1', 'O', { groupId: 'g1' }), p('m2', 'O', { groupId: 'g1' }),
        p('m3', 'K', { groupId: 'g1' }),
        p('j1', 'K', { isFlexible: true }), p('j2', 'K', { isFlexible: true }),
      ],
    },
    attendu: { arrivees: { m1: 'K', m2: 'K' } },
  },
]
