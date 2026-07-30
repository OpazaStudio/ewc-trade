/**
 * Logique métier des groupes : créer, rejoindre, verrouiller, quitter, choisir
 * une porte préférée. Aucune dépendance à Next (pas de `cookies()`, pas de
 * `redirect()`) — c'est ce qui rend ce module testable directement, sans
 * Server Action ni requête HTTP. Les Server Actions de `app/groupe/actions.ts`
 * ne font que résoudre le participant courant puis appeler ces fonctions.
 */
import { eq, asc } from 'drizzle-orm'
import { db, groups, participants } from '@/lib/db'
import { genererCode, normaliserCode } from '@/lib/groups/code'
import { isPorte } from '@/lib/arena'

export type Groupe = typeof groups.$inferSelect
export type Participant = typeof participants.$inferSelect

/** Type de retour uniforme : jamais d'exception pour un cas métier attendu. */
export type ResultatGroupe = { ok: true; groupe: Groupe } | { ok: false; erreur: string }
export type ResultatSimple = { ok: true } | { ok: false; erreur: string }

const TENTATIVES_CODE_MAX = 5

const ERREUR_NON_VERIFIE =
  'Il faut confirmer ton adresse email avant de créer ou rejoindre un groupe.'
const ERREUR_SETTLED =
  'Ta place est déjà réglée par un accord : tu ne peux plus changer de groupe.'
const ERREUR_PARTICIPANT_INTROUVABLE = 'Participant introuvable.'
const ERREUR_GROUPE_INTROUVABLE = 'Ce groupe n’existe pas.'

async function chargerParticipant(participantId: string): Promise<Participant | null> {
  return (
    (await db.query.participants.findFirst({ where: eq(participants.id, participantId) })) ?? null
  )
}

async function chargerGroupe(groupId: string): Promise<Groupe | null> {
  return (await db.query.groups.findFirst({ where: eq(groups.id, groupId) })) ?? null
}

export async function creerGroupePour(participantId: string): Promise<ResultatGroupe> {
  const participant = await chargerParticipant(participantId)
  if (!participant) return { ok: false, erreur: ERREUR_PARTICIPANT_INTROUVABLE }
  if (!participant.verifiedAt) return { ok: false, erreur: ERREUR_NON_VERIFIE }
  if (participant.settledAt) return { ok: false, erreur: ERREUR_SETTLED }

  for (let tentative = 0; tentative < TENTATIVES_CODE_MAX; tentative++) {
    const groupe = await db.transaction(async (tx) => {
      const [insere] = await tx
        .insert(groups)
        .values({ code: genererCode(), ownerId: participant.id })
        .onConflictDoNothing({ target: groups.code })
        .returning()
      if (!insere) return null

      await tx.update(participants).set({ groupId: insere.id }).where(eq(participants.id, participant.id))
      return insere
    })

    if (groupe) return { ok: true, groupe }
    // Collision sur le code généré (index unique `groups_code_key`) : on retente
    // avec un nouveau code tiré au hasard, jusqu'à TENTATIVES_CODE_MAX fois.
  }

  return {
    ok: false,
    erreur: 'Impossible de générer un code de groupe disponible pour le moment, réessaie.',
  }
}

export async function rejoindreGroupePour(
  participantId: string,
  code: string,
): Promise<ResultatGroupe> {
  const participant = await chargerParticipant(participantId)
  if (!participant) return { ok: false, erreur: ERREUR_PARTICIPANT_INTROUVABLE }
  if (!participant.verifiedAt) return { ok: false, erreur: ERREUR_NON_VERIFIE }
  if (participant.settledAt) return { ok: false, erreur: ERREUR_SETTLED }

  const codeNormalise = normaliserCode(code)
  if (!codeNormalise) {
    return { ok: false, erreur: 'Ce code est invalide : quatre lettres attendues.' }
  }

  const groupe = await db.query.groups.findFirst({ where: eq(groups.code, codeNormalise) })
  if (!groupe) return { ok: false, erreur: 'Aucun groupe ne correspond à ce code.' }
  if (groupe.lockedAt) {
    return { ok: false, erreur: 'Ce groupe est verrouillé, il n’accepte plus personne.' }
  }

  await db.update(participants).set({ groupId: groupe.id }).where(eq(participants.id, participant.id))
  return { ok: true, groupe }
}

export async function verrouillerGroupePar(
  participantId: string,
  groupId: string,
): Promise<ResultatGroupe> {
  const groupe = await chargerGroupe(groupId)
  if (!groupe) return { ok: false, erreur: ERREUR_GROUPE_INTROUVABLE }
  if (groupe.ownerId !== participantId) {
    return { ok: false, erreur: 'Seul le ou la propriétaire du groupe peut le verrouiller.' }
  }

  // Idempotent : reverrouiller un groupe déjà verrouillé n'est pas une erreur,
  // et ne doit pas écraser l'horodatage d'origine.
  if (groupe.lockedAt) return { ok: true, groupe }

  const [misAJour] = await db
    .update(groups)
    .set({ lockedAt: new Date() })
    .where(eq(groups.id, groupId))
    .returning()
  return { ok: true, groupe: misAJour }
}

