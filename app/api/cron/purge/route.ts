/**
 * Cron de purge — la dernière étape du projet. Vide la base entière, 24 h
 * après l'événement. Deux gardes indépendantes, toutes deux nécessaires :
 *
 * 1. Le secret (`Authorization: Bearer ${CRON_SECRET}`) — sans lui, n'importe
 *    qui connaissant l'URL pourrait déclencher une purge.
 * 2. La date (`>= DATE_PURGE`) — une garde EXPLICITE dans le code, pas un
 *    commentaire d'intention : le bon secret, appelé trop tôt (par erreur,
 *    ou par un tiers qui l'aurait deviné), détruirait les accords la veille
 *    de l'événement. Le secret protège contre un appelant illégitime ; la
 *    date protège contre un appelant légitime au mauvais moment.
 *
 * Route au ras du sol par conception : tout le raisonnement (ordre des
 * suppressions, comptes par table) vit dans `lib/purge.ts`, testé
 * directement. `request` est typé `Request` (pas `NextRequest`) — seul
 * `.headers` est utilisé, et ça permet aux tests de construire une requête
 * avec le `Request` standard, sans dépendre du runtime Next.js.
 *
 * Ne renvoie jamais qu'un objet de compteurs (`{ tables: {...} }`) — jamais
 * un email, jamais une liste de participants (contrainte globale du projet :
 * les deux crons sont les seules routes API, elles ne renvoient que des
 * compteurs).
 */
import { timingSafeEqual } from 'node:crypto'
import { purger } from '@/lib/purge'
import { DATE_PURGE } from '@/lib/arena'

export async function GET(request: Request): Promise<Response> {
  if (!secretValide(request)) {
    return new Response('Unauthorized', { status: 401 })
  }

  const maintenant = new Date()
  const seuil = new Date(`${DATE_PURGE}T00:00:00Z`)
  if (maintenant < seuil) {
    return Response.json(
      { erreur: `La purge n'est autorisée qu'à partir du ${DATE_PURGE}.` },
      { status: 403 },
    )
  }

  try {
    const resultat = await purger()
    return Response.json(resultat)
  } catch (erreur) {
    // Jamais le détail brut de l'erreur dans la réponse : une transaction
    // avortée peut, en théorie, référencer un identifiant — le journal
    // serveur est le seul endroit où le détail doit atterrir.
    console.error('[cron/purge] échec de la purge :', erreur)
    return Response.json(
      { erreur: 'La purge a échoué — voir les journaux serveur.' },
      { status: 500 },
    )
  }
}

/**
 * Comparaison en temps constant, même technique que
 * `lib/auth/session.ts#egalesEnTempsConstant` (dupliquée ici plutôt que d'en
 * faire un import : `lib/auth/session.ts` ne l'exporte pas, et créer un
 * nouveau fichier partagé sortirait du périmètre de fichiers autorisé pour
 * cette tâche).
 */
function secretValide(request: Request): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error('[cron/purge] CRON_SECRET non configuré : invocation refusée.')
    return false
  }
  const header = request.headers.get('authorization') ?? ''
  return egalesEnTempsConstant(header, `Bearer ${secret}`)
}

function egalesEnTempsConstant(a: string, b: string): boolean {
  const ba = Buffer.from(a)
  const bb = Buffer.from(b)
  if (ba.length !== bb.length) return false
  return timingSafeEqual(ba, bb)
}
