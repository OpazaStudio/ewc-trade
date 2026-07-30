/**
 * Exécute un tour de matching de bout en bout. C'est le seul point du
 * système où le moteur (`lib/matching/engine.ts`, pur — pas d'I/O, pas
 * d'horloge) rencontre la base de données.
 *
 * Séquence, dans l'ordre :
 * 1. Trouve ou crée la ligne `rounds` pour ce label, la passe à `running`.
 * 2. Charge les participants éligibles (voir `chargerParticipantsEligibles`).
 * 3. Remplace leur porte déclarée par leur position effective.
 * 4. Appelle `computeMatching`, fonction pure.
 * 5. Écrit `cycles` et `proposals` dans une seule transaction, avec
 *    `expiresAt = maintenant + délai du tour`.
 * 6. Passe le tour à `done`, renseigne `executedAt` — DANS la même
 *    transaction qu'à l'étape 5.
 * 7. Envoie l'email de proposition à chaque participant concerné, après le
 *    commit seulement : une transaction ne doit jamais rester ouverte
 *    pendant des appels réseau.
 *
 * Deux pièges documentés ici parce qu'aucun test évident ne les signale si
 * on les inverse :
 *
 * - **`groups.lockedAt` et `participants.settledAt` vont dans des sens
 *   opposés.** Le premier fait ENTRER dans le matching (le groupe est
 *   prêt) ; le second fait SORTIR (un accord engage déjà cette place).
 *   Voir `chargerParticipantsEligibles`.
 * - **L'index partiel `proposals_une_seule_en_attente`** garantit qu'un
 *   participant n'a jamais deux propositions en attente. S'il est violé
 *   ici, c'est que le moteur a produit deux cycles réclamant la même
 *   personne — un bug de partition, jamais un cas normal. La transaction
 *   doit échouer et l'erreur remonter telle quelle : jamais rattrapée
 *   silencieusement, jamais de `onConflictDoNothing`, jamais de filtrage
 *   des doublons avant l'insertion (voir la transaction plus bas).
 */
import { and, eq, isNotNull, isNull, or, sql } from 'drizzle-orm'
import { db, participants, groups, rounds, cycles, proposals } from '@/lib/db'
import { computeMatching } from '@/lib/matching/engine'
import type { MatchGroup, MatchParticipant } from '@/lib/matching/types'
import { positionsEffectives } from './effective-position'
// Pas de cycle d'import : `respond.ts` ne cite `run.ts` que dans ses
// commentaires, jamais dans un `import`.
import { expirerPropositions } from './respond'
import { baseUrl } from '@/lib/config/base-url'
import { ROUNDS, type RoundLabel, type Categorie } from '@/lib/arena'
import { emailProposition } from '@/lib/email/templates/proposition'
import { envoyer } from '@/lib/email/client'

type Round = typeof rounds.$inferSelect
type NouvelleProposition = typeof proposals.$inferInsert
type PropositionEcrite = typeof proposals.$inferSelect

/** Une ligne participant éligible, jointe à la porte préférée de son groupe (s'il en a un). */
type LigneEligible = {
  id: string
  email: string
  categorie: Categorie
  porte: string
  groupId: string | null
  isFlexible: boolean
  groupPreferredPorte: string | null
}

