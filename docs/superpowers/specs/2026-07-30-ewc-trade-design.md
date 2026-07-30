# EWC26 CS2 — site de coordination d'échange de places

**Date** : 30 juillet 2026
**Événement** : finale CS2 de l'Esports World Cup 2026, dimanche 23 août 2026, Accor Arena (Paris)
**Statut** : design validé, prêt pour le plan d'implémentation

---

## 1. Le problème

L'événement est complet. Des spectateurs ont acheté leurs billets séparément et se retrouvent éparpillés dans l'arène. Ils veulent se regrouper.

Le site **ne transfère aucun billet**. Il produit un accord entre deux ou trois personnes qui vont s'asseoir à la place de l'autre. Rien de valeur ne transite, donc rien à voler.

## 2. Règles non négociables

1. Aucune donnée de billet sensible. Jamais de QR code, de code-barres, de numéro de billet, d'upload de PDF. Le QR *est* le billet.
2. Aucun argent. Pas de champ prix, pas de paiement, aucune mention de valeur. Échange strictement à catégorie égale.
3. La catégorie est une contrainte dure, jamais franchie, vérifiée côté serveur à chaque étape — déclaration, matching, **et acceptation**.
4. Pas de mot de passe. Auth par magic link uniquement (token signé, cookie HttpOnly).
5. Aucune route API publique renvoyant des emails ou la liste des participants. Rendu serveur.
6. Bandeau permanent « site non officiel, sans lien avec l'EWC, l'ESL ou l'Accor Arena ». Aucun logo tiers.
7. Purge complète de la base le 24 août 2026, plus une mention RGPD courte.
8. Collecte minimale : email, catégorie, porte, rang, place, pseudo optionnel. Pas de nom, pas de téléphone.

## 3. Le concept central

**L'unité de matching est le couple (catégorie, porte).** Rien d'autre.

Trois niveaux d'objectif, trois mécanismes distincts :

| Niveau | Traitement |
|---|---|
| Catégorie identique | contrainte dure dans le code |
| Même porte | le seul travail de l'algorithme |
| Sièges côte à côte | les humains, sur place, le jour J — pas du logiciel |

La contiguïté est hors de portée. La grande majorité des ~20 000 spectateurs ne sera jamais sur le site, donc chercher des sièges consécutifs disponibles est mathématiquement vain. Une fois le groupe réuni dans la même porte, se décaler d'un siège se règle en dix secondes de conversation sur place. Le site prépare ça (récap + script), il ne le résout pas.

**Rang et place sont collectés uniquement pour l'affichage** : récap de la veille, page d'accord, vérification qu'un échange est réel. Ils n'entrent jamais dans l'algorithme.

## 4. Hors périmètre — définitivement

Ces pistes ont été explorées et écartées. Ne pas les réintroduire.

- Pas de « siège d'ancre » autour duquel le groupe se regroupe — sur-contraint la recherche et crée une négociation pénible entre potes.
- Pas de recherche de blocs contigus, pas de set packing sur les sièges.
- Pas de Top Trading Cycles sur les sièges individuels.
- Pas de tolérance « à 1 ou 2 sièges près » dans l'algorithme.
- Pas de carte SVG au siège près, ni de tentative de reproduire la géométrie réelle de l'arène. Un octogone approximatif des portes, coloré par catégorie, suffit.
- Pas de slider de zone géographique, pas de souhaits siège par siège.
- Pas de matching continu.
- Ne jamais promettre la contiguïté dans l'interface.

## 5. Configuration de l'arène

Constantes TypeScript dans `lib/arena.ts`. Rien de tout ceci ne vit en base : c'est immuable, et une constante se valide au build.

**23 portes** — gradins, balcons et corbeille : `A B C D E F G H I J K L M N O P R S T U` (pas de Q). Fosse et orchestre : `X Y Z`.

**3 catégories** — `GOLD`, `SILVER`, `BRONZE` en interne, conformes à la légende de la billetterie. Affichées Or, Argent, Bronze.

Une porte dessert plusieurs catégories : la porte O comporte du GOLD et du BRONZE. La relation porte↔catégorie n'est donc pas une contrainte à encoder, seulement un fait à ne pas casser. Aucune validation croisée porte/catégorie au formulaire.

**Calendrier** — tous les jours sont vérifiés :

