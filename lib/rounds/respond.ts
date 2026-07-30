/**
 * Répond à une proposition (accepte ou refuse), et exécute un cycle dès que
 * toutes ses jambes sont acceptées. Pendant de `lib/rounds/run.ts` (tâche
 * 12) : celui-ci CRÉE les propositions d'un tour ; celui-ci les RÉSOUT, une
 * par une, jusqu'à exécuter ou annuler leur cycle.
 *
 * Trois fonctions exportées :
 * - `accepter` : marque une jambe acceptée ; si c'était la dernière du
 *   cycle, l'exécute dans la foulée (même transaction, même verrou).
 * - `refuser` : marque une jambe refusée, annule tout le cycle, et refuse
 *   TOUTES ses autres jambes — y compris celles déjà `accepted` (voir plus
 *   bas pourquoi).
 * - `expirerPropositions` : balaie les propositions `pending` dont
 *   `expiresAt` est dépassée, les marque `expired`, et annule leurs cycles.
 *   Pensée pour un cron, mais rejouable manuellement (`maintenant` optionnel).
 *
 * **Le verrou `SELECT … FOR UPDATE` sur `cycles` est LE point critique de ce
 * fichier.** Les trois fonctions l'acquièrent avant de toucher la moindre
 * proposition du cycle visé — c'est ce qui les rend mutuellement exclusives
 * sur un même cycle, y compris face à deux acceptations réellement
 * simultanées de la même jambe (double clic, deux onglets). Sans lui, deux
 * transactions concurrentes peuvent toutes les deux lire « cette proposition
 * est encore pending », puis toutes les deux tenter d'exécuter le cycle —
 * voir le test de concurrence dans `tests/rounds/respond.test.ts` (et sa
 * preuve empirique dans le rapport de tâche : verrou retiré, le test
 * échoue ; remis, il passe).
 *
 * **`settledAt` n'est écrit qu'à l'exécution du cycle, jamais à
 * l'acceptation individuelle d'une jambe.** Un participant qui a accepté
 * dans un cycle ensuite annulé par le refus (ou l'expiration) d'un autre
 * garde `settledAt` nul et revient intact au tour suivant — c'est pour ça
 * que `refuser` ne touche jamais `participants`.
 *
 * **`takesSeatFrom` et la place assignée.** Dans un cycle, le participant
 * qui se déplace vers la porte T prend le siège de celui qui en partait :
 * `takesSeatFrom` est l'UNIQUE autre jambe du même cycle dont `fromPorte`
 * égale mon `toPorte` (zéro ou plusieurs correspondances = cycle mal formé,
 * l'exécution échoue plutôt que de deviner). La place assignée est la place
 * DÉCLARÉE de cette personne (`participants.porte/rang/place`), pas une
 * position effective recalculée : quiconque apparaît dans un cycle actif n'a,
 * par construction, jamais eu d'accord antérieur (un accord règle
 * définitivement `settledAt`, qui exclut du matching — voir
 * `lib/rounds/effective-position.ts`), donc sa position effective et sa
 * place déclarée sont toujours identiques. Vérifié explicitement (pas
 * supposé) avant chaque écriture dans `accords`.
 *
 * **La catégorie est revérifiée ici, à l'exécution.** Le moteur (tâche 12)
 * garantit qu'un cycle ne mélange jamais deux catégories, mais on ne lui
 * fait pas confiance aveuglément : si deux participants du même cycle
 * diffèrent, l'anomalie est journalisée (`console.error`) et le cycle est
 * annulé proprement (`{ok:false}`, pas une exception) — à la différence
 * d'une violation de `accords_siege_occupe_key` (siège déjà occupé), qui
 * elle n'est JAMAIS rattrapée : elle signifierait que deux personnes se
 * voient attribuer le même siège physique, le défaut le plus grave possible
 * ici, et doit remonter telle quelle.
 *
 * **Les emails d'accord partent après le commit, jamais pendant la
 * transaction** — même discipline que `lib/rounds/run.ts` pour les emails de
 * proposition. C'est le seul endroit de toute l'application où le contact
 * d'un autre participant est révélé (double opt-in tout juste achevé).
 */
import { and, eq, inArray, lte } from 'drizzle-orm'
import { db, participants, cycles, proposals, accords } from '@/lib/db'
import { emailAccord } from '@/lib/email/templates/accord'
import { envoyer } from '@/lib/email/client'
import type { Categorie } from '@/lib/arena'
import { baseUrl } from '@/lib/config/base-url'

