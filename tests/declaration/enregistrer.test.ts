import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { sql, eq } from 'drizzle-orm'
import * as schema from '@/lib/db/schema'
import { db } from '@/lib/db'
import {
  enregistrerDeclaration,
  ERREUR_SIEGE_PRIS,
  ERREUR_TROP_DE_LIENS,
  LIENS_MAX_PAR_FENETRE,
  FENETRE_LIENS_MINUTES,
} from '@/lib/declaration/enregistrer'
import type { ValeursDeclaration } from '@/app/declarer/valider'

/**
 * Le chemin que TOUS les utilisateurs empruntent, et qui n'avait aucun test :
 * seul `validerDeclaration` (pur) était couvert, jamais l'enregistrement.
 */

async function reset() {
  await db.execute(sql`truncate table accords, proposals, cycles, rounds,
    magic_tokens, participants, groups restart identity cascade`)
}

const T0 = new Date('2026-08-01T10:00:00Z')

function declaration(sur: Partial<ValeursDeclaration> = {}): ValeursDeclaration {
  return {
    email: 'ethan@test.fr',
    categorie: 'GOLD',
    porte: 'O',
    rang: 14,
    place: 8,
    pseudo: 'ethan',
    isFlexible: false,
    ...sur,
  }
}

const participantDe = async (email: string) =>
  db.query.participants.findFirst({ where: eq(sql`lower(${schema.participants.email})`, email) })

describe('enregistrement d’une déclaration', () => {
  beforeEach(reset)
  afterAll(reset)

  it('crée le participant et réserve un lien', async () => {
    const r = await enregistrerDeclaration(declaration(), T0)
    expect(r.ok).toBe(true)

    const p = await participantDe('ethan@test.fr')
    expect(p).toMatchObject({ porte: 'O', rang: 14, place: 8, verifiedAt: null })

    const jetons = await db.select().from(schema.magicTokens)
    expect(jetons).toHaveLength(1)
    // Le jeton en clair ne doit jamais atteindre la base.
    expect(r.ok && jetons[0].tokenHash).not.toBe(r.ok && r.token)
  })

  it('corrige une déclaration non encore vérifiée', async () => {
    // Le piège : le participant est créé AVANT la confirmation d'email et
    // son siège est unique en base. Sans cette mise à jour, une faute de
    // frappe se retenait elle-même son propre siège pour toujours, avec un
    // message qui accusait quelqu'un d'autre.
    await enregistrerDeclaration(declaration({ rang: 14, place: 8 }), T0)
    const r = await enregistrerDeclaration(declaration({ rang: 15, place: 9 }), T0)

    expect(r.ok).toBe(true)
    const p = await participantDe('ethan@test.fr')
    expect(p).toMatchObject({ rang: 15, place: 9 })

    // Une seule ligne : on corrige, on ne duplique pas.
    expect(await db.select().from(schema.participants)).toHaveLength(1)
  })

  it('corrige aussi la catégorie, la porte, le pseudo et la flexibilité', async () => {
    await enregistrerDeclaration(declaration(), T0)
    await enregistrerDeclaration(
      declaration({ categorie: 'SILVER', porte: 'K', pseudo: 'autre', isFlexible: true }),
      T0,
    )
    const p = await participantDe('ethan@test.fr')
    expect(p).toMatchObject({
      categorie: 'SILVER',
      porte: 'K',
      pseudo: 'autre',
      isFlexible: true,
    })
  })

  it('ne touche JAMAIS à une déclaration déjà vérifiée', async () => {
    // Le formulaire sert aussi de connexion : une personne qui revient
    // ressaisit ses coordonnées de mémoire. Les appliquer déplacerait sa
    // place sur une frappe approximative, alors qu'elle peut déjà être
    // engagée dans un groupe, un cycle ou un accord.
    await enregistrerDeclaration(declaration(), T0)
    await db.update(schema.participants).set({ verifiedAt: T0 })

    const r = await enregistrerDeclaration(declaration({ rang: 99, place: 99 }), T0)

    expect(r.ok).toBe(true) // le lien de connexion part quand même
    const p = await participantDe('ethan@test.fr')
    expect(p).toMatchObject({ rang: 14, place: 8 })
  })

  it('refuse un siège tenu par quelqu’un d’autre', async () => {
    await enregistrerDeclaration(declaration({ email: 'autre@test.fr' }), T0)
    const r = await enregistrerDeclaration(declaration({ email: 'ethan@test.fr' }), T0)

    expect(r).toEqual({ ok: false, erreur: ERREUR_SIEGE_PRIS })
    // Aucun lien réservé pour la déclaration refusée : il ne reste que celui
    // de la première, qui elle avait abouti.
    expect(await db.select().from(schema.magicTokens)).toHaveLength(1)
  })

  it('ne déguise pas une autre erreur de base en conflit de siège', async () => {
    // Le formulaire par lequel tout le monde entre : annoncer « ce siège est
    // déjà déclaré par quelqu'un d'autre » à une personne dont le siège va
    // très bien, parce que la base a hoqueté, produit une panne
    // indiagnosticable depuis les messages qu'on reçoit. Ici, une porte
    // invalide viole une contrainte CHECK (23514), pas l'unicité (23505) :
    // elle doit remonter, pas être maquillée.
    await expect(
      enregistrerDeclaration(declaration({ porte: 'ZZZ' }), T0),
    ).rejects.toThrow()

    const p = await participantDe('ethan@test.fr')
    expect(p).toBeUndefined()
  })

  it('refuse une correction qui viendrait prendre le siège d’un autre', async () => {
    await enregistrerDeclaration(declaration({ email: 'autre@test.fr', rang: 20 }), T0)
    await enregistrerDeclaration(declaration({ email: 'ethan@test.fr', rang: 14 }), T0)

    const r = await enregistrerDeclaration(declaration({ email: 'ethan@test.fr', rang: 20 }), T0)
    expect(r).toEqual({ ok: false, erreur: ERREUR_SIEGE_PRIS })

    // Sa propre déclaration reste intacte : un refus ne casse rien.
    const p = await participantDe('ethan@test.fr')
    expect(p).toMatchObject({ rang: 14 })
  })
})