| Repère | Date | Jour |
|---|---|---|
| Tour 1 (J-14) | 9 août 2026 | dimanche |
| Tour 2 (J-7) | 16 août 2026 | dimanche |
| Tour 3 (J-3) | 20 août 2026 | jeudi |
| Mail récap (J-1) | 22 août 2026 | samedi |
| Événement | 23 août 2026 | dimanche |
| Purge | 24 août 2026 | lundi |

**Délais de réponse** : 48 h aux tours 1 et 2, **24 h au tour 3**. Avec 48 h, les propositions du dernier tour expireraient le 22 août, le jour même du mail récap. Les expirations du tour 3 sont terminales : il n'y a pas de pool suivant, et le mail doit le dire.

## 6. Modèle de données

```sql
participants
  id              uuid pk
  email           text unique not null        -- normalisé en minuscules
  pseudo          text null                   -- libre, optionnel, jamais un nom civil
  categorie       categorie not null          -- enum GOLD | SILVER | BRONZE
  porte           text not null               -- check ∈ les 23 portes
  rang            smallint not null check (rang > 0)   -- affichage uniquement
  place           smallint not null check (place > 0)  -- affichage uniquement
  is_flexible     boolean not null default false
  group_id        uuid null → groups(id)
  settled_at      timestamptz null            -- un accord exécuté le concerne : il ne bouge plus
  verified_at     timestamptz null            -- magic link confirmé
  created_at      timestamptz not null
  unique (categorie, porte, rang, place)      -- un siège appartient à un seul participant

groups
  id              uuid pk
  code            text unique not null        -- 4 lettres, alphabet sans ambiguïté (ni I, O, 0, 1)
  preferred_porte text null
  owner_id        uuid not null → participants(id)
  locked_at       timestamptz null            -- le groupe est prêt : ses membres entrent au matching
  created_at      timestamptz not null

rounds
  id              uuid pk
  label           text not null               -- 'J-14' | 'J-7' | 'J-3'
  scheduled_for   date not null
  status          text not null               -- pending | running | done
  executed_at     timestamptz null

cycles
  id              uuid pk
  round_id        uuid not null → rounds(id)
  length          smallint not null           -- 2 ou 3
  status          text not null               -- pending | executed | cancelled
  resolved_at     timestamptz null

proposals
  id              uuid pk
  cycle_id        uuid not null → cycles(id)
  participant_id  uuid not null → participants(id)
  from_porte      text not null
  to_porte        text not null
  status          text not null               -- pending | accepted | refused | expired
  expires_at      timestamptz not null
  responded_at    timestamptz null
  unique (cycle_id, participant_id)
  unique (participant_id) where status = 'pending'

accords
  id                uuid pk                   -- sert d'identifiant d'URL pour /accord/[id]
  cycle_id          uuid not null → cycles(id)
  participant_id    uuid not null → participants(id)
  takes_seat_from   uuid not null → participants(id)
  assigned_porte    text not null             -- figé à l'exécution du cycle
  assigned_rang     smallint not null
  assigned_place    smallint not null
  created_at        timestamptz not null
  unique (assigned_porte, assigned_rang, assigned_place)  -- un siège, un occupant, tous tours confondus

magic_tokens
  id          uuid pk
  token_hash  text unique not null            -- sha256, le token n'est jamais stocké en clair
  email       text not null
  expires_at  timestamptz not null
  used_at     timestamptz null                -- usage unique
```

### 6.1 Décisions de conception

**Pas de colonne `contrepartie`.** Avec des cycles à trois, la contrepartie n'est pas une personne unique. D'où la table `cycles` : les propositions en sont les jambes, la contrepartie se dérive. Un cycle passe à `executed` quand toutes ses jambes sont acceptées, `cancelled` au premier refus ou à la première expiration.

**L'index partiel `unique (participant_id) where status = 'pending'`** est la garantie la plus importante du système. Sans lui, deux cycles du même tour peuvent revendiquer la même personne et réussir tous les deux, produisant deux accords contradictoires pour un siège.

**`participants.porte` n'est jamais écrasé.** Le QR reste lié au billet physique pour toujours. La place déclarée est immuable ; la place réellement occupée vit dans `accords`. Les deux moitiés sont nécessaires : pour la page `/accord`, pour le mail J-1 (« ton billet dit porte O rang 14, tu t'assieds porte K rang 9 »), et pour que le tour suivant reste cohérent.

**Les tours 2 et 3 lisent la position effective** : porte du dernier accord en date, sinon porte déclarée. Découle du point précédent, et casse silencieusement les tours suivants si on l'oublie.

