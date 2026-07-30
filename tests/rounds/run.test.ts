import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { sql, eq } from 'drizzle-orm'
import * as schema from '@/lib/db/schema'
import * as engineModule from '@/lib/matching/engine'
import { lancerTour } from '@/lib/rounds/run'
import { urlBaseDeTest } from '../setup/url-base-de-test'

const client = postgres(urlBaseDeTest())
const db = drizzle(client, { schema })

async function reset() {
  await db.execute(sql`truncate table accords, proposals, cycles, rounds,
    magic_tokens, participants, groups restart identity cascade`)
}

/**
 * Même logique que `tests/groups/actions.test.ts` et
 * `tests/rounds/effective-position.test.ts` : un compteur croissant pour
 * `rang`, jamais remis à zéro entre les tests — suffisant pour garantir
 * l'unicité de `(categorie, porte, rang, place)` dès que plusieurs
 * participants coexistent sur la même porte dans un même test.
 */
let compteurRang = 0

async function creerParticipant(over: Partial<typeof schema.participants.$inferInsert> = {}) {
  compteurRang += 1
  const [p] = await db.insert(schema.participants).values({
    email: `${Math.random().toString(36).slice(2)}@test.fr`,
    categorie: 'GOLD', porte: 'O', rang: compteurRang, place: 1,
    verifiedAt: new Date(),
    ...over,
  }).returning()
  return p
}

/**
 * Groupe verrouillé (état normal, éligible) avec ses membres. Le premier
 * membre sert de propriétaire (`groups.owner_id` non nul) puis se voit
 * rattaché au groupe une fois celui-ci créé — même ordre d'écriture que
 * `lib/groups/service.ts#creerGroupePour`, imposé par la dépendance
 * circulaire documentée en spec §6.1 (créer le participant, puis le groupe,
 * puis rattacher le participant).
 */
