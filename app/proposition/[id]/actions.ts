'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { participantCourant } from '@/lib/auth/courant'
import { accepter, refuser } from '@/lib/rounds/respond'

/**
 * Aucune règle métier ici : chaque action résout le participant courant puis
 * délègue à `lib/rounds/respond.ts` (tâche 13), qui porte toutes les
 * vérifications (dont la revérification de propriété — un tiers qui
 * connaîtrait l'id d'une proposition qui n'est pas la sienne reçoit le même
 * message que pour un id inexistant). Même schéma que `app/groupe/actions.ts`.
 *
 * Pas de redirection après succès : la page `/proposition/[id]` doit se
 * rafraîchir sur place pour afficher le nouvel état (elle croise elle-même
 * le statut de la proposition, celui du cycle, et l'accord éventuel — voir
 * `./etat.ts`) — même schéma que `verrouillerGroupe`.
 */

type Etat = { erreur: string } | null

export async function accepterProposition(proposalId: string): Promise<Etat> {
  const participant = await participantCourant()
  if (!participant) redirect('/declarer')

  const resultat = await accepter(participant.id, proposalId)
  if (!resultat.ok) return { erreur: resultat.erreur }

  revalidatePath(`/proposition/${proposalId}`)
  revalidatePath('/moi')
  return null
}

export async function refuserProposition(proposalId: string): Promise<Etat> {
  const participant = await participantCourant()
  if (!participant) redirect('/declarer')

  const resultat = await refuser(participant.id, proposalId)
  if (!resultat.ok) return { erreur: resultat.erreur }

  revalidatePath(`/proposition/${proposalId}`)
  revalidatePath('/moi')
  return null
}