**Deux verrouillages distincts, à ne pas confondre.** Ils vont dans des sens opposés :

- `groups.locked_at` — le groupe déclare ses places gelées et **entre** dans le matching. Un groupe non verrouillé n'est jamais matché : ses membres peuvent encore arriver.
- `participants.settled_at` — un accord exécuté concerne ce participant, il **sort** du matching. Sinon un tour ultérieur déplacerait un siège déjà engagé. Les solos flexibles y sont soumis comme les autres.

`settled_at` est écrit **à l'exécution du cycle uniquement**, jamais à l'acceptation individuelle d'une jambe. Un participant qui a accepté sa proposition dans un cycle ensuite annulé par le refus d'un autre garde `settled_at` nul et retourne intact au pool du tour suivant. Sans cette règle, un refus pénaliserait ceux qui ont accepté.

Un même siège physique ne peut avoir qu'un occupant, tous tours confondus : d'où l'unicité sur `accords.assigned_*`. L'unicité portée par `participants` couvre la déclaration, pas l'occupation — ce sont deux garanties différentes, il faut les deux.

**Entrée exacte du moteur**, pour une catégorie donnée : les participants ayant `verified_at` non nul, `settled_at` nul, et qui sont soit membres d'un groupe verrouillé, soit solos flexibles sans groupe. Un participant sans groupe et non flexible n'entre pas : il n'a rien demandé et ne s'est pas déclaré indifférent.

**Le contact de l'autre personne n'est révélé qu'après acceptation mutuelle** (double opt-in), c'est-à-dire à l'exécution du cycle.

**Dépendance circulaire entre `groups` et `participants`.** `groups.owner_id` pointe vers un participant, et `participants.group_id` vers un groupe. C'est résolu par l'ordre d'écriture — créer le participant, puis le groupe, puis rattacher le participant — puisque `group_id` est nullable. À garder en tête au moment de la migration.

### 6.2 Groupes multi-catégories

Un groupe peut mélanger les catégories : trois potes dont deux GOLD et un SILVER. L'algorithme traite les catégories indépendamment, donc le troisième ne pourra **jamais** les rejoindre.

Le groupe n'a donc pas de catégorie propre. Le diagnostic la calcule et l'annonce franchement, dès le tableau de bord du groupe, plutôt que de laisser espérer trois tours pour rien.

## 7. Le moteur de matching

Fonction pure, un fichier isolé, aucune I/O, testée sur fixtures **avant** toute UI de proposition. Par tours, jamais en continu : le matching continu casse les chaînes possibles, deux personnes qui matchent tôt se verrouillent et empêchent un cycle à trois. Un seul calcul global par tour replace beaucoup plus de monde.

**Entrée** : les participants éligibles au sens de §6.1, avec leur position effective ; les groupes verrouillés ; le tour courant.
**Sortie** : une liste de cycles, chacun étant une liste de mouvements `(participant, from_porte, to_porte)`.
**Invariant de sortie** : chaque participant apparaît dans **au plus un** cycle. C'est la contrepartie applicative de l'index partiel.

Les trois catégories sont trois problèmes strictement indépendants.

```
Pour chaque catégorie :

1. Demandes de mouvement.
   Pour chaque groupe réparti sur ≥ 2 portes dans cette catégorie :
     portes candidates = les portes où le groupe a déjà ≥ 1 membre
     coût(P) = nombre de membres à déplacer vers P
     porte cible = la candidate de coût minimal (= la porte majoritaire)
       - départage : coût, puis ordre alphabétique, pour un résultat déterministe
       - si preferred_porte est renseignée ET que le groupe y a ≥ 1 membre,
         elle l'emporte
     → générer une demande par membre hors de la cible
   La porte cible est CALCULÉE, jamais choisie librement par l'utilisateur.

2. Matrice M[X][Y] = nombre de demandes de la porte X vers la porte Y.
   Les solos flexibles sont des jokers : un joker en X alimente M[X][*],
   mais se consomme une seule fois.

3. Échanges directs, dans cet ordre :
   a. demandes réelles ↔ demandes réelles : n = min(M[X][Y], M[Y][X])
   b. demande réelle ↔ joker : une demande X→Y non satisfaite s'apparie
      avec un joker en Y, qui part en X

4. Cycles à 3 sur le reste : X→Y→Z→X, énumération exhaustive.
   Le nombre de portes effectivement demandées reste petit, donc c'est une
   résolution exacte, pas une approximation.
   Ne jamais aller au-delà de 3 : plus la chaîne est longue, plus un seul
   désistement fait tout tomber.

5. Rationalité. Un mouvement n'est retenu que s'il augmente le nombre de
   membres du groupe présents dans sa PORTE CIBLE — celle calculée à
   l'étape 1, donc la porte majoritaire par défaut, ou la porte préférée
   si elle est recevable. Le critère et la cible désignent toujours la
   même porte. Un groupe qui n'obtient rien reste intact ; personne ne
   sort perdant. Les solos flexibles échappent à cette contrainte : ils
   sont indifférents par définition.

6. Objectif maximisé : le nombre de personnes regroupées avec leur groupe,
   pas le nombre de groupes.
```

