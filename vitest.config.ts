import 'dotenv/config'
import { defineConfig } from 'vitest/config'
import path from 'node:path'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
    // Tous les fichiers de test partagent une seule base Postgres et font
    // un TRUNCATE ... CASCADE dans leur beforeEach : exécutés en parallèle
    // (comportement par défaut de Vitest), deux fichiers peuvent se vider
    // mutuellement leurs données en cours de test. Désactivé ici plutôt que
    // de compter sur un drapeau `--no-file-parallelism` que chacun devrait
    // penser à ajouter.
    fileParallelism: false,
    // Seconde garde contre un envoi réel depuis les tests, indépendante de
    // celle de `lib/email/client.ts`. `dotenv/config` ci-dessus charge le
    // `.env` du projet : sans neutralisation ici, une clé d'API renseignée
    // pour le développement transforme chaque exécution de la suite en envoi
    // massif vers des adresses de fixtures inexistantes.
    //
    // `DATABASE_URL` obéit à la même logique, pour la même raison. Sept
    // fichiers de test font un `TRUNCATE ... CASCADE` dans leur `beforeEach` :
    // laissés sur le `.env` du projet, ils vidaient la base du serveur de
    // développement à chaque exécution — une déclaration vérifiée par email a
    // disparu comme ça, en pleine session d'utilisation du site.
    //
    // Créer la base une fois :
    //   createdb ewc_trade_test
    //   DATABASE_URL=postgres://localhost:5432/ewc_trade_test npx drizzle-kit migrate
    env: {
      BREVO_API_KEY: '',
      EMAIL_DISABLED: '1',
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ?? 'postgres://localhost:5432/ewc_trade_test',
      // Fixée explicitement plutôt que héritée du `.env` : `baseUrl()` lève
      // quand elle manque, et une suite qui ne passe que sur une machine
      // possédant un `.env` local n'est pas une suite.
      BASE_URL: 'http://localhost:3000',
    },
    // Troisième garde : ces deux fichiers font échouer bruyamment tout test
    // qui parviendrait malgré tout à joindre l'extérieur, ou à pointer sur une
    // base qui n'est pas celle des tests. Les neutralisations ci-dessus
    // empêchent l'accident ; celles-ci empêchent qu'un contournement futur
    // passe inaperçu.
    setupFiles: [
      'tests/setup/interdire-envoi-reseau.ts',
      'tests/setup/interdire-base-de-dev.ts',
    ],
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, '.') },
  },
})
