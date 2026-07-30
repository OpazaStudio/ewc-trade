import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { sql } from 'drizzle-orm'
import * as schema from '@/lib/db/schema'
import { db } from '@/lib/db'
import { positionsEffectives } from '@/lib/rounds/effective-position'
import { resumerEtat, type ParticipantAdmin } from '@/lib/admin/tableau'

/**
 * Le test qui discrimine.
 *
 * `tests/admin/tableau.test.ts` prouve que `resumerEtat` compte bien la
 * porte effective — mais sur des objets construits à la main, où l'écart
 * entre le billet et la place occupée est posé par le test lui-même. Il ne
 * prouve rien de la chaîne réelle : lire les participants, aller chercher
 * leur position effective en base, et brancher l'une sur l'autre.
 *
 * Or la vérification manuelle sur la base de développement ne pouvait PAS
 * trancher : deux personnes qui échangent leurs places (K→O et O→K)
 * laissent les portes K et O avec exactement les mêmes totaux qu'avant.
 * Compter la porte du billet y donnait le même écran, au pixel près. Un
 * échange est une permutation ; il faut donc un jeu de données qui n'en soit
 * pas un pour que la différence devienne visible.
 *
 * D'où ce test : un accord SANS contrepartie symétrique, où lire le billet
 * plutôt que la place occupée change le résultat affiché. C'est
 * artificiel — un vrai cycle est toujours équilibré — et c'est précisément
 * ce qui en fait un test.
 */

async function reset() {
  await db.execute(sql`truncate table accords, proposals, cycles, rounds,
    magic_tokens, participants, groups restart identity cascade`)
}

let compteurRang = 0

async function creerParticipant(over: Partial<typeof schema.participants.$inferInsert> = {}) {
  compteurRang += 1
  const [p] = await db
    .insert(schema.participants)
    .values({
      email: `${Math.random().toString(36).slice(2)}@test.fr`,
      categorie: 'GOLD',
      porte: 'O',
      rang: compteurRang,
      place: 1,
      verifiedAt: new Date(),
      ...over,
    })
    .returning()
  return p
}

async function creerAccord(
  participantId: string,
  contrepartie: string,
  assignedPorte: string,
  assignedRang: number,
) {
  const [round] = await db
    .insert(schema.rounds)
    .values({ label: 'J-14', scheduledFor: '2026-08-09' })
    .returning()
  const [cycle] = await db
    .insert(schema.cycles)
    .values({ roundId: round.id, length: 2 })
    .returning()
  await db.insert(schema.accords).values({
    cycleId: cycle.id,
    participantId,
    takesSeatFrom: contrepartie,
    assignedPorte,
    assignedRang,
    assignedPlace: 1,
  })
}

/**
 * Exactement la composition faite par `app/admin/page.tsx` : lire les
 * lignes, demander les positions effectives, brancher. Si la page cesse un
 * jour de passer par `positionsEffectives`, ce test ne le verra pas — mais
 * il garantit que la composition qu'elle écrit produit bien ce qu'on croit.
 */
async function tableauDepuisLaBase() {
  const lignes = await db
    .select({
      id: schema.participants.id,
      categorie: schema.participants.categorie,
      porte: schema.participants.porte,
      groupId: schema.participants.groupId,
      verifiedAt: schema.participants.verifiedAt,
      settledAt: schema.participants.settledAt,
      isFlexible: schema.participants.isFlexible,
    })
    .from(schema.participants)
  const groupes = await db
    .select({ id: schema.groups.id, lockedAt: schema.groups.lockedAt })
    .from(schema.groups)
  const positions = await positionsEffectives(lignes.map((l) => l.id))

  const participantsAdmin: ParticipantAdmin[] = lignes.map((l) => ({
    id: l.id,
    categorie: l.categorie,
    porteDeclaree: l.porte,
    porteEffective: positions.get(l.id)?.porte ?? l.porte,
    groupId: l.groupId,
    verifie: l.verifiedAt !== null,
    regle: l.settledAt !== null,
    flexible: l.isFlexible,
  }))

  return {
    effectif: resumerEtat(participantsAdmin, groupes.map((g) => ({ id: g.id, verrouille: g.lockedAt !== null }))),
    // Le même calcul en lisant le billet : la version fausse, gardée pour
    // que le test échoue si les deux se mettent à coïncider.
    declare: resumerEtat(
      participantsAdmin.map((p) => ({ ...p, porteEffective: p.porteDeclaree })),
      groupes.map((g) => ({ id: g.id, verrouille: g.lockedAt !== null })),
    ),
  }
}

describe('tableau admin sur la base réelle', () => {
  beforeEach(reset)
  afterAll(reset)

  it('place un participant à la porte de son accord, pas à celle de son billet', async () => {
    const contrepartie = await creerParticipant({ porte: 'T' })
    const deplace = await creerParticipant({ porte: 'K' })
    await creerAccord(deplace.id, contrepartie.id, 'Z', 1)

    const { effectif, declare } = await tableauDepuisLaBase()

    const portes = Object.fromEntries(effectif.portes.map((l) => [l.porte, l.total]))
    expect(portes).toEqual({ T: 1, Z: 1 })
    expect(portes.K).toBeUndefined()

    // Le garde-fou : sans la position effective, l'écran serait différent.
    // Si cette assertion tombe un jour, c'est que le jeu de données a cessé
    // de discriminer et que le test ne prouve plus rien.
    expect(declare.portes.map((l) => l.porte)).toEqual(['K', 'T'])
  })

  it('ne retient que le dernier accord quand un participant en a plusieurs', async () => {
    const contrepartie = await creerParticipant({ porte: 'T' })
    const deplace = await creerParticipant({ porte: 'K' })
    await creerAccord(deplace.id, contrepartie.id, 'Y', 1)
    await creerAccord(deplace.id, contrepartie.id, 'Z', 2)

    const { effectif } = await tableauDepuisLaBase()
    const portes = effectif.portes.map((l) => l.porte)
    expect(portes).toContain('Z')
    expect(portes).not.toContain('Y')
  })

  it('déclare un groupe réuni par l’échange quand l’accord l’a rassemblé', async () => {
    const [groupe] = await db
      .insert(schema.groups)
      .values({ code: 'ZZZZ', ownerId: '00000000-0000-0000-0000-000000000001' })
      .returning()

    const reste = await creerParticipant({ porte: 'T', groupId: groupe.id })
    const rejoint = await creerParticipant({ porte: 'K', groupId: groupe.id })
    const contrepartie = await creerParticipant({ porte: 'B' })
    // Il rejoint la porte T de son camarade : le lot passe de deux portes à une.
    await creerAccord(rejoint.id, contrepartie.id, 'T', 900)
    await db
      .update(schema.participants)
      .set({ settledAt: new Date() })
      .where(sql`id = ${rejoint.id}`)

    const { effectif, declare } = await tableauDepuisLaBase()

    const lot = effectif.groupes.find((l) => l.membres === 2)!
    expect(lot.portesDeclarees).toEqual(['K', 'T'])
    expect(lot.portesEffectives).toEqual(['T'])
    expect(lot.etat).toBe('reuni')
    expect(lot.reuniParEchange).toBe(true)
    expect(effectif.regroupement).toMatchObject({ lots: 1, reunis: 1, parEchange: 1, enProgres: 0, seuls: 0 })

    // Sur le billet seul, ce groupe passerait pour dispersé — c'est-à-dire
    // que la console annoncerait un échec là où le site vient de réussir.
    expect(declare.regroupement).toMatchObject({ lots: 1, reunis: 0, parEchange: 0 })
    expect(reste.porte).toBe('T')
  })
})