**Sur le critère de rationalité.** Le critère littéral « réduire le nombre de portes distinctes » ne se déclenche jamais dans un cas pourtant souhaitable : un groupe de quatre réparti O, O, K, K reste à deux portes distinctes si l'on déplace un K vers O, alors qu'on passe de deux à trois personnes ensemble. Le critère retenu est donc « augmente la porte cible », cohérent avec l'objectif 6 et avec le regroupement partiel assumé.

Le critère porte sur la **cible** et non sur la majorité, sans quoi une porte préférée minoritaire serait ingérable : chaque mouvement vers la préférence échouerait au filtre, et la case « on préfère plutôt la porte X » n'aurait aucun effet.

**Sur l'optimalité.** L'appariement est glouton et déterministe : les groupes sont traités par gain potentiel décroissant, à égalité par ordre de code. L'énumération des cycles à 3 est exhaustive, mais l'appariement global n'est pas garanti optimal. C'est un choix assumé : la simplicité et la reproductibilité valent plus ici que quelques placements supplémentaires.

**Un regroupement partiel est un résultat acceptable** — trois personnes dont deux en porte O et une bloquée. Il faut l'annoncer honnêtement, pas le masquer.

**Tous les participants d'un cycle doivent accepter pour qu'il s'exécute.** Un seul refus annule le cycle entier, et les places retournent au pool du tour suivant — sauf au tour 3, où il n'y en a pas.

### 7.1 Fixtures, écrites avant le moteur

Ce sont elles qui rendent le moteur testable. Écrites en premier, sinon on écrit l'algorithme puis des tests qui confirment ce qu'il fait déjà.

1. Paire directe : une demande A→B et une demande B→A produisent un cycle de longueur 2.
2. Cycle à trois : X→Y, Y→Z, Z→X.
3. Aucun appariement possible : aucun cycle, personne ne bouge.
4. Groupe déjà réuni sur une seule porte : ignoré, aucune proposition.
5. Groupe multi-catégories : seuls les membres d'une même catégorie sont regroupables.
6. Solo flexible en joker : débloque un groupe qu'aucun échange direct ne pouvait servir.
7. Invariant de partition : un participant très demandé n'apparaît que dans un seul cycle.
8. Critère de la porte majoritaire : le groupe O, O, K, K reçoit bien une proposition K→O.
9. Participant `settled` par un accord antérieur, et membre d'un groupe non verrouillé : tous deux exclus de l'entrée.
10. Position effective : le tour 2 raisonne sur la porte assignée, pas sur la porte déclarée.
11. Contrainte de catégorie : aucun cycle ne mélange jamais deux catégories.
12. Annulation partielle : dans un cycle à trois où deux acceptent et un refuse, les deux acceptants gardent `settled_at` nul et se retrouvent bien dans l'entrée du tour suivant.
13. Porte préférée minoritaire : un groupe réparti O, O, K qui préfère K reçoit des propositions vers K, et non vers O.

## 8. Parcours utilisateur

### 8.1 Solo indifférent — à optimiser en priorité

Ce sont eux qui font la liquidité du système. Chaque solo flexible débloque un échange pour un groupe. Quatre écrans, zéro friction.

1. Déclarer sa place.
2. Cocher « ma place m'est égale, je peux bouger dans ma catégorie ».
3. Ne rien faire.
4. Recevoir une proposition, accepter en un clic.

### 8.2 Groupe

