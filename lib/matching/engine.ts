import { CATEGORIES, type Categorie, type Porte } from '@/lib/arena'
import type { MatchInput, MatchGroup, MatchParticipant, Move, ProposedCycle } from './types'

/**
 * Moteur de matching par tours. Fonction pure : pas d'I/O, pas d'horloge,
 * pas d'aléatoire. Les trois catégories sont trois problèmes indépendants.
 */
export function computeMatching(input: MatchInput): ProposedCycle[] {
  const cycles: ProposedCycle[] = []
  for (const categorie of CATEGORIES) {
    const dedans = input.participants.filter((p) => p.categorie === categorie)
    if (dedans.length === 0) continue
    cycles.push(...matcherCategorie(dedans, input.groups, categorie))
  }
  return cycles
}

/** Une offre de mouvement. `to === null` désigne un joker : destination libre. */
interface Offre {
  participantId: string
  from: Porte
  to: Porte | null
  /** Nombre de membres déjà présents dans la cible : sert à prioriser. */
  gain: number
}

function matcherCategorie(
  participants: MatchParticipant[],
  groups: MatchGroup[],
  categorie: Categorie,
): ProposedCycle[] {
  const { demandes, jokers } = construireOffres(participants, groups)

  const consommes = new Set<string>()
  const cycles: ProposedCycle[] = []
  const pousser = (offres: Offre[], destinations: Porte[]) => {
    offres.forEach((o) => consommes.add(o.participantId))
    cycles.push({
      length: offres.length as 2 | 3,
      categorie,
      moves: offres.map((o, i): Move => ({
        participantId: o.participantId,
        fromPorte: o.from,
        toPorte: destinations[i],
      })),
    })
  }

  // Étape 3a — échanges directs entre deux demandes réelles.
  for (const a of demandes) {
    if (consommes.has(a.participantId)) continue
    const b = demandes.find(
      (o) =>
        !consommes.has(o.participantId) &&
        o.participantId !== a.participantId &&
        o.from === a.to &&
        o.to === a.from,
    )
    if (b) pousser([a, b], [a.to!, b.to!])
  }

  // Étape 3b — une demande réelle contre un joker placé sur sa cible.
  for (const a of demandes) {
    if (consommes.has(a.participantId)) continue
    const j = jokers.find((o) => !consommes.has(o.participantId) && o.from === a.to)
    if (j) pousser([a, j], [a.to!, a.from])
  }

  // Étape 4 — cycles à trois sur le reste. Les demandes réelles passent avant
  // les jokers dans le pool : un joker ne se gaspille que faute de mieux.
  const pool = [...demandes, ...jokers]
  const portes = [...new Set(pool.map((o) => o.from))].sort()

  for (const x of portes) {
    for (const y of portes) {
      for (const z of portes) {
        if (x === y || y === z || x === z) continue
        // Forme canonique : évite d'énumérer les rotations du même cycle.
        if (!(x < y && x < z)) continue

        for (;;) {
          const a = choisir(pool, consommes, x, y)
          if (!a) break
          const b = choisir(pool, consommes, y, z, a.participantId)
          if (!b) break
          const c = choisir(pool, consommes, z, x, a.participantId, b.participantId)
          if (!c) break
          pousser([a, b, c], [y, z, x])
        }
      }
    }
  }

  return cycles
}

/** Première offre disponible partant de `from` et acceptant `vers`. */
function choisir(
  pool: Offre[],
  consommes: ReadonlySet<string>,
  from: Porte,
  vers: Porte,
  ...exclus: string[]
): Offre | undefined {
  return pool.find(
    (o) =>
      !consommes.has(o.participantId) &&
      !exclus.includes(o.participantId) &&
      o.from === from &&
      (o.to === vers || o.to === null),
  )
}

function construireOffres(
  participants: MatchParticipant[],
  groups: MatchGroup[],
): { demandes: Offre[]; jokers: Offre[] } {
  const prefs = new Map(groups.map((g) => [g.id, g.preferredPorte]))

  const jokers: Offre[] = participants
    .filter((p) => p.isFlexible && p.groupId === null)
    .map((p) => ({ participantId: p.id, from: p.porte, to: null, gain: 0 }))
    .sort((a, b) => a.participantId.localeCompare(b.participantId))

  const membresParGroupe = new Map<string, MatchParticipant[]>()
  for (const p of participants) {
    if (p.groupId === null) continue
    const liste = membresParGroupe.get(p.groupId)
    if (liste) liste.push(p)
    else membresParGroupe.set(p.groupId, [p])
  }

  const demandes: Offre[] = []
  for (const groupId of [...membresParGroupe.keys()].sort()) {
    const membres = membresParGroupe.get(groupId)!

    const compte = new Map<Porte, number>()
    for (const m of membres) compte.set(m.porte, (compte.get(m.porte) ?? 0) + 1)
    if (compte.size < 2) continue // déjà réuni dans cette catégorie

    const cible = choisirCible(compte, prefs.get(groupId) ?? null)
    const gain = compte.get(cible)!

    for (const m of membres) {
      if (m.porte === cible) continue
      demandes.push({ participantId: m.id, from: m.porte, to: cible, gain })
    }
  }

  // Objectif 6 : maximiser le nombre de personnes regroupées. On sert d'abord
  // les demandes qui rejoignent le plus gros noyau déjà constitué.
  demandes.sort(
    (a, b) => b.gain - a.gain || a.participantId.localeCompare(b.participantId),
  )

  return { demandes, jokers }
}

/**
 * La porte cible est CALCULÉE, jamais choisie librement par l'utilisateur.
 * Par défaut la porte majoritaire, départagée alphabétiquement. Une porte
 * préférée ne l'emporte que si le groupe y a déjà au moins un membre —
 * sinon on demanderait à tout le monde de bouger, ce qui est bien plus fragile.
 */
function choisirCible(compte: ReadonlyMap<Porte, number>, preferee: Porte | null): Porte {
  if (preferee !== null && (compte.get(preferee) ?? 0) > 0) return preferee

  const max = Math.max(...compte.values())
  return [...compte.keys()].filter((p) => compte.get(p) === max).sort()[0]
}
