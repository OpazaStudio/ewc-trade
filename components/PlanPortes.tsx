import { PORTES, PORTES_CENTRE } from '@/lib/arena'
import type { LigneDiagnostic } from '@/lib/groups/diagnostic'

/**
 * Composant de présentation pur : aucun accès base, aucun appel réseau, aucun import Next.
 * Dessine un octogone approximatif — pas une reproduction de la géométrie réelle de la salle,
 * et rien de plus précis que la porte : ce site ne place jamais personne au siège près.
 */

export type EtatPorte = 'vide' | 'occupee' | 'cible'

export interface PositionPorte {
  porte: string
  x: number
  y: number
  /** 'pourtour' : gradins/balcons/corbeille, régulièrement réparties autour de l'octogone.
   *  'centre' : fosse et orchestre (X, Y, Z), groupées au centre de la figure. */
  zone: 'pourtour' | 'centre'
}

export interface PlanPortesProps {
  /** Nombre de membres du groupe présents à chaque porte. Une porte absente vaut 0. */
  portesOccupees: Record<string, number>
  /** Porte que l'algorithme va viser pour regrouper tout le monde, ou `null` si aucune. */
  porteCible: string | null
}

/* Les portes de fosse et d'orchestre (dessinées au centre, pas sur le pourtour)
   viennent de `lib/arena.ts` : la même partition sert aux listes déroulantes,
   et deux copies auraient fini par diverger. */

const TAILLE = 440
const CENTRE = TAILLE / 2
const RAYON_OCTOGONE = 150
const RAYON_PORTES = 150
const RAYON_MARQUEUR = 16
/** Anneau extérieur de la porte visée. Exporté : les tests s'y réfèrent
 *  plutôt que de recopier la valeur, pour qu'un changement de dessin les
 *  fasse échouer au lieu de les rendre muets. */
export const RAYON_HALO = RAYON_MARQUEUR + 7
const TAILLE_CENTRE = 34
const HALO_CENTRE = TAILLE_CENTRE + 14
const ECART_CENTRE = 40

/**
 * Position de chacune des 23 portes : les 20 portes de gradins/balcons/corbeille régulièrement
 * réparties sur le pourtour de l'octogone, dans l'ordre de `PORTES` ; les 3 portes de fosse et
 * d'orchestre (X, Y, Z) groupées au centre de la figure, visuellement distinctes du pourtour.
 *
 * Fonction pure : ne dépend que de la configuration immuable `lib/arena.ts`, jamais des props.
 */
export function calculerPositions(): PositionPorte[] {
  const pourtour = PORTES.filter((porte) => !PORTES_CENTRE.has(porte))
  const centre = PORTES.filter((porte) => PORTES_CENTRE.has(porte))

  const positionsPourtour: PositionPorte[] = pourtour.map((porte, i) => {
    const angle = ((-90 + (360 / pourtour.length) * i) * Math.PI) / 180
    return {
      porte,
      x: CENTRE + RAYON_PORTES * Math.cos(angle),
      y: CENTRE + RAYON_PORTES * Math.sin(angle),
      zone: 'pourtour',
    }
  })

  const positionsCentre: PositionPorte[] = centre.map((porte, i) => ({
    porte,
    x: CENTRE + (i - (centre.length - 1) / 2) * ECART_CENTRE,
    y: CENTRE,
    zone: 'centre',
  }))

  return [...positionsPourtour, ...positionsCentre]
}

/**
 * État visuel d'une porte à partir des deux props du composant. Fonction pure.
 * La porte cible prime sur l'occupation : elle reste « cible » même si des membres y sont déjà,
 * pour rester repérable même quand le groupe l'a déjà en partie atteinte.
 */
export function calculerEtatPorte(
  porte: string,
  portesOccupees: Record<string, number>,
  porteCible: string | null,
): EtatPorte {
  if (porteCible !== null && porte === porteCible) return 'cible'
  return (portesOccupees[porte] ?? 0) > 0 ? 'occupee' : 'vide'
}

/**
 * Libellé français lu par les lecteurs d'écran pour une porte donnée (élément `<title>`).
 * Ne mentionne jamais de siège ni de proximité entre sièges : uniquement la porte.
 */
export function libelleEtatPorte(porte: string, etat: EtatPorte, membres: number): string {
  const pluriel = membres > 1 ? 's' : ''

  if (etat === 'cible') {
    return membres > 0
      ? `Porte ${porte} : porte visée pour regrouper le groupe — déjà ${membres} membre${pluriel} présent${pluriel}.`
      : `Porte ${porte} : porte visée pour regrouper le groupe.`
  }
  if (etat === 'occupee') {
    return `Porte ${porte} : ${membres} membre${pluriel} du groupe.`
  }
  return `Porte ${porte} : aucun membre du groupe.`
}

