/**
 * Dérive ce qu'il faut afficher sur `/proposition/[id]` à partir des statuts
 * bruts lus en base. Fonction pure : aucun accès base, seulement des
 * primitives déjà lues par la page.
 *
 * **`proposals.status === 'accepted'` ne suffit jamais à dire que l'échange
 * a eu lieu** (voir `.sdd/reports/task-13-report.md`, section « Ce que la
 * tâche 14 doit savoir ») : une jambe peut rester `accepted` alors que son
 * cycle a été annulé par le refus ou l'expiration d'une jambe sœur — c'est
 * pourquoi cette fonction croise toujours le statut de la proposition avec
 * celui du cycle et l'existence d'un accord, plutôt que de ne lire que
 * `proposals.status`.
 *
 * Un refus n'est jamais attribué à « toi » ou « quelqu'un d'autre » : dans
 * un cycle à trois, `refuser()` fait passer TOUTES les autres jambes à
 * `refused` (y compris celles déjà `accepted`) sans toucher leur
 * `respondedAt` — un participant qui avait accepté peut donc se retrouver
 * avec `status: 'refused'` et un `respondedAt` non nul hérité de sa propre
 * acceptation. Rien dans les données disponibles ici ne permet de distinguer
 * fiablement « j'ai refusé » de « quelqu'un d'autre a refusé » : ne pas
 * deviner, afficher un message neutre dans les deux cas.
 */

export type EtatProposition =
  | { type: 'en_attente' }
  | { type: 'accepte_en_attente' }
  | { type: 'accepte_confirme'; accordId: string }
  | { type: 'accepte_annule' }
  | { type: 'refusee' }
  | { type: 'expiree' }

export function deriverEtatProposition(donnees: {
  statutProposition: string
  statutCycle: string
  /** Id de l'accord créé pour ce participant dans ce cycle, s'il existe. */
  accordId: string | null
}): EtatProposition {
  const { statutProposition, statutCycle, accordId } = donnees

  switch (statutProposition) {
    case 'pending':
      return { type: 'en_attente' }
    case 'refused':
      return { type: 'refusee' }
    case 'expired':
      return { type: 'expiree' }
    case 'accepted':
      if (accordId) return { type: 'accepte_confirme', accordId }
      if (statutCycle === 'cancelled') return { type: 'accepte_annule' }
      return { type: 'accepte_en_attente' }
    default:
      // Le statut est un simple `text` en base (pas d'enum Postgres) : cette
      // branche n'est atteignable que par une valeur que `lib/rounds/respond.ts`
      // n'a jamais dû écrire. Bug à faire remonter, pas à masquer derrière un
      // message générique.
      throw new Error(`Statut de proposition inattendu : "${statutProposition}".`)
  }
}
