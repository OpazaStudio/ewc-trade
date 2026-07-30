/**
 * Purge complète de la base, en fin de projet. Supprime TOUT : plus aucune
 * trace d'aucun participant après un appel réussi — c'est la contrepartie de
 * la collecte minimale annoncée sur `/mentions` (conservation jusqu'au 24
 * août 2026, suppression au-delà).
 *
 * `purger()` lui-même ne connaît ni horloge ni secret : ce sont des
 * responsabilités du cron qui l'appelle (`app/api/cron/purge/route.ts`),
 * conformément à la signature imposée par la tâche (`purger(): Promise<{
 * tables: Record<string, number> }>`, sans paramètre). Séparer les deux
 * garde `purger()` trivialement rejouable en test, sans jamais avoir besoin
 * d'y simuler une date ou une autorisation.
 *
 * Ordre des suppressions — celui de la tâche, dans une seule transaction :
 * accords, proposals, cycles, rounds, magic_tokens, recap_envois,
 * participants, groups. Les clés étrangères de ce schéma (`onDelete:
 * 'cascade'` pour accords/proposals/cycles, `onDelete: 'set null'` pour
 * participants.groupId) n'imposeraient pas STRICTEMENT cet ordre — supprimer
 * `rounds` en premier cascaderait tout seul vers `cycles`/`proposals`/
 * `accords`. Mais un DELETE cascadé ne fait pas remonter de compte pour la
 * table qu'il vide indirectement : le DELETE explicite qu'on ferait ensuite
 * sur cette table trouverait 0 ligne et rapporterait 0, alors que des lignes
 * ont bien été supprimées plus tôt. Supprimer des enfants vers les parents,
 * EXPLICITEMENT table par table, est ce qui rend `tables` fidèle au nombre
 * réel de lignes supprimées par table — pas seulement ce qui évite une
 * violation de contrainte.
 *
 * `recap_envois` (ajoutée après coup, voir `lib/db/schema.ts`) ne contient
 * aucune donnée personnelle — deux compteurs et deux horodatages, aucun
 * email — mais « purger() supprime TOUT » ne souffre aucune exception
 * silencieuse : une table oubliée ici serait une trace qui survit à la date
 * de purge annoncée sur `/mentions`, même inoffensive.
 */
import {
  db, accords, proposals, cycles, rounds, magicTokens, recapEnvois, participants, groups,
} from '@/lib/db'

export async function purger(): Promise<{ tables: Record<string, number> }> {
  return db.transaction(async (tx) => {
    // `.returning({ id: ... })` est nécessaire pour obtenir un compte fiable :
    // le résultat brut d'un DELETE sans RETURNING n'expose pas de façon
    // portable un nombre de lignes affectées à travers drizzle-orm/postgres-js
    // — `.length` sur les lignes RETURNING, lui, est sans ambiguïté.
    const accordsSupprimes = await tx.delete(accords).returning({ id: accords.id })
    const proposalsSupprimees = await tx.delete(proposals).returning({ id: proposals.id })
    const cyclesSupprimes = await tx.delete(cycles).returning({ id: cycles.id })
    const roundsSupprimes = await tx.delete(rounds).returning({ id: rounds.id })
    const magicTokensSupprimes = await tx.delete(magicTokens).returning({ id: magicTokens.id })
    const recapEnvoisSupprimes = await tx.delete(recapEnvois).returning({ id: recapEnvois.id })
    const participantsSupprimes = await tx.delete(participants).returning({ id: participants.id })
    const groupsSupprimes = await tx.delete(groups).returning({ id: groups.id })

    return {
      tables: {
        accords: accordsSupprimes.length,
        proposals: proposalsSupprimees.length,
        cycles: cyclesSupprimes.length,
        rounds: roundsSupprimes.length,
        magicTokens: magicTokensSupprimes.length,
        recapEnvois: recapEnvoisSupprimes.length,
        participants: participantsSupprimes.length,
        groups: groupsSupprimes.length,
      },
    }
  })
}
