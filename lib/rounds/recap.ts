/**
 * Envoie le récap J-1 à chaque participant vérifié — le plus important des
 * quatre emails du projet (voir `.sdd/briefs/task-18-brief.md`, section
 * « Ajout après coup »). Le template (`lib/email/templates/recap.ts`, tâche
 * 15) existait déjà, testé, mais rien ne l'appelait : c'est ce module qui
 * ferme la boucle.
 *
 * ## Dépendance d'ordonnancement : recap APRÈS expiration de J-3
 *
 * Le tour J-3 (20 août, délai 24 h) expire le 21 août — un jour avant le
 * récap (22 août, `DATE_RECAP`). Si une proposition de ce tour reste
 * `pending` au moment du récap, un des deux risques suivants existe :
 *
 * - Elle est `pending` mais son `expiresAt` est déjà dépassé : personne n'a
 *   simplement fait tourner le nettoyage. Cas attendu, sans gravité — il
 *   suffit de le faire nous-mêmes avant de composer les emails.
 * - Elle est `pending` avec un `expiresAt` encore dans le FUTUR : ça ne peut
 *   arriver que si un tour a été relancé tardivement (`/admin` expose
 *   `lancerTour` sans contrainte de date — un opérateur peut très bien
 *   lancer J-3 le 21 ou le 22 août après un incident). Dans ce cas,
 *   `expirerPropositions` ne peut RIEN résoudre : l'échéance n'est pas
 *   encore passée, et le cycle peut encore s'exécuter si son dernier
 *   participant l'accepte. Envoyer quand même annoncerait à quelqu'un une
 *   place qu'un tiers peut encore refuser — exactement le risque nommé dans
 *   le brief.
 *
 * D'où le choix à deux temps, pas un seul :
 * 1. Appeler `expirerPropositions(maintenant)` EN PREMIER — résout tout ce
 *    qui peut l'être automatiquement, sans dépendre d'un humain qui doit se
 *    souvenir de cliquer un bouton avant que le cron ne parte. La fiabilité
 *    de CET email prime sur un design « fail loud » qui reposerait sur la
 *    mémoire de quelqu'un.
 * 2. Recompter les propositions encore `pending` ENSUITE. S'il en reste
 *    (le cas ci-dessus, que l'étape 1 ne peut structurellement pas
 *    couvrir), refuser tout net : lever, ne composer aucun email. C'est le
 *    filet que l'étape 1 ne peut pas fournir à elle seule.
 *
 * Testé dans les deux sens (`tests/rounds/recap.test.ts`) : une proposition
 * en retard est absorbée par l'étape 1 et le récap part normalement ; une
 * proposition à échéance future fait échouer l'appel entier, sans composer
 * ni envoyer quoi que ce soit.
 *
 * ## Ce que chaque participant reçoit
 *
 * `billet` : la place déclarée (`participants.porte/rang/place`), immuable.
 * `assise` : la position effective (`lib/rounds/effective-position.ts`) —
 * celle du dernier accord si un accord existe, identique au billet sinon.
 * Le template affiche TOUJOURS les deux blocs (voir tâche 15) : quand ils
 * sont identiques, ça dit clairement qu'aucun échange n'a eu lieu, sans
 * qu'aucune branche particulière ne soit nécessaire ici — les deux valeurs
 * sont juste, structurellement, les mêmes.
 *
 * `membres` : les autres participants du MÊME groupe et de la MÊME
 * catégorie (un groupe peut mélanger les catégories, voir
 * `lib/groups/diagnostic.ts` — un échange n'en franchit jamais une), chacun
 * avec sa position effective. Le destinataire s'y trouve toujours lui-même,
 * en premier (cohérent avec l'exemple de `tests/email/templates.test.ts`,
 * où « Alex » apparaît à la fois comme destinataire et comme premier membre
 * listé). Un participant sans groupe (solo flexible) n'a que lui-même.
 *
 * `porteCible` : la porte où le groupe (au sens groupe+catégorie ci-dessus)
 * s'est RÉELLEMENT retrouvé — le mode (porte la plus fréquente) des positions
 * effectives de ses membres, pas `groups.preferredPorte`. Une préférence
 * déclarée peut désigner une porte où, après plusieurs tours de matching,
 * personne n'a fini par atterrir — un point de rendez-vous inutile. La
 * majorité des positions réelles, elle, désigne toujours un endroit où des
 * gens sont effectivement. Même logique de composition que
 * `lib/groups/diagnostic.ts#porteMajoritaire` (portes triées, la première à
 * atteindre le maximum), appliquée ici à la position effective plutôt qu'à
 * la porte déclarée, et `lib/home/regroupement.ts` (clé composite
 * groupe+catégorie). En cas de regroupement partiel, la porte cible peut
 * donc différer de la propre place d'un membre resté à l'écart — c'est
 * documenté sur le champ `porteCible` du template (tâche 15) et c'est
 * précisément ce que ce calcul reproduit.
 *
 * ## `envoyes` / `ignores`
 *
 * `ignores` compte les participants non vérifiés (jamais destinataires,
 * jamais dans la liste `membres` de qui que ce soit d'autre — la
 * vérification est requise pour rejoindre un groupe de toute façon,
 * voir `lib/groups/service.ts`, mais on ne s'y fie pas ici : le filtre est
 * refait explicitement). `envoyes` compte les participants vérifiés pour
 * qui un récap a été composé et remis à `envoyer()` — y compris si
 * `envoyer()` échoue (config manquante, erreur réseau) : cet échec est
 * journalisé et n'interrompt jamais le traitement des autres participants,
 * même discipline que `lib/rounds/run.ts#notifierParticipants` et
 * `lib/rounds/respond.ts#envoyerEmailsAccord`. Il n'y a pas de troisième
 * compteur pour cet échec ; le journal serveur est l'endroit prévu pour ça.
 *
 * ## Un seul envoi réel, jamais deux — verrou + trace durable
 *
 * `/admin` expose un déclenchement manuel de ce même appel (voir
 * `app/admin/actions.ts#declencherRecapAdmin`), en plus du cron. Un double
 * clic, une page rechargée au mauvais moment, ou deux administrateurs qui
 * déclenchent au même instant, sans le garde-fou qui suit, renverraient le
 * récap à tout le monde une seconde fois — la veille de l'événement, à des
 * centaines de personnes déjà invitées à faire confiance à un inconnu pour
 * leur place. Même discipline que `lib/rounds/run.ts#demarrerTour` pour la
 * même raison : une vérification suivie d'une action, sans verrou entre les
 * deux, se laisse franchir par deux appels réellement simultanés.
 *
 * `reserverEnvoiRecap` prend un verrou consultatif Postgres
 * (`pg_advisory_xact_lock`) AVANT toute lecture d'état, dans une transaction
 * courte et dédiée à cette seule décision — jamais la transaction qui envoie
 * les emails, qui ne doit jamais rester ouverte pendant des appels réseau
 * (même règle que partout ailleurs dans ce module). Le verrou, seul, ne
 * suffirait pas : il ne protège que le temps de sa transaction, pas un
 * second clic une minute plus tard. C'est la table `recap_envois`
 * (`lib/db/schema.ts`) qui porte la trace durable — au plus une ligne
 * `completedAt` non nul pour toute la durée du projet. Trois issues
 * possibles pour un appel :
 * - Aucune ligne : réservation acquise, `runId` renvoyé, l'appelant procède.
 * - Une ligne `completedAt` non nul : déjà entièrement envoyé — renvoie
 *   directement les comptes de CET envoi-là (`envoyes`/`ignores` stockés),
 *   sans rien recomposer ni renvoyer.
 * - Une ligne `completedAt` nul : un envoi est RÉELLEMENT en cours (l'autre
 *   moitié d'une course gagnée par quelqu'un d'autre) — cet appel-ci ne
 *   déclenche rien de plus.
 *
 * Les deux dernières issues renvoient `dejaEnvoye: true` : dans les deux
 * cas, cet appel n'a envoyé aucun email. Un administrateur qui reclique voit
 * une réponse normale (pas une erreur), avec le compte du premier envoi
 * quand il est connu — jamais un message d'échec qui laisserait croire à un
 * problème.
 */
