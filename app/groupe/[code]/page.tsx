import { notFound, redirect } from 'next/navigation'
import { eq, asc } from 'drizzle-orm'
import { db, groups, participants } from '@/lib/db'
import { participantCourant } from '@/lib/auth/courant'
import { normaliserCode } from '@/lib/groups/code'
import { diagnostiquer, type MembreDiagnostic } from '@/lib/groups/diagnostic'
import { libelleCategorie } from '@/lib/arena'
import { PlanPortes, compterMembresParPorte, choisirPorteCible } from '@/components/PlanPortes'
import { Panneau, Legende, Ligne, Voyant, Coordonnee } from '@/components/bench'
import { ControlesProprietaire } from './ControlesProprietaire'
import { QuitterGroupe } from './QuitterGroupe'

export default async function GroupePage({
  params,
}: {
  params: Promise<{ code: string }>
}) {
  const { code } = await params

  const participant = await participantCourant()
  if (!participant) redirect('/declarer')

  const codeNormalise = normaliserCode(code)
  if (!codeNormalise) return notFound()

  const groupe = await db.query.groups.findFirst({ where: eq(groups.code, codeNormalise) })
  if (!groupe) return notFound()

  // Réservé aux membres : le code circule sur Discord, mais la liste des
  // membres (même sans email) ne s'affiche qu'à qui a effectivement rejoint.
  if (participant.groupId !== groupe.id) redirect('/rejoindre')

  const membres = await db.query.participants.findMany({
    where: eq(participants.groupId, groupe.id),
    columns: {
      id: true,
      pseudo: true,
      categorie: true,
      porte: true,
      rang: true,
      place: true,
    },
    orderBy: [asc(participants.createdAt), asc(participants.id)],
  })

  const membresDiagnostic: MembreDiagnostic[] = membres.map((m) => ({
    id: m.id,
    pseudo: m.pseudo,
    categorie: m.categorie,
    porte: m.porte,
    rang: m.rang,
    place: m.place,
  }))
  const diagnostic = diagnostiquer(membresDiagnostic)

  const estProprietaire = groupe.ownerId === participant.id
  const verrouille = groupe.lockedAt !== null

  /**
   * Qui héritera du groupe si la personne connectée le quitte, ou `null` s'il
   * ne resterait personne — auquel cas le groupe serait dissous.
   *
   * `membres` est déjà trié par ancienneté (`createdAt` puis `id`), le même
   * ordre que celui appliqué côté service : l'héritier est donc simplement le
   * premier de la liste affichée qui n'est pas soi. Le libellé reprend celui de
   * la liste, parce que le pseudo est optionnel — sans ça, un membre sans
   * pseudo serait indistinguable de « plus aucun membre », et l'interface
   * annoncerait une dissolution qui n'aura pas lieu.
   */
  const indexHeritier = membres.findIndex((m) => m.id !== participant.id)
  const heritier =
    indexHeritier === -1
      ? null
      : (membres[indexHeritier].pseudo ?? `Participant ${indexHeritier + 1}`)

  return (
    <div className="space-y-6">
      <header className="flex items-baseline justify-between gap-4">
        <h1 className="legende text-mastic">Ton groupe</h1>
        <Legende>{membres.length} membre{membres.length > 1 ? 's' : ''}</Legende>
      </header>

      {/* Le code est la seule donnée que le groupe existe pour diffuser :
          il occupe l'afficheur, en grand, sélectionnable d'un seul clic. */}
      <div className="encastre bg-chassis px-4 py-4">
        <Legende>Code à partager sur Discord</Legende>
        <p className="chiffres mt-2 select-all text-center text-3xl tracking-[0.3em] text-ambre">
          {groupe.code}
        </p>
      </div>

      {verrouille ? (
        <Panneau>
          <Voyant etat="fait" libelle="Groupe verrouillé" />
          <p className="mt-2 text-sm text-mastic">
            Vos places entrent dans le prochain tour. Vous n’avez plus rien à faire.
          </p>
        </Panneau>
      ) : (
        // Volontairement sans `accent` : l'orange revient à la touche qui
        // verrouille, plus bas. Un anneau orange ici et un bouton orange là
        // feraient deux points focaux pour une seule action.
        <Panneau>
          <Voyant etat="attente" libelle="Pas encore verrouillé" />
          <p className="mt-2 text-sm text-mastic">
            Votre groupe n’entrera pas dans le prochain tour tant qu’il n’est pas verrouillé.
          </p>
        </Panneau>
      )}

      <Panneau etiquette="Membres">
        <ul>
          {membres.map((m, index) => (
            <Ligne key={m.id}>
              <p className="text-os">
                {m.pseudo ?? `Participant ${index + 1}`}
                {m.id === groupe.ownerId ? (
                  <span className="text-legende"> · propriétaire</span>
                ) : null}
                {m.id === participant.id ? <span className="text-legende"> · toi</span> : null}
              </p>
              <div className="mt-1 text-sm">
                <Coordonnee
                  categorie={libelleCategorie(m.categorie)}
                  porte={m.porte}
                  rang={m.rang}
                  place={m.place}
                />
              </div>
            </Ligne>
          ))}
        </ul>
      </Panneau>

      {diagnostic.messages.length > 0 ? (
        <Panneau etiquette="Diagnostic">
          <ul className="space-y-2 text-sm leading-relaxed text-mastic">
            {diagnostic.messages.map((message, index) => (
              <li key={index}>{message}</li>
            ))}
          </ul>
        </Panneau>
      ) : null}

      {diagnostic.parCategorie.length > 0 ? (
        <Panneau etiquette="Plan des portes">
          <div className="space-y-6">
            {diagnostic.parCategorie.map((ligne) => {
              const membresCategorie = membresDiagnostic.filter(
                (m) => m.categorie === ligne.categorie,
              )
              return (
                // `aria-label` toujours posé (pas seulement si plusieurs catégories) : associe
                // programmatiquement le nom de la catégorie au schéma qui suit, sans quoi deux
                // schémas Or/Argent seraient lus par un lecteur d'écran avec un libellé quasi
                // identique, sans moyen de les distinguer.
                <section
                  key={ligne.categorie}
                  aria-label={`Plan des portes — ${libelleCategorie(ligne.categorie)}`}
                >
                  {diagnostic.categoriesMultiples ? (
                    <div className="mb-2">
                      <Legende>{libelleCategorie(ligne.categorie)}</Legende>
                    </div>
                  ) : null}
                  <PlanPortes
                    portesOccupees={compterMembresParPorte(membresCategorie)}
                    porteCible={choisirPorteCible(ligne, groupe.preferredPorte)}
                  />
                </section>
              )
            })}
          </div>
        </Panneau>
      ) : null}

      {estProprietaire ? (
        <ControlesProprietaire
          groupId={groupe.id}
          preferredPorte={groupe.preferredPorte}
          verrouille={verrouille}
        />
      ) : null}

      {!verrouille ? (
        <QuitterGroupe estProprietaire={estProprietaire} heritier={heritier} />
      ) : null}
    </div>
  )
}