export async function lancerTour(
  label: RoundLabel,
  maintenant?: Date,
): Promise<{ roundId: string; cycles: number; propositions: number }> {
  // Seule dérivation d'horloge de toute la fonction : `expiresAt` et
  // `executedAt` en découlent plus bas, jamais d'un `new Date()` implanté
  // au milieu de la logique.
  const horloge = maintenant ?? new Date()

  const config = ROUNDS.find((r) => r.label === label)
  if (!config) throw new Error(`Tour inconnu : ${label}.`)

  // 0. `BASE_URL` vérifiée AVANT de réserver le tour, pas au moment d'écrire
  // les emails : `notifierParticipants` s'exécute après que le tour est passé
  // à `done`. Y découvrir la variable manquante donnerait un tour terminé,
  // impossible à relancer, dont personne n'a reçu la proposition. Le pire des
  // deux mondes, pour une variable d'environnement.
  baseUrl()

  // 1. Ligne `rounds` : reprise si `pending`, refus si déjà `done` ou `running`.
  const round = await demarrerTour(label, config.date)

  /**
   * 1 bis. Solder les propositions échues du tour précédent AVANT de calculer
   * quoi que ce soit.
   *
   * Sans cette ligne, un seul participant n'ayant pas répondu au tour
   * précédent fait échouer le tour suivant **en entier** : sa proposition
   * reste `pending`, l'insertion de l'étape 5 viole
   * `proposals_une_seule_en_attente`, et toute la transaction s'annule.
   * Reproduit et mesuré (`tests/rounds/enchainement.test.ts`) : avec
   * 100 à 500 personnes, une réponse manquante n'est pas probable, elle est
   * certaine — le J-7 et le J-3 ne partaient jamais.
   *
   * Même geste et même raison que `envoyerRecaps`, qui appelle déjà
   * `expirerPropositions` en premier (`lib/rounds/recap.ts`).
   *
   * Ne résout que les propositions réellement **échues** : un tour relancé
   * avant l'expiration du précédent échouera encore, et c'est voulu — deux
   * jeux de propositions vivants pour la même personne n'ont pas de sens.
   * L'espacement du calendrier (J-14 échu le 11, J-7 lancé le 16) le
   * garantit.
   */
  await expirerPropositions(horloge)

  // 2 + 3. Participants éligibles, position effective substituée à la porte déclarée.
  const lignes = await chargerParticipantsEligibles()
  const positions = await positionsEffectives(lignes.map((l) => l.id))

  const infoParId = new Map(lignes.map((l) => [l.id, { email: l.email, categorie: l.categorie }]))

  const matchParticipants: MatchParticipant[] = lignes.map((ligne) => {
    const position = positions.get(ligne.id)
    if (!position) {
      // Ne devrait jamais arriver : l'identifiant vient d'être lu dans
      // `participants` par la requête d'éligibilité elle-même, et
      // `positionsEffectives` interroge cette même table.
      throw new Error(`Participant éligible sans position effective : ${ligne.id}.`)
    }
    return {
      id: ligne.id,
      categorie: ligne.categorie,
      porte: position.porte,
      groupId: ligne.groupId,
      isFlexible: ligne.isFlexible,
    }
  })

  const preferenceParGroupe = new Map<string, string | null>()
  for (const ligne of lignes) {
    if (ligne.groupId) preferenceParGroupe.set(ligne.groupId, ligne.groupPreferredPorte)
  }
  const matchGroups: MatchGroup[] = [...preferenceParGroupe.entries()].map(([id, preferredPorte]) => ({
    id,
    preferredPorte,
  }))

  // 4. Le moteur, pur : aucune I/O, aucune horloge.
  const cyclesProposes = computeMatching({ participants: matchParticipants, groups: matchGroups })

  verifierCategorieUnique(cyclesProposes, infoParId, label)

  const expiresAt = new Date(horloge.getTime() + config.delaiHeures * 60 * 60 * 1000)

  // 5 + 6. Écriture en une seule transaction ; le tour passe à `done` dans
  // cette même transaction, jamais après.
  const propositionsEcrites = await ecrireOuLibererLeTour(round.id, async (tx) => {
    const aInserer: NouvelleProposition[] = []
    const cycleParId = new Map<string, { length: 2 | 3; categorie: Categorie }>()

    for (const cycle of cyclesProposes) {
      const [ligneCycle] = await tx.insert(cycles).values({
        roundId: round.id,
        length: cycle.length,
      }).returning()

      cycleParId.set(ligneCycle.id, { length: cycle.length, categorie: cycle.categorie })

      for (const move of cycle.moves) {
        aInserer.push({
          cycleId: ligneCycle.id,
          participantId: move.participantId,
          fromPorte: move.fromPorte,
          toPorte: move.toPorte,
          expiresAt,
        })
      }
    }

    // Le point le plus sensible de toute la tâche : si cette insertion
    // viole `proposals_une_seule_en_attente`, un même participant apparaît
    // dans deux cycles à la fois (ou possède déjà une proposition en
    // attente d'un tour antérieur non résolu) — un bug de partition, jamais
    // un cas normal. La transaction entière s'annule et l'erreur remonte
    // telle quelle : ne JAMAIS l'attraper ici, ni filtrer les doublons
    // avant l'insertion.
    const inserees = aInserer.length > 0 ? await tx.insert(proposals).values(aInserer).returning() : []

    await tx.update(rounds)
      .set({ status: 'done', executedAt: horloge })
      .where(eq(rounds.id, round.id))

    return inserees.map((p) => ({ ...p, ...cycleParId.get(p.cycleId)! }))
  })

  // 7. Emails, après le commit seulement : une transaction ne doit jamais
  // rester ouverte pendant des appels réseau.
  await notifierParticipants(propositionsEcrites, infoParId)

  return {
    roundId: round.id,
    cycles: cyclesProposes.length,
    propositions: propositionsEcrites.length,
  }
}