import { eq, sql } from 'drizzle-orm'
import { db, participants, proposals, recapEnvois } from '@/lib/db'
import { positionsEffectives, type PositionEffective } from './effective-position'
import { expirerPropositions } from './respond'
import { emailRecap, type MembreRecap } from '@/lib/email/templates/recap'
import { envoyer } from '@/lib/email/client'
import { DATE_EVENEMENT, type Categorie } from '@/lib/arena'

/** Une ligne participant telle que chargée pour la composition des récaps. */
type LigneParticipant = {
  id: string
  email: string
  pseudo: string | null
  categorie: Categorie
  porte: string
  rang: number
  place: number
  groupId: string | null
  verifiedAt: Date | null
}

export interface ResultatRecaps {
  envoyes: number
  ignores: number
  /**
   * `true` si cet appel n'a rien envoyé lui-même — un envoi précédent (déjà
   * terminé, ou encore en cours) a rendu l'appel un no-op. `envoyes`/
   * `ignores` portent alors les comptes du premier envoi (0/0 tant qu'un
   * envoi concurrent n'a pas encore terminé et posté les siens).
   */
  dejaEnvoye: boolean
}

const FORMATEUR_DATE_EVENEMENT = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'full',
  timeZone: 'Europe/Paris',
})

/** Clé du verrou consultatif — fixe : un seul récap existe pour tout le projet. */
const CLE_VERROU_RECAP = 'recap-j-1'

