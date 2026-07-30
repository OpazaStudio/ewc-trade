import { CATEGORIES, libelleCategorie, type Categorie } from '@/lib/arena'

export interface MembreDiagnostic {
  id: string
  pseudo: string | null
  categorie: Categorie
  porte: string
  rang: number
  place: number
}

export interface LigneDiagnostic {
  categorie: Categorie
  membres: number
  portes: string[]
  porteMajoritaire: string
  membresDansMajoritaire: number
  deja: boolean
}

export interface Diagnostic {
  parCategorie: LigneDiagnostic[]
  categoriesMultiples: boolean
  messages: string[]
}

export function diagnostiquer(membres: MembreDiagnostic[]): Diagnostic {
  const parCategorie: LigneDiagnostic[] = []

  for (const categorie of CATEGORIES) {
    const dedans = membres.filter((m) => m.categorie === categorie)
    if (dedans.length === 0) continue

    const compte = new Map<string, number>()
    for (const m of dedans) compte.set(m.porte, (compte.get(m.porte) ?? 0) + 1)

    const portes = [...compte.keys()].sort()
    const max = Math.max(...compte.values())
    const porteMajoritaire = portes.filter((p) => compte.get(p) === max)[0]

    parCategorie.push({
      categorie,
      membres: dedans.length,
      portes,
      porteMajoritaire,
      membresDansMajoritaire: max,
      deja: portes.length === 1,
    })
  }

  if (parCategorie.length === 0) {
    return { parCategorie, categoriesMultiples: false, messages: [] }
  }

  const categoriesMultiples = parCategorie.length > 1
  const messages: string[] = []

  if (categoriesMultiples) {
    const noms = parCategorie.map((l) => `${l.membres} en ${libelleCategorie(l.categorie)}`)
    messages.push(
      `Votre groupe mélange les catégories (${noms.join(', ')}). ` +
        'Un échange ne franchit jamais une catégorie : ces sous-groupes ne pourront ' +
        'jamais être réunis entre eux. On regroupera chaque catégorie de son côté.',
    )
  }

  for (const ligne of parCategorie) {
    const cat = libelleCategorie(ligne.categorie)
    if (ligne.deja) {
      if (ligne.membres === 1) {
        messages.push(
          `${cat} : votre place est déjà en porte ${ligne.porteMajoritaire}. Rien à échanger.`,
        )
      } else {
        messages.push(
          `${cat} : vos ${ligne.membres} places sont déjà en porte ${ligne.porteMajoritaire}. Rien à échanger.`,
        )
      }
    } else {
      messages.push(
        `${cat} : ${ligne.membres} places réparties sur ${ligne.portes.length} portes ` +
          `(${ligne.portes.join(', ')}). On visera la porte ${ligne.porteMajoritaire}, ` +
          `où vous êtes déjà ${ligne.membresDansMajoritaire}.`,
      )
    }
  }

  messages.push(
    'Objectif réaliste : finir dans la même porte. Le placement précis dans la ' +
      'porte se règle sur place, en discutant avec vos voisins.',
  )

  return { parCategorie, categoriesMultiples, messages }
}