/** Une transaction Drizzle, telle que `db.transaction` la fournit. */
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

/**
 * Exécute la transaction d'écriture du tour et, si elle échoue, **rend le
 * tour relançable** au lieu de le laisser bloqué à `running`.
 *
 * Sans ça, la moindre erreur d'écriture condamnait le tour : `demarrerTour`
 * refuse un tour `running`, et son propre docblock renvoyait l'opérateur à
 * « une intervention manuelle (mise à jour directe de la ligne) ». Mesuré :
 * après un échec, même en expirant les propositions, la relance depuis
 * `/admin` répondait « Le tour J-7 est déjà en cours d'exécution ». Un
 * dimanche soir à trois jours de l'événement, ce n'est pas une option.
 *
 * L'erreur n'est **jamais avalée** : elle repart telle quelle, et
 * `/admin` continue d'afficher son échec. Cette fonction ne fait
 * qu'annuler la réservation du tour.
 *
 * Transaction dédiée pour la remise à zéro : celle qui a échoué est déjà
 * annulée, écrire dedans ne ferait rien. Et si la remise à zéro échoue à
 * son tour (base injoignable), c'est l'erreur d'origine qui remonte —
 * jamais celle du nettoyage, qui masquerait la cause.
 *
 * **Cas non couvert, et c'est pour lui qu'existe la reprise d'un `running`
 * périmé dans `demarrerTour` :** si le processus meurt (délai maximal d'une
 * fonction serverless, redémarrage), ce `catch` ne s'exécute jamais.
 */
async function ecrireOuLibererLeTour<T>(
  roundId: string,
  travail: (tx: Transaction) => Promise<T>,
): Promise<T> {
  try {
    return await db.transaction(travail)
  } catch (erreur) {
    try {
      // `status = 'running'` dans le `where`, et pas seulement l'identifiant :
      // si la transaction a committé et que l'échec est survenu APRÈS
      // (perte de connexion pendant l'accusé de COMMIT, par exemple), le tour
      // est déjà `done` et ses propositions sont en base. Le repasser à
      // `pending` inviterait à le relancer, et cette relance percuterait
      // l'index partiel indéfiniment. Ainsi, la libération n'est un effet que
      // pour un tour qui n'a réellement rien écrit.
      await db
        .update(rounds)
        .set({ status: 'pending' })
        .where(and(eq(rounds.id, roundId), eq(rounds.status, 'running')))
    } catch (echecLiberation) {
      console.error(
        `[run] tour ${roundId} : échec de l'écriture PUIS de la remise à « pending ». ` +
        `Le tour reste bloqué et demande une reprise manuelle.`,
        echecLiberation,
      )
    }
    throw erreur
  }
}

