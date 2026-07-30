/**
 * Agrégation de l'état du système pour la console `/admin`.
 *
 * Fonction pure, sans accès base et sans horloge : `app/admin/page.tsx` lit
 * les lignes, ce module les résume, exactement le partage entre
 * `diagnostiquer()` et `app/groupe/[code]/page.tsx`. C'est ce qui rend
 * testable la seule logique qui pourrait mentir en silence — la position
 * effective et la partition des situations.
 *
 * Trois choses que ce module refuse de faire, et pourquoi :
 *
 * 1. **Descendre sous la porte.** Ni rang, ni place, ni pseudo, ni email.
 *    Ce n'est pas d'abord une règle de confidentialité, c'est une règle
 *    produit : le rang et la place n'entrent jamais dans l'algorithme et le
 *    site ne promet jamais des sièges voisins. Une vue admin au siège près
 *    inviterait à juger le produit sur une promesse qu'il refuse de faire.
 *
 * 2. **Afficher le code d'un groupe.** Ces quatre lettres ne sont pas une
 *    étiquette, ce sont un droit d'entrée : `rejoindreGroupePour` n'exige
 *    rien d'autre pour faire entrer n'importe quel participant vérifié dans
 *    un groupe non verrouillé. Cette page existe pour être regardée — et
 *    donc capturée en image, et donc partagée. Chaque groupe porte à la
 *    place une référence dérivée de son UUID (voir `referenceAnonyme`).
 *
 * 3. **Compter la porte déclarée.** L'exécution d'un accord ne réécrit
 *    jamais `participants.porte` : elle écrit la place réellement occupée
 *    dans `accords` (voir `lib/rounds/effective-position.ts`). Un décompte
 *    sur la porte déclarée afficherait donc « rien n'a bougé » sur la seule
 *    page censée montrer que quelque chose bouge. Les deux portes circulent
 *    ici côte à côte, et l'écart entre elles est l'information.
 */
import { createHash } from 'node:crypto'
import { CATEGORIES, type Categorie } from '@/lib/arena'

/* ------------------------------------------------------------------ */
/* Entrées                                                             */
/* ------------------------------------------------------------------ */

export interface ParticipantAdmin {
  id: string
  categorie: Categorie
  /** La porte du billet, immuable. */
  porteDeclaree: string
  /** La porte réellement occupée — celle du dernier accord, sinon la déclarée. */
  porteEffective: string
  groupId: string | null
  verifie: boolean
  /** Un accord exécuté le concerne : il est sorti du matching. */
  regle: boolean
  flexible: boolean
}

export interface GroupeAdmin {
  id: string
  verrouille: boolean
}

/* ------------------------------------------------------------------ */
/* Situations : la partition qui explique qui joue et qui ne joue pas  */
/* ------------------------------------------------------------------ */

/**
 * Où en est un participant vis-à-vis du prochain tour.
 *
 * Ces six valeurs forment une partition **exhaustive et disjointe** de tous
 * les participants déclarés : leur somme vaut toujours le total. C'est ce
 * qui en fait autre chose qu'une collection de compteurs — chaque personne
 * absente du matching l'est pour exactement une raison nommée, et cette
 * raison est actionnable.
 *
 * Les deux premières valeurs reproduisent, terme pour terme, la clause
 * d'éligibilité de `chargerParticipantsEligibles` dans `lib/rounds/run.ts`.
 * Si cette clause change et pas celle-ci, la console ment : c'est le
 * couplage à surveiller dans ce fichier.
 */
export type Situation =
  /** Membre d'un groupe verrouillé : entre dans le prochain tour. */
  | 'eligible-groupe'
  /** Seul mais flexible : entre aussi. */
  | 'eligible-flexible'
  /** Lien de connexion jamais ouvert : la déclaration existe, la personne non. */
  | 'non-verifie'
  /** Un accord exécuté le concerne — sorti du matching, et c'est une réussite. */
  | 'regle'
  /** Dans un groupe que personne n'a verrouillé : attend son propriétaire. */
  | 'groupe-non-verrouille'
  /** Ni groupe ni flexibilité : ne participera à aucun tour en l'état. */
  | 'seul-non-flexible'

