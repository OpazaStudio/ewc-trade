import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { sql, eq } from 'drizzle-orm'
import * as schema from '@/lib/db/schema'
import * as purgeModule from '@/lib/purge'
import { purger } from '@/lib/purge'
import { GET } from '@/app/api/cron/purge/route'
import { urlBaseDeTest } from './setup/url-base-de-test'

const client = postgres(urlBaseDeTest())
const db = drizzle(client, { schema })

const SECRET = 'test-cron-secret-purge'
const URL_CRON = 'http://localhost/api/cron/purge'

async function reset() {
  await db.execute(sql`truncate table accords, proposals, cycles, rounds,
    magic_tokens, recap_envois, participants, groups restart identity cascade`)
}

/**
 * Même logique que `tests/rounds/respond.test.ts` : un compteur croissant
 * pour `rang`, jamais remis à zéro entre les tests — suffisant pour garantir
 * l'unicité de `(categorie, porte, rang, place)`.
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
 * Peuple les huit tables d'au moins une ligne chacune, dans un état
 * cohérent avec les FK — pour prouver que `purger()` les vide TOUTES, pas
 * seulement celles faciles à atteindre depuis `participants`.
 *
 * Deux participants (le propriétaire du groupe + un second, nécessaire à
 * `takesSeatFrom`, non nul), un groupe verrouillé, un round terminé, un
 * cycle, une proposition, un accord, un jeton magique, une ligne
 * `recap_envois` terminée (comme après un vrai envoi). Comptes exacts
 * documentés au site d'appel (test « vide toutes les tables »).
 */
async function peuplerBaseComplete() {
  const proprietaire = await creerParticipant()
  const [groupe] = await db.insert(schema.groups).values({
    code: `G${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    ownerId: proprietaire.id,
    lockedAt: new Date(),
  }).returning()
  await db.update(schema.participants)
    .set({ groupId: groupe.id })
    .where(eq(schema.participants.id, proprietaire.id))

  const autre = await creerParticipant()

  const [round] = await db.insert(schema.rounds).values({
    label: 'J-14', scheduledFor: '2026-08-09', status: 'done', executedAt: new Date(),
  }).returning()
  const [cycle] = await db.insert(schema.cycles).values({ roundId: round.id, length: 2 }).returning()
  await db.insert(schema.proposals).values({
    cycleId: cycle.id,
    participantId: proprietaire.id,
    fromPorte: 'O',
    toPorte: 'K',
    expiresAt: new Date('2099-01-01T00:00:00Z'),
  })
  await db.insert(schema.accords).values({
    cycleId: cycle.id,
    participantId: proprietaire.id,
    takesSeatFrom: autre.id,
    assignedPorte: 'K',
    assignedRang: 1,
    assignedPlace: 1,
  })
  await db.insert(schema.magicTokens).values({
    tokenHash: 'a'.repeat(64),
    email: proprietaire.email,
    expiresAt: new Date('2099-01-01T00:00:00Z'),
  })
  await db.insert(schema.recapEnvois).values({
    envoyes: 1, ignores: 0, completedAt: new Date(),
  })

  return { proprietaire, autre, groupe, round, cycle }
}

const TOUTES_LES_TABLES = [
  schema.accords, schema.proposals, schema.cycles, schema.rounds,
  schema.magicTokens, schema.recapEnvois, schema.participants, schema.groups,
] as const

beforeEach(async () => {
  await reset()
  process.env.CRON_SECRET = SECRET
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})
afterAll(async () => { await client.end() })

describe('purge', () => {
  it('vide toutes les tables', async () => {
    await peuplerBaseComplete()

    const resultat = await purger()

    // Comptes exacts : 2 participants (propriétaire + autre), 1 groupe,
    // 1 round, 1 cycle, 1 proposition, 1 accord, 1 jeton, 1 envoi de récap
    // — voir `peuplerBaseComplete`.
    expect(resultat.tables).toEqual({
      accords: 1,
      proposals: 1,
      cycles: 1,
      rounds: 1,
      magicTokens: 1,
      recapEnvois: 1,
      participants: 2,
      groups: 1,
    })

    for (const table of TOUTES_LES_TABLES) {
      const lignes = await db.select().from(table)
      expect(lignes).toHaveLength(0)
    }
  })

  it('est idempotente : un second appel sur une base déjà vide ne lève pas et renvoie des compteurs nuls', async () => {
    await peuplerBaseComplete()
    const premier = await purger()
    expect(premier.tables.participants).toBeGreaterThan(0)

    const second = await purger()

    expect(second.tables).toEqual({
      accords: 0,
      proposals: 0,
      cycles: 0,
      rounds: 0,
      magicTokens: 0,
      recapEnvois: 0,
      participants: 0,
      groups: 0,
    })
  })

  it('refuse de s’exécuter avant le 24 août 2026', async () => {
    await peuplerBaseComplete()
    // Une seconde avant le seuil : le test le plus strict pour une garde en
    // `>=`, pas seulement « une date lointaine dans le passé ».
    vi.setSystemTime(new Date('2026-08-23T23:59:59Z'))

    const spy = vi.spyOn(purgeModule, 'purger')
    const reponse = await GET(new Request(URL_CRON, {
      headers: { authorization: `Bearer ${SECRET}` },
    }))

    expect(reponse.status).not.toBe(200)
    expect(spy).not.toHaveBeenCalled()

    const participantsEnBase = await db.select().from(schema.participants)
    expect(participantsEnBase.length).toBeGreaterThan(0)
  })

  it('s’exécute le 24 août 2026 et après', async () => {
    await peuplerBaseComplete()
    // Exactement le seuil : prouve `>=`, pas `>`.
    vi.setSystemTime(new Date('2026-08-24T00:00:00Z'))

    const reponse = await GET(new Request(URL_CRON, {
      headers: { authorization: `Bearer ${SECRET}` },
    }))

    expect(reponse.status).toBe(200)
    const corps = await reponse.json()
    expect(corps.tables.participants).toBeGreaterThan(0)

    const participantsEnBase = await db.select().from(schema.participants)
    expect(participantsEnBase).toHaveLength(0)
  })

  it('refuse un appel sans le bon secret', async () => {
    await peuplerBaseComplete()
    vi.setSystemTime(new Date('2026-08-25T00:00:00Z'))

    const spy = vi.spyOn(purgeModule, 'purger')

    const sansHeader = await GET(new Request(URL_CRON))
    expect(sansHeader.status).toBe(401)

    const mauvaisSecret = await GET(new Request(URL_CRON, {
      headers: { authorization: 'Bearer mauvais-secret' },
    }))
    expect(mauvaisSecret.status).toBe(401)

    expect(spy).not.toHaveBeenCalled()
    const participantsEnBase = await db.select().from(schema.participants)
    expect(participantsEnBase.length).toBeGreaterThan(0)
  })
})
