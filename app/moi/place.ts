/**
 * Décide s'il faut afficher une ou deux places sur `/moi`. Fonction pure :
 * aucun accès base, aucune horloge interne.
 *
 * Sans accord, la place du billet EST la place où s'asseoir — les deux
 * blocs seraient redondants, on n'en affiche qu'un. Dès qu'un accord existe,
 * les deux diffèrent nécessairement (l'échange fait toujours changer de
 * porte, et `accords_siege_occupe_key`/`participants_siege_key` garantissent
 * qu'un siège assigné par accord n'est jamais le siège déclaré de son
 * occupant) : pas besoin de comparer les valeurs, la seule présence d'un
 * accord suffit à décider.
 */

export interface Place {
  porte: string
  rang: number
  place: number
}

/** Ce qu'il faut d'un accord pour cette décision : son siège assigné et sa date. */
export interface AccordPourAffichage {
  assignedPorte: string
  assignedRang: number
  assignedPlace: number
  createdAt: Date
}

export type AffichagePlace =
  | { deuxBlocs: false; billet: Place }
  | { deuxBlocs: true; billet: Place; ouSAsseoir: Place }

/**
 * `accords` peut contenir plusieurs lignes (en pratique jamais plus d'une :
 * un accord réglé sort définitivement du matching, voir
 * `lib/rounds/run.ts#chargerParticipantsEligibles`) — seule la plus
 * récente (`createdAt`) compte, peu importe l'ordre de la liste en entrée.
 */
export function deriverAffichagePlace(
  billet: Place,
  accords: readonly AccordPourAffichage[],
): AffichagePlace {
  if (accords.length === 0) return { deuxBlocs: false, billet }

  const plusRecent = accords.reduce((retenu, courant) =>
    courant.createdAt.getTime() > retenu.createdAt.getTime() ? courant : retenu,
  )

  return {
    deuxBlocs: true,
    billet,
    ouSAsseoir: {
      porte: plusRecent.assignedPorte,
      rang: plusRecent.assignedRang,
      place: plusRecent.assignedPlace,
    },
  }
}
