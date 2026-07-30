'use client'

import { useActionState, useState } from 'react'
import { toucheDiscrete, touchePrimaire, Panneau, Voyant } from '@/components/bench'
import { quitterGroupe } from '../actions'

type Etat = { erreur: string } | null

/**
 * Sortie de groupe, ouverte à tout le monde tant que le groupe n'est pas
 * verrouillé — propriétaire compris.
 *
 * Trois issues, et l'interface doit les distinguer **avant** le clic :
 *   - membre ordinaire : il sort, le groupe continue ;
 *   - propriétaire avec d'autres membres : la propriété passe au plus ancien ;
 *   - propriétaire seul : le groupe est dissous, son code cesse de fonctionner.
 *
 * Seul le troisième cas demande une confirmation. C'est la seule action
 * irréversible du produit : le code à quatre lettres circule à la main sur
 * Discord, et une fois le groupe dissous il ne mène plus nulle part. Les deux
 * autres se défont en ressaisissant le code — les confirmer ferait passer pour
 * grave ce qui ne l'est pas, et userait l'attention pour rien.
 *
 * La confirmation est un second clic sur la même touche plutôt qu'une boîte de
 * dialogue : rien à piéger au clavier, rien à fermer, et c'est le libellé
 * lui-même qui porte la conséquence.
 */
export function QuitterGroupe({
  estProprietaire,
  heritier,
}: {
  estProprietaire: boolean
  /** Pseudo du membre qui héritera du groupe, ou `null` s'il n'en reste aucun. */
  heritier: string | null
}) {
  const [etat, action, enCours] = useActionState<Etat, FormData>(
    async () => (await quitterGroupe()) ?? null,
    null,
  )
  const [arme, setArme] = useState(false)

  const dissolution = estProprietaire && heritier === null

  const explication = !estProprietaire
    ? 'Tu peux en sortir tant qu’il n’est pas verrouillé, et rejoindre le bon avec son code.'
    : dissolution
      ? 'Tu es le dernier membre de ce groupe. En le quittant, tu le dissous : son code cessera de fonctionner pour tout le monde.'
      : `Tu en es propriétaire. En le quittant, la propriété passera à ${heritier}, à qui reviendra le verrouillage.`

  return (
    <Panneau etiquette={dissolution ? 'Dissoudre le groupe' : 'Ce n’est pas le bon groupe ?'}>
      <div className="space-y-3">
        {dissolution ? <Voyant etat="annule" libelle="Action irréversible" /> : null}
        <p className="text-sm leading-relaxed text-mastic">{explication}</p>

        {dissolution && !arme ? (
          <button type="button" onClick={() => setArme(true)} className={toucheDiscrete}>
            Quitter et dissoudre le groupe
          </button>
        ) : (
          <form action={action} className="space-y-3">
            {dissolution ? (
              <p className="text-sm text-alerte">
                Confirme : le code de ce groupe ne fonctionnera plus.
              </p>
            ) : null}
            <button
              type="submit"
              disabled={enCours}
              className={dissolution ? touchePrimaire : toucheDiscrete}
            >
              {enCours
                ? 'En cours…'
                : dissolution
                  ? 'Oui, dissoudre le groupe'
                  : 'Quitter ce groupe'}
            </button>
          </form>
        )}

        {etat?.erreur ? (
          <p role="alert" className="text-sm text-alerte">
            {etat.erreur}
          </p>
        ) : null}
      </div>
    </Panneau>
  )
}