/**
 * Ce qu'il est advenu du groupe après un départ. L'appelant en a besoin :
 * « tu es sorti du groupe » et « le groupe n'existe plus » ne se disent pas de
 * la même façon, et une transmission de propriété doit être annoncée à la
 * personne qui vient d'en hériter comme à celle qui part.
 */
export type EffetDepart =
  /** Un membre ordinaire est parti ; le groupe continue sans changement. */
  | { effet: 'depart' }
  /** Le propriétaire était le dernier membre : le groupe a été supprimé. */
  | { effet: 'dissolution' }
  /** Le propriétaire est parti, la propriété est passée au membre le plus ancien. */
  | { effet: 'transmission'; nouveauProprietaire: string | null }

export type ResultatDepart = ({ ok: true } & EffetDepart) | { ok: false; erreur: string }

/**
 * Quitter son groupe. Ouvert à tous les membres, propriétaire compris.
 *
 * Le cas du propriétaire demande une décision, parce que `groups.ownerId` est
 * un `uuid notNull` sans clé étrangère : le laisser partir sans rien faire
 * produirait un groupe dont le propriétaire n'est plus membre, et qui pourrait
 * pourtant continuer à le verrouiller. La règle retenue :
 *
 *   - s'il reste au moins un membre, la propriété passe au **plus ancien** ;
 *   - s'il n'en reste aucun, le groupe est **dissous**.
 *
 * « Le plus ancien » se lit sur `participants.createdAt` — le schéma ne garde
 * pas de date d'adhésion, donc l'ordre d'arrivée dans le groupe n'est pas
 * récupérable. C'est exactement l'ordre dans lequel `/groupe/[code]` affiche
 * déjà ses membres : le nouveau propriétaire est donc la première personne de
 * la liste, ce qui est prévisible pour qui regarde l'écran.
 *
 * Tout se joue dans une transaction, sur une ligne de groupe verrouillée par
 * `SELECT ... FOR UPDATE`. Sans ce verrou, deux départs simultanés peuvent
 * chacun voir l'autre comme « membre restant » et laisser derrière eux un
 * groupe vide dont le propriétaire est parti — précisément l'état que cette
 * fonction existe pour rendre impossible. Même discipline que l'exécution des
 * cycles dans `lib/rounds/respond.ts`.
 */
export async function quitterGroupePour(participantId: string): Promise<ResultatDepart> {
  const participant = await chargerParticipant(participantId)
  if (!participant) return { ok: false, erreur: ERREUR_PARTICIPANT_INTROUVABLE }
  if (!participant.groupId) return { ok: false, erreur: 'Tu n’es dans aucun groupe.' }
  if (participant.settledAt) return { ok: false, erreur: ERREUR_SETTLED }

  const groupId = participant.groupId

  return db.transaction(async (tx): Promise<ResultatDepart> => {
    const [groupe] = await tx.select().from(groups).where(eq(groups.id, groupId)).for('update')
    if (!groupe) return { ok: false, erreur: ERREUR_GROUPE_INTROUVABLE }
    if (groupe.lockedAt) {
      return { ok: false, erreur: 'Ce groupe est verrouillé, tu ne peux plus le quitter.' }
    }

    await tx.update(participants).set({ groupId: null }).where(eq(participants.id, participantId))

    if (groupe.ownerId !== participantId) return { ok: true, effet: 'depart' }

    // Le départ d'un propriétaire : transmettre, ou dissoudre.
    const [heritier] = await tx
      .select({ id: participants.id, pseudo: participants.pseudo })
      .from(participants)
      .where(eq(participants.groupId, groupId))
      // `id` en second critère : deux participants créés dans la même
      // milliseconde donneraient sinon un héritier différent d'une exécution à
      // l'autre, et un test intermittent avec.
      .orderBy(asc(participants.createdAt), asc(participants.id))
      .limit(1)

    if (!heritier) {
      // `participants.group_id` est en `on delete set null` : rien à nettoyer
      // à la main, mais il n'y a de toute façon plus personne à détacher.
      await tx.delete(groups).where(eq(groups.id, groupId))
      return { ok: true, effet: 'dissolution' }
    }

    await tx.update(groups).set({ ownerId: heritier.id }).where(eq(groups.id, groupId))
    return { ok: true, effet: 'transmission', nouveauProprietaire: heritier.pseudo }
  })
}

export async function definirPortePreferee(
  participantId: string,
  groupId: string,
  porte: string | null,
): Promise<ResultatGroupe> {
  const groupe = await chargerGroupe(groupId)
  if (!groupe) return { ok: false, erreur: ERREUR_GROUPE_INTROUVABLE }
  if (groupe.ownerId !== participantId) {
    return {
      ok: false,
      erreur: 'Seul le ou la propriétaire du groupe peut choisir la porte préférée.',
    }
  }
  if (porte !== null && !isPorte(porte)) {
    return { ok: false, erreur: 'Cette porte n’existe pas.' }
  }

  const [misAJour] = await db
    .update(groups)
    .set({ preferredPorte: porte })
    .where(eq(groups.id, groupId))
    .returning()
  return { ok: true, groupe: misAJour }
}