async function creerGroupeAvecMembres(
  specs: Partial<typeof schema.participants.$inferInsert>[],
  overGroupe: Partial<typeof schema.groups.$inferInsert> = {},
) {
  const premierCru = await creerParticipant(specs[0])
  const [groupe] = await db.insert(schema.groups).values({
    code: `G${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    ownerId: premierCru.id,
    lockedAt: new Date(),
    ...overGroupe,
  }).returning()

  const [premier] = await db.update(schema.participants)
    .set({ groupId: groupe.id })
    .where(eq(schema.participants.id, premierCru.id))
    .returning()

  const reste = []
  for (const spec of specs.slice(1)) {
    reste.push(await creerParticipant({ groupId: groupe.id, ...spec }))
  }

  return { groupe, membres: [premier, ...reste] }
}

/**
 * Scénario canonique réutilisé par la plupart des tests d'éligibilité :
 * deux groupes verrouillés de deux membres chacun, aux portes préférées
 * opposées, qui se traduisent par un échange direct (un cycle de longueur
 * 2) une fois passés dans le moteur.
 *
 * G1 (préfère K) : a1 en O, a2 en K → cible K (préférée, a2 déjà là) →
 *   a1 demande O→K.
 * G2 (préfère O) : b1 en O, b2 en K → cible O (préférée, b1 déjà là) →
 *   b2 demande K→O.
 * a1 et b2 s'échangent directement (étape 3a du moteur) ; a2 et b1, déjà à
 * leur cible, ne bougent pas et n'apparaissent dans aucune proposition.
 *
 * `overA1` permet de casser l'éligibilité d'a1 spécifiquement (non vérifié,
 * settled…) pour vérifier qu'il est bien exclu — auquel cas la demande de
 * b2 reste orpheline (aucun joker dans ce scénario) et le résultat attendu
 * est zéro cycle.
 */
async function creerEchangeDirect(overA1: Partial<typeof schema.participants.$inferInsert> = {}) {
  const g1 = await creerGroupeAvecMembres(
    [{ porte: 'O', ...overA1 }, { porte: 'K' }],
    { preferredPorte: 'K' },
  )
  const g2 = await creerGroupeAvecMembres(
    [{ porte: 'O' }, { porte: 'K' }],
    { preferredPorte: 'O' },
  )
  const [a1, a2] = g1.membres
  const [b1, b2] = g2.membres
  return { g1: g1.groupe, g2: g2.groupe, a1, a2, b1, b2 }
}

/**
 * Trois groupes de deux membres dont les demandes s'enchaînent en cycle à
 * trois : m1 (O→K), m3 (K→M), m5 (M→O). Aucun échange direct n'existe
 * (aucune paire de demandes réciproques), donc le moteur ne peut les
 * satisfaire qu'via un cycle à trois (étape 4) — ce qui produit exactement
 * un cycle de longueur 3, donc trois propositions.
 */
async function creerCycleATrois() {
  const g1 = await creerGroupeAvecMembres([{ porte: 'O' }, { porte: 'K' }], { preferredPorte: 'K' })
  const g2 = await creerGroupeAvecMembres([{ porte: 'K' }, { porte: 'M' }], { preferredPorte: 'M' })
  const g3 = await creerGroupeAvecMembres([{ porte: 'M' }, { porte: 'O' }], { preferredPorte: 'O' })
  return { g1: g1.groupe, g2: g2.groupe, g3: g3.groupe, m1: g1.membres[0], m3: g2.membres[0], m5: g3.membres[0] }
}

/**
 * Un accord antérieur pour `participantId`, hors de tout tour réel utilisé
 * par les tests (label `ANCIEN`, invisible à `lancerTour('J-14'|'J-7'|'J-3')`
 * qui ne cherche que sur son propre label). `contrepartie` et le siège
 * assigné n'ont aucun rapport avec la logique testée : ce sont des
 * contraintes de clé étrangère / d'unicité à satisfaire. `compteurSiege`
 * garantit un siège distinct à chaque appel, y compris plusieurs fois dans
 * le même test (`accords_siege_occupe_key` est unique tous participants
 * confondus).
 */
let compteurSiege = 0

async function creerAccordAnterieur(
  participantId: string,
  over: Partial<typeof schema.accords.$inferInsert> = {},
) {
  compteurSiege += 1
  const [rAncien] = await db.insert(schema.rounds)
    .values({ label: 'ANCIEN', scheduledFor: '2026-08-02', status: 'done' }).returning()
  const [cycleAncien] = await db.insert(schema.cycles)
    .values({ roundId: rAncien.id, length: 2 }).returning()
  const contrepartie = await creerParticipant()
  const [accord] = await db.insert(schema.accords).values({
    cycleId: cycleAncien.id,
    participantId,
    takesSeatFrom: contrepartie.id,
    assignedPorte: 'K', assignedRang: compteurSiege, assignedPlace: 1,
    ...over,
  }).returning()
  return accord
}

/**
 * Une proposition déjà `pending` pour `participantId`, issue d'un tour
 * antérieur (label `ANCIEN`, même logique d'isolation que ci-dessus). Sert
 * uniquement à mettre `proposals_une_seule_en_attente` en position d'être
 * violé par un nouveau tour qui recalculerait, à tort, une seconde
 * proposition pour la même personne.
 */
async function creerPropositionAnterieure(
  participantId: string,
  over: Partial<typeof schema.proposals.$inferInsert> = {},
) {
  const [rAncien] = await db.insert(schema.rounds)
    .values({ label: 'ANCIEN', scheduledFor: '2026-08-02', status: 'done' }).returning()
  const [cycleAncien] = await db.insert(schema.cycles)
    .values({ roundId: rAncien.id, length: 2 }).returning()
  const [proposition] = await db.insert(schema.proposals).values({
    cycleId: cycleAncien.id,
    participantId,
    fromPorte: 'O', toPorte: 'X',
    expiresAt: new Date('2099-01-01'),
    ...over,
  }).returning()
  return proposition
}

beforeEach(reset)
afterEach(() => vi.restoreAllMocks())
afterAll(async () => { await client.end() })

describe('lancerTour', () => {
  it('ignore les participants non vérifiés', async () => {
    await creerEchangeDirect({ verifiedAt: null })

    const resultat = await lancerTour('J-14', new Date('2026-08-09T10:00:00Z'))

    expect(resultat.cycles).toBe(0)
    expect(resultat.propositions).toBe(0)
    const propositions = await db.select().from(schema.proposals)
    expect(propositions).toHaveLength(0)
  })

  it('ignore les participants settled', async () => {
    await creerEchangeDirect({ settledAt: new Date('2026-08-01T00:00:00Z') })

    const resultat = await lancerTour('J-14', new Date('2026-08-09T10:00:00Z'))

    expect(resultat.cycles).toBe(0)
    expect(resultat.propositions).toBe(0)
  })

  it('ignore les membres d’un groupe non verrouillé', async () => {
    const { g1 } = await creerEchangeDirect()
    await db.update(schema.groups).set({ lockedAt: null }).where(eq(schema.groups.id, g1.id))

    const resultat = await lancerTour('J-14', new Date('2026-08-09T10:00:00Z'))

    expect(resultat.cycles).toBe(0)
    expect(resultat.propositions).toBe(0)
  })

  it('inclut les solos flexibles sans groupe', async () => {
    const { groupe, membres } = await creerGroupeAvecMembres(
      [{ porte: 'O' }, { porte: 'K' }],
      { preferredPorte: 'K' },
    )
    const [m1] = membres
    const joker = await creerParticipant({ porte: 'K', isFlexible: true })

    const resultat = await lancerTour('J-14', new Date('2026-08-09T10:00:00Z'))

    expect(resultat.cycles).toBe(1)
    expect(resultat.propositions).toBe(2)

    const propositionJoker = await db.query.proposals.findFirst({
      where: eq(schema.proposals.participantId, joker.id),
    })
    expect(propositionJoker?.fromPorte).toBe('K')
    expect(propositionJoker?.toPorte).toBe('O')

    const propositionM1 = await db.query.proposals.findFirst({
      where: eq(schema.proposals.participantId, m1.id),
    })
    expect(propositionM1?.fromPorte).toBe('O')
    expect(propositionM1?.toPorte).toBe('K')

    // Le groupe existe, mais n'a aucun rapport avec l'assertion : référencé
    // uniquement pour satisfaire le typage de la déstructuration ci-dessus.
    expect(groupe.id).toBeTruthy()
  })

  it('exclut les solos non flexibles sans groupe', async () => {
    await creerGroupeAvecMembres([{ porte: 'O' }, { porte: 'K' }], { preferredPorte: 'K' })
    await creerParticipant({ porte: 'K', isFlexible: false })

    const resultat = await lancerTour('J-14', new Date('2026-08-09T10:00:00Z'))

    expect(resultat.cycles).toBe(0)
    expect(resultat.propositions).toBe(0)
  })

  it('utilise la position effective, pas la porte déclarée', async () => {
    const { membres } = await creerGroupeAvecMembres(
      [{ porte: 'O' }, { porte: 'O' }],
      { preferredPorte: 'O' },
    )
    const [a1] = membres
    // a1 a un accord antérieur qui l'a réellement assis porte K : sa porte
    // déclarée ('O', identique à a2) ne doit PAS être ce que voit le moteur.
    await creerAccordAnterieur(a1.id, { assignedPorte: 'K' })
    const joker = await creerParticipant({ porte: 'O', isFlexible: true })

    const resultat = await lancerTour('J-14', new Date('2026-08-09T10:00:00Z'))

    expect(resultat.cycles).toBe(1)

    const propositionA1 = await db.query.proposals.findFirst({
      where: eq(schema.proposals.participantId, a1.id),
    })
    // Position EFFECTIVE (K, via l'accord antérieur), pas la porte déclarée (O).
    expect(propositionA1?.fromPorte).toBe('K')
    expect(propositionA1?.toPorte).toBe('O')

    const propositionJoker = await db.query.proposals.findFirst({
      where: eq(schema.proposals.participantId, joker.id),
    })
    expect(propositionJoker?.fromPorte).toBe('O')
    expect(propositionJoker?.toPorte).toBe('K')
  })

  it('pose expiresAt à 48 h aux tours 1 et 2', async () => {
    const maintenant = new Date('2026-08-09T10:00:00Z')
    const attendu = new Date(maintenant.getTime() + 48 * 60 * 60 * 1000)

    await creerEchangeDirect()
    await lancerTour('J-14', maintenant)
    const [propositionJ14] = await db.select().from(schema.proposals).limit(1)
    expect(propositionJ14.expiresAt.getTime()).toBe(attendu.getTime())

    // Nouveau jeu de participants indépendant : les propositions du tour
    // J-14 ci-dessus sont encore `pending`, donc les mêmes personnes ne
    // peuvent pas repasser dans un second tour sans violer l'index partiel
    // (comportement voulu, testé séparément) — reset() isole ce second cas.
    await reset()
    await creerEchangeDirect()
    await lancerTour('J-7', maintenant)
    const [propositionJ7] = await db.select().from(schema.proposals).limit(1)
    expect(propositionJ7.expiresAt.getTime()).toBe(attendu.getTime())
  })

  it('pose expiresAt à 24 h au tour 3', async () => {
    await creerEchangeDirect()
    const maintenant = new Date('2026-08-20T10:00:00Z')

    await lancerTour('J-3', maintenant)

    const [proposition] = await db.select().from(schema.proposals).limit(1)
    const attendu = new Date(maintenant.getTime() + 24 * 60 * 60 * 1000)
    expect(proposition.expiresAt.getTime()).toBe(attendu.getTime())
  })

  it('crée une proposition par jambe de cycle', async () => {
    await creerCycleATrois()

    const resultat = await lancerTour('J-14', new Date('2026-08-09T10:00:00Z'))

    expect(resultat.cycles).toBe(1)
    expect(resultat.propositions).toBe(3)

    const cyclesDuTour = await db.select().from(schema.cycles)
      .where(eq(schema.cycles.roundId, resultat.roundId))
    expect(cyclesDuTour).toHaveLength(1)
    expect(cyclesDuTour[0].length).toBe(3)

    const propositionsDuCycle = await db.select().from(schema.proposals)
      .where(eq(schema.proposals.cycleId, cyclesDuTour[0].id))
    expect(propositionsDuCycle).toHaveLength(3)
  })

  it('n’écrit jamais deux propositions en attente pour un même participant', async () => {
    await creerCycleATrois()

    await lancerTour('J-14', new Date('2026-08-09T10:00:00Z'))

    // Vérification directe de l'invariant que protège l'index partiel
    // `proposals_une_seule_en_attente`, via une agrégation SQL plutôt qu'en
    // supposant que le compte de propositions retourné l'implique.
    const doublons = await db.execute<{ participant_id: string; total: number }>(sql`
      select participant_id, count(*)::int as total
      from proposals
      where status = 'pending'
      group by participant_id
      having count(*) > 1
    `)
    expect(doublons).toHaveLength(0)
  })

  it('marque le tour done et renseigne executedAt', async () => {
    await creerEchangeDirect()
    const maintenant = new Date('2026-08-09T10:00:00Z')

    const resultat = await lancerTour('J-14', maintenant)

    const tour = await db.query.rounds.findFirst({ where: eq(schema.rounds.id, resultat.roundId) })
    expect(tour?.status).toBe('done')
    expect(tour?.executedAt?.getTime()).toBe(maintenant.getTime())
  })

  // --- Au-delà des 11 tests contractuels du brief.

  it('refuse un second lancement pour un même tour déjà exécuté (aucune double émission de propositions)', async () => {
    await creerEchangeDirect()
    const maintenant = new Date('2026-08-09T10:00:00Z')

    const premier = await lancerTour('J-14', maintenant)
    expect(premier.propositions).toBeGreaterThan(0)

    await expect(lancerTour('J-14', new Date('2026-08-09T12:00:00Z'))).rejects.toThrow()

    // Aucune proposition ni aucun cycle supplémentaire n'a été créé par la
    // tentative refusée.
    const propositions = await db.select().from(schema.proposals)
    expect(propositions).toHaveLength(premier.propositions)
    const cyclesDuTour = await db.select().from(schema.cycles)
      .where(eq(schema.cycles.roundId, premier.roundId))
    expect(cyclesDuTour).toHaveLength(premier.cycles)

    // Et pas de seconde ligne `rounds` créée pour le même label.
    const tours = await db.select().from(schema.rounds).where(eq(schema.rounds.label, 'J-14'))
    expect(tours).toHaveLength(1)
  })

  it('laisse l’erreur de l’index partiel remonter et annule toute la transaction si un participant a déjà une proposition en attente', async () => {
    const { a1 } = await creerEchangeDirect()
    // a1 a déjà une proposition en attente d'un tour antérieur — le moteur,
    // qui ne regarde jamais `proposals`, va quand même proposer un nouveau
    // mouvement pour lui : l'insertion doit violer l'index partiel.
    await creerPropositionAnterieure(a1.id)

    await expect(lancerTour('J-14', new Date('2026-08-09T10:00:00Z'))).rejects.toThrow()

    // La transaction entière a été annulée : le tour J-14 n'est JAMAIS
    // passé à `done`, preuve que ce passage est bien DANS la même
    // transaction que l'écriture des cycles/propositions. C'est la
    // propriété que ce test protège, et elle est intacte.
    //
    // Le statut observé est désormais `pending` et non plus `running` :
    // depuis `ecrireOuLibererLeTour`, un tour dont l'écriture échoue est
    // remis à `pending` pour rester relançable depuis `/admin`. L'ancienne
    // valeur laissait le tour définitivement bloqué — voir
    // `tests/rounds/enchainement.test.ts`, qui couvre la reprise.
    const tourJ14 = await db.query.rounds.findFirst({ where: eq(schema.rounds.label, 'J-14') })
    expect(tourJ14?.status).not.toBe('done')
    expect(tourJ14?.status).toBe('pending')

    // Aucun cycle n'a survécu pour ce tour.
    const cyclesDuTour = await db.select().from(schema.cycles)
      .where(eq(schema.cycles.roundId, tourJ14!.id))
    expect(cyclesDuTour).toHaveLength(0)

    // Toujours exactement une proposition en base : celle, antérieure, déjà
    // présente avant l'appel — rien de plus n'a survécu au rollback.
    const propositions = await db.select().from(schema.proposals)
    expect(propositions).toHaveLength(1)
  })

  it('refuse d’écrire si le moteur déclare un cycle mélangeant deux catégories (garde-fou serveur, pas seulement une confiance aveugle envers le moteur)', async () => {
    const soloGold = await creerParticipant({ categorie: 'GOLD', porte: 'O', isFlexible: true })
    const soloSilver = await creerParticipant({ categorie: 'SILVER', porte: 'K', isFlexible: true })

    // Le vrai moteur ne peut structurellement pas produire ce cas (partition
    // par catégorie dès `computeMatching`) — on le simule pour prouver que
    // `lancerTour` ne lui fait pas une confiance aveugle avant d'écrire.
    const spy = vi.spyOn(engineModule, 'computeMatching').mockReturnValue([
      {
        length: 2,
        categorie: 'GOLD',
        moves: [
          { participantId: soloGold.id, fromPorte: 'O', toPorte: 'K' },
          { participantId: soloSilver.id, fromPorte: 'K', toPorte: 'O' }, // en réalité SILVER.
        ],
      },
    ])

    await expect(lancerTour('J-14', new Date('2026-08-09T10:00:00Z'))).rejects.toThrow()

    const propositions = await db.select().from(schema.proposals)
    expect(propositions).toHaveLength(0)

    spy.mockRestore()
  })

  it('protège deux lancements réellement simultanés du même tour par un verrou (pas seulement les appels successifs)', async () => {
    await creerEchangeDirect()
    const maintenant = new Date('2026-08-09T10:00:00Z')

    // Aucun `await` entre les deux appels : les deux promesses démarrent
    // avant que l'une ou l'autre n'ait eu le temps d'écrire quoi que ce
    // soit — c'est une vraie course, pas deux appels successifs (déjà
    // couverts par le test « refuse un second lancement… » ci-dessus).
    const resultats = await Promise.allSettled([
      lancerTour('J-14', maintenant),
      lancerTour('J-14', maintenant),
    ])

    const reussies = resultats.filter(
      (r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof lancerTour>>> => r.status === 'fulfilled',
    )
    const echouees = resultats.filter((r) => r.status === 'rejected')

    expect(reussies).toHaveLength(1)
    expect(echouees).toHaveLength(1)
    expect(reussies[0].value.propositions).toBe(2)

    // Un seul jeu de propositions en base — pas deux fois la même paire.
    const propositions = await db.select().from(schema.proposals)
    expect(propositions).toHaveLength(2)

    // Une seule ligne `rounds` pour ce label, malgré les deux appels concurrents.
    const tours = await db.select().from(schema.rounds).where(eq(schema.rounds.label, 'J-14'))
    expect(tours).toHaveLength(1)
  })
})
