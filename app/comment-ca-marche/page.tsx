import Link from 'next/link'
import { touchePrimaire, toucheSecondaire } from '@/components/bench'
import { ROUNDS, DATE_EVENEMENT, DATE_RECAP } from '@/lib/arena'

/**
 * Page d'explication du fonctionnement. Les dates viennent de `lib/arena.ts`
 * et ne sont jamais recopiées à la main : un décalage entre ce qui est
 * annoncé ici et ce que fait le moteur serait invisible et trompeur.
 */

const formatLong = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})

function jour(iso: string): string {
  return formatLong.format(new Date(`${iso}T12:00:00Z`))
}

export default function CommentCaMarchePage() {
  return (
    // `font-sans` : Archivo pour les paragraphes. Le mono est la voix de
    // l'instrument, mais neuf sections de prose en chasse fixe fatiguent — et
    // c'est la compréhension qu'on cherche à améliorer, pas la cohérence
    // formelle pour elle-même. Titres et légendes restent en mono.
    <div className="space-y-10 font-sans">
      <header className="space-y-3">
        <h1 className="font-mono text-2xl">Comment ça marche</h1>
        <p className="text-mastic">
          Vous avez acheté vos places chacun de votre côté et vous voilà éparpillés dans la salle.
          Ce site met en relation des gens qui acceptent de s’asseoir à la place de l’autre, pour
          que vous finissiez tous dans la même porte.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="font-mono text-lg text-os">Aucun billet ne change de main</h2>
        <p className="text-mastic">
          C’est le point le plus important, et c’est ce qui rend le procédé sûr. Personne
          n’envoie, ne transfère ni ne revend quoi que ce soit. Vous gardez votre billet, celui
          que vous présentez au contrôle à l’entrée. Ce que le site produit, c’est un simple
          accord entre deux ou trois personnes qui ont convenu d’échanger leurs sièges une fois
          à l’intérieur.
        </p>
        <p className="text-mastic">
          C’est pour ça qu’on ne vous demande jamais votre QR code, votre numéro de billet, ni
          la moindre pièce jointe. Rien de valeur ne passe par ici, donc il n’y a rien à voler.
        </p>
      </section>

      <section className="space-y-4">
        <h2 className="font-mono text-lg text-os">Ce que vous avez à faire</h2>
        <ol className="space-y-4">
          <li className="border-l-2 border-arete pl-4">
            <p className="font-mono text-os"><span aria-hidden="true" className="mr-2 text-legende">1</span>Déclarez votre place</p>
            <p className="text-mastic">
              Votre catégorie, votre porte, votre rang, votre siège, et une adresse email. Rien
              d’autre : ni nom, ni téléphone. Vous recevez un lien de connexion, il n’y a pas de
              mot de passe à retenir.
            </p>
          </li>
          <li className="border-l-2 border-arete pl-4">
            <p className="font-mono text-os"><span aria-hidden="true" className="mr-2 text-legende">2</span>Créez un groupe, ou rejoignez celui d’un pote</p>
            <p className="text-mastic">
              Le groupe reçoit un code à quatre lettres. Partagez-le sur Discord, chacun déclare
              sa place et entre le code. C’est ce qui nous dit qui doit finir avec qui.
            </p>
          </li>
          <li className="border-l-2 border-arete pl-4">
            <p className="font-mono text-os"><span aria-hidden="true" className="mr-2 text-legende">3</span>Verrouillez le groupe, puis attendez</p>
            <p className="text-mastic">
              Tant qu’un groupe n’est pas verrouillé, il n’entre pas dans les calculs : on
              considère que des membres peuvent encore arriver. Une fois verrouillé, vous n’avez
              plus rien à faire — vous recevrez une proposition par email s’il y en a une.
            </p>
          </li>
        </ol>
      </section>

      <section className="space-y-3">
        <h2 className="font-mono text-lg text-os">Vous venez seul ? Vous êtes précieux</h2>
        <p className="text-mastic">
          Si votre place vous est égale, cochez-le en la déclarant. Vous n’avez rien d’autre à
          faire que d’accepter une proposition si elle arrive, et chaque personne souple débloque
          un regroupement pour un groupe entier. Sans vous, beaucoup d’échanges seraient
          impossibles.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-mono text-lg text-os">Les échanges se calculent en trois tours</h2>
        <p className="text-mastic">
          Pas au fil de l’eau. Si on appariait les gens dès leur inscription, deux personnes se
          bloqueraient mutuellement très tôt et empêcheraient des échanges à trois plus riches.
          Un seul calcul global à chaque tour replace beaucoup plus de monde.
        </p>
        <ul className="space-y-2">
          {ROUNDS.map((r) => (
            <li key={r.label} className="rounded-touche border border-arete/40 px-3 py-2">
              <span className="font-medium">{jour(r.date)}</span>
              <span className="text-mastic">
                {' '}
                — vous avez {r.delaiHeures} h pour répondre
              </span>
            </li>
          ))}
        </ul>
        <p className="text-mastic">
          Une proposition n’aboutit que si <em>toutes</em> les personnes concernées acceptent. Un
          seul refus l’annule entièrement, et personne n’est pénalisé pour autant : ceux qui
          avaient accepté repartent intacts au tour suivant.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-mono text-lg text-os">Ce qu’on vise, et ce qu’on ne promet pas</h2>
        <p className="text-mastic">
          L’objectif est de vous réunir <strong>dans la même porte</strong>. Pas d’obtenir des
          sièges collés — et il vaut mieux le dire franchement.
        </p>
        <p className="text-mastic">
          La salle accueille plus de vingt mille personnes et l’immense majorité ne mettra jamais
          les pieds sur ce site. Chercher des sièges consécutifs disponibles serait donc vain.
          En revanche, une fois que vous êtes tous dans la même porte, se décaler d’un siège se
          règle en dix secondes de conversation avec un voisin le jour même. Ce site prépare ce
          moment, il ne le remplace pas.
        </p>
        <p className="text-mastic">
          Un regroupement partiel est un résultat normal. Si vous êtes quatre et qu’on n’en
          réunit que trois, on vous le dira tel quel, sans arrondir.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-mono text-lg text-os">Un échange ne franchit jamais une catégorie</h2>
        <p className="text-mastic">
          Or avec Or, Argent avec Argent, Bronze avec Bronze. C’est une règle absolue, vérifiée à
          chaque étape. Si votre groupe mélange les catégories, les sous-groupes ne pourront
          jamais être réunis entre eux — votre tableau de bord vous le dira dès le départ plutôt
          que de vous laisser espérer.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-mono text-lg text-os">Le jour J</h2>
        <p className="text-mastic">
          Le {jour(DATE_RECAP)}, vous recevez un récapitulatif : la place inscrite sur votre
          billet, celle où vous asseoir, où sont vos potes, un point de rendez-vous, et la phrase
          à dire à votre voisin si vous voulez encore vous rapprocher d’un siège.
        </p>
        <p className="text-mastic">
          Le {jour(DATE_EVENEMENT)}, présentez votre billet au contrôle comme d’habitude : c’est
          lui qui compte à l’entrée. Ce n’est qu’une fois à l’intérieur que vous rejoignez la
          place convenue.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-mono text-lg text-os">Il n’est jamais question d’argent</h2>
        <p className="text-mastic">
          Aucun prix, aucun paiement, aucune compensation. Un échange se fait à catégorie égale,
          donc personne n’y gagne ni n’y perd autre chose qu’une meilleure soirée entre potes.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-mono text-lg text-os">Vos données</h2>
        <p className="text-mastic">
          On collecte le strict minimum et l’ensemble de la base est effacé au lendemain de
          l’événement. Le détail est sur la page{' '}
          <Link href="/mentions" className="underline">
            mentions
          </Link>
          .
        </p>
      </section>

      <div className="flex flex-wrap gap-3 border-t border-arete/40 pt-6">
        <Link
          href="/declarer"
          className={touchePrimaire}
        >
          Déclarer ma place
        </Link>
        <Link href="/moi" className={toucheSecondaire}>
          Mon espace
        </Link>
      </div>
    </div>
  )
}