export const SITUATIONS: readonly Situation[] = [
  'eligible-groupe',
  'eligible-flexible',
  'groupe-non-verrouille',
  'seul-non-flexible',
  'non-verifie',
  'regle',
] as const

const ELIGIBLES: ReadonlySet<Situation> = new Set<Situation>([
  'eligible-groupe',
  'eligible-flexible',
])

export function estEligible(situation: Situation): boolean {
  return ELIGIBLES.has(situation)
}

/**
 * L'ordre des tests reproduit celui de la requête d'éligibilité : la
 * vérification d'abord (sans elle rien d'autre ne compte), le règlement
 * ensuite (il fait sortir du matching quel que soit l'état du groupe), et
 * seulement après l'appartenance à un groupe verrouillé ou la flexibilité.
 */
function situationDe(
  participant: ParticipantAdmin,
  groupesVerrouilles: ReadonlySet<string>,
): Situation {
  if (!participant.verifie) return 'non-verifie'
  if (participant.regle) return 'regle'
  if (participant.groupId) {
    return groupesVerrouilles.has(participant.groupId)
      ? 'eligible-groupe'
      : 'groupe-non-verrouille'
  }
  return participant.flexible ? 'eligible-flexible' : 'seul-non-flexible'
}

/* ------------------------------------------------------------------ */
/* Référence anonyme d'un groupe                                       */
/* ------------------------------------------------------------------ */

/**
 * Une étiquette stable pour un groupe, qui ne donne aucun droit.
 *
 * Dérivée de l'**UUID**, jamais du code à quatre lettres : quatre lettres
 * sur un alphabet de vingt-six ne font que quelques centaines de milliers de
 * candidats, qu'une empreinte tronquée laisserait retrouver par force brute
 * en quelques secondes. Un UUID v4 porte 122 bits d'entropie : tronqué à six
 * hexadécimaux, il n'est plus rien qu'un nom.
 *
 * Stable d'un rechargement à l'autre — c'est tout l'intérêt sur une console
 * qu'on relit après avoir lancé un tour, là où une simple numérotation se
 * décalerait à la première dissolution.
 *
 * Contrepartie assumée : on ne peut PAS relier une plainte Discord (« mon
 * groupe TRVK est cassé ») à une ligne. Cette page mesure une santé
 * d'ensemble ; retrouver un cas précis serait une autre fonctionnalité —
 * une recherche par code, pas un listing.
 */
export function referenceAnonyme(groupId: string): string {
  return createHash('sha256').update(groupId).digest('hex').slice(0, 6)
}

/* ------------------------------------------------------------------ */
/* Sorties                                                             */
/* ------------------------------------------------------------------ */

/** Une porte et ce qu'elle contient, catégorie par catégorie. */
export interface LignePorte {
  porte: string
  parCategorie: Record<Categorie, number>
  total: number
}

/**
 * Un groupe pour une catégorie donnée.
 *
 * L'unité n'est pas le groupe mais le couple groupe × catégorie, parce
 * qu'un échange ne franchit jamais une catégorie : les membres Or et les
 * membres Argent d'un même groupe ne pourront jamais se rejoindre, et les
 * compter ensemble ferait passer pour un échec ce qui est une règle du jeu.
 */
/**
 * L'état d'un lot. `seul` existe pour une raison précise : un lot d'un seul
 * membre est TOUJOURS derrière une seule porte, et le compter comme réuni
 * ferait grimper le taux de réussite exactement quand il ne se passe rien —
 * quelqu'un crée un groupe, poste le code sur Discord, personne n'a encore
 * rejoint, et la console annonce 100 %. `diagnostiquer()` trace déjà la même
 * frontière côté participant (« Rien à échanger »).
 */
export type EtatLot = 'seul' | 'reuni' | 'disperse'

