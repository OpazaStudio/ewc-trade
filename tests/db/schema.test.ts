import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { sql } from 'drizzle-orm'
import * as schema from '@/lib/db/schema'
import { urlBaseDeTest } from '../setup/url-base-de-test'

const client = postgres(urlBaseDeTest())
const db = drizzle(client, { schema })

async function reset() {
  await db.execute(sql`truncate table accords, proposals, cycles, rounds,
    magic_tokens, participants, groups restart identity cascade`)
}

async function creerParticipant(over: Partial<typeof schema.participants.$inferInsert> = {}) {
  const [p] = await db.insert(schema.participants).values({
    email: `${Math.random().toString(36).slice(2)}@test.fr`,
    categorie: 'GOLD', porte: 'O', rang: 14, place: 8, ...over,
  }).returning()
  return p
}

beforeEach(reset)
afterAll(async () => { await client.end() })

describe('contraintes du schéma', () => {
  it('refuse une porte inconnue', async () => {
    await expect(creerParticipant({ porte: 'Q' })).rejects.toThrow()
  })

  it('accepte une porte du parterre', async () => {
    const p = await creerParticipant({ porte: 'X' })
    expect(p.porte).toBe('X')
  })

  it('refuse un rang ou une place nuls', async () => {
    await expect(creerParticipant({ rang: 0 })).rejects.toThrow()
    await expect(creerParticipant({ place: 0 })).rejects.toThrow()
  })

  it('refuse deux participants sur le même siège déclaré', async () => {
    await creerParticipant({ categorie: 'GOLD', porte: 'O', rang: 14, place: 8 })
    await expect(
      creerParticipant({ categorie: 'GOLD', porte: 'O', rang: 14, place: 8 }),
    ).rejects.toThrow()
  })

  it('autorise le même siège dans deux catégories différentes', async () => {
    await creerParticipant({ categorie: 'GOLD', porte: 'O', rang: 14, place: 8 })
    const p = await creerParticipant({ categorie: 'BRONZE', porte: 'O', rang: 14, place: 8 })
    expect(p.categorie).toBe('BRONZE')
  })

  it('refuse deux emails identiques à la casse près', async () => {
    await creerParticipant({ email: 'Ethan@Test.fr' })
    await expect(creerParticipant({ email: 'ethan@test.fr' })).rejects.toThrow()
  })

  it('refuse deux propositions en attente pour le même participant', async () => {
    const p = await creerParticipant()
    const [r] = await db.insert(schema.rounds)
      .values({ label: 'J-14', scheduledFor: '2026-08-09' }).returning()
    const [c1] = await db.insert(schema.cycles)
      .values({ roundId: r.id, length: 2 }).returning()
    const [c2] = await db.insert(schema.cycles)
      .values({ roundId: r.id, length: 2 }).returning()

    await db.insert(schema.proposals).values({
      cycleId: c1.id, participantId: p.id, fromPorte: 'O', toPorte: 'K',
      expiresAt: new Date('2026-08-11'),
    })
    await expect(
      db.insert(schema.proposals).values({
        cycleId: c2.id, participantId: p.id, fromPorte: 'O', toPorte: 'M',
        expiresAt: new Date('2026-08-11'),
      }),
    ).rejects.toThrow()
  })

  it('autorise une seconde proposition une fois la première refusée', async () => {
    const p = await creerParticipant()
    const [r] = await db.insert(schema.rounds)
      .values({ label: 'J-14', scheduledFor: '2026-08-09' }).returning()
    const [c1] = await db.insert(schema.cycles)
      .values({ roundId: r.id, length: 2 }).returning()
    const [c2] = await db.insert(schema.cycles)
      .values({ roundId: r.id, length: 2 }).returning()

    const [prop] = await db.insert(schema.proposals).values({
      cycleId: c1.id, participantId: p.id, fromPorte: 'O', toPorte: 'K',
      expiresAt: new Date('2026-08-11'),
    }).returning()
    await db.update(schema.proposals)
      .set({ status: 'refused' })
      .where(sql`${schema.proposals.id} = ${prop.id}`)

    const [seconde] = await db.insert(schema.proposals).values({
      cycleId: c2.id, participantId: p.id, fromPorte: 'O', toPorte: 'M',
      expiresAt: new Date('2026-08-11'),
    }).returning()
    expect(seconde.status).toBe('pending')
  })

  it('refuse deux accords sur le même siège occupé', async () => {
    const a = await creerParticipant({ porte: 'O', rang: 14, place: 8 })
    const b = await creerParticipant({ porte: 'K', rang: 9, place: 3 })
    const c = await creerParticipant({ porte: 'M', rang: 2, place: 1 })
    const [r] = await db.insert(schema.rounds)
      .values({ label: 'J-14', scheduledFor: '2026-08-09' }).returning()
    const [cy] = await db.insert(schema.cycles)
      .values({ roundId: r.id, length: 2 }).returning()

    await db.insert(schema.accords).values({
      cycleId: cy.id, participantId: a.id, takesSeatFrom: b.id,
      assignedPorte: 'K', assignedRang: 9, assignedPlace: 3,
    })
    await expect(
      db.insert(schema.accords).values({
        cycleId: cy.id, participantId: c.id, takesSeatFrom: b.id,
        assignedPorte: 'K', assignedRang: 9, assignedPlace: 3,
      }),
    ).rejects.toThrow()
  })
})
