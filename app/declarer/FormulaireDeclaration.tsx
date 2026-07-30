'use client'

import { useActionState } from 'react'
import { CATEGORIES, PORTES, PORTES_CENTRE, libelleCategorie } from '@/lib/arena'
import { Legende, touchePrimaire } from '@/components/bench'
import { declarerPlace } from './actions'

type EtatDeclaration = { erreur: string } | null

/**
 * Le panneau de saisie de l'instrument.
 *
 * Trois corrections issues de l'audit sont ici :
 *  - toutes les cibles font au moins 44 px de haut (11 éléments sur 11
 *    passaient en dessous, dont la case « ma place m'est égale » à 13 × 13) ;
 *  - la liste des portes est groupée pourtour / fosse et orchestre, la
 *    partition existant déjà dans `lib/arena.ts` ;
 *  - « Rang » et « Place » indiquent où les lire sur un vrai billet.
 */

const champ =
  'encastre min-h-11 w-full bg-chassis px-3 py-2.5 text-os placeholder:text-legende'

export function FormulaireDeclaration({
  flexibleParDefaut = false,
}: {
  flexibleParDefaut?: boolean
}) {
  const [etat, action, enCours] = useActionState<EtatDeclaration, FormData>(declarerPlace, null)

  const portesPourtour = PORTES.filter((p) => !PORTES_CENTRE.has(p))
  const portesCentre = PORTES.filter((p) => PORTES_CENTRE.has(p))

  return (
    <form action={action} className="space-y-5">
      <div>
        <label htmlFor="email" className="mb-1.5 block">
          <Legende>Email</Legende>
        </label>
        <input id="email" name="email" type="email" required autoComplete="email" className={champ} />
        <p className="mt-1.5 text-sm text-legende">
          Sert uniquement à t’envoyer ton lien de connexion et tes propositions.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="categorie" className="mb-1.5 block">
            <Legende>Catégorie</Legende>
          </label>
          <select id="categorie" name="categorie" required defaultValue="" className={champ}>
            <option value="" disabled>
              Choisir…
            </option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {libelleCategorie(c)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="porte" className="mb-1.5 block">
            <Legende>Porte</Legende>
          </label>
          <select id="porte" name="porte" required defaultValue="" className={champ}>
            <option value="" disabled>
              Choisir…
            </option>
            <optgroup label="Gradins, balcons, corbeille">
              {portesPourtour.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </optgroup>
            <optgroup label="Fosse et orchestre">
              {portesCentre.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </optgroup>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="rang" className="mb-1.5 block">
            <Legende>Rang</Legende>
          </label>
          <input id="rang" name="rang" type="number" min={1} required className={champ} />
        </div>

        <div>
          <label htmlFor="place" className="mb-1.5 block">
            <Legende>Place</Legende>
          </label>
          <input id="place" name="place" type="number" min={1} required className={champ} />
        </div>
      </div>
      <p className="-mt-2 text-sm text-legende">
        Rang et place sont imprimés sur ton billet, à côté du numéro de porte. Ils servent
        uniquement à afficher ta place : ils n’entrent jamais dans le calcul des échanges.
      </p>

      <div>
        <label htmlFor="pseudo" className="mb-1.5 block">
          <Legende>Pseudo — optionnel</Legende>
        </label>
        <input
          id="pseudo"
          name="pseudo"
          type="text"
          maxLength={40}
          placeholder="Ton pseudo Discord"
          className={champ}
        />
        <p className="mt-1.5 text-sm text-legende">
          Pour que tes potes te reconnaissent dans la liste du groupe. On ne demande ni nom ni
          téléphone.
        </p>
      </div>

      {/* Le réglage le plus important du formulaire, et il était le plus
          discret : une case native de 13 × 13 px. Il devient une zone
          cliquable pleine largeur, à la hauteur d'une touche. */}
      <label
        htmlFor="flexible"
        className="touche flex min-h-11 cursor-pointer items-start gap-3 bg-gunmetal/45 px-4 py-3 hover:bg-gunmetal active:touche-enfoncee"
      >
        <input
          id="flexible"
          name="flexible"
          type="checkbox"
          defaultChecked={flexibleParDefaut}
          className="mt-0.5 h-5 w-5 shrink-0 accent-orange"
        />
        <span>
          <span className="block text-os">Ma place m’est égale</span>
          <span className="mt-1 block text-sm text-mastic">
            Je peux bouger dans ma catégorie. Une seule personne dans ce cas peut débloquer le
            regroupement d’un groupe entier.
          </span>
        </span>
      </label>

      {etat?.erreur ? (
        <p role="alert" className="text-sm text-alerte">
          {etat.erreur}
        </p>
      ) : null}

      <button type="submit" disabled={enCours} className={`${touchePrimaire} py-3.5 text-base`}>
        {enCours ? 'Envoi…' : 'Recevoir mon lien de connexion'}
      </button>
    </form>
  )
}