export interface LigneGroupe {
  reference: string
  categorie: Categorie
  membres: number
  /** Membres déjà sortis du matching par un accord exécuté. */
  regles: number
  verrouille: boolean
  /** Portes du billet, triées. */
  portesDeclarees: string[]
  /** Portes réellement occupées, triées. */
  portesEffectives: string[]
  etat: EtatLot
  /**
   * Les portes occupées ne sont plus celles des billets.
   *
   * Comparé sur les **ensembles**, pas membre à membre : deux personnes du
   * même lot qui permutent K et O ont chacune changé de siège, mais le
   * groupe est exactement là où il était — l'annoncer comme un mouvement
   * afficherait « K · O → K · O », une flèche qui ne dit rien et qui vole de
   * la largeur à une colonne qui en manque.
   */
  portesChangees: boolean
  /** Réuni maintenant, mais dispersé sur le billet : un échange l'a fait. */
  reuniParEchange: boolean
}

export interface Tableau {
  total: number
  situations: { situation: Situation; total: number }[]
  eligibles: number
  flexibles: number
  portes: LignePorte[]
  groupes: LigneGroupe[]
  /** Le chiffre qui répond à « est-ce que ça marche ». */
  regroupement: {
    /** Lots d'au moins deux membres — les seuls qui aient quelque chose à résoudre. */
    lots: number
    reunis: number
    parEchange: number
    /** Ont bougé sans être encore réunis : le résultat normal d'un tour intermédiaire. */
    enProgres: number
    /** Lots d'un seul membre, exclus du compte ci-dessus mais toujours listés. */
    seuls: number
  }
}

/* ------------------------------------------------------------------ */
/* L'agrégation                                                        */
/* ------------------------------------------------------------------ */

export function resumerEtat(
  participantsAdmin: ParticipantAdmin[],
  groupesAdmin: GroupeAdmin[],
): Tableau {
  const groupesVerrouilles = new Set(groupesAdmin.filter((g) => g.verrouille).map((g) => g.id))

  const compteSituations = new Map<Situation, number>(SITUATIONS.map((s) => [s, 0]))
  for (const p of participantsAdmin) {
    const situation = situationDe(p, groupesVerrouilles)
    compteSituations.set(situation, (compteSituations.get(situation) ?? 0) + 1)
  }
  const situations = SITUATIONS.map((situation) => ({
    situation,
    total: compteSituations.get(situation) ?? 0,
  }))

  return {
    total: participantsAdmin.length,
    situations,
    eligibles: situations
      .filter((s) => estEligible(s.situation))
      .reduce((somme, s) => somme + s.total, 0),
    flexibles: participantsAdmin.filter((p) => p.flexible).length,
    portes: resumerPortes(participantsAdmin),
    ...resumerGroupes(participantsAdmin, groupesAdmin),
  }
}

/**
 * La dispersion, porte par porte, sur les places **effectives**.
 *
 * Ces totaux ne bougent jamais d'un tour à l'autre, et c'est une propriété
 * du mécanisme, pas un bug d'affichage : un cycle permute des places entre
 * portes — chaque porte quittée est aussi une porte rejointe — il n'en crée
 * ni n'en supprime. Ce qui change, c'est QUI est derrière quelle porte, et
 * cela se lit sur les groupes, pas ici. Cette table mesure l'ampleur de
 * l'éparpillement de départ, ce que le produit a à résoudre.
 *
 * Portes vides omises : vingt-trois portes fois trois catégories font
 * soixante-neuf cases dont la plupart resteront à zéro, et une case vide ne
 * dit rien qu'une absence de ligne ne dise déjà.
 */
function resumerPortes(participantsAdmin: ParticipantAdmin[]): LignePorte[] {
  const parPorte = new Map<string, Record<Categorie, number>>()

  for (const p of participantsAdmin) {
    let ligne = parPorte.get(p.porteEffective)
    if (!ligne) {
      ligne = { GOLD: 0, SILVER: 0, BRONZE: 0 }
      parPorte.set(p.porteEffective, ligne)
    }
    ligne[p.categorie] += 1
  }

  return [...parPorte.entries()]
    .map(([porte, parCategorie]) => ({
      porte,
      parCategorie,
      total: CATEGORIES.reduce((somme, c) => somme + parCategorie[c], 0),
    }))
    .sort((a, b) => a.porte.localeCompare(b.porte))
}

/**
 * Un groupe × catégorie par ligne, les plus dispersés d'abord : sur une
 * console qu'on ouvre pour repérer ce qui coince, l'ordre alphabétique
 * enterrerait le seul cas intéressant sous quarante lignes résolues.
 */
