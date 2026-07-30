# Se regrouper — finale CS2, 23 août 2026

Site de coordination pour les spectateurs de la finale CS2 de l'Esports World Cup
(Accor Arena, Paris, dimanche 23 août 2026). L'événement est complet, les gens ont
acheté leurs places séparément et se retrouvent éparpillés dans la salle. Ce site
les aide à finir **derrière la même porte**.

**Il ne transfère aucun billet.** Il produit un accord entre deux ou trois
personnes qui s'assiéront à la place l'une de l'autre. Rien de valeur n'y transite :
c'est tout l'argument de confiance, et la raison pour laquelle il n'y a ni QR code,
ni numéro de billet, ni PDF, ni prix, ni paiement.

Site indépendant, sans lien avec l'EWC, l'ESL ou l'Accor Arena.

## Les règles qui ne se négocient pas

Détaillées dans [PRODUCT.md](PRODUCT.md) ; les principales :

- **Aucune donnée sensible de billet** — jamais de QR code, de code-barres, de
  numéro de billet ni de téléversement de PDF.
- **Aucun argent** — pas de prix, pas de paiement, pas de valeur. Échange
  strictement à catégorie égale.
- **La catégorie est une contrainte dure**, vérifiée côté serveur à chaque étape.
  Or, Argent et Bronze ne doivent jamais se lire comme un classement ni un tarif.
- **Pas de mot de passe** — connexion par lien magique uniquement.
- **Aucune route publique** ne renvoie d'emails ni la liste des participants.
- **Collecte minimale** : email, catégorie, porte, rang, place, pseudo facultatif.
  Ni nom, ni téléphone.
- **On ne promet jamais des sièges voisins.** L'objectif est la même porte ; le
  rang et la place ne servent qu'à l'affichage et n'entrent jamais dans
  l'algorithme.
- **Purge complète de la base le 24 août 2026**, annoncée sur `/mentions`.

## Démarrer en local

```bash
npm install
cp .env.example .env      # puis remplir les valeurs
createdb ewc_trade
npx drizzle-kit migrate
npm run dev
```

Les variables sont documentées une à une dans [.env.example](.env.example).
Deux pièges qui ont déjà mordu :

- **`BASE_URL` n'a pas de préfixe `NEXT_PUBLIC_`, à dessein.** Ce préfixe fige la
  valeur à la compilation ; renseignée après un premier déploiement, l'ancienne URL
  reste gravée dans le bundle et le site envoie des liens de connexion morts. Le
  code lève une erreur explicite si la variable est absente.
- **La base de test doit être distincte.** Sept fichiers de test font un
  `TRUNCATE ... CASCADE`. Une garde refuse de démarrer si le nom de la base ne se
  termine pas par `_test` — elle existe parce que la suite a déjà effacé des
  données de développement réelles.

```bash
createdb ewc_trade_test
DATABASE_URL=postgres://localhost:5432/ewc_trade_test npx drizzle-kit migrate
```

## Commandes

```bash
npm run dev        # serveur de développement
npm run build      # build de production
npm test           # suite complète (Vitest, base ewc_trade_test)
npm run lint       # ESLint
npx tsc --noEmit   # types
```

## Mise en production

Voir [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md) — base Postgres managée, migrations,
variables, tâches planifiées et calendrier des tours.

Pour installer le schéma d'un seul coup sur une base neuve :
[docs/schema-production.sql](docs/schema-production.sql), équivalent exact de
`drizzle-kit migrate` et comptabilité de migration comprise.

## Comment ça fonctionne

Le rapprochement se fait par **tours**, jamais en continu : J-14 (9 août),
J-7 (16 août) et J-3 (20 août). Chaque tour calcule des cycles d'échange à deux ou
trois personnes à l'intérieur d'une même catégorie, envoie une proposition par
email, et n'exécute un cycle que lorsque **toutes** ses jambes sont acceptées.

Les trois tours se lancent à la main depuis `/admin`. Le récap (22 août) et la
purge (24 août) sont des tâches planifiées.

## Documentation

| Fichier | Contenu |
|---|---|
| [PRODUCT.md](PRODUCT.md) | Le produit, ses règles, ce qu'il refuse de faire |
| [DESIGN.md](DESIGN.md) | Le système visuel « Le Bench » : tokens, composants, règles, écarts |
| [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md) | Mise en production, pas à pas |
| [AGENTS.md](AGENTS.md) | Consignes pour les agents travaillant sur ce dépôt |

## Pile technique

Next.js 16 (App Router), React 19, TypeScript strict, Tailwind v4, Postgres +
Drizzle ORM, Vitest, Brevo pour l'email.
