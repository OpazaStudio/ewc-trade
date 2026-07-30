import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { sql, eq, and } from 'drizzle-orm'
import * as schema from '@/lib/db/schema'
import { lancerTour } from '@/lib/rounds/run'
import { accepter, refuser, expirerPropositions } from '@/lib/rounds/respond'
import { urlBaseDeTest } from '../setup/url-base-de-test'

const client = postgres(urlBaseDeTest())
const db = drizzle(client, { schema })

async function reset() {
  await db.execute(sql`truncate table accords, proposals, cycles, rounds,
    magic_tokens, participants, groups restart identity cascade`)
}

/**
 * Même logique que `tests/rounds/run.test.ts` : un compteur croissant pour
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

type Participant = typeof schema.participants.$inferSelect

/**
 * Groupe verrouillé avec ses membres — copié à l'identique de
 * `tests/rounds/run.test.ts` (même ordre d'écriture imposé par la
 * dépendance circulaire groups/participants, voir spec §6.1). Utilisé
 * uniquement par le test d'intégration avec `lancerTour`.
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
 * Trois groupes de deux membres dont les demandes s'enchaînent en cycle à
 * trois O→K→M→O, comme `creerCycleATrois` dans `tests/rounds/run.test.ts`.
 * Utilisé uniquement pour prouver l'intégration bout en bout avec la tâche
 * 12 (re-passage au tour suivant après annulation).
 */
async function creerCycleATrois() {
  const g1 = await creerGroupeAvecMembres([{ porte: 'O' }, { porte: 'K' }], { preferredPorte: 'K' })
  const g2 = await creerGroupeAvecMembres([{ porte: 'K' }, { porte: 'M' }], { preferredPorte: 'M' })
  const g3 = await creerGroupeAvecMembres([{ porte: 'M' }, { porte: 'O' }], { preferredPorte: 'O' })
  return { m1: g1.membres[0], m3: g2.membres[0], m5: g3.membres[0] }
}

/**
 * Construit un cycle et ses propositions DIRECTEMENT en base, sans passer
 * par `lancerTour`/le moteur — nécessaire pour contrôler précisément
 * `fromPorte`/`toPorte` par jambe (vérification de `takesSeatFrom`) et pour
 * contriver des scénarios que le vrai moteur ne produirait jamais (deux
 * catégories dans un même cycle). Un round factice est créé à chaque appel
 * (FK obligatoire de `cycles.roundId`), même logique d'isolation que les
 * helpers `creerAccordAnterieur`/`creerPropositionAnterieure` de
 * `tests/rounds/run.test.ts`.
 */
