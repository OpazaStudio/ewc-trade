# Mise en production

Guide pas à pas. Il suppose un déploiement sur Vercel — `vercel.json` y déclare
déjà les deux tâches planifiées — mais rien dans le code n'y est spécifique en
dehors de ce fichier.

L'ordre compte : **la base d'abord, les variables ensuite, le premier déploiement
en dernier.** Une variable renseignée après le premier build peut rester sans
effet (voir §3).

---

## 1. La base de données

### Choisir un hébergeur

N'importe quel Postgres managé convient — Neon, Supabase, Vercel Postgres, Railway.
Le projet n'utilise aucune extension exotique : Postgres standard, quelques index
uniques, des verrous consultatifs. Version 14 ou plus.

Deux points à vérifier au moment de choisir :

- **La base doit être joignable depuis les fonctions serverless de l'hébergeur du
  site.** Si le fournisseur propose une chaîne de connexion « poolée » (pgBouncer,
  connection pooling), c'est celle-là qu'il faut, pas la directe : chaque fonction
  ouvre sa propre connexion et une base à 20 connexions maximum sature vite.
- **La région.** Prendre la même que le site (`cdg1` / Paris pour un public
  français) : chaque page de ce produit fait plusieurs allers-retours base, et
  200 ms d'océan par requête se voient.

### Récupérer la chaîne de connexion

Elle ressemble à ceci :

```
postgres://UTILISATEUR:MOTDEPASSE@HOTE.exemple.com:5432/NOMBASE?sslmode=require
```

`sslmode=require` est presque toujours nécessaire sur un hébergeur managé. Si la
connexion échoue avec une erreur de certificat, c'est le premier paramètre à
vérifier.

C'est la valeur de `DATABASE_URL`. **Elle ne va jamais dans le dépôt** — ni dans
`.env` (non suivi, mais local), ni dans `.env.example`.

### Passer les migrations

Deux façons de faire, au choix. Les deux donnent **exactement le même schéma** —
vérifié en construisant une base par chacune et en comparant les `pg_dump`.

**Un seul fichier SQL**, si tu préfères le passer à la main ou depuis la console
web de l'hébergeur :

```bash
psql "postgres://…?sslmode=require" -v ON_ERROR_STOP=1 -f docs/schema-production.sql
```

`-v ON_ERROR_STOP=1` n'est pas facultatif : sans lui, psql continue après une
erreur et laisse une base à moitié créée, bien pire qu'une base vide. Tout le
fichier tient dans une transaction — à la moindre erreur, rien n'est créé.

Il enregistre aussi les deux migrations dans `drizzle.__drizzle_migrations`, sans
quoi un futur `drizzle-kit migrate` croirait la base vierge et retenterait de tout
créer. C'est le piège de l'installation par SQL brut, et la raison pour laquelle ce
fichier n'est pas la simple concaténation des deux migrations.

**Ou l'outil**, depuis ta machine :

```bash
DATABASE_URL="postgres://…?sslmode=require" npx drizzle-kit migrate
```

Dans les deux cas, `drizzle-kit migrate` relancé ensuite doit répondre qu'il n'y a
rien à appliquer. (Il affiche deux `NOTICE` « already exists, skipping » : ce sont
ses propres `CREATE … IF NOT EXISTS` de comptabilité, pas des erreurs.)

> **Ne jamais régénérer `docs/schema-production.sql` à la main.** Il dérive de
> `drizzle/` ; à la prochaine migration, le régénérer plutôt que l'éditer.

Vérifier que les huit tables sont là :

```bash
psql "postgres://…?sslmode=require" -c "\dt"
```

Attendu : `accords`, `cycles`, `groups`, `magic_tokens`, `participants`,
`proposals`, `recap_envois`, `rounds`.

> **Ne jamais utiliser `drizzle-kit push` en production.** Il synchronise le schéma
> en devinant les différences, sans passer par les migrations versionnées. Sur une
> base contenant des déclarations réelles, une devinette malheureuse supprime une
> colonne. `migrate` applique les fichiers SQL, dans l'ordre, une seule fois.