function resumerGroupes(
  participantsAdmin: ParticipantAdmin[],
  groupesAdmin: GroupeAdmin[],
): { groupes: LigneGroupe[]; regroupement: Tableau['regroupement'] } {
  const verrouillePar = new Map(groupesAdmin.map((g) => [g.id, g.verrouille]))
  const lots = new Map<string, ParticipantAdmin[]>()

  for (const p of participantsAdmin) {
    if (!p.groupId) continue
    const cle = `${p.groupId} ${p.categorie}`
    const lot = lots.get(cle)
    if (lot) lot.push(p)
    else lots.set(cle, [p])
  }

  const groupes: LigneGroupe[] = [...lots.entries()].map(([cle, membres]) => {
    const [groupId, categorie] = cle.split(' ') as [string, Categorie]
    const portesDeclarees = [...new Set(membres.map((m) => m.porteDeclaree))].sort()
    const portesEffectives = [...new Set(membres.map((m) => m.porteEffective))].sort()
    const etat: EtatLot =
      membres.length === 1 ? 'seul' : portesEffectives.length === 1 ? 'reuni' : 'disperse'
    const portesChangees = portesDeclarees.join(' ') !== portesEffectives.join(' ')

    return {
      reference: referenceAnonyme(groupId),
      categorie,
      membres: membres.length,
      regles: membres.filter((m) => m.regle).length,
      verrouille: verrouillePar.get(groupId) ?? false,
      portesDeclarees,
      portesEffectives,
      etat,
      portesChangees,
      reuniParEchange: etat === 'reuni' && portesDeclarees.length > 1,
    }
  })

  groupes.sort(
    (a, b) =>
      b.portesEffectives.length - a.portesEffectives.length ||
      b.membres - a.membres ||
      a.reference.localeCompare(b.reference),
  )

  // Un lot d'un seul membre n'a rien à résoudre : le compter parmi les
  // réussites ferait afficher 100 % à la console pendant la semaine même où
  // l'opérateur regarde si les gens se regroupent.
  const aResoudre = groupes.filter((g) => g.etat !== 'seul')

  return {
    groupes,
    regroupement: {
      lots: aResoudre.length,
      reunis: aResoudre.filter((g) => g.etat === 'reuni').length,
      parEchange: groupes.filter((g) => g.reuniParEchange).length,
      // « Rapproché » au sens strict : moins de portes qu'au départ. Un
      // changement d'ensemble à nombre de portes constant (K, M → K, O) est
      // un mouvement, pas un progrès, et le compter comme tel promettrait
      // une convergence qui n'a pas eu lieu.
      enProgres: aResoudre.filter(
        (g) => g.etat === 'disperse' && g.portesEffectives.length < g.portesDeclarees.length,
      ).length,
      seuls: groupes.length - aResoudre.length,
    },
  }
}

/* ------------------------------------------------------------------ */
/* Libellés                                                            */
/* ------------------------------------------------------------------ */

const LIBELLES_SITUATION: Record<Situation, { titre: string; detail: string }> = {
  'eligible-groupe': {
    titre: 'Dans un groupe verrouillé',
    detail: 'Entrent dans le prochain tour.',
  },
  'eligible-flexible': {
    titre: 'Seuls et flexibles',
    detail: 'Entrent aussi : sans groupe, mais ouverts à n’importe quelle porte.',
  },
  'groupe-non-verrouille': {
    titre: 'Groupe non verrouillé',
    detail: 'Ont un groupe, mais personne ne l’a verrouillé : ils attendent leur propriétaire.',
  },
  'seul-non-flexible': {
    titre: 'Seuls et non flexibles',
    detail: 'Ni groupe, ni flexibilité : aucun tour ne les prendra en l’état.',
  },
  'non-verifie': {
    titre: 'Email non confirmé',
    detail: 'La déclaration existe, le lien de connexion n’a jamais été ouvert.',
  },
  regle: {
    titre: 'Place réglée',
    detail: 'Un accord les concerne : sortis du matching, et c’est une réussite.',
  },
}

export function libelleSituation(situation: Situation): { titre: string; detail: string } {
  return LIBELLES_SITUATION[situation]
}