async function creerCycleAvecJambes(
  jambes: { participant: Participant; fromPorte: string; toPorte: string }[],
  overCycle: Partial<typeof schema.cycles.$inferInsert> = {},
  overProposal: Partial<typeof schema.proposals.$inferInsert> = {},
) {
  const [round] = await db.insert(schema.rounds)
    .values({
      label: `TEST-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      scheduledFor: '2026-08-09',
      status: 'done',
    })
    .returning()
  const [cycle] = await db.insert(schema.cycles)
    .values({ roundId: round.id, length: jambes.length, ...overCycle })
    .returning()

  const propositions = []
  for (const jambe of jambes) {
    const [p] = await db.insert(schema.proposals).values({
      cycleId: cycle.id,
      participantId: jambe.participant.id,
      fromPorte: jambe.fromPorte,
      toPorte: jambe.toPorte,
      expiresAt: new Date('2099-01-01T00:00:00Z'),
      ...overProposal,
    }).returning()
    propositions.push(p)
  }
  return { round, cycle, propositions }
}

/**
 * Un accord antérieur, sans rapport avec le cycle testé, occupant un siège
 * physique précis (`porte`/`rang`/`place`) — sert uniquement à contriver une
 * collision pour le test d'unicité des sièges.
 */
async function creerAccordOccupantSiege(porte: string, rang: number, place: number) {
  const occupant = await creerParticipant()
  const source = await creerParticipant()
  const [round] = await db.insert(schema.rounds)
    .values({ label: `ANCIEN-${Math.random().toString(36).slice(2, 8)}`, scheduledFor: '2026-08-02', status: 'done' })
    .returning()
  const [cycle] = await db.insert(schema.cycles)
    .values({ roundId: round.id, length: 2, status: 'executed', resolvedAt: new Date() })
    .returning()
  const [accord] = await db.insert(schema.accords).values({
    cycleId: cycle.id,
    participantId: occupant.id,
    takesSeatFrom: source.id,
    assignedPorte: porte, assignedRang: rang, assignedPlace: place,
  }).returning()
  return accord
}

beforeEach(reset)
afterAll(async () => { await client.end() })

describe('répondre à une proposition', () => {
  it('refuse qu’un tiers réponde à la place du destinataire', async () => {
    const a = await creerParticipant({ porte: 'X' })
    const b = await creerParticipant({ porte: 'Y' })
    const tiers = await creerParticipant({ porte: 'Z' })
    const { propositions } = await creerCycleAvecJambes([
      { participant: a, fromPorte: 'X', toPorte: 'Y' },
      { participant: b, fromPorte: 'Y', toPorte: 'X' },
    ])
    const [propA] = propositions

    const resultat = await accepter(tiers.id, propA.id)

    expect(resultat.ok).toBe(false)
    const propositionEnBase = await db.query.proposals.findFirst({ where: eq(schema.proposals.id, propA.id) })
    expect(propositionEnBase?.status).toBe('pending')

    // La règle dit « traitée » — ça couvre les deux verbes. `refuser` doit
    // être tout aussi hermétique à un tiers qu'`accepter`.
    const resultatRefus = await refuser(tiers.id, propA.id)
    expect(resultatRefus.ok).toBe(false)
    const propositionEnBaseApresRefus = await db.query.proposals.findFirst({
      where: eq(schema.proposals.id, propA.id),
    })
    expect(propositionEnBaseApresRefus?.status).toBe('pending')
  })

  it('refuse une proposition déjà répondue', async () => {
    const a = await creerParticipant({ porte: 'X' })
    const b = await creerParticipant({ porte: 'Y' })
    const { propositions } = await creerCycleAvecJambes([
      { participant: a, fromPorte: 'X', toPorte: 'Y' },
      { participant: b, fromPorte: 'Y', toPorte: 'X' },
    ])
    const [propA] = propositions

    const premiere = await accepter(a.id, propA.id)
    expect(premiere.ok).toBe(true)

    const seconde = await accepter(a.id, propA.id)
    expect(seconde.ok).toBe(false)
    if (!seconde.ok) expect(seconde.erreur.length).toBeGreaterThan(0)

    // Même vérification côté refus : une proposition déjà acceptée ne peut
    // pas non plus être refusée après coup.
    const refusTardif = await refuser(a.id, propA.id)
    expect(refusTardif.ok).toBe(false)
  })

  it('refuse une proposition expirée', async () => {
    // (a) déjà marquée `expired` en base — comme après un vrai passage
    // d'`expirerPropositions`.
    const a = await creerParticipant({ porte: 'X' })
    const b = await creerParticipant({ porte: 'Y' })
    const { propositions: propsA } = await creerCycleAvecJambes([
      { participant: a, fromPorte: 'X', toPorte: 'Y' },
      { participant: b, fromPorte: 'Y', toPorte: 'X' },
    ], {}, { status: 'expired' })

    const resultatA = await accepter(a.id, propsA[0].id)
    expect(resultatA.ok).toBe(false)

    // (b) encore `pending` en base, mais `expiresAt` déjà dépassée : passe
    // par le vrai chemin (`expirerPropositions` d'abord, puis `accepter`) —
    // `accepter` lui-même ne regarde jamais l'horloge, seulement `status`.
    const c = await creerParticipant({ porte: 'X' })
    const d = await creerParticipant({ porte: 'Y' })
    const { propositions: propsC } = await creerCycleAvecJambes([
      { participant: c, fromPorte: 'X', toPorte: 'Y' },
      { participant: d, fromPorte: 'Y', toPorte: 'X' },
    ], {}, { expiresAt: new Date('2020-01-01T00:00:00Z') })

    const nbExpirees = await expirerPropositions(new Date('2026-08-09T10:00:00Z'))
    expect(nbExpirees).toBe(2)

    const resultatC = await accepter(c.id, propsC[0].id)
    expect(resultatC.ok).toBe(false)
  })

  it('n’exécute pas le cycle tant que toutes les jambes ne sont pas acceptées', async () => {
    const a = await creerParticipant({ porte: 'X' })
    const b = await creerParticipant({ porte: 'Y' })
    const c = await creerParticipant({ porte: 'Z' })
    const { cycle, propositions } = await creerCycleAvecJambes([
      { participant: a, fromPorte: 'X', toPorte: 'Y' },
      { participant: b, fromPorte: 'Y', toPorte: 'Z' },
      { participant: c, fromPorte: 'Z', toPorte: 'X' },
    ])

    const r1 = await accepter(a.id, propositions[0].id)
    expect(r1).toEqual({ ok: true, cycleExecute: false })

    const r2 = await accepter(b.id, propositions[1].id)
    expect(r2).toEqual({ ok: true, cycleExecute: false })

    const cycleEnBase = await db.query.cycles.findFirst({ where: eq(schema.cycles.id, cycle.id) })
    expect(cycleEnBase?.status).toBe('pending')
    const accordsEnBase = await db.select().from(schema.accords).where(eq(schema.accords.cycleId, cycle.id))
    expect(accordsEnBase).toHaveLength(0)
  })

  it('exécute le cycle à la dernière acceptation', async () => {
    const a = await creerParticipant({ porte: 'X' })
    const b = await creerParticipant({ porte: 'Y' })
    const { cycle, propositions } = await creerCycleAvecJambes([
      { participant: a, fromPorte: 'X', toPorte: 'Y' },
      { participant: b, fromPorte: 'Y', toPorte: 'X' },
    ])

    const r1 = await accepter(a.id, propositions[0].id)
    expect(r1).toEqual({ ok: true, cycleExecute: false })

    const r2 = await accepter(b.id, propositions[1].id)
    expect(r2).toEqual({ ok: true, cycleExecute: true })

    const cycleEnBase = await db.query.cycles.findFirst({ where: eq(schema.cycles.id, cycle.id) })
    expect(cycleEnBase?.status).toBe('executed')
    expect(cycleEnBase?.resolvedAt).not.toBeNull()
  })

  it('crée un accord par participant, avec la place prise à l’autre', async () => {
    const a = await creerParticipant({ porte: 'X' })
    const b = await creerParticipant({ porte: 'Y' })
    const c = await creerParticipant({ porte: 'Z' })
    const { cycle, propositions } = await creerCycleAvecJambes([
      { participant: a, fromPorte: 'X', toPorte: 'Y' },
      { participant: b, fromPorte: 'Y', toPorte: 'Z' },
      { participant: c, fromPorte: 'Z', toPorte: 'X' },
    ])

    await accepter(a.id, propositions[0].id)
    await accepter(b.id, propositions[1].id)
    const dernier = await accepter(c.id, propositions[2].id)
    expect(dernier).toEqual({ ok: true, cycleExecute: true })

    const accordsEnBase = await db.select().from(schema.accords).where(eq(schema.accords.cycleId, cycle.id))
    expect(accordsEnBase).toHaveLength(3)

    // a va vers Y (toPorte) ; b partait de Y (fromPorte) : a prend le siège
    // DÉCLARÉ de b, pas une position effective recalculée.
    const accordA = accordsEnBase.find((acc) => acc.participantId === a.id)
    expect(accordA?.takesSeatFrom).toBe(b.id)
    expect(accordA?.assignedPorte).toBe('Y')
    expect(accordA?.assignedRang).toBe(b.rang)
    expect(accordA?.assignedPlace).toBe(b.place)

    const accordB = accordsEnBase.find((acc) => acc.participantId === b.id)
    expect(accordB?.takesSeatFrom).toBe(c.id)
    expect(accordB?.assignedPorte).toBe('Z')
    expect(accordB?.assignedRang).toBe(c.rang)
    expect(accordB?.assignedPlace).toBe(c.place)

    const accordC = accordsEnBase.find((acc) => acc.participantId === c.id)
    expect(accordC?.takesSeatFrom).toBe(a.id)
    expect(accordC?.assignedPorte).toBe('X')
    expect(accordC?.assignedRang).toBe(a.rang)
    expect(accordC?.assignedPlace).toBe(a.place)
  })

  it('marque tous les participants du cycle settled à l’exécution', async () => {
    const a = await creerParticipant({ porte: 'X' })
    const b = await creerParticipant({ porte: 'Y' })
    const { propositions } = await creerCycleAvecJambes([
      { participant: a, fromPorte: 'X', toPorte: 'Y' },
      { participant: b, fromPorte: 'Y', toPorte: 'X' },
    ])

    await accepter(a.id, propositions[0].id)
    await accepter(b.id, propositions[1].id)

    const aEnBase = await db.query.participants.findFirst({ where: eq(schema.participants.id, a.id) })
    const bEnBase = await db.query.participants.findFirst({ where: eq(schema.participants.id, b.id) })
    expect(aEnBase?.settledAt).not.toBeNull()
    expect(bEnBase?.settledAt).not.toBeNull()
  })

  it('ne marque personne settled sur une acceptation isolée', async () => {
    const a = await creerParticipant({ porte: 'X' })
    const b = await creerParticipant({ porte: 'Y' })
    const { propositions } = await creerCycleAvecJambes([
      { participant: a, fromPorte: 'X', toPorte: 'Y' },
      { participant: b, fromPorte: 'Y', toPorte: 'X' },
    ])

    await accepter(a.id, propositions[0].id)

    const aEnBase = await db.query.participants.findFirst({ where: eq(schema.participants.id, a.id) })
    const bEnBase = await db.query.participants.findFirst({ where: eq(schema.participants.id, b.id) })
    expect(aEnBase?.settledAt).toBeNull()
    expect(bEnBase?.settledAt).toBeNull()
  })

  it('annule tout le cycle au premier refus', async () => {
    const a = await creerParticipant({ porte: 'X' })
    const b = await creerParticipant({ porte: 'Y' })
    const c = await creerParticipant({ porte: 'Z' })
    const { cycle, propositions } = await creerCycleAvecJambes([
      { participant: a, fromPorte: 'X', toPorte: 'Y' },
      { participant: b, fromPorte: 'Y', toPorte: 'Z' },
      { participant: c, fromPorte: 'Z', toPorte: 'X' },
    ])

    const resultat = await refuser(a.id, propositions[0].id)
    expect(resultat).toEqual({ ok: true, cycleExecute: false })

    const cycleEnBase = await db.query.cycles.findFirst({ where: eq(schema.cycles.id, cycle.id) })
    expect(cycleEnBase?.status).toBe('cancelled')

    const propsEnBase = await db.select().from(schema.proposals).where(eq(schema.proposals.cycleId, cycle.id))
    expect(propsEnBase).toHaveLength(3)
    for (const p of propsEnBase) expect(p.status).toBe('refused')

    const accordsEnBase = await db.select().from(schema.accords).where(eq(schema.accords.cycleId, cycle.id))
    expect(accordsEnBase).toHaveLength(0)
  })

  it('laisse settledAt nul chez ceux qui avaient accepté un cycle annulé', async () => {
    const a = await creerParticipant({ porte: 'X' })
    const b = await creerParticipant({ porte: 'Y' })
    const c = await creerParticipant({ porte: 'Z' })
    const { propositions } = await creerCycleAvecJambes([
      { participant: a, fromPorte: 'X', toPorte: 'Y' },
      { participant: b, fromPorte: 'Y', toPorte: 'Z' },
      { participant: c, fromPorte: 'Z', toPorte: 'X' },
    ])

    await accepter(a.id, propositions[0].id)
    await accepter(b.id, propositions[1].id)
    await refuser(c.id, propositions[2].id)

    const aEnBase = await db.query.participants.findFirst({ where: eq(schema.participants.id, a.id) })
    const bEnBase = await db.query.participants.findFirst({ where: eq(schema.participants.id, b.id) })
    expect(aEnBase?.settledAt).toBeNull()
    expect(bEnBase?.settledAt).toBeNull()
  })

  it('rend les acceptants d’un cycle annulé de nouveau éligibles au tour suivant', async () => {
    // Intégration bout en bout avec la tâche 12 : un vrai cycle à trois
    // produit par `lancerTour`, deux acceptations puis un refus, puis un
    // second tour — les deux acceptants doivent réapparaître avec une
    // NOUVELLE proposition pending (pas bloqués par l'index partiel).
    const { m1, m3, m5 } = await creerCycleATrois()

    const premierTour = await lancerTour('J-14', new Date('2026-08-09T10:00:00Z'))
    expect(premierTour.cycles).toBe(1)

    const propM1 = await db.query.proposals.findFirst({ where: eq(schema.proposals.participantId, m1.id) })
    const propM3 = await db.query.proposals.findFirst({ where: eq(schema.proposals.participantId, m3.id) })
    const propM5 = await db.query.proposals.findFirst({ where: eq(schema.proposals.participantId, m5.id) })
    if (!propM1 || !propM3 || !propM5) throw new Error('Setup de test invalide : proposition manquante.')

    await accepter(m1.id, propM1.id)
    await accepter(m3.id, propM3.id)
    await refuser(m5.id, propM5.id)

    const deuxiemeTour = await lancerTour('J-7', new Date('2026-08-16T10:00:00Z'))
    expect(deuxiemeTour.cycles).toBeGreaterThan(0)

    const nouvelleM1 = await db.query.proposals.findFirst({
      where: and(eq(schema.proposals.participantId, m1.id), eq(schema.proposals.status, 'pending')),
    })
    const nouvelleM3 = await db.query.proposals.findFirst({
      where: and(eq(schema.proposals.participantId, m3.id), eq(schema.proposals.status, 'pending')),
    })
    expect(nouvelleM1).toBeTruthy()
    expect(nouvelleM3).toBeTruthy()
  })

  it('refuse l’exécution si deux participants du cycle n’ont pas la même catégorie', async () => {
    // Scénario que le vrai moteur ne produit jamais par construction
    // (partition par catégorie) — contrivé directement en base pour
    // prouver que `respond.ts` ne fait pas une confiance aveugle à l'état
    // qu'il trouve, comme `run.test.ts` le fait pour la tâche 12 (mais par
    // mock, puisque celle-là passe par le moteur).
    const a = await creerParticipant({ categorie: 'GOLD', porte: 'X' })
    const b = await creerParticipant({ categorie: 'SILVER', porte: 'Y' })
    const { cycle, propositions } = await creerCycleAvecJambes([
      { participant: a, fromPorte: 'X', toPorte: 'Y' },
      { participant: b, fromPorte: 'Y', toPorte: 'X' },
    ])

    const r1 = await accepter(a.id, propositions[0].id)
    expect(r1).toEqual({ ok: true, cycleExecute: false })

    const r2 = await accepter(b.id, propositions[1].id)
    expect(r2.ok).toBe(false)
    if (!r2.ok) expect(r2.erreur.length).toBeGreaterThan(0)

    const cycleEnBase = await db.query.cycles.findFirst({ where: eq(schema.cycles.id, cycle.id) })
    expect(cycleEnBase?.status).toBe('cancelled')

    const accordsEnBase = await db.select().from(schema.accords).where(eq(schema.accords.cycleId, cycle.id))
    expect(accordsEnBase).toHaveLength(0)

    const aEnBase = await db.query.participants.findFirst({ where: eq(schema.participants.id, a.id) })
    const bEnBase = await db.query.participants.findFirst({ where: eq(schema.participants.id, b.id) })
    expect(aEnBase?.settledAt).toBeNull()
    expect(bEnBase?.settledAt).toBeNull()

    // Décision documentée dans le rapport : un cycle annulé, quelle qu'en
    // soit la cause, ne doit laisser aucune jambe à `accepted` — sans quoi
    // le tableau de bord d'un participant mentirait sur l'issue réelle.
    const propsEnBase = await db.select().from(schema.proposals).where(eq(schema.proposals.cycleId, cycle.id))
    for (const p of propsEnBase) expect(p.status).toBe('refused')
  })

  it('expire les propositions dépassées et annule leurs cycles', async () => {
    const a = await creerParticipant({ porte: 'X' })
    const b = await creerParticipant({ porte: 'Y' })
    const { cycle: cycle1 } = await creerCycleAvecJambes([
      { participant: a, fromPorte: 'X', toPorte: 'Y' },
      { participant: b, fromPorte: 'Y', toPorte: 'X' },
    ], {}, { expiresAt: new Date('2020-01-01T00:00:00Z') })

    // Second cycle où une jambe a DÉJÀ été acceptée avant que l'autre
    // n'expire : la jambe acceptée reste `accepted` (décision documentée
    // dans le rapport — contrairement au refus, l'expiration ne cascade pas
    // vers les jambes déjà répondues), mais le cycle est bien annulé.
    const c = await creerParticipant({ porte: 'X' })
    const d = await creerParticipant({ porte: 'Y' })
    const { cycle: cycle2, propositions: props2 } = await creerCycleAvecJambes([
      { participant: c, fromPorte: 'X', toPorte: 'Y' },
      { participant: d, fromPorte: 'Y', toPorte: 'X' },
    ], {}, { expiresAt: new Date('2020-01-01T00:00:00Z') })
    await accepter(c.id, props2[0].id)

    // Une proposition dont le délai n'est pas dépassé : ne doit pas être touchée.
    const e = await creerParticipant({ porte: 'X' })
    const f = await creerParticipant({ porte: 'Y' })
    const { propositions: props3 } = await creerCycleAvecJambes([
      { participant: e, fromPorte: 'X', toPorte: 'Y' },
      { participant: f, fromPorte: 'Y', toPorte: 'X' },
    ], {}, { expiresAt: new Date('2099-01-01T00:00:00Z') })

    const maintenant = new Date('2026-08-09T10:00:00Z')
    const nb = await expirerPropositions(maintenant)

    // cycle1 : 2 jambes pending+dépassées ; cycle2 : 1 seule (l'autre déjà
    // accepted, non comptée) ; cycle3 : 0 (pas encore dépassé). Total = 3.
    expect(nb).toBe(3)

    const props1EnBase = await db.select().from(schema.proposals).where(eq(schema.proposals.cycleId, cycle1.id))
    for (const p of props1EnBase) expect(p.status).toBe('expired')
    const cycle1EnBase = await db.query.cycles.findFirst({ where: eq(schema.cycles.id, cycle1.id) })
    expect(cycle1EnBase?.status).toBe('cancelled')

    const props2EnBase = await db.select().from(schema.proposals).where(eq(schema.proposals.cycleId, cycle2.id))
    const propC = props2EnBase.find((p) => p.participantId === c.id)
    const propD = props2EnBase.find((p) => p.participantId === d.id)
    expect(propC?.status).toBe('accepted')
    expect(propD?.status).toBe('expired')
    const cycle2EnBase = await db.query.cycles.findFirst({ where: eq(schema.cycles.id, cycle2.id) })
    expect(cycle2EnBase?.status).toBe('cancelled')

    const props3EnBase = await db.select().from(schema.proposals).where(eq(schema.proposals.id, props3[0].id))
    expect(props3EnBase[0]?.status).toBe('pending')

    // Appel par défaut (sans argument) : n'explose pas, utilise l'horloge
    // réelle. Tout ce qui pouvait expirer l'a déjà été par l'appel ci-dessus.
    const nbParDefaut = await expirerPropositions()
    expect(nbParDefaut).toBe(0)
  })

  it('ne laisse jamais deux accords sur le même siège', async () => {
    // Un siège déjà occupé par un accord antérieur, sans rapport avec ce test.
    const accordExistant = await creerAccordOccupantSiege('K', 500, 1)

    // q déclare CE MÊME siège comme sa propre place — coïncidence
    // délibérément contrivée pour ce test (le vrai système ne peut pas
    // produire ce cas : voir docblock du helper `creerAccordOccupantSiege`
    // et le rapport pour l'explication complète).
    const q = await creerParticipant({ porte: 'K', rang: 500, place: 1 })
    const m = await creerParticipant({ porte: 'L' })
    const { cycle, propositions } = await creerCycleAvecJambes([
      { participant: m, fromPorte: 'L', toPorte: 'K' },
      { participant: q, fromPorte: 'K', toPorte: 'L' },
    ])

    const r1 = await accepter(m.id, propositions[0].id)
    expect(r1).toEqual({ ok: true, cycleExecute: false })

    // La dernière acceptation tente de créer l'accord de m avec le siège de
    // q (K/500/1) — déjà occupé par `accordExistant`. Ne doit JAMAIS être
    // rattrapé silencieusement : la promesse doit REJETER.
    await expect(accepter(q.id, propositions[1].id)).rejects.toThrow()

    // L'acceptation de m (premier appel, transaction séparée déjà commitée)
    // survit ; celle de q (second appel, transaction avortée) repart à
    // `pending`. Aucun accord supplémentaire pour ce cycle.
    const propMEnBase = await db.query.proposals.findFirst({ where: eq(schema.proposals.id, propositions[0].id) })
    const propQEnBase = await db.query.proposals.findFirst({ where: eq(schema.proposals.id, propositions[1].id) })
    expect(propMEnBase?.status).toBe('accepted')
    expect(propQEnBase?.status).toBe('pending')

    const cycleEnBase = await db.query.cycles.findFirst({ where: eq(schema.cycles.id, cycle.id) })
    expect(cycleEnBase?.status).toBe('pending')

    const accordsDuCycle = await db.select().from(schema.accords).where(eq(schema.accords.cycleId, cycle.id))
    expect(accordsDuCycle).toHaveLength(0)

    // Le siège pré-occupé n'a bien qu'UN SEUL occupant en base, tous cycles confondus.
    const accordsSurCeSiege = await db.select().from(schema.accords).where(and(
      eq(schema.accords.assignedPorte, 'K'),
      eq(schema.accords.assignedRang, 500),
      eq(schema.accords.assignedPlace, 1),
    ))
    expect(accordsSurCeSiege).toHaveLength(1)
    expect(accordsSurCeSiege[0].id).toBe(accordExistant.id)
  })

  // --- Au-delà des 14 tests contractuels du brief : deux tests supplémentaires mandatés.

  it('protège deux acceptations réellement simultanées de la dernière jambe (pas seulement les appels successifs)', async () => {
    const a = await creerParticipant({ porte: 'X' })
    const b = await creerParticipant({ porte: 'Y' })
    const { cycle, propositions } = await creerCycleAvecJambes([
      { participant: a, fromPorte: 'X', toPorte: 'Y' },
      { participant: b, fromPorte: 'Y', toPorte: 'X' },
    ])

    const premiere = await accepter(a.id, propositions[0].id)
    expect(premiere).toEqual({ ok: true, cycleExecute: false })

    // Réchauffe le pool de connexions utilisé en interne par `respond.ts`
    // AVANT de lancer la course : deux appels sans effet (rien à expirer)
    // mais qui passent chacun par `db.transaction(...)`, donc chacun
    // s'approprie une connexion. Sans ça, la course ci-dessous n'en est pas
    // une : la première des deux transactions termine et committe en
    // entier avant même que la seconde n'ait obtenu sa propre connexion
    // (constaté empiriquement — voir le rapport de tâche) — les deux
    // finissent alors par se succéder proprement, verrou ou pas, et le test
    // ne prouve plus rien.
    await Promise.all([
      expirerPropositions(new Date('2000-01-01T00:00:00Z')),
      expirerPropositions(new Date('2000-01-01T00:00:00Z')),
    ])

    // Aucun `await` entre les deux : vraie course sur la dernière jambe
    // (b), pas deux appels successifs.
    const resultats = await Promise.allSettled([
      accepter(b.id, propositions[1].id),
      accepter(b.id, propositions[1].id),
    ])

    const remplies = resultats.filter(
      (r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof accepter>>> => r.status === 'fulfilled',
    )
    const rejetees = resultats.filter((r) => r.status === 'rejected')

    // C'est CETTE assertion — pas le compte d'accords — qui distingue un
    // FOR UPDATE présent d'un FOR UPDATE retiré : sans le verrou (et avec
    // le pool réchauffé ci-dessus), le perdant de la course plante (son
    // UPDATE, devenu inopérant une fois le gagnant committé, retombe sur le
    // filet de sécurité qui lève une exception) au lieu de résoudre
    // proprement `{ok:false}`. Voir le rapport pour la preuve empirique
    // (verrou retiré puis remis, avec et sans réchauffage du pool).
    expect(rejetees).toHaveLength(0)
    expect(remplies).toHaveLength(2)

    const succes = remplies.filter((r) => r.value.ok && r.value.cycleExecute)
    const echecs = remplies.filter((r) => !r.value.ok)
    expect(succes).toHaveLength(1)
    expect(echecs).toHaveLength(1)

    // Un seul jeu d'accords en base pour ce cycle — pas deux fois la même paire.
    const accordsEnBase = await db.select().from(schema.accords).where(eq(schema.accords.cycleId, cycle.id))
    expect(accordsEnBase).toHaveLength(2)
  })

  it('cycle à trois où deux acceptent puis le troisième refuse : les trois jambes finissent refused, le cycle cancelled, aucun accord créé, et les trois participants gardent settledAt nul', async () => {
    const a = await creerParticipant({ porte: 'X' })
    const b = await creerParticipant({ porte: 'Y' })
    const c = await creerParticipant({ porte: 'Z' })
    const { cycle, propositions } = await creerCycleAvecJambes([
      { participant: a, fromPorte: 'X', toPorte: 'Y' },
      { participant: b, fromPorte: 'Y', toPorte: 'Z' },
      { participant: c, fromPorte: 'Z', toPorte: 'X' },
    ])

    const r1 = await accepter(a.id, propositions[0].id)
    expect(r1).toEqual({ ok: true, cycleExecute: false })
    const r2 = await accepter(b.id, propositions[1].id)
    expect(r2).toEqual({ ok: true, cycleExecute: false })
    const refus = await refuser(c.id, propositions[2].id)
    expect(refus).toEqual({ ok: true, cycleExecute: false })

    const propsEnBase = await db.select().from(schema.proposals).where(eq(schema.proposals.cycleId, cycle.id))
    expect(propsEnBase).toHaveLength(3)
    for (const p of propsEnBase) expect(p.status).toBe('refused')

    const cycleEnBase = await db.query.cycles.findFirst({ where: eq(schema.cycles.id, cycle.id) })
    expect(cycleEnBase?.status).toBe('cancelled')

    const accordsEnBase = await db.select().from(schema.accords).where(eq(schema.accords.cycleId, cycle.id))
    expect(accordsEnBase).toHaveLength(0)

    const aEnBase = await db.query.participants.findFirst({ where: eq(schema.participants.id, a.id) })
    const bEnBase = await db.query.participants.findFirst({ where: eq(schema.participants.id, b.id) })
    const cEnBase = await db.query.participants.findFirst({ where: eq(schema.participants.id, c.id) })
    expect(aEnBase?.settledAt).toBeNull()
    expect(bEnBase?.settledAt).toBeNull()
    expect(cEnBase?.settledAt).toBeNull()
  })
})
