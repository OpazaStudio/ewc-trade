import { notFound } from 'next/navigation'
import { eq, asc, inArray } from 'drizzle-orm'
import { db, accords, cycles, participants } from '@/lib/db'
import { participantCourant } from '@/lib/auth/courant'
import { libelleCategorie } from '@/lib/arena'
import { Afficheur, Panneau, Legende, Ligne } from '@/components/bench'
import { formaterPlace, libelleParticipant, formaterDateAccord } from '../format'

/** Même garde qu'`/proposition/[id]` : un id mal formé ferait échouer le cast
 * uuid côté Postgres (500) plutôt que rendre le 404 attendu. */
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function AccordPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  if (!RE_UUID.test(id)) return notFound()

  // Accessible aux seuls participants du cycle : non connecté, connecté mais
  // extérieur au cycle, ou id inexistant rendent tous un 404.
  const participant = await participantCourant()
  if (!participant) return notFound()

  const accord = await db.query.accords.findFirst({ where: eq(accords.id, id) })
  if (!accord) return notFound()

  // Tous les accords du même cycle — deux lignes, ou trois pour un cycle à
  // trois. Ordre stable (par id) : purement arbitraire mais déterministe,
  // pour que la numérotation « Participant N » ne change pas d'un chargement
  // à l'autre.
  const accordsDuCycle = await db.query.accords.findMany({
    where: eq(accords.cycleId, accord.cycleId),
    orderBy: [asc(accords.id)],
  })

  const moi = accordsDuCycle.find((a) => a.participantId === participant.id)
  if (!moi) return notFound()

  const cycle = await db.query.cycles.findFirst({ where: eq(cycles.id, accord.cycleId) })
  if (!cycle) {
    throw new Error(`Cycle ${accord.cycleId} introuvable pour l'accord ${id} : incohérence de données.`)
  }
  if (!cycle.resolvedAt) {
    // Un `accords` n'est créé que dans la même transaction qui pose
    // `cycles.resolvedAt` (voir `lib/rounds/respond.ts`) : ce cas ne devrait
    // jamais se produire. Le signaler plutôt que d'afficher une page sans date.
    throw new Error(`Cycle ${accord.cycleId} exécuté sans resolvedAt : incohérence de données.`)
  }

  const participantIds = accordsDuCycle.map((a) => a.participantId)
  const lignesParticipants = await db.query.participants.findMany({
    where: inArray(participants.id, participantIds),
    columns: { id: true, pseudo: true, email: true, porte: true, rang: true, place: true },
  })
  const parId = new Map(lignesParticipants.map((p) => [p.id, p]))

  const dateAccord = formaterDateAccord(cycle.resolvedAt)
  const autresParticipants = accordsDuCycle.filter((a) => a.participantId !== participant.id)
  // Numérotation stable (base 1) partagée par le bloc principal et la liste
  // de contacts : calculée une seule fois, sur l'ordre déjà fixé ci-dessus.
  const indexParAccordId = new Map(accordsDuCycle.map((a, i) => [a.id, i + 1]))

  return (
    <div className="space-y-10">
      <header className="space-y-3">
        <div className="flex items-baseline justify-between gap-4">
          <h1 className="legende text-mastic">Accord confirmé · {dateAccord}</h1>
          <Legende>{libelleCategorie(participant.categorie)}</Legende>
        </div>
        {/* L'afficheur porte la seule valeur que quelqu'un vient chercher ici :
            où il s'assoit. La date de conclusion est une métadonnée — elle a
            d'abord occupé cet emplacement, ce qui répondait à une question que
            personne ne se pose au moment de la résolution. */}
        <Afficheur
          etiquette="Tu t’assois"
          valeur={formaterPlace(moi.assignedPorte, moi.assignedRang, moi.assignedPlace)}
          detail={`Ton billet, lui, ne change pas : ${formaterPlace(participant.porte, participant.rang, participant.place)}. C’est lui que tu présentes au contrôle à l’entrée.`}
        />
      </header>

      <Panneau etiquette="Qui s’assoit où">
        <ul>
        {accordsDuCycle.map((a) => {
          const info = parId.get(a.participantId)
          const nom = libelleParticipant(info?.pseudo ?? null, indexParAccordId.get(a.id)!)
          const estMoi = a.participantId === participant.id
          const origine = info ? formaterPlace(info.porte, info.rang, info.place) : '—'
          const occupee = formaterPlace(a.assignedPorte, a.assignedRang, a.assignedPlace)

          return (
            <Ligne key={a.id}>
              <p className="text-os">
                {nom}
                {estMoi ? <span className="text-legende"> · toi</span> : null}
              </p>
              <p className="chiffres mt-1.5 text-sm text-mastic">
                {origine} <span className="text-legende">→</span>{' '}
                <span className="text-os">{occupee}</span>
              </p>
            </Ligne>
          )
        })}
        </ul>
      </Panneau>

      {/* L'argument de positionnement principal du produit, au moment où il
          compte le plus. Sur un panneau, une gravure — pas une boîte bordurée. */}
      <p className="border-l-2 border-arete pl-4 text-lg leading-relaxed text-os">
        Accord entre spectateurs. Aucun billet n’a été échangé.
      </p>

      {autresParticipants.length > 0 ? (
        <section className="space-y-2 border-t border-arete/40 pt-6">
          <Legende>Pour vous coordonner avant le jour J</Legende>
          <ul className="space-y-1 pt-2 text-sm text-mastic">
            {autresParticipants.map((a) => {
              const info = parId.get(a.participantId)
              if (!info) return null
              const nom = libelleParticipant(info.pseudo, indexParAccordId.get(a.id)!)
              return (
                <li key={a.id}>
                  {nom} — {info.email}
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
