import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { sql, eq } from 'drizzle-orm'
import * as schema from '@/lib/db/schema'
import * as recapTemplateModule from '@/lib/email/templates/recap'
import * as emailClientModule from '@/lib/email/client'
import * as recapModule from '@/lib/rounds/recap'
import { envoyerRecaps } from '@/lib/rounds/recap'
import { expirerPropositions } from '@/lib/rounds/respond'
import { GET } from '@/app/api/cron/recap/route'
import { urlBaseDeTest } from '../setup/url-base-de-test'

const client = postgres(urlBaseDeTest())
const db = drizzle(client, { schema })

const SECRET = 'test-cron-secret-recap'
const URL_CRON = 'http://localhost/api/cron/recap'

async function reset() {
  await db.execute(sql`truncate table accords, proposals, cycles, rounds,
    magic_tokens, recap_envois, participants, groups restart identity cascade`)
}

/**
 * Même logique que `tests/rounds/effective-position.test.ts` : un compteur
 * croissant pour `rang`, jamais remis à zéro entre les tests — suffisant
 * pour garantir l'unicité de `(categorie, porte, rang, place)`.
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
    .values({ label: 'J-14', scheduledFor: '2026-08-09', status: 'done', ...over }).returning()
  const [cycle] = await db.insert(schema.cycles).values({ roundId: round.id, length: 2 }).returning()
  return cycle
}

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

/**
 * Groupe verrouillé avec ses membres — copié à l'identique de
 * `tests/rounds/run.test.ts` / `tests/rounds/respond.test.ts` (même ordre
 * d'écriture imposé par la dépendance circulaire groups/participants).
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

/** Retrouve l'appel à `emailRecap` destiné à un pseudo donné — jamais l'ordre brut. */
function donneesPour(
  spy: { mock: { calls: unknown[][] } },
  pseudo: string,
): import('@/lib/email/templates/recap').DonneesRecap {
  const appel = spy.mock.calls.find((c) => (c[0] as { pseudo: string | null }).pseudo === pseudo)
  if (!appel) throw new Error(`Aucun appel à emailRecap trouvé pour pseudo=${pseudo}.`)
  return appel[0] as import('@/lib/email/templates/recap').DonneesRecap
}

beforeEach(async () => {
  await reset()
  process.env.CRON_SECRET = SECRET
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})
afterAll(async () => { await client.end() })

