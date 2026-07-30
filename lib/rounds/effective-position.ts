/**
 * Position effective d'un participant : le siège qu'il occupe RÉELLEMENT,
 * par opposition à celui imprimé sur son billet.
 *
 * Le site ne transfère jamais de billet : `participants.porte/rang/place`
 * restent la déclaration d'origine, immuable (voir `lib/db/schema.ts` et
 * docs/superpowers/specs/2026-07-30-ewc-trade-design.md §6.1). Quand un
 * accord s'exécute, la place réellement occupée est enregistrée dans
 * `accords` (`assignedPorte/assignedRang/assignedPlace`), jamais réécrite
 * sur `participants`. La position effective est donc celle du DERNIER
 * accord en date concernant ce participant (`accords.createdAt`
 * décroissant) ; à défaut d'accord, c'est la place déclarée sur le billet.
 *
 * Les tours 2 et 3 du matching DOIVENT lire cette position effective plutôt
 * que `participants.porte` — sinon ils raisonnent sur des sièges périmés et
 * le système devient incohérent sans qu'aucune erreur ne le signale.
 *
 * Ce module ne modifie jamais `participants` : lecture seule sur la place
 * déclarée, en toutes circonstances.
 */
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'

/** Porte, rang et place réellement occupés — jamais seulement ceux du billet. */
export interface PositionEffective {
  porte: string
  rang: number
  place: number
}

const ERREUR_PARTICIPANT_INTROUVABLE = 'Participant introuvable.'

/** Forme exacte d'une ligne renvoyée par la requête en lot ci-dessous. */
type LignePosition = {
  id: string
  porte: string
  rang: number
  place: number
}

/**
 * Position effective d'un seul participant.
 *
 * Implémentée au-dessus de `positionsEffectives` (un lot d'un seul élément) :
 * une seule requête SQL, une seule règle, un seul endroit où elle est écrite.
 *
 * Contrairement à la variante en lot, un identifiant qui ne correspond à
 * aucun participant fait ICI lever une exception : le type de retour promis
 * (`Promise<PositionEffective>`, jamais `| undefined`) ne laisse pas d'autre
 * choix cohérent. La tâche 12 n'appelle cette fonction (comme la variante en
 * lot) qu'avec des identifiants lus en base : ce cas ne devrait jamais se
 * produire en usage normal.
 */
export async function positionEffective(participantId: string): Promise<PositionEffective> {
  const positions = await positionsEffectives([participantId])
  const position = positions.get(participantId)
  if (!position) throw new Error(ERREUR_PARTICIPANT_INTROUVABLE)
  return position
}

/**
 * Position effective d'un lot de participants, en UNE SEULE requête SQL —
 * indispensable à l'échelle : la tâche 12 appelle cette fonction sur
 * l'ensemble des participants éligibles d'un tour (potentiellement des
 * centaines) ; une requête par identifiant s'effondrerait.
 *
 * Technique : un `LEFT JOIN LATERAL` depuis `participants` vers son accord
 * le plus récent (`order by created_at desc limit 1`), avec repli sur la
 * place déclarée via `coalesce` quand ce participant n'a aucun accord.
 * Ancrer la requête sur `participants` (jamais sur `accords`) est ce qui
 * permet à un participant sans aucun accord d'apparaître quand même dans le
 * résultat, avec sa place déclarée.
 *
 * Sort d'un identifiant inconnu — deux cas distincts :
 * - Bien formé (un UUID) mais ne correspondant à aucun participant : ABSENT
 *   de la Map renvoyée, silencieusement — choix documenté, le plus simple
 *   (pas d'erreur, pas d'entrée factice). Testé explicitement.
 * - Mal formé (pas un UUID syntaxiquement valide) : la requête entière
 *   échoue et la Promise est rejetée — Postgres refuse de caster la valeur
 *   pour la comparaison `p.id in (...)`. Ce n'est PAS le cas « inconnu » du
 *   brief (qui vise un identifiant absent, pas invalide) ; la tâche 12 ne
 *   fournit que des identifiants lus en base, donc ce cas ne devrait jamais
 *   survenir en usage normal. Documenté et testé, pas rattrapé en silence.
 */
export async function positionsEffectives(
  ids: string[],
): Promise<Map<string, PositionEffective>> {
  const resultat = new Map<string, PositionEffective>()
  if (ids.length === 0) return resultat

  const lignes = await db.execute<LignePosition>(sql`
    select
      p.id as id,
      coalesce(dernier.assigned_porte, p.porte) as porte,
      coalesce(dernier.assigned_rang, p.rang) as rang,
      coalesce(dernier.assigned_place, p.place) as place
    from participants p
    left join lateral (
      select a.assigned_porte, a.assigned_rang, a.assigned_place
      from accords a
      where a.participant_id = p.id
      order by a.created_at desc
      limit 1
    ) as dernier on true
    where p.id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})
  `)

  for (const ligne of lignes) {
    resultat.set(ligne.id, { porte: ligne.porte, rang: ligne.rang, place: ligne.place })
  }
  return resultat
}