export type Resultat =
  | { ok: true; cycleExecute: boolean }
  | { ok: false; erreur: string }

type NouvelAccord = typeof accords.$inferInsert

/** Tout ce qu'il faut pour composer et envoyer un email d'accord, après le commit. */
type AccordPourEmail = {
  accordId: string
  destinataireEmail: string
  categorie: Categorie
  assignedPorte: string
  assignedRang: number
  assignedPlace: number
  contactAutre: string
  pseudoAutre: string | null
}

/** Forme interne du résultat d'`accepter`, avant d'être réduite à `Resultat` public. */
type SortieAccepter =
  | { ok: true; cycleExecute: false }
  | { ok: true; cycleExecute: true; accordsPourEmail: AccordPourEmail[] }
  | { ok: false; erreur: string }

const ERREUR_INTROUVABLE = 'Cette proposition n’existe pas ou ne t’appartient pas.'

/** Message clair par statut terminal — jamais utilisé pour `pending`. */
function messageDejaTraitee(status: string): string {
  switch (status) {
    case 'accepted':
      return 'Cette proposition a déjà été acceptée.'
    case 'refused':
      return 'Cette proposition a déjà été refusée.'
    case 'expired':
      return 'Cette proposition a expiré.'
    default:
      // Le statut est un simple `text` en base (pas d'enum Postgres) : cette
      // branche n'est atteignable que par une valeur qui n'a jamais dû être
      // écrite par ce module. Bug à faire remonter, pas à masquer.
      throw new Error(`Statut de proposition inattendu : "${status}".`)
  }
}

/**
 * Accepte une proposition. Si c'était la dernière jambe encore `pending` de
 * son cycle, exécute le cycle dans la foulée : crée un `accords` par
 * participant, marque tout le monde `settledAt`, passe le cycle à
 * `executed` — tout dans la même transaction que l'acceptation elle-même.
 */
