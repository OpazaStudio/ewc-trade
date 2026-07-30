import { sql } from 'drizzle-orm'
import {
  pgTable, pgEnum, uuid, text, smallint, boolean, timestamp, date,
  uniqueIndex, index, check, type AnyPgColumn,
} from 'drizzle-orm/pg-core'
import { PORTES, CATEGORIES } from '@/lib/arena'

export const categorieEnum = pgEnum('categorie', CATEGORIES)

/** Liste SQL des portes valides, dérivée de la config — une seule source de vérité. */
const PORTES_SQL = sql.raw(PORTES.map((p) => `'${p}'`).join(', '))

export const groups = pgTable(
  'groups',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: text('code').notNull(),
    preferredPorte: text('preferred_porte'),
    ownerId: uuid('owner_id').notNull(),
    /** Le groupe est prêt : ses membres ENTRENT dans le matching. */
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('groups_code_key').on(t.code),
    check('groups_preferred_porte_valide',
      sql`${t.preferredPorte} is null or ${t.preferredPorte} in (${PORTES_SQL})`),
  ],
)

export const participants = pgTable(
  'participants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull(),
    /** Libre, optionnel, jamais un nom civil. */
    pseudo: text('pseudo'),
    categorie: categorieEnum('categorie').notNull(),
    porte: text('porte').notNull(),
    /** Affichage uniquement — n'entre jamais dans l'algorithme. */
    rang: smallint('rang').notNull(),
    place: smallint('place').notNull(),
    isFlexible: boolean('is_flexible').notNull().default(false),
    groupId: uuid('group_id').references((): AnyPgColumn => groups.id, { onDelete: 'set null' }),
    /** Un accord exécuté le concerne : il SORT du matching. */
    settledAt: timestamp('settled_at', { withTimezone: true }),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('participants_email_key').on(sql`lower(${t.email})`),
    // Un siège déclaré appartient à un seul participant.
    uniqueIndex('participants_siege_key').on(t.categorie, t.porte, t.rang, t.place),
    index('participants_group_idx').on(t.groupId),
    check('participants_porte_valide', sql`${t.porte} in (${PORTES_SQL})`),
    check('participants_rang_positif', sql`${t.rang} > 0`),
    check('participants_place_positive', sql`${t.place} > 0`),
  ],
)

export const rounds = pgTable('rounds', {
  id: uuid('id').defaultRandom().primaryKey(),
  label: text('label').notNull(),
  scheduledFor: date('scheduled_for').notNull(),
  status: text('status').notNull().default('pending'), // pending | running | done
  executedAt: timestamp('executed_at', { withTimezone: true }),
})

export const cycles = pgTable('cycles', {
  id: uuid('id').defaultRandom().primaryKey(),
  roundId: uuid('round_id').notNull().references(() => rounds.id, { onDelete: 'cascade' }),
  length: smallint('length').notNull(),
  status: text('status').notNull().default('pending'), // pending | executed | cancelled
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
}, (t) => [
  check('cycles_length_2_ou_3', sql`${t.length} in (2, 3)`),
])

export const proposals = pgTable(
  'proposals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    cycleId: uuid('cycle_id').notNull().references(() => cycles.id, { onDelete: 'cascade' }),
    participantId: uuid('participant_id').notNull()
      .references(() => participants.id, { onDelete: 'cascade' }),
    fromPorte: text('from_porte').notNull(),
    toPorte: text('to_porte').notNull(),
    status: text('status').notNull().default('pending'), // pending | accepted | refused | expired
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('proposals_cycle_participant_key').on(t.cycleId, t.participantId),
    // LA garantie centrale : au plus une proposition en attente par participant.
    uniqueIndex('proposals_une_seule_en_attente')
      .on(t.participantId)
      .where(sql`${t.status} = 'pending'`),
    index('proposals_cycle_idx').on(t.cycleId),
  ],
)

export const accords = pgTable(
  'accords',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    cycleId: uuid('cycle_id').notNull().references(() => cycles.id, { onDelete: 'cascade' }),
    participantId: uuid('participant_id').notNull()
      .references(() => participants.id, { onDelete: 'cascade' }),
    takesSeatFrom: uuid('takes_seat_from').notNull()
      .references((): AnyPgColumn => participants.id, { onDelete: 'cascade' }),
    /** Figé à l'exécution du cycle : la place réellement occupée. */
    assignedPorte: text('assigned_porte').notNull(),
    assignedRang: smallint('assigned_rang').notNull(),
    assignedPlace: smallint('assigned_place').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Un siège physique, un occupant, tous tours confondus.
    uniqueIndex('accords_siege_occupe_key')
      .on(t.assignedPorte, t.assignedRang, t.assignedPlace),
    index('accords_participant_idx').on(t.participantId),
  ],
)

export const magicTokens = pgTable('magic_tokens', {
  id: uuid('id').defaultRandom().primaryKey(),
  /** sha256 : le token n'est jamais stocké en clair. */
  tokenHash: text('token_hash').notNull(),
  email: text('email').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('magic_tokens_hash_key').on(t.tokenHash),
])

/**
 * Trace durable d'un envoi du récap J-1 — au plus une ligne « terminée »
 * pour toute la durée du projet (le récap est un envoi unique, pas un tour
 * répétable). Le verrou consultatif qui protège la réservation
 * (`lib/rounds/recap.ts#reserverEnvoiRecap`) ne survit que le temps de sa
 * transaction ; c'est CETTE table, pas le verrou, qui empêche un second
 * déclenchement (double clic sur `/admin`, second appel du cron, deux
 * administrateurs à la fois) de renvoyer le récap à tout le monde une
 * minute plus tard. `completedAt` nul signifie « réservé, envoi en cours » ;
 * non nul signifie « terminé », et `envoyes`/`ignores` portent alors le
 * compte réel du premier envoi — jamais recalculés, jamais un email ni un
 * pseudo individuel, seulement deux nombres.
 */
export const recapEnvois = pgTable('recap_envois', {
  id: uuid('id').defaultRandom().primaryKey(),
  envoyes: smallint('envoyes'),
  ignores: smallint('ignores'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
})