describe('plafond de liens par adresse', () => {
  beforeEach(reset)
  afterAll(reset)

  it('laisse passer le nombre annoncé puis refuse', async () => {
    for (let i = 0; i < LIENS_MAX_PAR_FENETRE; i++) {
      const r = await enregistrerDeclaration(declaration(), T0)
      expect(r.ok).toBe(true)
    }
    const refuse = await enregistrerDeclaration(declaration(), T0)
    expect(refuse).toEqual({ ok: false, erreur: ERREUR_TROP_DE_LIENS })
    expect(await db.select().from(schema.magicTokens)).toHaveLength(LIENS_MAX_PAR_FENETRE)
  })

  it('rouvre après la fenêtre', async () => {
    for (let i = 0; i < LIENS_MAX_PAR_FENETRE; i++) {
      await enregistrerDeclaration(declaration(), T0)
    }
    const apres = new Date(T0.getTime() + (FENETRE_LIENS_MINUTES + 1) * 60_000)
    expect((await enregistrerDeclaration(declaration(), apres)).ok).toBe(true)
  })

  it('compte par adresse, pas globalement', async () => {
    // Un plafond global se retournerait contre le site le soir de
    // l'annonce sur Discord, quand cent personnes déclarent en dix minutes.
    for (let i = 0; i < LIENS_MAX_PAR_FENETRE; i++) {
      await enregistrerDeclaration(declaration({ email: 'sature@test.fr' }), T0)
    }
    const autre = await enregistrerDeclaration(
      declaration({ email: 'autre@test.fr', rang: 77 }),
      T0,
    )
    expect(autre.ok).toBe(true)
  })

  it('enregistre quand même la correction lorsqu’il refuse le lien', async () => {
    // La déclaration doit aboutir même quand on refuse d'envoyer un lien de
    // plus : sinon quelqu'un qui corrige sa place trois fois de suite
    // perdrait aussi sa correction.
    for (let i = 0; i < LIENS_MAX_PAR_FENETRE; i++) {
      await enregistrerDeclaration(declaration(), T0)
    }
    const r = await enregistrerDeclaration(declaration({ rang: 42, place: 3 }), T0)
    expect(r.ok).toBe(false)

    const p = await participantDe('ethan@test.fr')
    expect(p).toMatchObject({ rang: 42, place: 3 })
  })
})
