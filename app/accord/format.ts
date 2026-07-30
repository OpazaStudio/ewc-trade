/**
 * Petites fonctions pures de formatage pour l'affichage d'un accord.
 * Partagées par `/accord/[id]` (page complète) et `/moi` (liste compacte des
 * accords conclus). Aucun accès base, aucune horloge interne : toujours des
 * valeurs déjà lues, jamais recalculées ici.
 */

/** « porte K, rang 4, place 12 » — en minuscules, pour s'insérer dans une phrase. */
export function formaterPlace(porte: string, rang: number, place: number): string {
  return `porte ${porte}, rang ${rang}, place ${place}`
}

/**
 * Pseudo du participant, ou repli « Participant N » s'il n'en a pas
 * renseigné — jamais de nom civil ni d'email en repli (collecte minimale,
 * voir `lib/db/schema.ts`). `index` est en base 1, pas en base 0.
 */
export function libelleParticipant(pseudo: string | null, index: number): string {
  return pseudo ?? `Participant ${index}`
}

const FORMATEUR_DATE_ACCORD = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'full',
  timeStyle: 'short',
  timeZone: 'Europe/Paris',
})

/** « lundi 10 août 2026 à 18:30 » — même formateur que `lib/rounds/run.ts`. */
export function formaterDateAccord(date: Date): string {
  return FORMATEUR_DATE_ACCORD.format(date)
}
