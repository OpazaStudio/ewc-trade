/**
 * L'URL de la base sur laquelle les tests ont le droit d'écrire.
 *
 * Ce fichier existe pour supprimer une duplication dangereuse : les six
 * fichiers de test qui ouvrent leur propre connexion portaient chacun un repli
 * codé en dur vers `postgres://localhost:5432/ewc_trade` — la base de
 * développement — juste avant un `TRUNCATE ... CASCADE`. Il a suffi que la
 * suite lise le `.env` du projet pour que ce chemin se réalise et efface une
 * déclaration réelle en pleine session d'utilisation.
 *
 * Plus aucun repli, donc : sans `DATABASE_URL`, on échoue. `vitest.config.ts`
 * la renseigne (base `ewc_trade_test` par défaut, surchargeable par
 * `TEST_DATABASE_URL`), et `interdire-base-de-dev.ts` vérifie en plus que son
 * nom se termine bien par `_test` avant que le premier test ne démarre.
 */
export function urlBaseDeTest(): string {
  const url = process.env.DATABASE_URL
  if (!url) {
    throw new Error(
      'DATABASE_URL absent : les tests refusent de deviner une base à vider.\n' +
        'Voir `vitest.config.ts` et `tests/setup/interdire-base-de-dev.ts`.',
    )
  }
  return url
}