export async function accepter(participantId: string, proposalId: string): Promise<Resultat> {
  const sortie = await db.transaction(async (tx): Promise<SortieAccepter> => {
    const [proposal] = await tx.select().from(proposals).where(eq(proposals.id, proposalId))
    if (!proposal || proposal.participantId !== participantId) {
      // Un tiers, ou un identifiant inexistant : même message, aucune
      // indication sur l'existence réelle de la proposition.
      return { ok: false, erreur: ERREUR_INTROUVABLE }
    }

    // Verrou AVANT toute relecture faisant foi : sérialise tout accepter()/
    // refuser()/expirerPropositions() concurrent visant ce même cycle.
    const [cycleRow] = await tx.select().from(cycles).where(eq(cycles.id, proposal.cycleId)).for('update')
    if (!cycleRow) {
      // Impossible en pratique (FK `proposals.cycleId → cycles.id`), mais un
      // module aussi sensible que celui-ci ne suppose jamais silencieusement.
      throw new Error(
        `Cycle ${proposal.cycleId} introuvable pour la proposition ${proposalId} : incohérence de données.`,
      )
    }

    // Relecture qui fait foi, une fois le verrou tenu : la lecture d'avant
    // (ownership) peut être périmée face à un concurrent qui vient de committer.
    const [actuelle] = await tx.select().from(proposals).where(eq(proposals.id, proposalId))
    if (!actuelle) {
      throw new Error(`Proposition ${proposalId} disparue entre deux lectures dans la même transaction.`)
    }
    if (actuelle.status !== 'pending') {
      return { ok: false, erreur: messageDejaTraitee(actuelle.status) }
    }
    // `actuelle` est encore pending mais le cycle qui la porte ne l'est
    // plus : incohérence entre les deux tables, jamais un cas normal — voir
    // docblock. Placé APRÈS le check `actuelle.status`, sinon on percute
    // cette branche à chaque double-clic après un cycle déjà résolu, ce qui
    // est un cas normal, pas une anomalie.
    if (cycleRow.status !== 'pending') {
      throw new Error(
        `Cycle ${cycleRow.id} au statut "${cycleRow.status}" alors que sa proposition ${proposalId} ` +
        `est encore "pending" — incohérence entre cycles et proposals.`,
      )
    }

    const maintenant = new Date()

    const misesAJour = await tx.update(proposals)
      .set({ status: 'accepted', respondedAt: maintenant })
      .where(and(eq(proposals.id, proposalId), eq(proposals.status, 'pending')))
      .returning()
    if (misesAJour.length === 0) {
      // Ne devrait jamais arriver : le verrou sur `cycleRow` garantit
      // qu'aucun autre accepter()/refuser()/expirerPropositions() n'a pu
      // toucher cette proposition entre la relecture ci-dessus et cette
      // écriture. Filet de sécurité explicite plutôt qu'une confiance
      // aveugle envers le verrou.
      throw new Error(
        `Course inattendue sur la proposition ${proposalId} : son statut a changé entre la ` +
        `vérification et l'écriture malgré le verrou de cycle.`,
      )
    }

    const jambes = await tx.select().from(proposals).where(eq(proposals.cycleId, cycleRow.id))
    if (jambes.length !== cycleRow.length) {
      // Une jambe manquante en base ferait paraître le cycle « entièrement
      // accepté » dès que les jambes PRÉSENTES le sont — sans ce garde-fou,
      // `toutesAcceptees` ci-dessous mentirait. Cycle mal formé, l'exécution
      // échoue plutôt que de deviner.
      throw new Error(
        `Cycle ${cycleRow.id} mal formé : ${jambes.length} proposition(s) en base pour une longueur ` +
        `déclarée de ${cycleRow.length}.`,
      )
    }

    const toutesAcceptees = jambes.every((j) => j.status === 'accepted')
    if (!toutesAcceptees) {
      return { ok: true, cycleExecute: false }
    }

    // --- Exécution du cycle : toutes les jambes viennent d'être acceptées.

    const participantIds = jambes.map((j) => j.participantId)
    const participantsDuCycle = await tx.select().from(participants)
      .where(inArray(participants.id, participantIds))
    const parId = new Map(participantsDuCycle.map((p) => [p.id, p]))

    const categoriesVues = new Set(participantsDuCycle.map((p) => p.categorie))
    if (categoriesVues.size > 1) {
      console.error(
        `[respond] cycle ${cycleRow.id} annulé à l'exécution : catégories incohérentes ` +
        `(${[...categoriesVues].join(', ')}) entre ses participants — bug de partition, pas un cas normal.`,
      )
      // Le cycle est mort : aucune jambe ne doit rester à `accepted`, sans
      // quoi le tableau de bord d'un participant laisserait croire que
      // l'échange va encore avoir lieu (même raison que le refus, plus bas).
      await tx.update(proposals).set({ status: 'refused' }).where(eq(proposals.cycleId, cycleRow.id))
      await tx.update(cycles)
        .set({ status: 'cancelled', resolvedAt: maintenant })
        .where(eq(cycles.id, cycleRow.id))
      return {
        ok: false,
        erreur: 'Ce cycle a été annulé : incohérence de catégorie détectée entre ses participants.',
      }
    }

    const aInserer: NouvelAccord[] = jambes.map((jambe) => {
      const sources = jambes.filter((autre) => autre.fromPorte === jambe.toPorte)
      if (sources.length !== 1) {
        throw new Error(
          `Cycle ${cycleRow.id} mal formé : ${sources.length} participant(s) partent de la porte ` +
          `${jambe.toPorte} (vers laquelle ${jambe.participantId} se dirige) au lieu d'exactement un — ` +
          `exécution refusée plutôt que devinée.`,
        )
      }
      const source = parId.get(sources[0].participantId)
      if (!source) {
        throw new Error(`Participant ${sources[0].participantId} introuvable pour le cycle ${cycleRow.id}.`)
      }
      if (source.porte !== sources[0].fromPorte) {
        // Un participant présent dans un cycle actif n'a, par construction,
        // jamais d'accord antérieur (voir docblock) : sa porte déclarée doit
        // toujours correspondre à la fromPorte enregistrée sur sa
        // proposition. Si ce n'est pas le cas, c'est un bug ailleurs — ne
        // pas l'accommoder ici.
        throw new Error(
          `Incohérence pour ${source.id} : porte déclarée (${source.porte}) différente de la fromPorte ` +
          `de sa proposition (${sources[0].fromPorte}).`,
        )
      }
      return {
        cycleId: cycleRow.id,
        participantId: jambe.participantId,
        takesSeatFrom: source.id,
        assignedPorte: source.porte,
        assignedRang: source.rang,
        assignedPlace: source.place,
      }
    })

    // Violation de `accords_siege_occupe_key` ici : ne JAMAIS la rattraper
    // (voir docblock) — elle doit remonter telle quelle.
    const accordsCrees = await tx.insert(accords).values(aInserer).returning()

    await tx.update(participants)
      .set({ settledAt: maintenant })
      .where(inArray(participants.id, participantIds))

    await tx.update(cycles)
      .set({ status: 'executed', resolvedAt: maintenant })
      .where(eq(cycles.id, cycleRow.id))

    const accordsPourEmail: AccordPourEmail[] = accordsCrees.map((a) => {
      const destinataire = parId.get(a.participantId)!
      const source = parId.get(a.takesSeatFrom)!
      return {
        accordId: a.id,
        destinataireEmail: destinataire.email,
        categorie: destinataire.categorie,
        assignedPorte: a.assignedPorte,
        assignedRang: a.assignedRang,
        assignedPlace: a.assignedPlace,
        contactAutre: source.email,
        pseudoAutre: source.pseudo,
      }
    })

    return { ok: true, cycleExecute: true, accordsPourEmail }
  })

  if (sortie.ok && sortie.cycleExecute) {
    // Après le commit seulement : une transaction ne doit jamais rester
    // ouverte pendant des appels réseau (même discipline que `run.ts`).
    await envoyerEmailsAccord(sortie.accordsPourEmail)
    return { ok: true, cycleExecute: true }
  }
  return sortie
}

