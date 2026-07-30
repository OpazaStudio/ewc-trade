import Link from 'next/link'
import { Panneau, Legende, Afficheur, toucheSecondaire } from '@/components/bench'
import { prochaineEtape, libelleEtape } from '@/lib/rounds/calendrier'

/**
 * L'écran qui suit immédiatement le seul geste d'engagement d'un nouveau
 * venu. Il était nu : deux phrases puis deux tiers d'écran vide, sans lien ni
 * repère — un creux placé au pire endroit du parcours, relevé à l'audit puis
 * confirmé par la revue de finition.
 *
 * La page est statique : `prochaineEtape` est donc évaluée au build. C'est
 * acceptable ici parce qu'elle ne sert qu'à situer l'attente et ne décide de
 * rien. Le tableau de bord, lui, la recalcule à chaque requête.
 */
export default function DeclarerEnvoyePage() {
  const etape = libelleEtape(prochaineEtape(new Date()))

  return (
    <div className="space-y-6">
      <h1 className="legende text-mastic">Lien envoyé</h1>

      <Afficheur
        etiquette="À faire maintenant"
        valeur="Ouvre tes emails"
        detail="Le lien de connexion est valable 30 minutes. Il n’y a pas de mot de passe à retenir : c’est ce lien qui te connecte."
      />

      <Panneau etiquette="Ensuite">
        <ol className="space-y-3 text-mastic">
          <li>
            <span aria-hidden="true" className="mr-2 text-legende">
              1
            </span>
            Clique le lien reçu — tu arrives sur ton espace.
          </li>
          <li>
            <span aria-hidden="true" className="mr-2 text-legende">
              2
            </span>
            Crée un groupe et partage son code à tes potes, ou saisis le code qu’on t’a donné.
          </li>
          <li>
            <span aria-hidden="true" className="mr-2 text-legende">
              3
            </span>
            Verrouille le groupe, puis attends. {etape.titre}.
          </li>
        </ol>
      </Panneau>

      <div className="space-y-3">
        <Legende>Rien reçu ?</Legende>
        <p className="text-sm leading-relaxed text-mastic">
          Regarde dans les indésirables. Si le lien n’arrive vraiment pas, redemande-en un — ta
          déclaration précédente n’est pas perdue.
        </p>
        <Link href="/declarer" className={toucheSecondaire}>
          Redemander un lien
        </Link>
      </div>
    </div>
  )
}