/**
 * Trouve ou crée la ligne `rounds` pour ce label, et la passe à `running`.
 *
 * Protégé par un verrou consultatif Postgres (`pg_advisory_xact_lock`),
 * pris **avant** toute lecture du statut, à l'intérieur d'une transaction
 * dédiée à cette seule étape. Sans lui, deux appels concurrents peuvent
 * tous les deux lire « pas encore démarré » avant que l'un des deux
 * n'écrive quoi que ce soit, et se mettre à calculer un matching chacun de
 * son côté pour le même tour — constaté empiriquement (voir
 * `.sdd/reports/task-12-report.md`) : sans le verrou, un appel concurrent
 * perdant laisse quand même une seconde ligne `rounds` orpheline pour le
 * même label, même si son propre jeu de propositions échoue plus loin sur
 * l'index partiel. Le verrou est à portée de la transaction : relâché
 * automatiquement au commit ou au rollback, rien à nettoyer. Sa clé est
 * dérivée du label (`hashtext`, préfixé pour ne pas entrer en collision
 * avec un futur usage d'un verrou consultatif ailleurs dans l'app).
 *
 * Cette transaction est **distincte** de celle de l'étape 5 (cycles +
 * propositions) : le verrou n'a besoin d'être tenu que le temps de décider
 * qui a le droit de démarrer ce tour, pas pendant tout le calcul du
 * matching — le premier appelant à commiter ici a gagné, tout appelant
 * suivant (concurrent ou successif) trouvera une ligne `running` ou `done`
 * et sera refusé.
 *
 * Sécurité de reprise contre deux lancements successifs : un tour déjà
 * `done` refuse tout nouveau lancement — sinon un second appel
 * recalculerait un matching sur un pool de participants inchangé (rien
 * n'écrit `settledAt` dans cette tâche) et tenterait de créer un second jeu
 * de propositions concurrentes pour les mêmes personnes.
 *
 * Un tour déjà `running` est refusé pour la même raison : sans ce garde-fou,
 * l'absence de ligne `pending` réutilisable ferait tomber dans la branche
 * de création, avec une seconde ligne `rounds` dupliquée pour le même
 * label. Un tour qui meurt en cours de transaction reste bloqué à
 * `running` : sa reprise n'est pas automatique et demande une intervention
 * manuelle (mise à jour directe de la ligne, hors périmètre de cette tâche).
 */
async function demarrerTour(label: RoundLabel, scheduledFor: string): Promise<Round> {
  return db.transaction(async (tx) => {
    // Pris AVANT toute lecture du statut : c'est ce qui rend la vérification
    // qui suit atomique face à un autre appel concurrent sur le même label.
    // Vérifier le statut avant de prendre le verrou ne corrigerait rien.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`rounds:${label}`})::bigint)`)

    const existants = await tx.select().from(rounds).where(eq(rounds.label, label))

    const dejaTermine = existants.find((r) => r.status === 'done')
    if (dejaTermine) {
      throw new Error(
        `Le tour ${label} a déjà été exécuté (executedAt=${dejaTermine.executedAt?.toISOString() ?? 'inconnu'}) : ` +
        `un second lancement créerait des propositions concurrentes pour les mêmes participants.`,
      )
    }

    const dejaEnCours = existants.find((r) => r.status === 'running')
    if (dejaEnCours) {
      throw new Error(
        `Le tour ${label} est déjà en cours d'exécution (id=${dejaEnCours.id}) : ` +
        `si ce statut date d'un lancement précédent interrompu, une intervention manuelle est nécessaire.`,
      )
    }

    const enAttente = existants.find((r) => r.status === 'pending')
    if (enAttente) {
      const [misAJour] = await tx.update(rounds)
        .set({ status: 'running' })
        .where(eq(rounds.id, enAttente.id))
        .returning()
      return misAJour
    }

    const [cree] = await tx.insert(rounds)
      .values({ label, scheduledFor, status: 'running' })
      .returning()
    return cree
  })
}