### La base de test est une AUTRE base

Sept fichiers de test font un `TRUNCATE … CASCADE`. Ils ne doivent jamais pointer
sur la base de production ni sur celle de développement — c'est déjà arrivé, une
déclaration réelle a disparu en pleine session.

Trois gardes existent : `vitest.config.ts` impose `DATABASE_URL` à la base de test,
`tests/setup/interdire-base-de-dev.ts` refuse de démarrer si son nom ne se termine
pas par `_test`, et `tests/setup/url-base-de-test.ts` échoue plutôt que de deviner.

```bash
createdb ewc_trade_test
DATABASE_URL=postgres://localhost:5432/ewc_trade_test npx drizzle-kit migrate
```

### Sauvegardes

Peu d'enjeu : **la base entière est purgée le 24 août 2026**, c'est annoncé sur
`/mentions` et c'est une promesse faite aux utilisateurs. Il n'y a rien à
conserver au-delà.

Ce qui compte, c'est la fenêtre du 9 au 23 août : une base perdue à ce moment-là
efface les déclarations et les accords conclus, et personne ne peut les
reconstituer. Si l'hébergeur propose une restauration à un instant donné
(*point-in-time recovery*), l'activer ; c'est en général inclus. Aucune sauvegarde
manuelle n'est nécessaire, et **surtout pas d'export conservé après le 24 août** —
il viderait la purge de son sens.

---

## 2. Les variables d'environnement

Toutes documentées dans [`.env.example`](../.env.example). À renseigner sur
l'hébergeur **avant le premier déploiement**.

| Variable | Rôle | Remarque |
|---|---|---|
| `DATABASE_URL` | Connexion Postgres | Chaîne poolée si le fournisseur en propose une |
| `BASE_URL` | URL publique du site | Voir §3 — le piège le plus coûteux |
| `SESSION_SECRET` | Signature des sessions | 32 octets minimum |
| `ADMIN_SECRET` | Accès à `/admin` | **Distinct** des deux autres |
| `CRON_SECRET` | Authentifie les tâches planifiées | **Distinct** des deux autres |
| `BREVO_API_KEY` | Envoi des emails | Domaine d'expédition vérifié chez Brevo |
| `EMAIL_FROM` | Adresse d'expédition | Sur le domaine vérifié |
| `EMAIL_FROM_NAME` | Nom affiché | Facultatif |

Générer chaque secret séparément :

```bash
openssl rand -hex 32
```

Trois valeurs différentes, vraiment : `ADMIN_SECRET` circule dans une URL
(`/admin?secret=…`), donc dans un historique de navigateur et potentiellement dans
des journaux. Le réutiliser comme `SESSION_SECRET` exposerait les sessions de tout
le monde.

---

## 3. Le piège de `BASE_URL`

`BASE_URL` construit **tous** les liens envoyés par email : connexion, proposition,
accord. Le lien magique est le seul moyen d'entrer sur le site — une mauvaise
valeur envoie des liens morts, et personne ne peut signaler la panne autrement.

**Elle doit être correcte au moment du BUILD, pas seulement à l'exécution.** La
variable s'appelait `NEXT_PUBLIC_BASE_URL` : ce préfixe fait remplacer la valeur à
la compilation. Vérifié sur un build réel de ce projet, `localhost:3000` apparaissait
cinq fois dans `.next/server/chunks/`, dont le module qui fabrique le lien de
connexion. La renommer a supprimé le piège, mais la règle de prudence reste :

- renseigner `BASE_URL` **avant** le premier déploiement ;
- après tout changement de domaine, **redéployer**, ne pas se contenter de changer
  la variable.

Sans valeur, le code lève une erreur explicite au lieu d'envoyer des liens
relatifs. Un tour refusera de se lancer plutôt que d'expédier cinq cents emails
inutilisables.

Valeur attendue : l'origine seule, sans barre finale ni chemin.

```
BASE_URL=https://ton-domaine.fr
```

