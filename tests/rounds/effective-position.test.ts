import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest'
import { sql } from 'drizzle-orm'
import * as schema from '@/lib/db/schema'
import { db } from '@/lib/db'
import { positionEffective, positionsEffectives } from '@/lib/rounds/effective-position'

async function reset() {
  await db.execute(sql`truncate table accords, proposals, cycles, rounds,
    magic_tokens, participants, groups restart identity cascade`)
}

/**
 * Même logique que `tests/groups/actions.test.ts` : un compteur croissant
 * pour `rang`, jamais remis à zéro entre les tests (`reset()` vide la base,
 * pas le compteur JS) — suffisant pour garantir l'unicité de
 * `(categorie, porte, rang, place)` dès que plusieurs participants
 * coexistent dans un même test.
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

/** Un round + un cycle minimal : parents obligatoires d'un accord (FK non nulles). */
async function creerCycle(over: Partial<typeof schema.rounds.$inferInsert> = {}) {
  const [round] = await db.insert(schema.rounds)
    .values({ label: 'J-14', scheduledFor: '2026-08-09', ...over }).returning()
  const [cycle] = await db.insert(schema.cycles)
    .values({ roundId: round.id, length: 2 }).returning()
  return cycle
}

/**
 * Crée un accord pour `participantId`. `contrepartie` alimente `takesSeatFrom`
 * (FK non nulle) — sans rapport avec la logique testée, juste une contrainte
 * à satisfaire. Le siège assigné (porte/rang/place) doit être fourni par
 * l'appelant et rester distinct entre accords d'un même test : il est unique
 * en base tous participants confondus (`accords_siege_occupe_key`).
 */
async function creerAccord(
  participantId: string,
  contrepartie: string,
  over: Partial<typeof schema.accords.$inferInsert>,
) {
  const cycle = await creerCycle()
  const [accord] = await db.insert(schema.accords).values({
    cycleId: cycle.id,
    participantId,
    takesSeatFrom: contrepartie,
    assignedPorte: 'K',
    assignedRang: 1,
    assignedPlace: 1,
    ...over,
  }).returning()
  return accord
}

const ID_INCONNU = '00000000-0000-0000-0000-000000000000'

beforeEach(reset)
afterEach(() => vi.restoreAllMocks())
afterAll(async () => { await db.$client.end() })

describe('positionEffective', () => {
  it('sans accord, renvoie la place déclarée sur le billet', async () => {
    const p = await creerParticipant({ porte: 'O', rang: 14, place: 8 })

    const position = await positionEffective(p.id)

    expect(position).toEqual({ porte: 'O', rang: 14, place: 8 })
  })

  it('avec un accord, renvoie la place assignée — pas celle du billet', async () => {
    const p = await creerParticipant({ porte: 'O', rang: 14, place: 8 })
    const autre = await creerParticipant()
    await creerAccord(p.id, autre.id, { assignedPorte: 'K', assignedRang: 9, assignedPlace: 3 })

    const position = await positionEffective(p.id)

    expect(position).toEqual({ porte: 'K', rang: 9, place: 3 })
  })

  it('avec deux accords, renvoie celle du plus récent', async () => {
    const p = await creerParticipant({ porte: 'O', rang: 14, place: 8 })
    const autre = await creerParticipant()
    // Accord du tour J-14, plus ancien : ne doit PAS être le résultat.
    await creerAccord(p.id, autre.id, {
      assignedPorte: 'K', assignedRang: 9, assignedPlace: 3,
      createdAt: new Date('2026-08-09T10:00:00Z'),
    })
    // Accord du tour J-7, plus récent : doit l'emporter.
    await creerAccord(p.id, autre.id, {
      assignedPorte: 'M', assignedRang: 2, assignedPlace: 1,
      createdAt: new Date('2026-08-16T10:00:00Z'),
    })

    const position = await positionEffective(p.id)

    expect(position).toEqual({ porte: 'M', rang: 2, place: 1 })
  })

  it('lève une exception pour un identifiant inconnu', async () => {
    await expect(positionEffective(ID_INCONNU)).rejects.toThrow()
  })

  it('délègue à positionsEffectives : une seule requête aussi pour le singulier', async () => {
    const p = await creerParticipant({ porte: 'O', rang: 14, place: 8 })

    const spy = vi.spyOn(db.$client, 'unsafe')
    await positionEffective(p.id)

    expect(spy).toHaveBeenCalledTimes(1)
  })
})

describe('positionsEffectives', () => {
  it('lot vide : Map vide, sans requête', async () => {
    const spy = vi.spyOn(db.$client, 'unsafe')

    const positions = await positionsEffectives([])

    expect(positions.size).toBe(0)
    expect(spy).not.toHaveBeenCalled()
  })

  it('lot mêlant participants avec et sans accord : la bonne valeur pour chacun', async () => {
    const sansAccord = await creerParticipant({ porte: 'O', rang: 14, place: 8 })
    const avecAccord = await creerParticipant({ porte: 'A', rang: 1, place: 1 })
    const autre = await creerParticipant()
    await creerAccord(avecAccord.id, autre.id, {
      assignedPorte: 'K', assignedRang: 9, assignedPlace: 3,
    })

    const positions = await positionsEffectives([sansAccord.id, avecAccord.id])

    expect(positions.get(sansAccord.id)).toEqual({ porte: 'O', rang: 14, place: 8 })
    expect(positions.get(avecAccord.id)).toEqual({ porte: 'K', rang: 9, place: 3 })
  })

  it('un identifiant inconnu (mais bien formé) est absent de la Map, sans lever', async () => {
    const connu = await creerParticipant({ porte: 'O', rang: 14, place: 8 })

    const positions = await positionsEffectives([connu.id, ID_INCONNU])

    expect(positions.size).toBe(1)
    expect(positions.has(ID_INCONNU)).toBe(false)
    expect(positions.get(connu.id)).toEqual({ porte: 'O', rang: 14, place: 8 })
  })

  it('un identifiant mal formé (pas un UUID) fait échouer le lot — comportement documenté, distinct du cas « inconnu »', async () => {
    const connu = await creerParticipant()

    await expect(positionsEffectives([connu.id, 'ceci-n-est-pas-un-uuid'])).rejects.toThrow()
  })

  it('un lot de 50 identifiants est résolu en une seule requête', async () => {
    const lot = await Promise.all(Array.from({ length: 50 }, () => creerParticipant()))
    const ids = lot.map((p) => p.id)

    const spy = vi.spyOn(db.$client, 'unsafe')
    const positions = await positionsEffectives(ids)

    // Preuve réelle, pas supposée : un seul appel au client bas niveau, et ce
    // seul appel est bien la requête de position (pas un autre appel incident).
    expect(spy).toHaveBeenCalledTimes(1)
    const [requete] = spy.mock.calls[0] ?? []
    expect(String(requete).toLowerCase()).toContain('lateral')

    expect(positions.size).toBe(50)
    for (const p of lot) {
      expect(positions.get(p.id)).toEqual({ porte: p.porte, rang: p.rang, place: p.place })
    }
  })
})