/**
 * Entrée exacte du moteur (spec §6.1) : `verifiedAt` non nul, `settledAt`
 * nul, et — soit membre d'un groupe dont `lockedAt` n'est pas nul, soit
 * `isFlexible` avec `groupId` nul. Un solo non flexible sans groupe n'entre
 * jamais : il n'a rien demandé et ne s'est pas déclaré indifférent.
 *
 * `groups.lockedAt` et `participants.settledAt` vont dans des sens
 * opposés — à ne jamais confondre : le premier fait ENTRER (le groupe est
 * prêt, ses membres peuvent être proposés), le second fait SORTIR (un
 * accord engage déjà cette personne ailleurs).
 */
async function chargerParticipantsEligibles(): Promise<LigneEligible[]> {
  return db
    .select({
      id: participants.id,
      email: participants.email,
      categorie: participants.categorie,
      porte: participants.porte,
      groupId: participants.groupId,
      isFlexible: participants.isFlexible,
      groupPreferredPorte: groups.preferredPorte,
    })
    .from(participants)
    .leftJoin(groups, eq(groups.id, participants.groupId))
    .where(and(
      isNotNull(participants.verifiedAt),
      isNull(participants.settledAt),
      or(
        and(isNotNull(participants.groupId), isNotNull(groups.lockedAt)),
        and(eq(participants.isFlexible, true), isNull(participants.groupId)),
      ),
    ))
}

/**
 * Contrainte dure : aucun cycle ne mélange deux catégories. Le moteur le
 * garantit déjà par construction (une seule `categorie` par cycle, calculée
 * par partition — voir `lib/matching/engine.ts`), mais on ne lui fait pas
 * confiance aveuglément avant d'écrire en base : chaque participant nommé
 * dans un cycle doit réellement appartenir à la catégorie que ce cycle
 * déclare.
 */
function verifierCategorieUnique(
  cyclesProposes: ReturnType<typeof computeMatching>,
  infoParId: Map<string, { email: string; categorie: Categorie }>,
  label: RoundLabel,
): void {
  for (const cycle of cyclesProposes) {
    for (const move of cycle.moves) {
      const info = infoParId.get(move.participantId)
      if (!info || info.categorie !== cycle.categorie) {
        throw new Error(
          `Tour ${label} interrompu : incohérence de catégorie dans un cycle proposé par le ` +
          `moteur (participant ${move.participantId}, cycle déclaré ${cycle.categorie}) — ` +
          `bug de partition, pas un cas normal.`,
        )
      }
    }
  }
}

/**
 * Un email par proposition créée, envoyé après le commit — jamais pendant
 * la transaction. Un échec d'envoi (config manquante, erreur réseau) est
 * journalisé et n'interrompt jamais le traitement des autres participants :
 * le tour est déjà commité en base à ce stade, son succès ne dépend pas de
 * la réussite des envois.
 *
 * Ne révèle aucun contact : `emailProposition` ne porte structurellement
 * aucun champ pour l'autre participant du cycle (double opt-in pas encore
 * fait à ce stade).
 */
async function notifierParticipants(
  propositionsEcrites: Array<PropositionEcrite & { length: 2 | 3; categorie: Categorie }>,
  infoParId: Map<string, { email: string; categorie: Categorie }>,
): Promise<void> {
  const base = baseUrl()
  const formateurDate = new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: 'Europe/Paris',
  })

  await Promise.all(propositionsEcrites.map(async (proposition) => {
    const info = infoParId.get(proposition.participantId)
    if (!info) return // Ne devrait jamais arriver : même source que le cycle qui l'a produite.

    const { sujet, html } = emailProposition({
      categorie: proposition.categorie,
      porteActuelle: proposition.fromPorte,
      porteProposee: proposition.toPorte,
      tailleCycle: proposition.length,
      dateLimiteReponse: formateurDate.format(proposition.expiresAt),
      lien: `${base}/proposition/${proposition.id}`,
    })

    try {
      await envoyer(info.email, sujet, html)
    } catch (erreur) {
      console.error(
        `[lancerTour] échec d'envoi de la proposition ${proposition.id} à ${info.email} :`,
        erreur,
      )
    }
  }))
}