/**
 * Refuse une proposition. Passe tout le cycle à `cancelled` et TOUTES ses
 * autres jambes à `refused` — y compris celles déjà `accepted` : le cycle
 * est mort, aucune jambe ne doit rester dans un état qui laisse croire que
 * l'échange va encore avoir lieu. Une jambe oubliée à `pending` occuperait
 * en plus l'index partiel `proposals_une_seule_en_attente` et bloquerait ce
 * participant au tour suivant.
 *
 * `settledAt` n'est jamais touché ici : personne n'a jamais été engagé par
 * un cycle qui ne s'est pas exécuté.
 */
export async function refuser(participantId: string, proposalId: string): Promise<Resultat> {
  return db.transaction(async (tx): Promise<Resultat> => {
    const [proposal] = await tx.select().from(proposals).where(eq(proposals.id, proposalId))
    if (!proposal || proposal.participantId !== participantId) {
      return { ok: false, erreur: ERREUR_INTROUVABLE }
    }

    const [cycleRow] = await tx.select().from(cycles).where(eq(cycles.id, proposal.cycleId)).for('update')
    if (!cycleRow) {
      throw new Error(
        `Cycle ${proposal.cycleId} introuvable pour la proposition ${proposalId} : incohérence de données.`,
      )
    }

    const [actuelle] = await tx.select().from(proposals).where(eq(proposals.id, proposalId))
    if (!actuelle) {
      throw new Error(`Proposition ${proposalId} disparue entre deux lectures dans la même transaction.`)
    }
    if (actuelle.status !== 'pending') {
      return { ok: false, erreur: messageDejaTraitee(actuelle.status) }
    }
    if (cycleRow.status !== 'pending') {
      throw new Error(
        `Cycle ${cycleRow.id} au statut "${cycleRow.status}" alors que sa proposition ${proposalId} ` +
        `est encore "pending" — incohérence entre cycles et proposals.`,
      )
    }

    const jambes = await tx.select().from(proposals).where(eq(proposals.cycleId, cycleRow.id))
    if (jambes.length !== cycleRow.length) {
      throw new Error(
        `Cycle ${cycleRow.id} mal formé : ${jambes.length} proposition(s) en base pour une longueur ` +
        `déclarée de ${cycleRow.length}.`,
      )
    }

    const maintenant = new Date()

    const misesAJour = await tx.update(proposals)
      .set({ status: 'refused', respondedAt: maintenant })
      .where(and(eq(proposals.id, proposalId), eq(proposals.status, 'pending')))
      .returning()
    if (misesAJour.length === 0) {
      throw new Error(
        `Course inattendue sur la proposition ${proposalId} : son statut a changé entre la ` +
        `vérification et l'écriture malgré le verrou de cycle.`,
      )
    }

    // Toutes les AUTRES jambes, quel que soit leur statut actuel (y compris
    // déjà `accepted`) — voir docblock de la fonction.
    const autresIds = jambes.map((j) => j.id).filter((id) => id !== proposalId)
    if (autresIds.length > 0) {
      await tx.update(proposals).set({ status: 'refused' }).where(inArray(proposals.id, autresIds))
    }

    await tx.update(cycles)
      .set({ status: 'cancelled', resolvedAt: maintenant })
      .where(eq(cycles.id, cycleRow.id))

    return { ok: true, cycleExecute: false }
  })
}

