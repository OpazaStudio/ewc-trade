/**
 * Garde de dernier recours contre l'effacement de la base de développement.
 *
 * Ce fichier existe parce que le problème s'est produit : sept fichiers de
 * test font un `TRUNCATE ... CASCADE` dans leur `beforeEach`, et ils lisaient
 * `DATABASE_URL` depuis le `.env` du projet — la même base que le serveur de
 * développement. Chaque exécution de la suite vidait donc la base sur laquelle
 * on était en train de tester le site à la main. Une déclaration vérifiée par
 * email a disparu comme ça, en pleine session d'utilisation.
 *
 * `vitest.config.ts` redirige désormais les tests vers une base dédiée. Cette
 * garde-ci ne fait pas confiance à cette redirection : elle vérifie le nom
 * réel de la base juste avant que le premier test ne s'exécute, et refuse
 * bruyamment de continuer si ce n'est pas une base de test. Un jour, quelqu'un
 * lancera `vitest` avec une configuration différente, ou un `DATABASE_URL`
 * exporté dans son shell — c'est ce jour-là que ce fichier sert.
 *
 * Même principe que `interdire-envoi-reseau.ts` : la protection ne doit pas
 * reposer sur une seule couche, et la couche de dernier recours doit échouer
 * fort plutôt que laisser passer.
 */

/** Suffixe attendu sur le nom de la base utilisée par les tests. */
const SUFFIXE_ATTENDU = '_test'

function nomDeLaBase(url: string): string | null {
  try {
    // `pathname` vaut « /ewc_trade_test » : on retire la barre de tête.
    return new URL(url).pathname.replace(/^\//, '') || null
  } catch {
    return null
  }
}

const url = process.env.DATABASE_URL

if (!url) {
  throw new Error(
    'DATABASE_URL absent pendant les tests.\n' +
      'La suite a besoin d’une base dédiée — voir `vitest.config.ts`.',
  )
}

const base = nomDeLaBase(url)

if (!base || !base.endsWith(SUFFIXE_ATTENDU)) {
  throw new Error(
    `Les tests pointent sur la base « ${base ?? url} », qui ne se termine pas par « ${SUFFIXE_ATTENDU} ».\n\n` +
      'Refus de continuer : plusieurs fichiers de test font un TRUNCATE ... CASCADE,\n' +
      'et cette suite viderait donc une base qui n’est pas la sienne — très probablement\n' +
      'ta base de développement, avec les déclarations que tu es en train d’y tester.\n\n' +
      'Crée la base de test si besoin :\n' +
      '  createdb ewc_trade_test\n' +
      '  DATABASE_URL=postgres://localhost:5432/ewc_trade_test npx drizzle-kit migrate\n\n' +
      'Puis vérifie `TEST_DATABASE_URL` dans ton `.env`, ou la valeur par défaut\n' +
      'utilisée par `vitest.config.ts`.',
  )
}
