import Link from 'next/link'
import { redirect } from 'next/navigation'
import { eq, and, asc, desc } from 'drizzle-orm'
import { db, groups, proposals, accords } from '@/lib/db'
import { participantCourant } from '@/lib/auth/courant'
import { libelleCategorie } from '@/lib/arena'
import { prochaineEtape, libelleEtape } from '@/lib/rounds/calendrier'
import { formaterTempsRestant, valeurTempsRestant } from '@/app/proposition/temps'
import { formaterPlace } from '@/app/accord/format'
import {
  Afficheur,
  Panneau,
  Legende,
  Ligne,
  Voyant,
  Coordonnee,
  touchePrimaire,
  toucheSecondaire,
  lienPanneau,
} from '@/components/bench'
import { deriverAffichagePlace } from './place'

export default async function MoiPage() {
  const participant = await participantCourant()
  if (!participant) redirect('/declarer')

  // Remonté hors du calcul de statut : la section « Mon groupe » en a besoin
  // pour proposer le bon point d'entrée — voir plus bas.
  const groupe = participant.groupId
    ? ((await db.query.groups.findFirst({ where: eq(groups.id, participant.groupId) })) ?? null)
    : null

  // Propositions en attente d'une réponse de ma part — jamais celles déjà
  // traitées : voir `app/proposition/[id]/etat.ts` pour pourquoi
  // `status === 'accepted'` seul ne suffirait pas à dire qu'un échange a eu
  // lieu (un accord peut ne jamais se conclure malgré une acceptation).
  const propositionsEnAttente = await db.query.proposals.findMany({
    where: and(eq(proposals.participantId, participant.id), eq(proposals.status, 'pending')),
    orderBy: [asc(proposals.expiresAt)],
  })
  const maintenant = new Date()

  // Accords conclus me concernant, les plus récents en premier.
  const mesAccords = await db.query.accords.findMany({
    where: eq(accords.participantId, participant.id),
    orderBy: [desc(accords.createdAt)],
  })

  const affichagePlace = deriverAffichagePlace(
    { porte: participant.porte, rang: participant.rang, place: participant.place },
    mesAccords,
  )

  const categorie = libelleCategorie(participant.categorie)

  // L'écran de l'instrument n'affiche qu'une valeur à la fois — c'est la règle
  // du monde retenu, et elle tranche ici une vraie question de priorité : une
  // proposition qui expire dans quelques heures prime sur une échéance de
  // calendrier située dans deux semaines. La plus urgente prend l'écran.
  const urgente = propositionsEnAttente[0] ?? null
  const etape = libelleEtape(prochaineEtape(maintenant))
  const ecran = urgente
    ? {
        etiquette: 'Réponse attendue',
        valeur: valeurTempsRestant(urgente.expiresAt, maintenant),
        // Les portes concernées ne sont pas répétées ici : le panneau « À
        // traiter », juste dessous, les affiche déjà. L'afficheur porte le
        // temps qui reste, le panneau porte ce qu'on te propose.
        detail: 'Sans réponse de ta part, l’échange n’aura pas lieu.',
      }
    : { etiquette: 'Prochaine échéance', valeur: etape.titre, detail: etape.detail }

  return (
    <div className="space-y-6">
      <header className="flex items-baseline justify-between gap-4">
        <h1 className="legende text-mastic">Mon espace</h1>
        <Legende>{categorie}</Legende>
      </header>

      <Afficheur etiquette={ecran.etiquette} valeur={ecran.valeur} detail={ecran.detail} />

      {/* L'unique touche orange de l'écran, et seulement quand une action est
          réellement attendue. C'est ce qui lui donne son sens : deux oranges
          sur une page, c'est zéro hiérarchie. */}
      {propositionsEnAttente.length > 0 ? (
        <Panneau etiquette="À traiter" accent>
          <ul>
            {propositionsEnAttente.map((p) => (
              <Ligne key={p.id}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <Voyant etat="action" />
                    <p className="chiffres mt-1.5 text-os">
                      Porte {p.fromPorte} → porte {p.toPorte}
                    </p>
                    <p className="mt-1 text-sm text-mastic">
                      {formaterTempsRestant(p.expiresAt, maintenant)}
                    </p>
                  </div>
                  <Link href={`/proposition/${p.id}`} className={touchePrimaire}>
                    Répondre
                  </Link>
                </div>
              </Ligne>
            ))}
          </ul>
        </Panneau>
      ) : null}

      <Panneau etiquette="Ma place">
        {affichagePlace.deuxBlocs ? (
          <div className="space-y-4">
            <div>
              <Legende>Ton billet indique</Legende>
              <div className="mt-1.5 text-mastic">
                <Coordonnee
                  categorie={categorie}
                  porte={affichagePlace.billet.porte}
                  rang={affichagePlace.billet.rang}
                  place={affichagePlace.billet.place}
                />
              </div>
            </div>
            <div>
              <Legende>Tu vas t’asseoir</Legende>
              <div className="mt-1.5">
                <Coordonnee
                  categorie={categorie}
                  porte={affichagePlace.ouSAsseoir.porte}
                  rang={affichagePlace.ouSAsseoir.rang}
                  place={affichagePlace.ouSAsseoir.place}
                  taille="grande"
                />
              </div>
            </div>
            <p className="text-sm text-mastic">
              Le billet ne change pas : c’est lui qui compte au contrôle à l’entrée.
            </p>
          </div>
        ) : (
          <Coordonnee
            categorie={categorie}
            porte={affichagePlace.billet.porte}
            rang={affichagePlace.billet.rang}
            place={affichagePlace.billet.place}
            taille="grande"
          />
        )}
      </Panneau>

      {/* L'ancienne section « Mon statut » a disparu : elle affichait du
          vocabulaire de base de données (« Verrouillé par un accord », « Solo
          flexible ») et répétait ce que cette section-ci dit déjà en clair. */}
      <Panneau etiquette="Mon groupe">
        {groupe ? (
          <div className="space-y-3">
            <p className="text-mastic">
              Code à partager sur Discord{' '}
              <span className="chiffres ml-1 select-all text-lg tracking-[0.3em] text-os">
                {groupe.code}
              </span>
            </p>
            <Link href={`/groupe/${groupe.code}`} className={`text-sm text-mastic ${lienPanneau}`}>
              Voir les membres et le plan des portes
            </Link>
            {/* Ce statut change matériellement le traitement par le moteur : il
                doit rester visible une fois dans un groupe, pas seulement en
                son absence — c'est la branche la plus fréquente. */}
            {participant.isFlexible ? (
              <p className="text-sm text-legende">
                Ta place t’est égale : le moteur peut te déplacer librement dans ta catégorie.
              </p>
            ) : null}
          </div>
        ) : participant.settledAt ? (
          <p className="text-mastic">
            Un accord t’engage déjà : tu ne peux plus rejoindre de groupe.
          </p>
        ) : (
          <div className="space-y-4">
            <p className="text-mastic">
              Tu viens avec des potes ? Crée un groupe et partage-leur son code, ou saisis celui
              qu’on t’a donné. C’est ce qui permet de viser la même porte que vous.
            </p>
            {/* Orange seulement s'il n'est pas déjà pris par une proposition à
                traiter : la règle est « une seule action qui engage par écran »,
                pas « une seule touche orange dans le fichier ». Sans ce
                basculement, un tableau de bord sans proposition n'avait aucun
                point focal — constaté au rendu. */}
            <Link
              href="/rejoindre"
              className={propositionsEnAttente.length > 0 ? toucheSecondaire : touchePrimaire}
            >
              Créer ou rejoindre un groupe
            </Link>
            <p className="text-sm text-legende">
              {participant.isFlexible
                ? 'Ta place t’est égale : tu peux débloquer le regroupement d’un groupe entier, même sans en faire partie.'
                : 'Tant que tu n’es dans aucun groupe, rien ne cherche à te rapprocher de qui que ce soit.'}
            </p>
          </div>
        )}
      </Panneau>

      <Panneau etiquette="Mes accords">
        {mesAccords.length > 0 ? (
          <ul>
            {mesAccords.map((a) => (
              <Ligne key={a.id}>
                <Voyant etat="fait" />
                <p className="chiffres mt-1.5 text-os">
                  {formaterPlace(a.assignedPorte, a.assignedRang, a.assignedPlace)}
                </p>
                <Link
                  href={`/accord/${a.id}`}
                  className={`mt-1 inline-block text-sm text-mastic ${lienPanneau}`}
                >
                  Voir l’accord
                </Link>
              </Ligne>
            ))}
          </ul>
        ) : (
          <p className="text-mastic">
            Aucun accord pour l’instant. C’est normal tant que les calculs n’ont pas tourné.
          </p>
        )}
      </Panneau>
    </div>
  )
}