type ReservationRecap =
  | { dejaEnvoye: true; envoyes: number; ignores: number }
  | { dejaEnvoye: false; runId: string }

export async function envoyerRecaps(
  maintenant: Date = new Date(),
): Promise<ResultatRecaps> {
  // Étape 1 : résout tout ce qui peut l'être automatiquement — voir docblock.
  await expirerPropositions(maintenant)

  // Étape 2 : le filet pour ce que l'étape 1 ne peut structurellement pas
  // couvrir (une échéance encore dans le futur). Placé AVANT la réservation
  // (étape 3) : un rejet ici ne doit jamais poser de trace dans
  // `recap_envois`, sous peine de bloquer tout envoi futur alors que la
  // situation peut encore se résoudre d'elle-même (les propositions
  // finiront bien par expirer).
  const enAttente = await db.select({ id: proposals.id }).from(proposals)
    .where(eq(proposals.status, 'pending'))
  if (enAttente.length > 0) {
    throw new Error(
      `Récap refusé : ${enAttente.length} proposition(s) encore en attente avec une échéance ` +
      'future subsistent après expiration automatique — envoyer maintenant annoncerait une ' +
      'place qu’un tiers peut encore refuser. Résoudre ces propositions (ou attendre leur ' +
      'échéance) avant de relancer le récap.',
    )
  }

  // Étape 3 : réservation — voir docblock « Un seul envoi réel, jamais
  // deux ». Court-circuite tout le reste (chargement des participants,
  // composition, envoi) si un envoi existe déjà ou est en cours.
  const reservation = await reserverEnvoiRecap()
  if (reservation.dejaEnvoye) {
    return { envoyes: reservation.envoyes, ignores: reservation.ignores, dejaEnvoye: true }
  }

  const tous: LigneParticipant[] = await db.select({
    id: participants.id,
    email: participants.email,
    pseudo: participants.pseudo,
    categorie: participants.categorie,
    porte: participants.porte,
    rang: participants.rang,
    place: participants.place,
    groupId: participants.groupId,
    verifiedAt: participants.verifiedAt,
  }).from(participants)

  const verifies = tous.filter((p): p is LigneParticipant & { verifiedAt: Date } => p.verifiedAt !== null)
  const positions = await positionsEffectives(verifies.map((p) => p.id))
  const dateEvenement = FORMATEUR_DATE_EVENEMENT.format(new Date(`${DATE_EVENEMENT}T12:00:00Z`))

  let envoyes = 0
  let ignores = 0

  for (const p of tous) {
    if (!p.verifiedAt) {
      ignores += 1
      continue
    }

    const assise = positions.get(p.id)
    if (!assise) {
      // Ne devrait jamais arriver : `positionsEffectives` interroge la même
      // table `participants` que la requête qui vient de produire `p`.
      throw new Error(`Participant vérifié sans position effective : ${p.id}.`)
    }

    const membresGroupe = membresDuGroupe(p, verifies)
    const porteCible = calculerPorteCible(membresGroupe, positions)
    const membres: MembreRecap[] = membresGroupe.map((m) => {
      const position = positions.get(m.id)
      if (!position) throw new Error(`Membre du groupe sans position effective : ${m.id}.`)
      return { pseudo: m.pseudo, porte: position.porte, rang: position.rang, place: position.place }
    })

    const { sujet, html } = emailRecap({
      pseudo: p.pseudo,
      categorie: p.categorie,
      billet: { porte: p.porte, rang: p.rang, place: p.place },
      assise,
      porteCible,
      dateEvenement,
      membres,
    })

    try {
      await envoyer(p.email, sujet, html)
    } catch (erreur) {
      console.error(`[envoyerRecaps] échec d'envoi du récap à ${p.email} :`, erreur)
    }
    envoyes += 1
  }

  // Finalise la réservation : c'est CETTE écriture qui rend l'envoi visible
  // comme « terminé » pour tout appel suivant (successif ou concurrent,
  // débloqué par la libération du verrou à la fin de `reserverEnvoiRecap`).
  // Hors transaction, après tous les envois — jamais pendant.
  await db.update(recapEnvois)
    .set({ envoyes, ignores, completedAt: new Date() })
    .where(eq(recapEnvois.id, reservation.runId))

  return { envoyes, ignores, dejaEnvoye: false }
}

