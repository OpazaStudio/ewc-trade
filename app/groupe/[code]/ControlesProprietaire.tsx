'use client'

import { useActionState } from 'react'
import { PORTES } from '@/lib/arena'
import { touchePrimaire, toucheDiscrete, Legende, Panneau } from '@/components/bench'
import { verrouillerGroupe, definirPortePreferee } from '../actions'

type Etat = { erreur: string } | null

/**
 * Interactivité réservée au propriétaire du groupe : choix de la porte
 * préférée et verrouillage. La page `/groupe/[code]` reste un Server
 * Component ; ce petit composant client est le seul endroit qui appelle les
 * Server Actions directement. Le service revérifie la propriété du groupe de
 * toute façon — ceci n'est qu'une commodité d'affichage.
 */
export function ControlesProprietaire({
  groupId,
  preferredPorte,
  verrouille,
}: {
  groupId: string
  preferredPorte: string | null
  verrouille: boolean
}) {
  const [etatPorte, actionPorte, enCoursPorte] = useActionState<Etat, FormData>(
    async (_precedent, formData) => {
      const brut = formData.get('porte')
      const porte = typeof brut === 'string' && brut !== '' ? brut : null
      const resultat = await definirPortePreferee(groupId, porte)
      return resultat ?? null
    },
    null,
  )

  const [etatVerrou, actionVerrou, enCoursVerrou] = useActionState<Etat, FormData>(
    async () => {
      const resultat = await verrouillerGroupe(groupId)
      return resultat ?? null
    },
    null,
  )

  return (
    <Panneau etiquette="Réglages du propriétaire">
      <div className="space-y-6">

      <form action={actionPorte} className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="porte" className="mb-1.5 block">
            <Legende>On préfère plutôt la porte</Legende>
          </label>
          <select
            id="porte"
            name="porte"
            // `key` force un remontage quand la valeur confirmée par le
            // serveur change : un <select defaultValue> non contrôlé ne se
            // resynchronise pas tout seul après un revalidatePath (état React
            // conservé, seule la prop change) — sans ça, l'affichage resterait
            // sur l'ancienne valeur malgré un enregistrement réussi côté serveur.
            key={preferredPorte ?? 'aucune'}
            defaultValue={preferredPorte ?? ''}
            className="encastre min-h-11 bg-chassis px-3 py-2.5 text-os"
          >
            <option value="">Pas de préférence</option>
            {PORTES.map((porte) => (
              <option key={porte} value={porte}>
                {porte}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          disabled={enCoursPorte}
          className={toucheDiscrete}
        >
          Valider
        </button>
      </form>
      {etatPorte?.erreur ? (
        <p role="alert" className="text-sm text-alerte">
          {etatPorte.erreur}
        </p>
      ) : null}

      {verrouille ? (
        <p className="text-sm text-mastic">
          Le groupe est verrouillé, c&apos;est définitif : personne ne peut plus le rejoindre ni
          le quitter.
        </p>
      ) : (
        <form action={actionVerrou} className="space-y-3">
          <p className="text-sm text-mastic">
            Une fois verrouillé, plus personne ne peut rejoindre et vos places entrent dans le
            prochain tour.
          </p>
          <button
            type="submit"
            disabled={enCoursVerrou}
            className={touchePrimaire}
          >
            Verrouiller le groupe
          </button>
        </form>
      )}
      {etatVerrou?.erreur ? (
        <p role="alert" className="text-sm text-alerte">
          {etatVerrou.erreur}
        </p>
      ) : null}
      </div>
    </Panneau>
  )
}