---

## 4. Les tâches planifiées

`vercel.json` en déclare deux, une fois par an chacune :

| Chemin | Quand | Ce qu'elle fait |
|---|---|---|
| `/api/cron/recap` | 22 août, 08:00 UTC | Envoie le récapitulatif à chaque participant vérifié |
| `/api/cron/purge` | 24 août, 08:00 UTC | Efface l'intégralité de la base |

Les deux exigent l'en-tête `Authorization: Bearer $CRON_SECRET`, que Vercel ajoute
automatiquement dès que la variable existe. **Si `CRON_SECRET` n'est pas définie,
les deux routes refusent l'appel** — y compris celui de Vercel.

Chacune porte en plus une **garde de date dans le code**, indépendante du
planificateur : la purge refuse de s'exécuter avant le 24 août même appelée avec le
bon secret. Le secret protège d'un appelant illégitime ; la date protège d'un
appelant légitime au mauvais moment.

Après le premier déploiement, vérifier que les deux tâches apparaissent bien dans
l'interface de l'hébergeur, et que le plan souscrit autorise leur nombre.

---

## 5. Le calendrier, et ce qui n'est PAS automatique

**Les trois tours de rapprochement se lancent à la main**, depuis `/admin` :

| Tour | Date | Délai de réponse |
|---|---|---|
| J-14 | dimanche 9 août 2026 | 48 h |
| J-7 | dimanche 16 août 2026 | 48 h |
| J-3 | jeudi 20 août 2026 | 24 h |

Aucune tâche planifiée ne les déclenche : lancer un tour envoie un email à chaque
personne concernée, ce n'est pas réversible, et cette décision reste humaine.

**Mettre ces trois dates dans un agenda avec rappel.** La console affiche en tête
un panneau « Calendrier » qui passe le tour du jour en « À lancer » et continue de
le réclamer tant qu'il n'est pas parti — mais encore faut-il ouvrir la console, et
le rappel n'est pas le bouton : la commande se trouve plus bas sur la même page,
section « Lancer un tour ».

Le délai de réponse compte : le J-14 expire le 11 août, bien avant le J-7. C'est
cet espacement qui permet au tour suivant de solder les propositions restées sans
réponse. Lancer un tour en avance, avant l'échéance du précédent, le fait échouer
— proprement, le tour reste relançable, mais il ne partira pas.

---

## 6. Après le premier déploiement — la liste de vérification

1. **Le site répond** et la bannière « site non officiel » est présente.
2. **`/mentions`** affiche bien le responsable du traitement et la date de purge.
3. **Une déclaration de bout en bout** : remplir `/declarer` avec une adresse
   réelle, recevoir le lien, cliquer, atterrir sur `/moi`. C'est le seul test qui
   valide à la fois la base, `BASE_URL`, Brevo et les sessions.
4. **Vérifier l'URL du lien reçu** — si elle contient `localhost`, c'est §3.
5. **`/admin?secret=…`** s'ouvre et le panneau « Calendrier » affiche les cinq
   échéances.
6. **L'aperçu de partage** : coller l'URL dans Discord et regarder la carte. Si
   elle est nue, `BASE_URL` manquait au build (`metadataBase` en dépend).
7. **Créer un groupe, le rejoindre depuis un second compte, le verrouiller.**

---

## 7. Le jour de l'événement, et après

- **22 août** — le récap part tout seul. Vérifier dans `/admin` que le compte
  d'envois correspond au nombre de participants vérifiés.
- **23 août** — rien à faire. Chacun présente son propre billet au contrôle :
  c'est lui qui compte à l'entrée, jamais ce site.
- **24 août** — la purge s'exécute. Vérifier que la base est vide, et le dire à la
  communauté : c'est la promesse tenue qui rend l'outil réutilisable une prochaine
  fois.

```bash
psql "postgres://…" -c "select count(*) from participants"
```

Une fois la purge passée, le site peut rester en ligne — il n'a plus rien à
montrer — ou être retiré. Ne pas conserver d'export.
