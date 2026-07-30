import type { Categorie } from '@/lib/arena'

export interface ImpactGroupe {
  /** Membres du groupe (hors le participant lui-même) déjà à la porte visée. */
  membresAvant: number
  /** Le participant compris, s'il accepte. Toujours `membresAvant + 1`. */
  membresApres: number
}

/**
 * Effet d'un échange sur le groupe du participant : combien de ses
 * coéquipiers de MÊME catégorie sont déjà à la porte visée, avant et après
 * son propre mouvement. Fonction pure.
 *
 * Filtré par catégorie : un même libellé de porte dessert des zones
 * physiquement différentes selon la catégorie (voir
 * `docs/superpowers/specs/2026-07-30-ewc-trade-design.md` §3 et
 * `lib/groups/diagnostic.ts`, qui applique la même règle) — compter des
 * coéquipiers d'une autre catégorie en porte K dirait que le groupe s'y
 * regroupe alors que ces personnes ne seront jamais physiquement ensemble.
 *
 * `autresMembres` doit déjà exclure le participant courant : cette fonction
 * ne le fait pas elle-même (elle ne connaît pas son identifiant).
 */
export function calculerImpactGroupe(
  autresMembres: readonly { categorie: Categorie; porte: string }[],
  categorie: Categorie,
  porteVisee: string,
): ImpactGroupe {
  const membresAvant = autresMembres.filter(
    (m) => m.categorie === categorie && m.porte === porteVisee,
  ).length
  return { membresAvant, membresApres: membresAvant + 1 }
}
