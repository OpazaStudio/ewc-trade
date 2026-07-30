import { redirect } from 'next/navigation'
import { eq } from 'drizzle-orm'
import { db, groups } from '@/lib/db'
import { participantCourant } from '@/lib/auth/courant'
import { Panneau, Legende, Voyant, toucheSecondaire } from '@/components/bench'
import { creerGroupe } from '@/app/groupe/actions'
import { FormulaireRejoindre } from './FormulaireRejoindre'

/**
 * Message de confirmation après avoir quitté un groupe. Les trois cas se
 * disent différemment, et le troisième porte une information que la personne
 * qui part est la seule à pouvoir transmettre à ses potes.
 */
function messageSortie(
  sortie: string | undefined,
  proprietaire: string | undefined,
): string | null {
  switch (sortie) {
    case 'depart':
      return 'Tu es sorti du groupe. Tu peux en rejoindre un autre avec son code.'
    case 'dissolution':
      return 'Tu étais le dernier membre : le groupe a été dissous. Son code ne fonctionne plus.'
    case 'transmission':
      return proprietaire
        ? `Tu es sorti du groupe. Comme tu en étais propriétaire, ${proprietaire} a repris la main dessus — c’est à cette personne de le verrouiller désormais.`
        : 'Tu es sorti du groupe. Comme tu en étais propriétaire, le membre le plus ancien a repris la main dessus — c’est à cette personne de le verrouiller désormais.'
    default:
      return null
  }
}

export default async function RejoindrePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams
  const echecCreation = params.erreur === '1'
  const sortie = messageSortie(
    typeof params.sortie === 'string' ? params.sortie : undefined,
    typeof params.proprietaire === 'string' ? params.proprietaire : undefined,
  )

  const participant = await participantCourant()
  if (!participant) redirect('/declarer')

  // Déjà dans un groupe : direction son tableau de bord, pas la peine de
  // proposer d'en (re)créer un ou d'en rejoindre un autre par erreur.
  if (participant.groupId) {
    const groupeActuel = await db.query.groups.findFirst({
      where: eq(groups.id, participant.groupId),
    })
    if (groupeActuel) redirect(`/groupe/${groupeActuel.code}`)
  }

  if (participant.settledAt) {
    return (
      <div className="space-y-6">
        <h1 className="legende text-mastic">Se regrouper</h1>
        <Panneau>
          <Voyant etat="fait" libelle="Place réglée" />
          <p className="mt-2 text-mastic">
            Ta place est déjà réglée par un accord : tu ne peux plus rejoindre ni créer de groupe.
          </p>
        </Panneau>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <h1 className="legende text-mastic">Se regrouper</h1>

      {sortie ? (
        <Panneau>
          <Voyant etat="fait" libelle="C’est fait" />
          <p className="mt-2 leading-relaxed text-mastic">{sortie}</p>
        </Panneau>
      ) : null}

      {echecCreation ? (
        <div role="alert" className="encastre bg-chassis px-4 py-3">
          <Legende>Erreur</Legende>
          <p className="mt-1.5 text-sm text-alerte">
            Impossible de créer le groupe pour le moment, réessaie.
          </p>
        </div>
      ) : null}

      {/* L'orange revient au code : c'est le chemin le plus fréquent — une
          personne crée le groupe, les autres le rejoignent. Il vit dans
          `FormulaireRejoindre`, ce qui laisse « Créer un groupe » en touche
          secondaire et garde une seule action engageante sur l'écran. */}
      <Panneau etiquette="Rejoindre un groupe">
        <p className="mb-4 text-mastic">
          Un pote t’a donné un code à quatre lettres sur Discord ? Entre-le ici.
        </p>
        <FormulaireRejoindre />
      </Panneau>

      <Panneau etiquette="Ou créer le tien">
        <p className="mb-4 text-mastic">
          Tu deviens propriétaire du groupe et tu reçois un code à quatre lettres à partager. C’est
          à toi qu’il reviendra de le verrouiller quand tout le monde aura déclaré sa place.
        </p>
        <form action={creerGroupe}>
          <button type="submit" className={toucheSecondaire}>
            Créer un groupe
          </button>
        </form>
      </Panneau>

      <p className="text-sm leading-relaxed text-legende">
        On cherche à vous mettre dans la même porte, pas sur des sièges côte à côte — ça se règle
        sur place le jour J.
      </p>
    </div>
  )
}
