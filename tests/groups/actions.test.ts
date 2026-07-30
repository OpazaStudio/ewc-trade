import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { sql, eq } from 'drizzle-orm'
import * as schema from '@/lib/db/schema'
import * as codeModule from '@/lib/groups/code'
import {
  creerGroupePour,
  rejoindreGroupePour,
  verrouillerGroupePar,
  quitterGroupePour,
  definirPortePreferee,
} from '@/lib/groups/service'
import { urlBaseDeTest } from '../setup/url-base-de-test'
// Le pool du service, distinct de celui de ce fichier : c'est lui qu'il faut
// chauffer avant un test de concurrence.
import { db as dbApp } from '@/lib/db'

const client = postgres(urlBaseDeTest())
const db = drizzle(client, { schema })

async function reset() {
  await db.execute(sql`truncate table accords, proposals, cycles, rounds,
    magic_tokens, participants, groups restart identity cascade`)
}

/**
 * Par défaut déjà vérifié : c'est l'état normal d'un participant qui a un compte.
 * Chaque appel prend un rang distinct (compteur croissant) : plusieurs
 * participants coexistent dans un même test, et `(categorie, porte, rang, place)`
 * est unique en base — sans ça, le deuxième appel par défaut entrerait en
 * collision avec le premier sur le même siège.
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

async function relireParticipant(id: string) {
  return db.query.participants.findFirst({ where: eq(schema.participants.id, id) })
}

async function relireGroupe(id: string) {
  return db.query.groups.findFirst({ where: eq(schema.groups.id, id) })
}

beforeEach(reset)
afterAll(async () => { await client.end() })

describe('service groupes', () => {
  it('crée un groupe et y rattache le créateur', async () => {
    const proprio = await creerParticipant()

    const resultat = await creerGroupePour(proprio.id)

    expect(resultat.ok).toBe(true)
    if (!resultat.ok) return
    expect(resultat.groupe.ownerId).toBe(proprio.id)
    expect(resultat.groupe.code).toHaveLength(4)
    expect(resultat.groupe.lockedAt).toBeNull()

    const relu = await relireParticipant(proprio.id)
    expect(relu?.groupId).toBe(resultat.groupe.id)
  })

  it('refuse la création à un participant non vérifié', async () => {
    const proprio = await creerParticipant({ verifiedAt: null })

    const resultat = await creerGroupePour(proprio.id)

    expect(resultat.ok).toBe(false)
    if (resultat.ok) return
    expect(resultat.erreur.length).toBeGreaterThan(0)

    const relu = await relireParticipant(proprio.id)
    expect(relu?.groupId).toBeNull()
  })

  it('rejoint un groupe par son code, insensible à la casse', async () => {
    const proprio = await creerParticipant()
    const cree = await creerGroupePour(proprio.id)
    if (!cree.ok) throw new Error('préparation : création du groupe échouée')

    const membre = await creerParticipant()
    const codeSaisi = `  ${cree.groupe.code.toLowerCase()}  `

    const resultat = await rejoindreGroupePour(membre.id, codeSaisi)

    expect(resultat.ok).toBe(true)
    if (!resultat.ok) return
    expect(resultat.groupe.id).toBe(cree.groupe.id)

    const relu = await relireParticipant(membre.id)
    expect(relu?.groupId).toBe(cree.groupe.id)
  })

  it('refuse de rejoindre un code inconnu', async () => {
    const candidat = await creerParticipant()

    const resultat = await rejoindreGroupePour(candidat.id, 'ABCD')

    expect(resultat.ok).toBe(false)
    const relu = await relireParticipant(candidat.id)
    expect(relu?.groupId).toBeNull()
  })

  it('refuse de rejoindre un groupe verrouillé', async () => {
    const proprio = await creerParticipant()
    const cree = await creerGroupePour(proprio.id)
    if (!cree.ok) throw new Error('préparation : création du groupe échouée')
    const verrou = await verrouillerGroupePar(proprio.id, cree.groupe.id)
    if (!verrou.ok) throw new Error('préparation : verrouillage échoué')

    const candidat = await creerParticipant()
    const resultat = await rejoindreGroupePour(candidat.id, cree.groupe.code)

    expect(resultat.ok).toBe(false)
    const relu = await relireParticipant(candidat.id)
    expect(relu?.groupId).toBeNull()
  })

  it('refuse le verrouillage par un non-propriétaire', async () => {
    const proprio = await creerParticipant()
    const cree = await creerGroupePour(proprio.id)
    if (!cree.ok) throw new Error('préparation : création du groupe échouée')
    const intrus = await creerParticipant()

    const resultat = await verrouillerGroupePar(intrus.id, cree.groupe.id)

    expect(resultat.ok).toBe(false)
    const relu = await relireGroupe(cree.groupe.id)
    expect(relu?.lockedAt).toBeNull()
  })

  it('verrouille et empêche les départs ensuite', async () => {
    const proprio = await creerParticipant()
    const cree = await creerGroupePour(proprio.id)
    if (!cree.ok) throw new Error('préparation : création du groupe échouée')
    const membre = await creerParticipant()
    const rejoint = await rejoindreGroupePour(membre.id, cree.groupe.code)
    if (!rejoint.ok) throw new Error('préparation : adhésion échouée')

    const verrou = await verrouillerGroupePar(proprio.id, cree.groupe.id)

    expect(verrou.ok).toBe(true)
    if (!verrou.ok) return
    expect(verrou.groupe.lockedAt).not.toBeNull()

    const depart = await quitterGroupePour(membre.id)
    expect(depart.ok).toBe(false)

    const relu = await relireParticipant(membre.id)
    expect(relu?.groupId).toBe(cree.groupe.id)
  })

  it('refuse de changer de groupe à un participant settled', async () => {
    const proprio = await creerParticipant()
    const cree = await creerGroupePour(proprio.id)
    if (!cree.ok) throw new Error('préparation : création du groupe échouée')
    const settled = await creerParticipant({ settledAt: new Date() })

    const resultat = await rejoindreGroupePour(settled.id, cree.groupe.code)

    expect(resultat.ok).toBe(false)
    const relu = await relireParticipant(settled.id)
    expect(relu?.groupId).toBeNull()
  })

  it('refuse une porte préférée hors liste', async () => {
    const proprio = await creerParticipant()
    const cree = await creerGroupePour(proprio.id)
    if (!cree.ok) throw new Error('préparation : création du groupe échouée')

    const resultat = await definirPortePreferee(proprio.id, cree.groupe.id, 'Q')

    expect(resultat.ok).toBe(false)
    const relu = await relireGroupe(cree.groupe.id)
    expect(relu?.preferredPorte).toBeNull()
  })

  // --- Au-delà des 9 tests contractuels du brief : couverture des règles
  // "toutes vérifiées côté serveur et toutes testées" qui n'ont pas de nom dédié
  // dans le brief, mais qui restent des règles explicites de la tâche. Les 9
  // tests ci-dessus ne sont ni renommés ni modifiés.

  it('refuse à un participant non vérifié de rejoindre un groupe', async () => {
    const proprio = await creerParticipant()
    const cree = await creerGroupePour(proprio.id)
    if (!cree.ok) throw new Error('préparation : création du groupe échouée')
    const nonVerifie = await creerParticipant({ verifiedAt: null })

    const resultat = await rejoindreGroupePour(nonVerifie.id, cree.groupe.code)

    expect(resultat.ok).toBe(false)
    const relu = await relireParticipant(nonVerifie.id)
    expect(relu?.groupId).toBeNull()
  })

  it('refuse de définir la porte préférée à un non-propriétaire', async () => {
    const proprio = await creerParticipant()
    const cree = await creerGroupePour(proprio.id)
    if (!cree.ok) throw new Error('préparation : création du groupe échouée')
    const intrus = await creerParticipant()

    const resultat = await definirPortePreferee(intrus.id, cree.groupe.id, 'K')

    expect(resultat.ok).toBe(false)
    const relu = await relireGroupe(cree.groupe.id)
    expect(relu?.preferredPorte).toBeNull()
  })

  it('accepte une porte préférée valide, posée par le propriétaire, et peut l’effacer', async () => {
    const proprio = await creerParticipant()
    const cree = await creerGroupePour(proprio.id)
    if (!cree.ok) throw new Error('préparation : création du groupe échouée')

    const pose = await definirPortePreferee(proprio.id, cree.groupe.id, 'K')
    expect(pose.ok).toBe(true)
    if (pose.ok) expect(pose.groupe.preferredPorte).toBe('K')

    const efface = await definirPortePreferee(proprio.id, cree.groupe.id, null)
    expect(efface.ok).toBe(true)
    if (efface.ok) expect(efface.groupe.preferredPorte).toBeNull()
  })

  it('quitte un groupe non verrouillé avec succès', async () => {
    const proprio = await creerParticipant()
    const cree = await creerGroupePour(proprio.id)
    if (!cree.ok) throw new Error('préparation : création du groupe échouée')
    const membre = await creerParticipant()
    const rejoint = await rejoindreGroupePour(membre.id, cree.groupe.code)
    if (!rejoint.ok) throw new Error('préparation : adhésion échouée')

    const depart = await quitterGroupePour(membre.id)

    expect(depart.ok).toBe(true)
    const relu = await relireParticipant(membre.id)
    expect(relu?.groupId).toBeNull()
  })

  /**
   * Le départ d'un propriétaire. Sans règle, `groups.ownerId` — un `uuid`
   * `notNull` sans clé étrangère — désignerait quelqu'un qui n'est plus membre,
   * et qui pourrait pourtant continuer à verrouiller le groupe. Deux issues,
   * décidées par la présence ou non de membres restants.
   */
  it('transmet la propriété au membre le plus ancien quand le propriétaire part', async () => {
    const proprio = await creerParticipant({ pseudo: 'Proprio' })
    const cree = await creerGroupePour(proprio.id)
    if (!cree.ok) throw new Error('préparation : création du groupe échouée')

    // Deux membres, créés dans cet ordre : c'est `ancien` qui doit hériter.
    const ancien = await creerParticipant({ pseudo: 'Ancien' })
    const recent = await creerParticipant({ pseudo: 'Recent' })
    for (const m of [ancien, recent]) {
      const r = await rejoindreGroupePour(m.id, cree.groupe.code)
      if (!r.ok) throw new Error('préparation : adhésion échouée')
    }

    const depart = await quitterGroupePour(proprio.id)

    expect(depart).toMatchObject({ ok: true, effet: 'transmission', nouveauProprietaire: 'Ancien' })
    const groupe = await relireGroupe(cree.groupe.id)
    expect(groupe).not.toBeUndefined()
    expect(groupe?.ownerId).toBe(ancien.id)
    expect((await relireParticipant(proprio.id))?.groupId).toBeNull()
    // Le nouveau propriétaire doit pouvoir exercer sa propriété, sinon la
    // transmission n'est qu'une écriture sans effet.
    const verrou = await verrouillerGroupePar(ancien.id, cree.groupe.id)
    expect(verrou.ok).toBe(true)
  })

  it('dissout le groupe quand son propriétaire en est le dernier membre', async () => {
    const proprio = await creerParticipant()
    const cree = await creerGroupePour(proprio.id)
    if (!cree.ok) throw new Error('préparation : création du groupe échouée')

    const depart = await quitterGroupePour(proprio.id)

    expect(depart).toMatchObject({ ok: true, effet: 'dissolution' })
    expect(await relireGroupe(cree.groupe.id)).toBeUndefined()
    expect((await relireParticipant(proprio.id))?.groupId).toBeNull()
  })

  it('ne dissout ni ne transmet quand c’est un membre ordinaire qui part', async () => {
    const proprio = await creerParticipant()
    const cree = await creerGroupePour(proprio.id)
    if (!cree.ok) throw new Error('préparation : création du groupe échouée')
    const membre = await creerParticipant()
    const rejoint = await rejoindreGroupePour(membre.id, cree.groupe.code)
    if (!rejoint.ok) throw new Error('préparation : adhésion échouée')

    const depart = await quitterGroupePour(membre.id)

    expect(depart).toMatchObject({ ok: true, effet: 'depart' })
    const groupe = await relireGroupe(cree.groupe.id)
    expect(groupe?.ownerId).toBe(proprio.id)
  })

  it('laisse le groupe intact quand le propriétaire d’un groupe verrouillé tente de partir', async () => {
    const proprio = await creerParticipant()
    const cree = await creerGroupePour(proprio.id)
    if (!cree.ok) throw new Error('préparation : création du groupe échouée')
    await verrouillerGroupePar(proprio.id, cree.groupe.id)

    const depart = await quitterGroupePour(proprio.id)

    expect(depart.ok).toBe(false)
    // Ni dissous, ni transmis, ni détaché : le verrouillage prime sur tout.
    expect(await relireGroupe(cree.groupe.id)).not.toBeUndefined()
    expect((await relireParticipant(proprio.id))?.groupId).toBe(cree.groupe.id)
  })

  it('sérialise deux départs simultanés sans laisser de groupe sans propriétaire', async () => {
    // Le pool de connexions du service doit être chaud AVANT la course.
    // Ce projet a déjà connu un test de concurrence qui passait pour cette
    // seule raison : postgres.js ouvre ses connexions à la demande, donc deux
    // appels « simultanés » sur un pool froid se retrouvent sérialisés par
    // l'ouverture de socket, et la course n'a jamais lieu.
    await Promise.all(Array.from({ length: 4 }, () => dbApp.execute(sql`select 1`)))

    // Une seule occurrence suffirait à prouver le défaut, mais la fenêtre est
    // étroite : on répète pour que l'absence d'échec veuille dire quelque chose.
    for (let essai = 0; essai < 8; essai++) {
      const proprio = await creerParticipant()
      const cree = await creerGroupePour(proprio.id)
      if (!cree.ok) throw new Error('préparation : création du groupe échouée')
      const autre = await creerParticipant()
      const rejoint = await rejoindreGroupePour(autre.id, cree.groupe.code)
      if (!rejoint.ok) throw new Error('préparation : adhésion échouée')

      // Sans le `SELECT ... FOR UPDATE` du service, les deux transactions
      // lisent le même `ownerId` : celle du propriétaire voit l'autre comme
      // « membre restant » et lui transmet le groupe, pendant que celle de
      // l'autre, se croyant simple membre, s'en va sans rien reprendre. Il
      // reste un groupe vide dont le propriétaire est parti.
      await Promise.all([quitterGroupePour(proprio.id), quitterGroupePour(autre.id)])

      const groupe = await relireGroupe(cree.groupe.id)
      const membresRestants = await db.query.participants.findMany({
        where: eq(schema.participants.groupId, cree.groupe.id),
      })

      expect(membresRestants, `essai ${essai}`).toHaveLength(0)
      // L'invariant : soit le groupe n'existe plus, soit son propriétaire en
      // est encore membre. Jamais un groupe vide avec un propriétaire absent.
      expect(groupe, `essai ${essai} : groupe vide conservé avec un propriétaire absent`)
        .toBeUndefined()
    }
  })

  it('réessaie jusqu’à 5 fois en cas de collision de code puis échoue', async () => {
    const proprio1 = await creerParticipant()
    const dejaPris = await creerGroupePour(proprio1.id)
    if (!dejaPris.ok) throw new Error('préparation : création du groupe échouée')

    const spy = vi.spyOn(codeModule, 'genererCode').mockReturnValue(dejaPris.groupe.code)
    try {
      const proprio2 = await creerParticipant()
      const resultat = await creerGroupePour(proprio2.id)

      expect(resultat.ok).toBe(false)
      expect(spy).toHaveBeenCalledTimes(5)
    } finally {
      spy.mockRestore()
    }
  })
})