/**
 * Balaie les propositions `pending` dont `expiresAt` est dépassée : les
 * marque `expired`, et annule (`cancelled`) tous les cycles concernés.
 * Rejouable manuellement (`maintenant` par défaut à l'horloge réelle) —
 * pensée pour être appelée par un cron.
 *
 * Contrairement à `accepter`/`refuser`, une course perdue contre un
 * utilisateur (une proposition résolue entre la lecture initiale et
 * l'écriture, le temps d'acquérir les verrous) n'est PAS une anomalie ici :
 * un utilisateur qui gagne la course contre le cron est un cas normal, pas
 * un bug — d'où le `AND status = 'pending'` répété dans les UPDATE
 * eux-mêmes plutôt qu'un filet qui lève une exception.
 *
 * Ne cascade PAS vers une jambe sœur déjà `accepted` : seules les
 * propositions réellement `pending` ET dépassées deviennent `expired` — à
 * la différence de `refuser`, qui lui cascade explicitement (décision
 * documentée dans le rapport de tâche).
 */
export async function expirerPropositions(maintenant: Date = new Date()): Promise<number> {
  return db.transaction(async (tx) => {
    const enRetard = await tx.select().from(proposals)
      .where(and(eq(proposals.status, 'pending'), lte(proposals.expiresAt, maintenant)))

    if (enRetard.length === 0) return 0

    const cycleIds = [...new Set(enRetard.map((p) => p.cycleId))]

    // Verrouille tous les cycles concernés, triés par id : ordre
    // déterministe pour éviter un interblocage face à un appel concurrent
    // touchant un ensemble de cycles qui se chevauche (même discipline
    // qu'accepter()/refuser()). Une fois le verrou tenu sur un cycle, aucun
    // accepter()/refuser() concurrent ne peut plus le modifier avant le
    // commit d'ici.
    await tx.select().from(cycles).where(inArray(cycles.id, cycleIds)).orderBy(cycles.id).for('update')

    // `status = 'pending'` répété DANS le WHERE de l'UPDATE lui-même : le
    // SELECT ci-dessus qui a produit `enRetard` a pu être lu AVANT
    // l'acquisition des verrous, donc avant qu'un accepter()/refuser()
    // concurrent gagnant la course n'ait déjà résolu l'une de ces
    // propositions. Sans cette clause, cet appel écraserait un état plus
    // récent (par ex. un cycle déjà `executed`) avec `cancelled`.
    const expirees = await tx.update(proposals)
      .set({ status: 'expired' })
      .where(and(
        inArray(proposals.id, enRetard.map((p) => p.id)),
        eq(proposals.status, 'pending'),
      ))
      .returning()

    if (expirees.length === 0) return 0

    const cycleIdsReellementTouches = [...new Set(expirees.map((p) => p.cycleId))]
    await tx.update(cycles)
      .set({ status: 'cancelled', resolvedAt: maintenant })
      .where(and(
        inArray(cycles.id, cycleIdsReellementTouches),
        eq(cycles.status, 'pending'),
      ))

    return expirees.length
  })
}

/**
 * Un email d'accord par participant du cycle, envoyé après le commit —
 * jamais pendant la transaction. Un échec d'envoi (config manquante, erreur
 * réseau) est journalisé et n'interrompt jamais le traitement des autres
 * participants : le cycle est déjà commité en base à ce stade, son succès
 * ne dépend pas de la réussite des envois. Même schéma que
 * `notifierParticipants` dans `lib/rounds/run.ts`.
 */
async function envoyerEmailsAccord(accordsPourEmail: AccordPourEmail[]): Promise<void> {
  const base = baseUrl()

  await Promise.all(accordsPourEmail.map(async (a) => {
    const { sujet, html } = emailAccord({
      categorie: a.categorie,
      assignedPorte: a.assignedPorte,
      assignedRang: a.assignedRang,
      assignedPlace: a.assignedPlace,
      contactAutre: a.contactAutre,
      pseudoAutre: a.pseudoAutre,
      lienAccord: `${base}/accord/${a.accordId}`,
    })

    try {
      await envoyer(a.destinataireEmail, sujet, html)
    } catch (erreur) {
      console.error(
        `[respond] échec d'envoi de l'accord ${a.accordId} à ${a.destinataireEmail} :`,
        erreur,
      )
    }
  }))
}
