'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { participantCourant } from '@/lib/auth/courant'
import {
  creerGroupePour,
  rejoindreGroupePour,
  verrouillerGroupePar,
  quitterGroupePour,
  definirPortePreferee as definirPortePrefereePour,
} from '@/lib/groups/service'

/**
 * Aucune règle métier ici : chaque action se contente de résoudre le
 * participant courant puis délègue à `lib/groups/service.ts`, qui porte
 * toutes les vérifications (et qui est testé directement, sans passer par
 * ces actions).
 */

export async function creerGroupe(): Promise<void> {
  const participant = await participantCourant()
  if (!participant) redirect('/declarer')

  const resultat = await creerGroupePour(participant.id)
  if (!resultat.ok) {
    // `creerGroupe` est contractuellement void : le détail de l'échec ne peut
    // pas remonter par valeur de retour. `/rejoindre` réévalue l'état du
    // participant à la requête suivante et affiche le message adapté (déjà
    // réglé par un accord, déjà dans un groupe, etc.) ; `erreur=1` ne sert
    // que de filet pour le cas résiduel (épuisement des codes disponibles).
    redirect('/rejoindre?erreur=1')
  }

  redirect(`/groupe/${resultat.groupe.code}`)
}

export async function rejoindreGroupe(
  _prev: { erreur: string } | null,
  formData: FormData,
): Promise<{ erreur: string } | void> {
  const participant = await participantCourant()
  if (!participant) redirect('/declarer')

  const code = formData.get('code')
  const resultat = await rejoindreGroupePour(participant.id, typeof code === 'string' ? code : '')
  if (!resultat.ok) return { erreur: resultat.erreur }

  redirect(`/groupe/${resultat.groupe.code}`)
}

export async function verrouillerGroupe(groupId: string): Promise<{ erreur: string } | void> {
  const participant = await participantCourant()
  if (!participant) redirect('/declarer')

  const resultat = await verrouillerGroupePar(participant.id, groupId)
  if (!resultat.ok) return { erreur: resultat.erreur }

  // Le verrouillage ne redirige nulle part : la page `/groupe/[code]` doit se
  // rafraîchir sur place. Next.js ne revalide pas automatiquement le rendu
  // serveur après une Server Action — il faut le demander explicitement.
  revalidatePath(`/groupe/${resultat.groupe.code}`)
}

/**
 * Réservée aux membres qui ne sont pas propriétaires du groupe — la page
 * n'affiche le bouton qu'à eux. Un code à quatre lettres circule à la main sur
 * Discord : le mauvais code finira par circuler aussi, et sans cette action
 * la personne qui l'a saisi n'avait aucune issue avant le verrouillage.
 *
 * Le cas du propriétaire est délibérément absent : `groups.ownerId` est un
 * `uuid notNull` sans contrainte de clé étrangère, et `quitterGroupePour` ne
 * touche que `participants.groupId`. Un propriétaire qui partirait laisserait
 * donc un groupe dont le propriétaire n'est plus membre — et qu'il pourrait
 * malgré tout continuer à verrouiller, `verrouillerGroupePar` ne comparant que
 * `ownerId`. Dissoudre le groupe ou transmettre la propriété est une décision
 * produit, pas un détail d'implémentation.
 *
 * Le service revérifie tout de toute façon (groupe verrouillé, place déjà
 * réglée par un accord) : l'affichage conditionnel n'est qu'une commodité.
 */
export async function quitterGroupe(): Promise<{ erreur: string } | void> {
  const participant = await participantCourant()
  if (!participant) redirect('/declarer')

  const resultat = await quitterGroupePour(participant.id)
  if (!resultat.ok) return { erreur: resultat.erreur }

  // L'effet remonte dans l'URL parce que la redirection perd tout le reste :
  // « tu es sorti », « le groupe a été dissous » et « la propriété est passée à
  // Kenzo » ne se disent pas de la même façon, et la troisième est une
  // information que la personne qui part doit pouvoir transmettre.
  const params = new URLSearchParams({ sortie: resultat.effet })
  if (resultat.effet === 'transmission' && resultat.nouveauProprietaire) {
    params.set('proprietaire', resultat.nouveauProprietaire)
  }
  redirect(`/rejoindre?${params}`)
}

export async function definirPortePreferee(
  groupId: string,
  porte: string | null,
): Promise<{ erreur: string } | void> {
  const participant = await participantCourant()
  if (!participant) redirect('/declarer')

  const resultat = await definirPortePrefereePour(participant.id, groupId, porte)
  if (!resultat.ok) return { erreur: resultat.erreur }

  revalidatePath(`/groupe/${resultat.groupe.code}`)
}