/**
 * Réserve le droit d'envoyer le récap — même discipline que
 * `lib/rounds/run.ts#demarrerTour` : verrou consultatif pris AVANT toute
 * lecture d'état, dans une transaction courte et dédiée à cette seule
 * décision. Voir le docblock du module pour la justification complète.
 *
 * Clé du verrou dérivée d'une chaîne fixe (`hashtext`), même technique que
 * `demarrerTour` (qui, lui, dérive la sienne du label du tour) — un seul
 * récap existe pour tout le projet, pas besoin d'une clé par paramètre.
 */
async function reserverEnvoiRecap(): Promise<ReservationRecap> {
  return db.transaction(async (tx) => {
    // Pris AVANT toute lecture de `recap_envois` : c'est ce qui rend la
    // vérification qui suit atomique face à un second appel réellement
    // simultané. Vérifier l'état avant de prendre le verrou ne corrigerait
    // rien (les deux appels liraient « rien encore » avant que l'un des deux
    // n'ait rien écrit).
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${CLE_VERROU_RECAP})::bigint)`)

    const existants = await tx.select().from(recapEnvois)

    const termine = existants.find((r) => r.completedAt !== null)
    if (termine) {
      return { dejaEnvoye: true, envoyes: termine.envoyes ?? 0, ignores: termine.ignores ?? 0 }
    }

    const enCours = existants.find((r) => r.completedAt === null)
    if (enCours) {
      // Un envoi est réellement en cours (l'autre moitié d'une course gagnée
      // par un appel concurrent) : celui-ci ne déclenche rien de plus.
      return { dejaEnvoye: true, envoyes: 0, ignores: 0 }
    }

    const [claim] = await tx.insert(recapEnvois).values({}).returning()
    return { dejaEnvoye: false, runId: claim.id }
  })
}

/**
 * Le destinataire lui-même, toujours en tête, suivi des autres vérifiés du
 * même groupe ET de la même catégorie. Un participant sans groupe
 * (`groupId: null`) n'a que lui-même — comparer `groupId === groupId` sans
 * ce cas particulier ferait apparaître à tort tous les solos d'une même
 * catégorie comme membres les uns des autres.
 */
function membresDuGroupe(
  destinataire: LigneParticipant,
  verifies: LigneParticipant[],
): LigneParticipant[] {
  if (destinataire.groupId === null) return [destinataire]

  const groupId = destinataire.groupId
  const autres = verifies.filter(
    (v) => v.id !== destinataire.id && v.groupId === groupId && v.categorie === destinataire.categorie,
  )
  return [destinataire, ...autres]
}

/**
 * Porte la plus fréquente parmi la position EFFECTIVE des membres — pas la
 * porte déclarée, pas `groups.preferredPorte`. Égalité tranchée par ordre
 * alphabétique de porte, même convention que
 * `lib/groups/diagnostic.ts#porteMajoritaire`, pour une valeur déterministe.
 */
function calculerPorteCible(
  membres: { id: string }[],
  positions: Map<string, PositionEffective>,
): string {
  const compte = new Map<string, number>()
  for (const m of membres) {
    const position = positions.get(m.id)
    if (!position) continue
    compte.set(position.porte, (compte.get(position.porte) ?? 0) + 1)
  }
  if (compte.size === 0) {
    // Ne devrait jamais arriver : le destinataire fait toujours partie de
    // `membres` (voir `membresDuGroupe`) et a toujours une position connue à
    // ce stade (vérifié juste avant l'appel).
    throw new Error('Impossible de calculer la porte cible : aucune position connue parmi les membres.')
  }
  const portes = [...compte.keys()].sort()
  const max = Math.max(...compte.values())
  const gagnante = portes.find((porte) => compte.get(porte) === max)
  if (!gagnante) throw new Error('Calcul de porte cible incohérent.')
  return gagnante
}
