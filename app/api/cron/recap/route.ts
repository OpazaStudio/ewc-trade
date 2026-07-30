/**
 * Cron du récap J-1 — le plus important des quatre emails du projet (voir
 * `lib/rounds/recap.ts`). Même structure que `app/api/cron/purge/route.ts` :
 * secret + date, une route au ras du sol, tout le raisonnement dans
 * `lib/rounds/recap.ts`, testé directement.
 *
 * Garde de date : `>= DATE_RECAP` (22 août 2026). La dépendance envers
 * l'expiration des propositions de J-3 n'est PAS gérée ici — elle vit dans
 * `envoyerRecaps` lui-même (voir son docblock), pour que le déclenchement
 * manuel depuis `/admin` bénéficie exactement de la même garantie que le
 * cron, sans dupliquer la logique.
 */
import { timingSafeEqual } from 'node:crypto'
import { envoyerRecaps } from '@/lib/rounds/recap'
import { DATE_RECAP } from '@/lib/arena'

export async function GET(request: Request): Promise<Response> {
  if (!secretValide(request)) {
    return new Response('Unauthorized', { status: 401 })
  }

  const maintenant = new Date()
  const seuil = new Date(`${DATE_RECAP}T00:00:00Z`)
  if (maintenant < seuil) {
    return Response.json(
      { erreur: `Le récap n'est autorisé qu'à partir du ${DATE_RECAP}.` },
      { status: 403 },
    )
  }

  try {
    const resultat = await envoyerRecaps(maintenant)
    return Response.json(resultat)
  } catch (erreur) {
    // Jamais le détail brut de l'erreur dans la réponse (voir
    // `app/api/cron/purge/route.ts` pour la même discipline) : le journal
    // serveur est le seul endroit où il doit atterrir.
    console.error('[cron/recap] échec de l’envoi des récaps :', erreur)
    return Response.json(
      { erreur: 'L’envoi des récaps a échoué — voir les journaux serveur.' },
      { status: 500 },
    )
  }
}

/**
 * Comparaison en temps constant — dupliquée depuis
 * `app/api/cron/purge/route.ts` plutôt qu'extraite dans un fichier partagé
 * (hors périmètre de fichiers autorisé pour cette tâche ; même choix déjà
 * documenté dans le rapport de la tâche 15 pour l'échappement HTML des
 * templates email).
 */
function secretValide(request: Request): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error('[cron/recap] CRON_SECRET non configuré : invocation refusée.')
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
