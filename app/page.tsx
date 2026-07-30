import { connection } from 'next/server'
import Link from 'next/link'
import { and, isNotNull } from 'drizzle-orm'
import { db, participants } from '@/lib/db'
import { positionsEffectives } from '@/lib/rounds/effective-position'
import { compterRegroupes, type ParticipantRegroupement } from '@/lib/home/regroupement'
import { prochaineEtape, libelleEtape } from '@/lib/rounds/calendrier'
import { Panneau, Legende, touchePrimaire, toucheSecondaire } from '@/components/bench'

/**
 * Deux requêtes agrégées, aucune route API (spec §9 : « le compteur de
 * l'accueil est rendu côté serveur, il ne passe par aucune route API »).
 * Seuls les DEUX NOMBRES renvoyés par cette fonction quittent la base :
 * jamais un email, un pseudo, une porte ou une place individuelle — rien
 * qui identifie qui que ce soit ne remonte jusqu'au JSX.
 *
 * `connection()` force le rendu dynamique. Sans lui, Next.js pré-rendrait
 * cette page une seule fois au build : aucun appel ci-dessous ne ressemble à
 * un `fetch`, seul signal que Next sache reconnaître pour éviter la
 * génération statique d'une page qui lit la base. Le compteur resterait
 * figé pour toujours à la valeur lue pendant `npm run build`, potentiellement
 * zéro. Vérifié : `npm run build` liste bien `/` en `ƒ` (dynamique), pas `○`
 * (statique) — voir le rapport de tâche.
 */
async function chargerCompteur(): Promise<{ declarees: number; regroupees: number }> {
  await connection()

  const [declarees, membresDeGroupe] = await Promise.all([
    db.$count(participants, isNotNull(participants.verifiedAt)),
    // Seuls les membres d'un groupe peuvent être « regroupés » — un solo,
    // flexible ou non, n'a personne avec qui l'être.
    db
      .select({
        id: participants.id,
        groupId: participants.groupId,
        categorie: participants.categorie,
      })
      .from(participants)
      .where(and(isNotNull(participants.verifiedAt), isNotNull(participants.groupId))),
  ])

  // Porte EFFECTIVE (celle d'un éventuel accord déjà exécuté), jamais la
  // porte déclarée sur le billet : sinon un échange réussi ne ferait jamais
  // progresser ce compte, et le compteur ne refléterait plus le travail du
  // site. Pas de filtre sur `settledAt` ici, volontairement — contrairement
  // à l'entrée d'un tour de matching (lib/rounds/run.ts) : les participants
  // déjà « settled » par un accord sont justement les réussites que ce
  // compteur existe pour montrer.
  const positions = await positionsEffectives(membresDeGroupe.map((m) => m.id))

  const donnees: ParticipantRegroupement[] = membresDeGroupe.flatMap((m) => {
    const position = positions.get(m.id)
    if (!position) return []
    return [
      { id: m.id, groupId: m.groupId, categorie: m.categorie, porteEffective: position.porte },
    ]
  })

  return { declarees, regroupees: compterRegroupes(donnees) }
}

export default async function Home() {
  const { declarees, regroupees } = await chargerCompteur()
  const etape = libelleEtape(prochaineEtape(new Date()))

  return (
    <div className="space-y-8">
      <header className="space-y-4">
        <Legende>Finale CS2 · dimanche 23 août 2026 · Accor Arena</Legende>
        <h1 className="text-2xl leading-tight text-os sm:text-3xl">
          Vous avez pris vos places chacun de votre côté.
          <br />
          Finissez par la même porte.
        </h1>
      </header>

      {/* L'argument de confiance mène, au lieu d'être enterré dans une page
          annexe : PRODUCT.md retient le mécanisme lui-même comme preuve
          principale, et l'audience est mixte — beaucoup de gens arrivent ici
          sans connaître personne. */}
      <Panneau>
        <p className="text-lg leading-relaxed text-os">
          Aucun billet ne change de main.
        </p>
        <p className="mt-3 leading-relaxed text-mastic">
          Le site ne transfère rien : il produit un accord entre deux ou trois personnes qui
          acceptent de s’asseoir à la place de l’autre, une fois à l’intérieur. Tu gardes ton
          billet, c’est lui qui compte au contrôle. On ne te demandera jamais ton QR code, ton
          numéro de billet, ni le moindre paiement.
        </p>
      </Panneau>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Link href="/declarer" className={`${touchePrimaire} flex-1 py-3.5 text-base`}>
          Déclarer ma place
        </Link>
        <Link href="/comment-ca-marche" className={`${toucheSecondaire} flex-1 py-3.5 text-base`}>
          Comment ça marche
        </Link>
      </div>

      <p className="text-sm leading-relaxed text-mastic">
        Tu viens seul et ta place t’est égale ?{' '}
        <Link
          href="/declarer?flexible=1"
          className="underline decoration-legende underline-offset-4 hover:text-os"
        >
          Déclare-toi souple
        </Link>{' '}
        — une seule personne dans ce cas peut débloquer le regroupement d’un groupe entier.
      </p>

      {/* Les deux compteurs et l'échéance : les cadrans du châssis. Ce sont de
          vraies valeurs lues en base, qui afficheront 0 et 0 au lancement — la
          formulation doit tenir debout dans ce cas-là aussi. */}
      <dl className="grid grid-cols-2 gap-3">
        <div className="encastre bg-chassis px-4 py-3">
          <dt className="legende text-legende">Places déclarées</dt>
          <dd className="chiffres mt-1.5 text-2xl text-ambre">{declarees}</dd>
        </div>
        <div className="encastre bg-chassis px-4 py-3">
          <dt className="legende text-legende">Déjà regroupées</dt>
          <dd className="chiffres mt-1.5 text-2xl text-ambre">{regroupees}</dd>
        </div>
      </dl>

      <div className="border-t border-arete/40 pt-5">
        <Legende>{etape.titre}</Legende>
        <p className="mt-2 text-sm leading-relaxed text-mastic">
          Les échanges se calculent par tours, pas au fil de l’eau. L’objectif est la même porte —
          pas des sièges collés, ça se règle sur place le jour J.
        </p>
      </div>
    </div>
  )
}