describe('envoyerRecaps', () => {
  it('un participant sans accord reçoit un récap qui indique la même place des deux côtés', async () => {
    await creerParticipant({ pseudo: 'Cible', porte: 'O', rang: 14, place: 8 })
    const spy = vi.spyOn(recapTemplateModule, 'emailRecap')

    const resultat = await envoyerRecaps(new Date('2026-08-22T09:00:00Z'))

    expect(resultat).toEqual({ envoyes: 1, ignores: 0, dejaEnvoye: false })
    const donnees = donneesPour(spy, 'Cible')
    expect(donnees.billet).toEqual({ porte: 'O', rang: 14, place: 8 })
    expect(donnees.assise).toEqual({ porte: 'O', rang: 14, place: 8 })
  })

  it('un participant avec un accord voit la place du billet et la place à occuper, distinctes', async () => {
    const cible = await creerParticipant({ pseudo: 'Cible', porte: 'O', rang: 14, place: 8 })
    const autre = await creerParticipant({ pseudo: 'Autre' })
    await creerAccord(cible.id, autre.id, { assignedPorte: 'K', assignedRang: 9, assignedPlace: 3 })
    const spy = vi.spyOn(recapTemplateModule, 'emailRecap')

    await envoyerRecaps(new Date('2026-08-22T09:00:00Z'))

    const donnees = donneesPour(spy, 'Cible')
    expect(donnees.billet).toEqual({ porte: 'O', rang: 14, place: 8 })
    expect(donnees.assise).toEqual({ porte: 'K', rang: 9, place: 3 })
    expect(donnees.billet).not.toEqual(donnees.assise)
  })

  it('un participant avec deux accords voit celle du plus récent', async () => {
    const cible = await creerParticipant({ pseudo: 'Cible', porte: 'O', rang: 14, place: 8 })
    const autre = await creerParticipant({ pseudo: 'Autre' })
    // Accord du tour J-14, plus ancien : ne doit PAS être le résultat.
    await creerAccord(cible.id, autre.id, {
      assignedPorte: 'K', assignedRang: 9, assignedPlace: 3,
      createdAt: new Date('2026-08-09T10:00:00Z'),
    })
    // Accord du tour J-7, plus récent : doit l'emporter.
    await creerAccord(cible.id, autre.id, {
      assignedPorte: 'M', assignedRang: 2, assignedPlace: 1,
      createdAt: new Date('2026-08-16T10:00:00Z'),
    })
    const spy = vi.spyOn(recapTemplateModule, 'emailRecap')

    await envoyerRecaps(new Date('2026-08-22T09:00:00Z'))

    const donnees = donneesPour(spy, 'Cible')
    expect(donnees.assise).toEqual({ porte: 'M', rang: 2, place: 1 })
  })

  it('les membres listés sont ceux du groupe et de la même catégorie, jamais d’une autre', async () => {
    await creerGroupeAvecMembres([
      { categorie: 'GOLD', pseudo: 'Cible', porte: 'O' },
      { categorie: 'GOLD', pseudo: 'Coequipier', porte: 'K' },
      // Même groupe, autre catégorie : les échanges ne franchissent jamais
      // une catégorie (spec) — ne doit jamais apparaître dans les membres.
      { categorie: 'SILVER', pseudo: 'AutreCategorie', porte: 'O' },
    ])
    // Autre groupe, même catégorie : pas plus légitime à apparaître.
    await creerGroupeAvecMembres([
      { categorie: 'GOLD', pseudo: 'GroupeVoisin', porte: 'O' },
    ])
    const spy = vi.spyOn(recapTemplateModule, 'emailRecap')

    await envoyerRecaps(new Date('2026-08-22T09:00:00Z'))

    const donnees = donneesPour(spy, 'Cible')
    const pseudosMembres = donnees.membres.map((m) => m.pseudo).sort()
    expect(pseudosMembres).toEqual(['Cible', 'Coequipier'])
  })

  it('aucun email n’est envoyé à un participant non vérifié', async () => {
    const verifie = await creerParticipant({ pseudo: 'Verifie' })
    const nonVerifie = await creerParticipant({ pseudo: 'NonVerifie', verifiedAt: null })
    const spyTemplate = vi.spyOn(recapTemplateModule, 'emailRecap')
    const spyEnvoyer = vi.spyOn(emailClientModule, 'envoyer')

    const resultat = await envoyerRecaps(new Date('2026-08-22T09:00:00Z'))

    expect(resultat).toEqual({ envoyes: 1, ignores: 1, dejaEnvoye: false })
    expect(spyTemplate.mock.calls.some((c) => (c[0] as { pseudo: string | null }).pseudo === 'NonVerifie')).toBe(false)
    expect(spyEnvoyer.mock.calls.some((c) => c[0] === nonVerifie.email)).toBe(false)
    expect(spyEnvoyer.mock.calls.some((c) => c[0] === verifie.email)).toBe(true)
  })

  // --- Dépendance d'ordonnancement recap → expiration (choix documenté dans le rapport de tâche).

  it('expire d’abord automatiquement une proposition en retard avant de composer les récaps', async () => {
    const a = await creerParticipant({ pseudo: 'A', porte: 'X' })
    const b = await creerParticipant({ pseudo: 'B', porte: 'Y' })
    const cycle = await creerCycle({ label: 'J-3', scheduledFor: '2026-08-20' })
    await db.insert(schema.proposals).values([
      { cycleId: cycle.id, participantId: a.id, fromPorte: 'X', toPorte: 'Y', expiresAt: new Date('2026-08-21T10:00:00Z') },
      { cycleId: cycle.id, participantId: b.id, fromPorte: 'Y', toPorte: 'X', expiresAt: new Date('2026-08-21T10:00:00Z') },
    ])
    const spy = vi.spyOn(recapTemplateModule, 'emailRecap')

    const resultat = await envoyerRecaps(new Date('2026-08-22T09:00:00Z'))

    expect(resultat).toEqual({ envoyes: 2, ignores: 0, dejaEnvoye: false })

    const propsEnBase = await db.select().from(schema.proposals).where(eq(schema.proposals.cycleId, cycle.id))
    expect(propsEnBase).toHaveLength(2)
    for (const p of propsEnBase) expect(p.status).toBe('expired')
    const cycleEnBase = await db.query.cycles.findFirst({ where: eq(schema.cycles.id, cycle.id) })
    expect(cycleEnBase?.status).toBe('cancelled')

    // Le cycle a été annulé, pas exécuté : aucun accord, donc billet == assise.
    const donneesA = donneesPour(spy, 'A')
    expect(donneesA.billet).toEqual(donneesA.assise)
  })

  it('refuse d’envoyer si des propositions restent en attente avec une échéance future (J-3 relancé tardivement)', async () => {
    const a = await creerParticipant({ pseudo: 'A', porte: 'X' })
    const b = await creerParticipant({ pseudo: 'B', porte: 'Y' })
    const cycle = await creerCycle({ label: 'J-3', scheduledFor: '2026-08-22' })
    await db.insert(schema.proposals).values([
      { cycleId: cycle.id, participantId: a.id, fromPorte: 'X', toPorte: 'Y', expiresAt: new Date('2026-08-23T10:00:00Z') },
      { cycleId: cycle.id, participantId: b.id, fromPorte: 'Y', toPorte: 'X', expiresAt: new Date('2026-08-23T10:00:00Z') },
    ])
    const spyTemplate = vi.spyOn(recapTemplateModule, 'emailRecap')
    const spyEnvoyer = vi.spyOn(emailClientModule, 'envoyer')

    await expect(envoyerRecaps(new Date('2026-08-22T09:00:00Z'))).rejects.toThrow()

    expect(spyTemplate).not.toHaveBeenCalled()
    expect(spyEnvoyer).not.toHaveBeenCalled()

    const propsEnBase = await db.select().from(schema.proposals).where(eq(schema.proposals.cycleId, cycle.id))
    for (const p of propsEnBase) expect(p.status).toBe('pending')
  })

  // --- Un seul envoi réel, jamais deux (choix documenté dans le rapport de tâche).

  it('deux déclenchements successifs : le second n’envoie rien et le signale', async () => {
    await creerParticipant({ pseudo: 'Cible' })
    const spyTemplate = vi.spyOn(recapTemplateModule, 'emailRecap')

    const premier = await envoyerRecaps(new Date('2026-08-22T09:00:00Z'))
    expect(premier).toEqual({ envoyes: 1, ignores: 0, dejaEnvoye: false })
    expect(spyTemplate).toHaveBeenCalledTimes(1)

    // Un second appel, plus tard le même jour — pas de concurrence ici,
    // juste un second déclenchement (double clic sur `/admin`, ou cron
    // relancé manuellement après le premier envoi).
    const second = await envoyerRecaps(new Date('2026-08-22T09:05:00Z'))

    // Le compte du PREMIER envoi, pas recalculé : c'est ce qui permet à un
    // administrateur qui reclique de voir qu'il n'a rien cassé, avec le
    // vrai chiffre plutôt qu'un zéro qui laisserait croire à un problème.
    expect(second).toEqual({ envoyes: 1, ignores: 0, dejaEnvoye: true })
    // Toujours un seul appel au template : rien n'a été recomposé.
    expect(spyTemplate).toHaveBeenCalledTimes(1)
  })

  it('protège deux déclenchements réellement simultanés (pas seulement successifs) : un seul jeu d’emails', async () => {
    await creerParticipant({ pseudo: 'Cible' })
    const spyTemplate = vi.spyOn(recapTemplateModule, 'emailRecap')

    // Réchauffe le pool de connexions AVANT de lancer la course : deux
    // appels sans effet (rien à expirer) mais qui passent chacun par
    // `db.transaction(...)`, donc s'approprient chacun une connexion. Sans
    // ça, la course ci-dessous n'en est pas une : le premier des deux
    // appels à `envoyerRecaps` peut committer sa réservation en entier
    // avant même que le second n'ait obtenu sa propre connexion — les deux
    // finissent alors par se succéder proprement, verrou ou pas, et le test
    // ne prouve plus rien (même piège documenté dans
    // `tests/rounds/respond.test.ts`, pour l'acceptation concurrente d'une
    // proposition).
    await Promise.all([
      expirerPropositions(new Date('2000-01-01T00:00:00Z')),
      expirerPropositions(new Date('2000-01-01T00:00:00Z')),
    ])

    // Aucun `await` entre les deux : vraie course sur la réservation, pas
    // deux appels successifs (déjà couverts par le test précédent).
    const resultats = await Promise.allSettled([
      envoyerRecaps(new Date('2026-08-22T09:00:00Z')),
      envoyerRecaps(new Date('2026-08-22T09:00:00Z')),
    ])

    const remplis = resultats.filter(
      (r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof envoyerRecaps>>> => r.status === 'fulfilled',
    )
    const rejetes = resultats.filter((r) => r.status === 'rejected')

    // Aucun des deux ne doit planter : le perdant de la course doit
    // résoudre proprement `dejaEnvoye: true`, jamais lever.
    expect(rejetes).toHaveLength(0)
    expect(remplis).toHaveLength(2)

    const reellementEnvoyes = remplis.filter((r) => r.value.dejaEnvoye === false)
    const dejaEnvoyes = remplis.filter((r) => r.value.dejaEnvoye === true)
    expect(reellementEnvoyes).toHaveLength(1)
    expect(dejaEnvoyes).toHaveLength(1)

    // La preuve qui compte vraiment — celle qui distingue un verrou présent
    // d'un verrou retiré : un seul jeu d'emails composés, quel que soit le
    // nombre d'appels concurrents à `envoyerRecaps`. Vérifié par retrait
    // volontaire du verrou (voir le rapport de tâche pour la preuve
    // empirique) : sans lui, ce compte double.
    expect(spyTemplate).toHaveBeenCalledTimes(1)

    // Une seule ligne en base, marquée terminée avec les vrais comptes.
    const lignesRecapEnvois = await db.select().from(schema.recapEnvois)
    expect(lignesRecapEnvois).toHaveLength(1)
    expect(lignesRecapEnvois[0].completedAt).not.toBeNull()
  })
})

describe('cron récap', () => {
  it('le cron refuse de s’exécuter avant le 22 août 2026', async () => {
    await creerParticipant()
    vi.setSystemTime(new Date('2026-08-21T23:59:59Z'))
    const spy = vi.spyOn(recapModule, 'envoyerRecaps')

    const reponse = await GET(new Request(URL_CRON, {
      headers: { authorization: `Bearer ${SECRET}` },
    }))

    expect(reponse.status).not.toBe(200)
    expect(spy).not.toHaveBeenCalled()
  })

  it('le cron s’exécute le 22 août 2026 et après', async () => {
    await creerParticipant()
    vi.setSystemTime(new Date('2026-08-22T00:00:00Z'))

    const reponse = await GET(new Request(URL_CRON, {
      headers: { authorization: `Bearer ${SECRET}` },
    }))

    expect(reponse.status).toBe(200)
    const corps = await reponse.json()
    expect(corps.envoyes).toBeGreaterThan(0)
  })

  it('le cron refuse un appel sans le bon secret', async () => {
    vi.setSystemTime(new Date('2026-08-22T09:00:00Z'))
    const spy = vi.spyOn(recapModule, 'envoyerRecaps')

    const sansHeader = await GET(new Request(URL_CRON))
    expect(sansHeader.status).toBe(401)

    const mauvaisSecret = await GET(new Request(URL_CRON, {
      headers: { authorization: 'Bearer mauvais-secret' },
    }))
    expect(mauvaisSecret.status).toBe(401)

    expect(spy).not.toHaveBeenCalled()
  })
})
