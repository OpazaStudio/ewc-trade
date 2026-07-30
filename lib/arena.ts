/**
 * Configuration immuable de l'Accor Arena.
 * Rien de tout ceci ne vit en base : c'est fixe, et une constante se valide au build.
 */

/** Gradins, balcons, corbeille : A→U sans Q. Fosse et orchestre : X, Y, Z. */
export const PORTES = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J',
  'K', 'L', 'M', 'N', 'O', 'P', 'R', 'S', 'T', 'U',
  'X', 'Y', 'Z',
] as const

/**
 * Fosse et orchestre. Ces trois portes ne desservent pas le pourtour : elles
 * se distinguent visuellement sur le plan (`components/PlanPortes.tsx`) et
 * forment un groupe séparé dans les listes déroulantes, pour qu'on ne cherche
 * pas X, Y ou Z au milieu d'une liste alphabétique de vingt-trois lettres.
 */
export const PORTES_CENTRE: ReadonlySet<string> = new Set(['X', 'Y', 'Z'])

export const CATEGORIES = ['GOLD', 'SILVER', 'BRONZE'] as const

export type Categorie = (typeof CATEGORIES)[number]
export type Porte = string

const PORTES_SET: ReadonlySet<string> = new Set(PORTES)

export function isPorte(value: string): boolean {
  return PORTES_SET.has(value)
}

export function isCategorie(value: string): value is Categorie {
  return (CATEGORIES as readonly string[]).includes(value)
}

const LIBELLES: Record<Categorie, string> = {
  GOLD: 'Or',
  SILVER: 'Argent',
  BRONZE: 'Bronze',
}

export function libelleCategorie(categorie: Categorie): string {
  return LIBELLES[categorie]
}

export type RoundLabel = 'J-14' | 'J-7' | 'J-3'

/**
 * Le dernier tour n'a que 24 h de délai : avec 48 h, ses propositions
 * expireraient le 22 août, le jour même du mail récap.
 */
export const ROUNDS = [
  { label: 'J-14', date: '2026-08-09', delaiHeures: 48 },
  { label: 'J-7', date: '2026-08-16', delaiHeures: 48 },
  { label: 'J-3', date: '2026-08-20', delaiHeures: 24 },
] as const satisfies readonly { label: RoundLabel; date: string; delaiHeures: number }[]

export const DATE_EVENEMENT = '2026-08-23'
export const DATE_RECAP = '2026-08-22'
export const DATE_PURGE = '2026-08-24'
