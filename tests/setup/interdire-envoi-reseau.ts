/**
 * Filet de sécurité de dernier recours, chargé avant chaque fichier de test.
 *
 * Les gardes de `lib/email/client.ts` et la neutralisation d'environnement de
 * `vitest.config.ts` devraient déjà rendre tout envoi impossible depuis la
 * suite. Ce fichier existe parce qu'elles ont échoué une fois : une clé
 * d'API renseignée dans `.env` pour le développement, `dotenv/config` chargé
 * par la configuration Vitest, et chaque exécution de la suite est devenue un
 * envoi massif vers les adresses inventées des fixtures — quota épuisé, et des
 * rebonds en série sur un domaine d'expédition tout neuf.
 *
 * On bloque ici **tout** appel réseau sortant, et non les seuls hôtes d'un
 * fournisseur d'emails nommé : une liste d'interdits doit être tenue à jour à
 * chaque changement de prestataire, et c'est précisément le jour où on oublie
 * de la mettre à jour que le filet ne sert plus à rien. Aucun test de ce
 * projet n'a de raison légitime d'appeler `fetch` — Postgres passe par une
 * socket, pas par HTTP.
 *
 * Contrairement aux deux autres gardes, celle-ci ne se contente pas
 * d'empêcher l'envoi : elle fait échouer bruyamment le test fautif, pour
 * qu'un contournement futur ne passe pas inaperçu.
 */

/** Seules exceptions : la boucle locale, si un test lance un serveur à lui. */
const HOTES_AUTORISES = ['localhost', '127.0.0.1', '::1', '0.0.0.0']

const fetchOriginal = globalThis.fetch

globalThis.fetch = function fetchSurveille(
  entree: Parameters<typeof fetch>[0],
  init?: Parameters<typeof fetch>[1],
): ReturnType<typeof fetch> {
  const url =
    typeof entree === 'string'
      ? entree
      : entree instanceof URL
        ? entree.href
        : (entree as Request).url

  let hote = ''
  try {
    hote = new URL(url).hostname
  } catch {
    // URL relative ou illisible : rien à joindre à l'extérieur.
    return fetchOriginal(entree, init)
  }

  if (!HOTES_AUTORISES.includes(hote)) {
    throw new Error(
      `Appel réseau sortant depuis les tests : ${url}\n` +
        'Aucun test ne doit joindre l’extérieur — et surtout pas expédier un email. ' +
        'Vérifie la garde de lib/email/client.ts et la neutralisation dans vitest.config.ts.',
    )
  }

  return fetchOriginal(entree, init)
} as typeof fetch
