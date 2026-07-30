import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { sql, eq } from 'drizzle-orm'
import * as schema from '@/lib/db/schema'
import { db } from '@/lib/db'
import { lancerTour } from '@/lib/rounds/run'

/**
 * L'enchaînement des trois tours — la propriété dont dépendent les deux
 * tiers du produit, et qui était cassée.
 *
 * Ce que ces tests protègent, mesuré avant correction :
 *
 *   apres_tour1 : J-14:done            (1 cycle, 2 propositions)
 *   tour2       : ÉCHEC sur l'insertion des propositions
 *   apres_echec : J-14:done, J-7:running
 *   relance     : ÉCHEC « Le tour J-7 est déjà en cours d'exécution »
 *   etat_final  : J-7:running          ← définitivement bloqué
 *
 * Une seule personne ne répondant pas au J-14 suffisait à emporter le J-7
 * en entier — sa proposition restait `pending` et violait
 * `proposals_une_seule_en_attente`. Avec 100 à 500 personnes, une réponse
 * manquante est certaine, pas probable. Et la console d'administration ne
 * permettait pas de s'en remettre : la seule issue était `psql`.
 */

async function reset() {
  await db.execute(sql`truncate table accords, proposals, cycles, rounds,
    magic_tokens, participants, groups restart identity cascade`)
}

const T0 = new Date('2026-08-09T10:00:00Z')
/** Sept jours plus tard : les propositions du J-14 (48 h) sont échues. */
const T_J7 = new Date('2026-08-16T10:00:00Z')

/**
 * Deux groupes verrouillés qui produisent un cycle à coup sûr : chacun a
 * une majorité derrière une porte et un isolé derrière l'autre, et les deux
 * portes sont croisées. Un jeu de données à égalité parfaite ne produirait
 * aucun cycle — et le test ne prouverait plus rien.
 */
async function semerDeuxGroupesEchangeables() {
  const groupe = async (code: string) => {
    const [g] = await db
      .insert(schema.groups)
      .values({ code, ownerId: '00000000-0000-0000-0000-000000000001', lockedAt: T0 })
      .returning()
    return g
  }
  const g1 = await groupe('AAAA')
  const g2 = await groupe('BBBB')

  await db.insert(schema.participants).values([
    { email: 'a@test.fr', categorie: 'GOLD', porte: 'K', rang: 1, place: 1, verifiedAt: T0, groupId: g1.id },
    { email: 'b@test.fr', categorie: 'GOLD', porte: 'K', rang: 2, place: 1, verifiedAt: T0, groupId: g1.id },
    { email: 'c@test.fr', categorie: 'GOLD', porte: 'O', rang: 3, place: 1, verifiedAt: T0, groupId: g1.id },
    { email: 'd@test.fr', categorie: 'GOLD', porte: 'O', rang: 4, place: 1, verifiedAt: T0, groupId: g2.id },
    { email: 'e@test.fr', categorie: 'GOLD', porte: 'O', rang: 5, place: 1, verifiedAt: T0, groupId: g2.id },
    { email: 'f@test.fr', categorie: 'GOLD', porte: 'K', rang: 6, place: 1, verifiedAt: T0, groupId: g2.id },
  ])
}

const statutTour = async (label: string) =>
  (await db.select().from(schema.rounds).where(eq(schema.rounds.label, label)))[0]?.status ?? null

const propositionsEnAttente = async () =>
  (await db.select().from(schema.proposals).where(eq(schema.proposals.status, 'pending'))).length

describe('enchaînement des tours', () => {
  beforeEach(reset)
  afterAll(reset)

  it('lance le tour suivant même si personne n’a répondu au précédent', async () => {
    await semerDeuxGroupesEchangeables()

    const tour1 = await lancerTour('J-14', T0)
    expect(tour1.propositions).toBeGreaterThan(0)
    expect(await propositionsEnAttente()).toBe(tour1.propositions)

    // Personne ne répond. Personne ne clique « Expirer les propositions
    // dépassées ». Le tour suivant arrive.
    const tour2 = await lancerTour('J-7', T_J7)

    expect(await statutTour('J-14')).toBe('done')
    expect(await statutTour('J-7')).toBe('done')
    expect(tour2.roundId).not.toBe(tour1.roundId)

    // Les propositions du premier tour ont été soldées, pas laissées en
    // travers : aucune ne reste `pending` en plus de celles du second tour.
    expect(await propositionsEnAttente()).toBe(tour2.propositions)
    const expirees = await db
      .select()
      .from(schema.proposals)
      .where(eq(schema.proposals.status, 'expired'))
    expect(expirees.length).toBe(tour1.propositions)
  })

  it('remet un tour en échec à « pending » pour qu’il reste relançable', async () => {
    await semerDeuxGroupesEchangeables()
    await lancerTour('J-14', T0)

    // Le cas qui reste hors de portée d'`expirerPropositions` : un tour
    // relancé AVANT l'échéance du précédent. Les propositions ne sont pas
    // échues, l'insertion viole l'index, la transaction tombe.
    await expect(lancerTour('J-7', T0)).rejects.toThrow()

    // Le point de la correction : le tour n'est pas resté bloqué.
    expect(await statutTour('J-7')).toBe('pending')

    // Et il repart, sans toucher à la base à la main.
    const relance = await lancerTour('J-7', T_J7)
    expect(relance.propositions).toBeGreaterThan(0)
    expect(await statutTour('J-7')).toBe('done')
  })

  it('laisse l’échec remonter jusqu’à l’appelant, jamais avalé', async () => {
    // La console d'administration doit continuer d'afficher « le tour n'a
    // pas pu être lancé » : libérer le tour n'est pas le réussir.
    await semerDeuxGroupesEchangeables()
    await lancerTour('J-14', T0)

    let messageRemonte: string | null = null
    try {
      await lancerTour('J-7', T0)
    } catch (erreur) {
      messageRemonte = (erreur as Error).message
    }
    expect(messageRemonte).toBeTruthy()
    expect(await statutTour('J-7')).toBe('pending')
  })

  it('refuse toujours de relancer un tour déjà terminé', async () => {
    // La libération ne doit pas ouvrir une brèche : un tour `done` reste
    // définitivement clos, sans quoi un second lancement créerait des
    // propositions concurrentes pour les mêmes personnes.
    await semerDeuxGroupesEchangeables()
    await lancerTour('J-14', T0)
    await expect(lancerTour('J-14', T0)).rejects.toThrow(/déjà été exécuté/)
    expect(await statutTour('J-14')).toBe('done')
  })
})
