import { DATE_PURGE } from '@/lib/arena'
import { lienPanneau } from '@/components/bench'

/**
 * Mentions RGPD — page statique, volontairement courte. Aucun accès base :
 * tout ce qu'elle affiche est soit du texte fixe, soit dérivé de
 * `DATE_PURGE` (constante de `lib/arena.ts`, jamais une date recopiée à la
 * main qui pourrait diverger de celle utilisée par le cron de purge) —
 * reformatée en français lisible (« 24 août 2026 »), pas la chaîne ISO brute.
 *
 * Le responsable du traitement ne peut pas être inventé : ni nom, ni
 * adresse email, ni raison sociale ne sont fournis nulle part dans le
 * projet. La section correspondante reste un emplacement visiblement à
 * compléter — signalé aussi dans le rapport de tâche.
 *
 * Le bandeau « Site non officiel… » vient du layout racine
 * (`app/layout.tsx`), rendu au-dessus de `{children}` : il apparaît donc ici
 * automatiquement, sans rien à faire dans ce fichier.
 */
const dateConservation = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'long',
  timeZone: 'Europe/Paris',
}).format(new Date(`${DATE_PURGE}T12:00:00Z`))

export default function MentionsPage() {
  return (
    <div className="space-y-8 font-sans">
      <h1 className="text-xl font-semibold">Mentions</h1>

      <section className="space-y-2">
        <h2 className="legende font-mono text-legende">Données collectées</h2>
        <p className="text-mastic">
          Adresse email, catégorie de billet, porte, rang et place déclarés, et pseudo facultatif
          — rien de plus.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="legende font-mono text-legende">Finalité</h2>
        <p className="text-mastic">
          Ces informations servent uniquement à proposer et exécuter des échanges de places entre
          spectateurs d&apos;une même catégorie, pour permettre à chacun de se retrouver dans la
          même porte que les gens avec qui il vient. Le site ne transfère aucun billet.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="legende font-mono text-legende">Conservation</h2>
        <p className="text-mastic">
          Les données sont conservées jusqu&apos;au {dateConservation}, puis supprimées
          intégralement et automatiquement — participants, groupes, propositions, accords et
          jetons de connexion. Rien n&apos;y survit.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="legende font-mono text-legende">Suppression sur demande</h2>
        <p className="text-mastic">
          Tu peux demander la suppression de tes données avant cette date, à tout moment et sans
          justification, en écrivant au responsable du traitement ci-dessous.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="legende font-mono text-legende">Responsable du traitement</h2>
        <p className="text-mastic">
          Ethan Huot, éditeur et responsable du traitement au sens du RGPD. Pour toute question
          ou demande de suppression :{' '}
          <a href="mailto:contact@opaza.fr" className={lienPanneau}>
            contact@opaza.fr
          </a>
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="legende font-mono text-legende">Aucun lien avec l&apos;organisateur</h2>
        <p className="text-mastic">
          Ce site est un projet indépendant. Il n&apos;a aucun lien avec l&apos;Esports World Cup,
          l&apos;ESL ou l&apos;Accor Arena, et ne les représente pas.
        </p>
      </section>
    </div>
  )
}
