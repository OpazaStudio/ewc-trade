import Link from 'next/link'
import { notFound } from 'next/navigation'
import { eq, and, ne } from 'drizzle-orm'
import { db, proposals, cycles, accords, participants } from '@/lib/db'
import { participantCourant } from '@/lib/auth/courant'
import { libelleCategorie } from '@/lib/arena'
import { positionsEffectives } from '@/lib/rounds/effective-position'
import { formaterTempsRestant, valeurTempsRestant } from '../temps'
import { calculerImpactGroupe } from './impact-groupe'
import { deriverEtatProposition, type EtatProposition } from './etat'
import { Afficheur, Panneau, Legende, Voyant, lienPanneau } from '@/components/bench'
import { FormulaireReponse } from './FormulaireReponse'

/** Un id syntaxiquement invalide ferait échouer le cast uuid côté Postgres
 * (exception, donc une 500) plutôt que le 404 attendu pour « n'existe pas » —
 * même piège documenté dans `lib/rounds/effective-position.ts`. Vérifié
 * avant toute requête, pour que les trois cas (non connecté, pas
 * destinataire, id inexistant OU mal formé) rendent tous exactement un 404. */
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function PropositionPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  if (!RE_UUID.test(id)) return notFound()

  // Accessible au seul destinataire : non connecté, connecté mais pas
  // destinataire, ou id inexistant rendent tous un 404 — jamais un 403, qui
  // confirmerait l'existence de la proposition à un tiers.
  const participant = await participantCourant()
  if (!participant) return notFound()

  const proposal = await db.query.proposals.findFirst({ where: eq(proposals.id, id) })
  if (!proposal || proposal.participantId !== participant.id) return notFound()

  const cycle = await db.query.cycles.findFirst({ where: eq(cycles.id, proposal.cycleId) })
  if (!cycle) {
    // FK `proposals.cycleId → cycles.id` : ne devrait jamais arriver. Une
    // incohérence de données doit remonter bruyamment, pas se déguiser en
    // 404 (qui laisserait croire à un id invalide plutôt qu'à un bug).
    throw new Error(`Cycle ${proposal.cycleId} introuvable pour la proposition ${id} : incohérence de données.`)
  }

  const accord = await db.query.accords.findFirst({
    where: and(eq(accords.cycleId, cycle.id), eq(accords.participantId, participant.id)),
  })

  const etat = deriverEtatProposition({
    statutProposition: proposal.status,
    statutCycle: cycle.status,
    accordId: accord?.id ?? null,
  })

  let impact: { membresAvant: number; membresApres: number } | null = null
  if (etat.type === 'en_attente' && participant.groupId) {
    const autresMembres = await db.query.participants.findMany({
      where: and(eq(participants.groupId, participant.groupId), ne(participants.id, participant.id)),
      columns: { id: true, categorie: true },
    })
    // Position EFFECTIVE, pas déclarée : un coéquipier peut déjà avoir un
    // accord réglé d'un tour précédent (`settledAt` non nul) sans avoir
    // quitté le groupe — `settledAt` le sort du matching mais ne touche ni
    // `groupId` ni `participants.porte`. Compter sa porte déclarée dirait
    // « déjà là-bas » ou « pas encore là » à tort. Voir
    // `lib/rounds/effective-position.ts` (même fonction que le moteur de
    // matching, tâche 12).
    const positions = await positionsEffectives(autresMembres.map((m) => m.id))
    const membresPositionEffective = autresMembres.map((m) => {
      const position = positions.get(m.id)
      if (!position) {
        throw new Error(`Coéquipier ${m.id} sans position effective : incohérence de données.`)
      }
      return { categorie: m.categorie, porte: position.porte }
    })
    impact = calculerImpactGroupe(membresPositionEffective, participant.categorie, proposal.toPorte)
  }

  const enAttente = etat.type === 'en_attente'
  // Une seule lecture de l'horloge par rendu : l'afficheur et sa ligne de
  // détail décrivent la même échéance, ils ne doivent pas pouvoir tomber de
  // part et d'autre d'une bascule de minute.
  const maintenant = new Date()

  return (
    <div className="space-y-6">
      <header className="flex items-baseline justify-between gap-4">
        <h1 className="legende text-mastic">Proposition d’échange</h1>
        <Legende>{libelleCategorie(participant.categorie)}</Legende>
      </header>

      {/* Le chrono occupe l'écran de l'instrument. L'audit relevait qu'il était
          rendu en texte courant, identique à n'importe quelle autre phrase,
          alors que c'est l'information la plus actionnable du produit. */}
      {enAttente ? (
        <Afficheur
          id="chrono-proposition"
          etiquette="Temps restant"
          valeur={valeurTempsRestant(proposal.expiresAt, maintenant)}
          detail={`${formaterTempsRestant(proposal.expiresAt, maintenant)} Sans réponse de ta part, l’échange n’aura pas lieu.`}
        />
      ) : null}

      <Panneau>
        <Legende>{enAttente ? 'On te propose' : 'Il t’était proposé'}</Legende>
        <p id="termes-proposition" className="chiffres mt-3 text-2xl leading-tight text-mastic">
          Porte {proposal.fromPorte} <span className="text-legende">→</span>{' '}
          <span className="text-os">porte {proposal.toPorte}</span>
        </p>
        <p className="mt-3 leading-relaxed text-mastic">
          Ta place reste la même sur ton billet. Seul l’endroit où tu t’assois change, une fois à
          l’intérieur.
        </p>
      </Panneau>

      {enAttente ? (
        <>
          {cycle.length === 3 ? (
            <div role="note" className="border-l-2 border-os pl-4">
              <p className="text-sm leading-relaxed text-mastic">
                Cet échange implique <strong className="text-os">trois personnes</strong>. Il ne se
                fait que si toutes les trois acceptent — un seul refus l’annule entièrement, et ta
                place actuelle ne change pas.
              </p>
            </div>
          ) : null}

          <Panneau etiquette="Effet sur ton groupe">
            {impact ? (
              <p className="chiffres text-os">
                {impact.membresAvant} <span className="text-legende">→</span>{' '}
                {impact.membresApres} personne{impact.membresApres > 1 ? 's' : ''} en porte{' '}
                {proposal.toPorte}
              </p>
            ) : (
              <p className="text-mastic">
                Tu ne fais partie d’aucun groupe : cet échange ne concerne que ta place.
              </p>
            )}
          </Panneau>

          {/* La réassurance était en `text-legende`, mesurée à 4.18:1 —
              le texte le plus faible du site, sur la page la plus tendue.
              Elle passe en `mastic` (≈8:1) et gagne un filet qui la porte. */}
          <p className="border-l-2 border-arete pl-4 text-sm leading-relaxed text-mastic">
            Aucun contact n’est communiqué à ce stade. Il ne le sera que si l’échange est confirmé
            par tout le monde.
          </p>

          <FormulaireReponse
            proposalId={proposal.id}
            describedBy="termes-proposition chrono-proposition"
          />
        </>
      ) : (
        <Panneau>
          <Voyant etat={etat.type === 'accepte_confirme' ? 'fait' : 'annule'} />
          <p className="mt-2 leading-relaxed text-os">{messageEtatResolu(etat)}</p>
          {etat.type === 'accepte_confirme' ? (
            <Link
              href={`/accord/${etat.accordId}`}
              className={`mt-3 inline-block text-sm text-mastic ${lienPanneau}`}
            >
              Voir la page de l’accord
            </Link>
          ) : null}
        </Panneau>
      )}
    </div>
  )
}

function messageEtatResolu(etat: EtatProposition): string {
  switch (etat.type) {
    case 'en_attente':
      return ''
    case 'accepte_en_attente':
      return "Tu as accepté cette proposition. En attente de la réponse des autres participants de l'échange — ta place actuelle ne change pas tant que ce n'est pas fait."
    case 'accepte_confirme':
      return 'Échange confirmé : tout le monde a accepté.'
    case 'accepte_annule':
      return "Tu avais accepté, mais cet échange n'aura pas lieu. Ta place actuelle n'a pas changé."
    case 'refusee':
      return "Cette proposition a été refusée. Ta place actuelle n'a pas changé."
    case 'expiree':
      return "Cette proposition a expiré. Ta place actuelle n'a pas changé."
  }
}
