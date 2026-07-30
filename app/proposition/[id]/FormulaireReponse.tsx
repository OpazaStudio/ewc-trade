'use client'

import { useActionState } from 'react'
import { touchePrimaire, toucheSecondaire } from '@/components/bench'
import { accepterProposition, refuserProposition } from './actions'

type Etat = { erreur: string } | null

/**
 * Les deux seuls boutons de la page : Accepter / Refuser. Interactivité
 * isolée dans ce petit composant client, comme `ControlesProprietaire.tsx`
 * pour `/groupe/[code]` — la page reste un Server Component.
 *
 * `describedBy` corrige un défaut relevé à l'audit : quelqu'un qui tabule
 * directement jusqu'aux boutons entendait « Accepter, bouton », sans le
 * chrono ni les termes de l'échange qui justifient la décision. Les deux sont
 * désormais rattachés programmatiquement.
 *
 * Accepter est orange — c'est l'action qui engage, et la seule de l'écran.
 * Refuser reste une touche mastic ordinaire : refuser n'engage à rien, ne
 * pénalise personne, et ne mérite donc ni relief particulier ni couleur
 * d'alerte.
 */
export function FormulaireReponse({
  proposalId,
  describedBy,
}: {
  proposalId: string
  describedBy?: string
}) {
  const [etatAccepter, actionAccepter, enCoursAccepter] = useActionState<Etat, FormData>(
    async () => (await accepterProposition(proposalId)) ?? null,
    null,
  )
  const [etatRefuser, actionRefuser, enCoursRefuser] = useActionState<Etat, FormData>(
    async () => (await refuserProposition(proposalId)) ?? null,
    null,
  )

  const enCours = enCoursAccepter || enCoursRefuser

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        <form action={actionAccepter}>
          <button
            type="submit"
            disabled={enCours}
            aria-describedby={describedBy}
            className={`${touchePrimaire} px-7 py-3.5 text-base`}
          >
            {enCoursAccepter ? 'Envoi…' : 'Accepter'}
          </button>
        </form>
        <form action={actionRefuser}>
          <button
            type="submit"
            disabled={enCours}
            aria-describedby={describedBy}
            className={`${toucheSecondaire} px-7 py-3.5 text-base`}
          >
            {enCoursRefuser ? 'Envoi…' : 'Refuser'}
          </button>
        </form>
      </div>
      {etatAccepter?.erreur ? (
        <p role="alert" className="text-sm text-alerte">
          {etatAccepter.erreur}
        </p>
      ) : null}
      {etatRefuser?.erreur ? (
        <p role="alert" className="text-sm text-alerte">
          {etatRefuser.erreur}
        </p>
      ) : null}
    </div>
  )
}