function pointsOctogone(): string {
  return Array.from({ length: 8 }, (_, i) => {
    const angle = ((-90 + 45 * i) * Math.PI) / 180
    const x = CENTRE + RAYON_OCTOGONE * Math.cos(angle)
    const y = CENTRE + RAYON_OCTOGONE * Math.sin(angle)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
}

/**
 * Aides pures pour dériver les props de `PlanPortes` à partir du diagnostic d'un groupe
 * (`lib/groups/diagnostic.ts`) et de sa porte préférée éventuelle. Toujours des fonctions pures :
 * aucun accès base, aucun import Next — seul `LigneDiagnostic` est importé, comme type uniquement.
 */

/**
 * Nombre de membres par porte, à partir d'une liste de membres — généralement déjà filtrée par
 * catégorie avant l'appel : une porte cible n'a de sens que pour une seule catégorie à la fois
 * (une même porte peut desservir plusieurs catégories, mais l'algorithme ne les mélange jamais).
 */
export function compterMembresParPorte(membres: readonly { porte: string }[]): Record<string, number> {
  const compte: Record<string, number> = {}
  for (const m of membres) {
    compte[m.porte] = (compte[m.porte] ?? 0) + 1
  }
  return compte
}

/**
 * Porte à mettre en évidence pour une ligne de diagnostic donnée. Trois cas, dans cet ordre :
 * 1. Le groupe est déjà réuni (`deja`) : rien à viser, pas de cible.
 * 2. Une porte préférée existe et le groupe y a déjà au moins un membre : c'est elle, même si ce
 *    n'est pas la porte majoritaire.
 * 3. Sinon : la porte majoritaire calculée par `diagnostiquer()`.
 */
export function choisirPorteCible(
  ligne: Pick<LigneDiagnostic, 'deja' | 'portes' | 'porteMajoritaire'>,
  portePreferee: string | null,
): string | null {
  if (ligne.deja) return null
  if (portePreferee !== null && ligne.portes.includes(portePreferee)) return portePreferee
  return ligne.porteMajoritaire
}

export function PlanPortes({ portesOccupees, porteCible }: PlanPortesProps) {
  const positions = calculerPositions()
  const libelleGlobal =
    porteCible !== null
      ? `Schéma des 23 portes de la salle. Porte visée pour regrouper le groupe : porte ${porteCible}.`
      : 'Schéma des 23 portes de la salle.'

  return (
    <figure className="mx-auto w-full max-w-md">
      <svg
        viewBox={`0 0 ${TAILLE} ${TAILLE}`}
        role="img"
        aria-label={libelleGlobal}
        className="h-auto w-full text-os"
      >
        <polygon
          points={pointsOctogone()}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          className="text-arete"
        />

        {positions.map((position) => {
          const membres = portesOccupees[position.porte] ?? 0
          const etat = calculerEtatPorte(position.porte, portesOccupees, porteCible)
          const texte = libelleEtatPorte(position.porte, etat, membres)
          const presenceMembres = membres > 0
          const estCible = etat === 'cible'
          const estCentre = position.zone === 'centre'

          const couleurForme = presenceMembres ? 'text-os' : 'text-legende'
          const epaisseurTrait = presenceMembres ? 2.5 : 1.25
          const pointilles = presenceMembres ? undefined : '3 3'

          return (
            <g key={position.porte}>
              <title>{texte}</title>

              {estCible &&
                (estCentre ? (
                  <rect
                    x={position.x - HALO_CENTRE / 2}
                    y={position.y - HALO_CENTRE / 2}
                    width={HALO_CENTRE}
                    height={HALO_CENTRE}
                    rx={10}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={3}
                    className="text-os"
                  />
                ) : (
                  <circle
                    cx={position.x}
                    cy={position.y}
                    r={RAYON_HALO}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={3}
                    className="text-os"
                  />
                ))}

              {estCentre ? (
                <rect
                  x={position.x - TAILLE_CENTRE / 2}
                  y={position.y - TAILLE_CENTRE / 2}
                  width={TAILLE_CENTRE}
                  height={TAILLE_CENTRE}
                  rx={7}
                  fill="currentColor"
                  fillOpacity={presenceMembres ? 0.18 : 0}
                  stroke="currentColor"
                  strokeWidth={epaisseurTrait}
                  strokeDasharray={pointilles}
                  className={couleurForme}
                />
              ) : (
                <circle
                  cx={position.x}
                  cy={position.y}
                  r={RAYON_MARQUEUR}
                  fill="currentColor"
                  fillOpacity={presenceMembres ? 0.18 : 0}
                  stroke="currentColor"
                  strokeWidth={epaisseurTrait}
                  strokeDasharray={pointilles}
                  className={couleurForme}
                />
              )}

              {presenceMembres ? (
                <>
                  <text
                    x={position.x}
                    y={position.y - 5}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={12}
                    fontWeight={700}
                    fill="currentColor"
                    className="text-os"
                  >
                    {position.porte}
                  </text>
                  <text
                    x={position.x}
                    y={position.y + 8}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={10}
                    fill="currentColor"
                    className="text-os"
                  >
                    {membres}
                  </text>
                </>
              ) : (
                <text
                  x={position.x}
                  y={position.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={12}
                  fontWeight={estCible ? 700 : 400}
                  fill="currentColor"
                  className="text-mastic"
                >
                  {position.porte}
                </text>
              )}
            </g>
          )
        })}
      </svg>

      <figcaption className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-1 text-xs text-mastic">
        <span>┄ contour pointillé : personne du groupe</span>
        <span>━ contour plein : membres présents, nombre affiché</span>
        <span>◎ anneau extérieur : porte visée</span>
      </figcaption>
    </figure>
  )
}