1. Accueil : compteur bien visible.
2. Déclarer sa place : catégorie, porte, rang, place, email, pseudo optionnel → magic link.
3. Créer un groupe → code à 4 lettres, à partager sur Discord.
4. Les potes déclarent leur place avec le code.
5. Diagnostic honnête : schéma des portes, catégories représentées, et « objectif réaliste : même porte, pas des sièges collés ».
6. Souhait unique, une phrase : « on veut finir dans la même porte, peu importe laquelle », plus une case optionnelle « on préfère plutôt la porte X ».
7. Verrouillage du groupe : les places sont gelées, un siège appartient à un seul groupe.
8. Une proposition à chaque tour, avec le délai pour accepter.
9. Bilan sans mentir : « vous êtes 3 en porte O, rangs 14 / 16 / 21 ».

## 9. Écrans

| Route | Rôle |
|---|---|
| `/` | Compteur, deux CTA (« je viens avec des potes » / « je viens seul, ma place m'est égale »), bandeau non officiel |
| `/declarer` | Formulaire de déclaration |
| `/rejoindre` | Saisie du code de groupe |
| `/moi` | Tableau de bord participant : ma place, mon statut, mes propositions |
| `/groupe/[code]` | Tableau de bord groupe : schéma des portes, membres, diagnostic, verrouillage |
| `/proposition/[id]` | Accepter ou refuser |
| `/accord/[id]` | Page screenshotable : le pseudo et la place complète de **chaque** participant du cycle — deux personnes, ou trois s'il s'agit d'un cycle à 3 — plus la date. À montrer à un placeur |
| `/admin` | Lancer un tour, statistiques. Protégé par un secret d'environnement |

Le compteur de l'accueil est rendu côté serveur : il ne passe par aucune route API.

## 10. Emails

1. **Magic link.**
2. **Proposition reçue**, avec le délai explicite.
3. **Accord confirmé** : contacts révélés, lien vers la page d'accord.
4. **Récap J-1** — le plus important. Carte du groupe, place exacte de chacun, point de rendez-vous, et le script à dire au voisin sur place pour se décaler. C'est ce mail qui termine le travail le jour J, pas l'algorithme.

## 11. Sécurité et RGPD

- Magic tokens : hashés en sha256 au repos, à usage unique, avec expiration.
- Cookie de session HttpOnly, Secure, SameSite=Lax.
- Aucune route API publique exposant des emails ou la liste des participants.
- La catégorie est revérifiée côté serveur à la déclaration, dans le moteur, et à l'acceptation. Cette dernière est celle qu'on oublie, et celle où l'état a eu le temps de dériver.
- Purge complète de la base par cron le 24 août 2026.
- Mention RGPD courte : données collectées, durée de conservation, suppression sur demande.
- Bandeau « site non officiel » présent sur toutes les pages.

## 12. Stack

Next.js (App Router), TypeScript, Tailwind, Postgres, Drizzle. Resend pour les emails. Auth maison — token signé, pas de librairie. Un cron pour la purge du 24 août.

## 13. Plan de découpage

| # | Lot | Livrable vérifiable |
|---|---|---|
| 1 | Setup, config arène, schéma Drizzle, migration | La migration passe ; les contraintes sont testées, index partiel inclus |
| 2 | Déclaration → magic link → `/moi` | Parcours complet en local ; token hashé, à usage unique |
| 3 | Groupes : création, code, `/rejoindre`, tableau de bord, verrouillage | Un groupe se crée, se rejoint, se verrouille |
| 4a | **Fixtures de scénarios** (§7.1) | Les 13 cas sont écrits et échouent, faute de moteur |
| 4b | **Moteur de matching**, fonction pure | Les 13 fixtures passent. Aucune UI à ce stade |
| 5 | Propositions, accept/refus, exécution de cycle, page `/accord` | Un cycle s'exécute en base ; un refus l'annule entièrement |
| 6 | Emails : magic link, proposition, accord, récap J-1 | Les 4 templates partent en environnement de dev |
| 7 | Schéma SVG des portes, diagnostic honnête | Octogone approximatif, coloré par catégorie, jamais au siège près |
| 8 | Cron de purge, mentions RGPD, `/admin` | La purge s'exécute à blanc |

L'ordre 4a avant 4b est délibéré, et le lot 4 précède entièrement le lot 5.

## 14. Reporté, volontairement

**Validation des places par des administrateurs.** Prévue plus tard, hors de ce périmètre. Elle s'ajoutera par une colonne sur `participants` (par exemple `seat_verified_at`) et un écran d'administration, sans rien changer au modèle décrit ici.

**Portes du parterre.** X, Y et Z sont dans la configuration par défaut. Si la billetterie confirme que le parterre n'est pas vendu en places assises pour cet événement, les retirer est une ligne de `lib/arena.ts`, sans migration.
