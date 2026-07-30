# DESIGN.md — Le Bench

Documentation du système visuel de « Se regrouper — finale CS2 », établie à partir du code tel qu'il existe, mesuré quand c'était possible. Ce document ne décrit pas le produit (voir `PRODUCT.md`) : il décrit la matière — tokens, composants, règles — et signale où le code s'écarte de ses propres règles.

Sources : `app/globals.css`, `components/bench.tsx`, `app/layout.tsx`, `components/PlanPortes.tsx`, `components/Navigation.tsx`, `components/BandeauNonOfficiel.tsx`, et tous les écrans sous `app/`. Le contrat de direction cité est la constante `CONTRAT_DIRECTION` de `app/layout.tsx:39-54`, rendue comme commentaire HTML réel dans le document. Les mesures de contraste et de taille citées comme « mesuré en direct » ont été prises sur un serveur de développement local (`http://localhost:3000`), navigateur réel, focus obtenu par une vraie touche Tab (pas `.focus()` JS), couleurs composées en tenant compte de la transparence réelle des calques (conversion OKLab → sRGB pour les fonds `bg-*/NN` de Tailwind v4, vérifiée par un cas témoin). Les écrans qui exigent une session (`/moi`, `/proposition/[id]`, `/accord/[id]`, `/groupe/[code]`) ont d'abord été jugés sur le code seul, faute de compte ; ils ont **depuis été mesurés en direct**, session ouverte et données réelles en base — voir §7 et §10.

---

## 1. Le monde, en trois phrases

Le Bench est un instrument matériel posé sur un bureau, pas un tableau de bord logiciel : châssis charbon grainé, touches PBT « os » et « mastic » à biseau court, légendes sérigraphiées en mono très espacé, afficheurs encastrés en ambre, et une seule touche orange sécurité qui engage par écran. Il refuse la grille de cartes bordurées de poids égal — le motif que la catégorie de produit livre par défaut — et toute profondeur ou couleur qui ne correspondrait à rien de réel : un biseau qui ne s'enfonce pas, un creux qui n'affiche rien, une ambre purement décorative. Rien n'y suggère une affiliation officielle, et Or, Argent et Bronze n'y reçoivent aucune couleur propre : ce sont des frontières de catégorie rendues dans le même gris que tout le reste, jamais un classement.

---

## 2. Les trois règles du système

Énoncées en tête de `app/globals.css:11-16` :

1. **L'ORANGE EST RARE.** Une seule action par écran l'obtient — celle qui engage.
2. **L'AMBRE EST VIVANT.** Réservé à l'écran d'état. Jamais décoratif.
3. **RIEN N'EST DÉCORATIF.** Un biseau signale qu'une touche s'enfonce ; un creux signale un afficheur.

`components/bench.tsx:10-16` les reformule à l'usage des composants, avec une nuance importante pour la règle 2 (voir plus bas).

### Règle 1 — l'orange est rare

**Application.** Le seul porteur littéral de la règle est `touchePrimaire` (`bench.tsx:118`, `bg-orange text-charbon hover:bg-orange/90 active:bg-orange-enfonce`). Vérifié écran par écran : `/` (Déclarer ma place), `/declarer` (Recevoir mon lien), `/comment-ca-marche` (Déclarer ma place), `/rejoindre` (Rejoindre — la création de groupe reste en `toucheSecondaire`), `/proposition/[id]` (Accepter — Refuser reste `toucheSecondaire`, `FormulaireReponse.tsx:50`), `/groupe/[code]` (Verrouiller le groupe, propriétaire seul). Chacun n'en compte qu'une.

**Un invariant, pas une garantie structurelle.** Sur `/moi`, `app/moi/page.tsx:85-102` fait un `.map()` sur `propositionsEnAttente` et rend un `touchePrimaire` « Répondre » par élément : rien dans ce code n'empêche mécaniquement plusieurs touches orange si la liste contenait plusieurs entrées. Ce qui la maintient à un seul élément dans les faits, c'est le calendrier (`ROUNDS`, trois tours aux fenêtres de réponse non chevauchantes — 9, 16, 20 août) combiné à l'ensemble `consommes` du moteur d'appariement (`lib/matching/engine.ts:37,51,54`), qui exclut un participant déjà placé dans un cycle du tour courant. La règle tient par construction des données, pas par une contrainte du composant.

**Trois registres de la même teinte, une seule action.** L'orange existe sous trois formes : le remplissage de `touchePrimaire`, l'anneau `ring-1 ring-orange/60` de `Panneau accent` (`bench.tsx:92`), et le texte du `Voyant etat="action"` (`bench.tsx:146`). Les trois ont coexisté un temps sur `/groupe/[code]` — bandeau accentué en haut, bouton orange plus bas — ce qui faisait **deux points focaux pour une seule action**. Corrigé après inspection rendue : le bandeau « Pas encore verrouillé » a perdu son accent et passe en `Voyant etat="attente"`, l'orange revenant à la touche qui verrouille. Vérifié au rendu : exactement une touche orange sur l'écran.

La règle utile n'est donc pas « un seul `TouchePrimaire` dans le fichier » mais **une seule action qui engage par écran**. La nuance a une conséquence dans les deux sens : sur `/moi` sans proposition en attente, la touche « Créer ou rejoindre un groupe » **devient** orange, faute de quoi l'écran n'a aucun point focal.

### Règle 2 — l'ambre est vivant

**Application directe.** `Afficheur` (`bench.tsx:64`) est l'unique composant dont la valeur est rendue en `text-ambre` : `chiffres ... text-ambre`. Toujours une seule valeur (l'échéance, le temps restant, un état), jamais un flux.

**Deux exceptions raisonnées, et un désaccord d'énoncé entre les deux fichiers de règles.** `globals.css:13-14` dit l'ambre « réservé à l'écran d'état » — une réservation totale, au composant. `bench.tsx:13` la reformule : « L'ambre n'appartient qu'à `Afficheur`. Jamais de **texte** ambre ailleurs » — une réservation restreinte au texte. Les deux exceptions du code exploitent précisément cet écart :

- **L'anneau `:focus-visible`** (`globals.css:70-74`, `outline: 2px solid var(--color-ambre)`) sort de `Afficheur` par nécessité : ce n'est pas un texte, et le commentaire adjacent (`globals.css:62-69`) donne une justification distincte de « vivant » — une justification de **lisibilité** (« l'ambre est la seule teinte qui reste lisible sur toutes les surfaces du système, touches claires comprises »). Mesuré en direct sur `/declarer` (vraie touche Tab, pas `.focus()` JS) : `outline: rgb(255, 176, 0) solid 2px`, `outline-offset: 2px`, `border-radius: 1px`, `:focus-visible` vérifié via `element.matches(':focus-visible') === true`. Conforme au CSS à la valeur près.
Il n'y a donc qu'**une seule** exception à la règle 2, et elle est de lisibilité, pas de sémantique.

> **Écart corrigé, à ne pas réintroduire.** Le halo de porte visée de `PlanPortes` a d'abord été rendu en ambre, au motif que le schéma « est un afficheur d'état ». Cette lecture vide la règle de son sens : un `Voyant`, une `Ligne`, un indicateur de navigation affichent tous un état. La règle lie l'ambre à une **forme reconnaissable** — le creux, le fond chassis, les chiffres tabulaires — pas à une fonction générale. Le composant savait d'ailleurs déjà distinguer ses deux autres états sans aucune couleur (trait pointillé contre trait plein épais, remplissage 0 contre 0.18) ; le troisième suit désormais le même principe : un **anneau extérieur** en `text-os`, épaisseur 3, que ne porte aucun autre état. `RAYON_HALO` est exporté du composant pour que les tests s'y réfèrent au lieu de recopier la valeur.

**Deux fuites corrigées dans `app/proposition/[id]/page.tsx`.** La porte proposée était rendue en `text-ambre` à l'intérieur d'un `Panneau`, et la note « échange à trois personnes » portait un filet `border-ambre` alors que son texte est fixe — la lecture la plus littérale d'une ambre décorative. La hiérarchie y passe désormais par le contraste `os` / `mastic`, qui suffit et ne vole aucune couleur sémantique.

**Inventaire complet des usages d'ambre**, à jour : la valeur d'`Afficheur` (`bench.tsx:64`), les deux compteurs de l'accueil (`app/page.tsx:119,123` — forme d'afficheur écrite à la main, voir §8), et l'anneau de focus. Rien d'autre.

### Règle 3 — rien n'est décoratif

**Application.** Deux utilitaires portent la règle : `touche` / `touche-enfoncee` (biseau, ça s'enfonce — `globals.css:93-120`) et `encastre` (creux, ça affiche — `globals.css:126-131`). Voir §4 pour les valeurs exactes.

**Aucune exception trouvée dans le périmètre relu.** Tout élément `touche`-classé observé est effectivement interactif (lien, bouton, `form action`, ou le `<label>` cliquable de la case « Ma place m'est égale », `FormulaireDeclaration.tsx:130-133`). `encastre` s'étend aux champs de saisie (`champ` dans `FormulaireDeclaration.tsx:21-22`) au-delà du seul affichage — extension cohérente avec la règle plutôt qu'une entorse : un champ recessé se regarde autant qu'il se remplit, et affiche la valeur qu'on y tape. Aucun bloc statique n'emprunte le biseau d'une touche ; aucune surface interactive n'emprunte le creux d'un afficheur.

---

## 3. Tokens

Toutes les valeurs viennent de `@theme` dans `app/globals.css:25-60`, vérifiées par lecture directe des propriétés calculées dans le navigateur (aucun écart trouvé entre déclaration et rendu).

### Couleurs

| Token | Hex | Rôle | Employer | Ne pas employer |
|---|---|---|---|---|
| `--color-chassis` `#16181a` | fond le plus profond | fond des surfaces encastrées : `Afficheur`, code de groupe affiché, boîte d'erreur `role="alert"`, fond de la nav et du bandeau | comme fond de page courant (trop sombre, c'est `charbon` qui tient ce rôle) |
| `--color-charbon` `#1b1d20` | fond de page | `<body>` (`layout.tsx:59`), fond par défaut de tout contenu courant | comme fond d'une surface censée paraître « creuse » |
| `--color-gunmetal` `#3e4146` | le métal des panneaux | toujours atténué par opacité : `/35` pour `Panneau`, `/45` pour la touche discrète et la case à cocher, `/60` pour `toucheDiscrete`, pastille `Voyant` « annulé » en plein | en aplat à 100 % sur une grande surface (jamais observé dans le code lu) |
| `--color-arete` `#4d5157` | l'arête, le filet | bordures seulement : séparateurs de `Ligne` (`border-t border-arete/40`), filets de nav et de bandeau, citations gravées | jamais comme fond |
| `--color-os` `#e6e2da` | texte principal, touche « os » | titres, valeurs importantes (`Coordonnee`), fond au survol de `toucheSecondaire`, pastille et texte `Voyant` « fait » | texte secondaire (c'est `mastic`) |
| `--color-mastic` `#b9b4a6` | texte secondaire, touche « mastic » | corps de texte dans les `Panneau`, fond de `toucheSecondaire`, texte `Voyant` « attente » | titres de premier niveau |
| `--color-legende` `#979284` | légendes, le ton le plus discret | composant `Legende`, aide de formulaire, pastille `Voyant` « attente », texte `Voyant` « annulé » | rien de spécifique : la valeur a été éclaircie de `#8b8779` à `#979284` précisément pour tenir le seuil AA sur le fond le plus clair du système, voir §7 |
| `--color-orange` `#ff6a1a` | l'unique couleur d'action | `touchePrimaire`, anneau `Panneau accent`, texte `Voyant` « action » — jamais en dehors de ces trois registres | tout ce qui n'engage pas une action |
| `--color-orange-enfonce` `#d8530c` | orange pressé | uniquement `active:bg-orange-enfonce` sur `touchePrimaire` | nulle part ailleurs (aucun autre usage trouvé) |
| `--color-ambre` `#ffb000` | l'état vivant | valeur de `Afficheur`, anneau `:focus-visible`, halo de porte visée (`PlanPortes`) — les deux derniers sont des exceptions raisonnées, §2 | texte hors `Afficheur` (2 occurrences non raisonnées relevées, §8) ; jamais en dehors d'un signal d'état qui varie ou disparaît |
| `--color-alerte` `#ff8a8a` | erreur, exclusivement | messages `role="alert"` (validation de formulaire, lien expiré) | les états « refusée » / « expirée » / « annulée » d'une proposition — ceux-ci restent en `Voyant etat="annule"` (gunmetal/legende), jamais en alerte : le produit traite un regroupement partiel comme un résultat normal, pas comme une erreur, et le code suit cette distinction plutôt que de peindre tout résultat négatif en rouge |

Or, Argent et Bronze (`libelleCategorie`, `lib/arena.ts`) ne reçoivent aucune couleur dédiée nulle part dans `app/` ou `components/` : ils se rendent en `Legende` (gris discret) comme n'importe quel autre libellé. Aucun token de couleur ne code une hiérarchie entre catégories.

### Polices

Chargées via `next/font/google` dans `app/layout.tsx:12-23`, exposées comme variables CSS consommées par `--font-mono` / `--font-sans` (`globals.css:52-53`).

- **`Azeret Mono`** (`--police-mono`, `layout.tsx:12-16`, `subsets: ['latin']`, `display: 'swap'`) — la voix de l'instrument. C'est la police par défaut : `<body>` porte `font-mono` (`layout.tsx:59`), donc tout ce qui ne déclare pas explicitement `font-sans` reste en mono — titres, légendes, corps de texte des écrans-outils, chiffres, boutons, **et les titres/`h2` des pages de prose elles-mêmes** (`comment-ca-marche/page.tsx:29,38` : `font-mono text-2xl` / `font-mono text-lg`, alors même que ces pages passent leur corps de texte en sans). Confirmé par lecture de police calculée en direct : `"Azeret Mono", "Azeret Mono Fallback", ui-monospace, "SF Mono", monospace` sur `<body>`, `<h1>`, `<p>` des écrans-outils.
- **`Archivo`** (`--police-sans`, `layout.tsx:19-23`) — réservée aux paragraphes longs de `/comment-ca-marche` et `/mentions`. Appliquée par un `font-sans` posé sur le conteneur racine de chacune de ces deux pages (`comment-ca-marche/page.tsx:27`, `mentions/page.tsx:26`), jamais par défaut. Confirmé en direct : les `<p>` de `/comment-ca-marche` calculent `Archivo, "Archivo Fallback", system-ui, sans-serif`, tandis que le `<h1>` de la même page reste en Azeret Mono. Raison donnée en commentaire (`comment-ca-marche/page.tsx:23-26`, écho dans `globals.css:48-51`) : du mono sur plusieurs écrans de prose fatigue la lecture, et la compréhension est justement ce que ces deux pages doivent améliorer — mais le titre et les intitulés de section n'en ont pas besoin, donc ils restent la voix de l'instrument.

### Rayons

- `--radius-touche: 5px` — touches (`toucheBase` via l'utilitaire `touche`, `globals.css:95`) et `Panneau` (`rounded-touche`, `bench.tsx:91`). Angle court et net : « un keycap PBT n'est pas arrondi comme une carte web » (`globals.css:56-57`).
- `--radius-ecran: 2px` — `encastre` (`globals.css:127`) : afficheurs, champs de saisie, boîte d'alerte.
- **Écart mesuré** : `app/comment-ca-marche/page.tsx:100` utilise la classe Tailwind par défaut `rounded` sur la liste des dates de tour (`rounded border border-arete/40 px-3 py-2`) — calculée en direct à `4px`, ni `--radius-touche` (5px) ni `--radius-ecran` (2px). Un troisième rayon, non déclaré, sur un seul élément du site.

---

## 4. Matière et profondeur

Deux utilitaires portent toute la métaphore physique, plus un troisième pour le grain du châssis. Valeurs exactes de `app/globals.css` :

**`touche`** (`globals.css:93-113`) — le relief d'une touche non pressée :
```css
box-shadow:
  inset 0 1px 0 rgba(255, 255, 255, 0.22),   /* arête claire en haut, attrape la lumière */
  inset 0 -1px 0 rgba(0, 0, 0, 0.28),        /* ombre basse interne */
  0 2px 0 rgba(0, 0, 0, 0.45),               /* décollement du châssis */
  0 3px 6px rgba(0, 0, 0, 0.4);              /* ombre portée diffuse */
transition: box-shadow 90ms ease-out, transform 90ms ease-out;
```
Plus un grain de surface (`repeating-conic-gradient`, alternance noir/blanc à 0.022 d'opacité, maille `3px 3px`) pour éviter l'aplat plastique.

**`touche-enfoncee`** (`globals.css:115-120`), appliquée via `active:touche-enfoncee` sur `toucheBase` :
```css
transform: translateY(2px);
box-shadow:
  inset 0 1px 2px rgba(0, 0, 0, 0.4),
  0 0 0 rgba(0, 0, 0, 0);
```
Décalage de 2px et ombres aplaties : c'est la course de la touche, « le seul mouvement du système » (`globals.css:151-155`) — sous les 100ms, et neutralisée sous `prefers-reduced-motion` (`globals.css:156-164`).

**`encastre`** (`globals.css:126-131`) — l'inverse exact, une ombre qui va du haut vers le bas puisque la surface est creusée dans le châssis plutôt que posée dessus :
```css
box-shadow:
  inset 0 2px 5px rgba(0, 0, 0, 0.65),
  inset 0 -1px 0 rgba(255, 255, 255, 0.06);
```

**`grain-chassis`** (`globals.css:81-85`), posée sur `<body>` (`layout.tsx:59`) — deux dégradés radiaux à 0.015–0.02 d'opacité, pour qu'une grande surface charbon se lise comme une matière poudrée plutôt que comme du vide.

**La règle sémantique** que ces valeurs servent : un biseau (`touche`) signale que l'élément s'enfonce sous l'action — c'est une commande. Un creux (`encastre`) signale que l'élément affiche ou reçoit une valeur — ce n'est pas cliquable en tant que tel (sauf les champs de saisie, qui affichent et reçoivent à la fois, §2). Aucun élément du code relu ne porte une profondeur qui contredirait cette lecture.

---

## 5. Composants

Tous définis dans `components/bench.tsx`, présentation pure (aucun accès base, aucun état, aucun import Next — utilisables depuis un Server Component comme un composant client, `bench.tsx:6-8`).

**`Legende({ children, id? })`** (`bench.tsx:28-34`) — `<span className="legende block text-legende">`. Remplace les anciens `<h2 className="text-sm uppercase tracking-wide">` qui donnaient le même poids visuel à toutes les sections d'un écran. Empêche : l'aplatissement hiérarchique — cinq sections d'importance différente rendues indiscernables.

**`Afficheur({ etiquette, valeur, detail?, id? })`** (`bench.tsx:49-68`) — `role="status"`, fond `encastre bg-chassis`, étiquette en `Legende`, valeur en `chiffres text-ambre` (text-xl/2xl selon le point de rupture), détail optionnel en `text-mastic`. Une seule valeur affichée à la fois. Empêche : un calendrier absent du tableau de bord (le moteur connaît `ROUNDS` et l'échéance de chacun ; avant `Afficheur`, rien ne le montrait) et un afficheur muet pour un lecteur d'écran (`role="status"` fait que la valeur est atteinte comme un état du système, pas comme un titre décoratif).

**`Panneau({ etiquette?, children, accent? })`** (`bench.tsx:79-99`) — `rounded-touche bg-gunmetal/35`, arête claire en haut seulement (`shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]`), jamais une bordure sur les quatre côtés : « sur un panneau réel, c'est la lumière d'en haut qui dessine le relief » (`bench.tsx:76-78`). `accent` ajoute `ring-1 ring-orange/60`. Empêche : le bloc générique `rounded border border-neutral-800 px-4 py-3` répété à l'identique, motif de composition unique relevé sur la quasi-totalité du site avant cette passe.

**Classes de touche** — `toucheBase` (`bench.tsx:114-115`) : `touche inline-flex min-h-11 items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium tracking-wide active:touche-enfoncee disabled:opacity-45 disabled:active:transform-none`. `min-h-11` = 44px, le plancher tactile que le projet s'impose (voir §7 sur son statut exact vis-à-vis de WCAG). Dérivées :
- `touchePrimaire` (`:118`) — `bg-orange text-charbon hover:bg-orange/90 active:bg-orange-enfonce`. L'unique action qui engage.
- `toucheSecondaire` (`:121`) — `bg-mastic text-charbon hover:bg-os`. Tout le reste.
- `toucheDiscrete` (`:124`) — `bg-gunmetal/60 text-os hover:bg-gunmetal`. Action mineure, « gravée dans le châssis plutôt que posée dessus ».
Empêchent : un bouton qui ne s'enfonce pas comme les autres selon qu'il est un `<Link>`, un `<button>` ou un `form action` — trois éléments HTML, un seul relief — et toute cible tactile sous 44px.

**`lienPanneau`** (`bench.tsx:135-136`) — `underline decoration-legende underline-offset-4 hover:decoration-os hover:text-os`. Aucune règle de taille ou de padding. Empêche : confondre un lien (« ça mène ailleurs ») avec une touche (« ça s'enfonce ») en leur donnant le même relief — mais voir §8, cette classe elle-même n'a pas de plancher de taille et trois de ses usages en sont sous 44px.

**`Voyant({ etat, libelle? })`** (`bench.tsx:159-167`) — pastille `aria-hidden` (`h-1.5 w-1.5 rounded-full`) suivie d'un mot, jamais l'un sans l'autre. Détail en §6. Empêche : la confusion daltonienne entre deux états proches, et le manquement à WCAG 1.4.1 (l'information ne doit jamais tenir à la seule couleur).

**`Ligne({ children })`** (`bench.tsx:178-180`) — `<li className="border-t border-arete/40 py-3 first:border-t-0 first:pt-0">`. Séparée par un filet, jamais encadrée. Empêche : « vingt cartes bordées côte à côte », le bruit visuel identifié sur les listes de membres, propositions et accords.

**`Coordonnee({ categorie, porte, rang, place, taille? })`** (`bench.tsx:195-216`) — rend `Porte {porte} · rang {rang} · place {place}` en `chiffres text-os`, catégorie en `Legende` devant. Toujours des chiffres tabulaires. Ne dessine ni siège ni voisinage. Empêche : suggérer une proximité de sièges que le produit ne garantit jamais — la contrainte « jamais d'adjacence » tenue par la forme du composant, pas par la vigilance de chaque écran qui l'utilise.

---

## 6. États

`EtatVoyant` (`bench.tsx:142`) : `'attente' | 'action' | 'fait' | 'annule'`. Table exacte (`bench.tsx:144-149`) :

| État | Pastille | Texte | Libellé par défaut |
|---|---|---|---|
| `attente` | `bg-legende` | `text-mastic` | « En attente » |
| `action` | `bg-orange` | `text-orange` | « À toi de jouer » |
| `fait` | `bg-os` | `text-os` | « Fait » |
| `annule` | `bg-gunmetal` | `text-legende` | « Annulé » |

Règle : l'état se lit par la pastille **et** le mot, jamais par la couleur seule — exigence WCAG 1.4.1 citée explicitement dans le commentaire du composant (`bench.tsx:154-157`), et exigence de fond sur cette interface précise : une proposition à traiter et une proposition expirée ne doivent pas se distinguer d'un seul coup d'œil daltonien.

Note de contraste : le texte de l'état `annule` réutilise `text-legende`. Ce token descendait sous le seuil AA sur fond de `Panneau` (4.02:1) ; il a été éclairci et mesure désormais **4.64:1** dans ce même contexte (§7). Un `Voyant etat="annule"` rendu dans un `Panneau` — cas réel sur `/proposition/[id]` pour une proposition refusée ou expirée — passe donc le seuil.

---

## 7. Accessibilité

**Cible du produit** (`PRODUCT.md`) : WCAG 2.1 niveau AA sur `/declarer`, `/moi`, `/proposition/[id]` et `/accord/[id]`. Sous WCAG 2.1, le niveau AA porte formellement sur le contraste (critère 1.4.3 : ≥ 4.5:1 texte normal, ≥ 3:1 texte large ou gras ≥ 14pt) et sur la visibilité du focus (2.4.7 : un indicateur doit exister, sans exiger de valeur précise). **La taille de cible de 44×44px n'est pas un critère du niveau AA de WCAG 2.1** — c'est un critère de niveau AAA (2.5.5) ; WCAG 2.2 en fait un critère AA à 24×24px seulement (2.5.8, plus permissif que 44px). Le plancher de 44px que ce projet applique (`min-h-11` dans `toucheBase`, `bench.tsx:111-113`) est donc une exigence que le projet **s'impose au-delà** de la cible AA qu'il vise formellement, pas une conséquence mécanique de cette cible. Je le documente ci-dessous comme tel.

**Les quatre écrans ciblés AA ont été mesurés en direct**, session ouverte et données réelles en base (groupe à quatre membres, proposition en attente sur un cycle à trois, accord conclu). Résultat sur chacun : **zéro échec de contraste**, **zéro cible interactive sous 44 px**, aucun débordement horizontal, exactement une touche orange là où une action engage — aucune sur `/accord`, où rien n'engage — et aucun ambre hors afficheur encastré. Les boutons Accepter / Refuser portent bien `aria-describedby="termes-proposition chrono-proposition"`.

Les quelques lignes encore marquées « calculé » ci-dessous datent de la première rédaction et n'ont pas été recalculées individuellement ; elles sont couvertes par le balayage complet ci-dessus, qui n'a rien trouvé.

### Contraste (mesures)

| Paire | Où | Ratio | Seuil (texte normal/large) | Verdict | Mode |
|---|---|---|---|---|---|
| `text-legende` `#8b8779` / `bg-chassis` | Bandeau non officiel, légendes de champ (`/`, `/declarer`) | 4.95:1 | 4.5:1 (11px) | Passe, de justesse | Mesuré |
| `text-legende` / `bg-charbon` (page) | Texte d'aide sous un champ (`/declarer`, « Sert uniquement à… ») | 4.70:1 | 4.5:1 (14px) | Passe, de justesse | Mesuré |
| `text-legende` / `bg-gunmetal/35` (`Panneau`) | Étiquette `Legende` dans un `Panneau` ; texte `Voyant etat="annule"` | **4.64:1** (était 4.02 avant éclaircissement du token) | 4.5:1 (11–16px) | Passe | Mesuré (`/declarer/envoye`, panneau « Ensuite »), fond semi-transparent composité — mêmes classes sur `/moi`, `/proposition/[id]`, `/accord/[id]` |
| `text-os` `#e6e2da` / `bg-charbon` | Titres (`<h1>` de `/`) | 13.08:1 | 4.5:1 | Passe | Mesuré |
| `text-mastic` `#b9b4a6` / `bg-charbon` | Paragraphe d'introduction (`/`) | 8.16:1 | 4.5:1 | Passe | Mesuré |
| `text-mastic` / `bg-gunmetal/35` (`Panneau`) | Corps de texte dans un `Panneau` (`/declarer/envoye`) | 6.99:1 | 4.5:1 | Passe | Mesuré |
| `text-ambre` `#ffb000` / `bg-chassis` | Valeur de `Afficheur` (`/`, `/declarer/envoye`) | 9.72:1 | 4.5:1 | Passe | Mesuré |
| `text-alerte` `#ff8a8a` / `bg-chassis` | Message d'erreur `role="alert"` (`/declarer?erreur=expire`) | 7.84:1 | 4.5:1 | Passe | Mesuré |
| `text-charbon` / `bg-orange` | `touchePrimaire` (bouton plein) | 5.89:1 | 4.5:1 | Passe | Mesuré |
| `text-charbon` / `bg-mastic` | `toucheSecondaire` | 8.16:1 | 4.5:1 | Passe | Mesuré |
| `text-os` / `bg-gunmetal/60` | `toucheDiscrete` (ex. « Quitter ce groupe ») | ≈ 9.83:1 | 4.5:1 | Passe | Calculé (page nécessite une session) |

La leçon à retenir, et la raison d'être du commentaire dans `globals.css:36-41` : **c'est le fond le plus CLAIR qui décide, pas le plus sombre.** `text-legende` échouait à 4.02:1 sur `bg-gunmetal/35` tout en passant sur chassis et sur charbon — un défaut qu'une mesure faite sur `/declarer`, où les légendes reposent sur le fond de page, ne pouvait pas voir. Le token a été éclairci de `#8b8779` à `#979284` : le contexte le plus exigeant passe désormais à 4.64:1, et les deux autres remontent d'autant. Toute future teinte de texte doit être calibrée sur `bg-gunmetal/35`, jamais sur le fond de page.

### Cibles tactiles (plancher projet de 44×44px)

| Élément | Taille mesurée | Mode |
|---|---|---|
| Champs de `/declarer` (email, catégorie, porte, rang, place, pseudo) | 44px de haut, les six | Mesuré |
| Case « Ma place m'est égale » — `<input>` brut | 20×20px | Mesuré |
| … son `<label>` cliquable englobant | 640×92px | Mesuré |
| Bouton d'envoi `/declarer` | 315×48px | Mesuré |
| Liens de navigation (3) | 44px de haut, les trois | Mesuré |
| `lienPanneau`, usages autonomes (`/moi` « Voir les membres… », « Voir l'accord » ; `/proposition/[id]` « Voir la page de l'accord ») | 44px de haut — `inline-flex min-h-11 items-center` ajouté à la classe (`bench.tsx:135-136`) | Calculé (pages sous session), motif vérifié à 44px sur les liens de même classe des pages ouvertes |

Le lien vers `/mentions` dans le corps de texte de `/comment-ca-marche` (`comment-ca-marche/page.tsx:172-174`) échappe par nature à cette exigence : lien en course de phrase, pas une cible isolée. Il n'utilise cependant pas `lienPanneau` — juste `underline` nu, sans le décalage ni la couleur de décoration du composant (voir §8).

### Focus

Mesuré en direct par une vraie séquence clavier (clic neutre puis quatre `Tab`, jusqu'au champ email de `/declarer`) — pas par `.focus()` JavaScript, qui ne déclenche pas toujours `:focus-visible` et aurait donné un faux négatif ici. Résultat : `outline: rgb(255, 176, 0) solid 2px`, `outline-offset: 2px`, `border-radius: 1px`, `element.matches(':focus-visible')` vrai. Conforme à `globals.css:70-74` à la valeur près. Visuellement net sur toutes les surfaces essayées (fond chassis, touche mastic).

### Ce qui n'a pas été mesuré

Zoom 200 % et navigation complète au lecteur d'écran (VoiceOver/NVDA) : toujours non testés.

---

## 8. Ce qui n'est pas encore aligné

**Console d'administration — moitié convertie, et la couture est visible.** L'ajout du tableau de bord (voir §11) a fait passer toute la partie statistiques au vocabulaire : `Afficheur`, `Panneau`, `Voyant`, plus deux tables qui composent avec les tokens (`border-arete/40`, `chiffres`, `legende`, `text-os/mastic/legende`). Les **trois sections d'action** — lancer un tour, expirer les propositions, déclencher les récaps — sont restées intactes dans les classes d'origine : `rounded border border-neutral-800`, `text-neutral-400/500/900`, `bg-neutral-100`, `text-amber-200` (le jaune par défaut de Tailwind, pas `--color-ambre`), et le `<h1 className="text-xl font-semibold">` de la page. Non par oubli : elles portent la seule opération irréversible du produit (les récaps partis ne se rappellent pas) derrière une confirmation en deux allers-retours serveur écrite à la main, et ajouter des statistiques n'est pas une raison de les rouvrir. Conséquence assumée : le bas de la page appartient encore à l'ancien monde, dont un `text-amber-200` qui côtoie de vrais afficheurs ambre. À convertir dans un passage qui ne concerne qu'elles. Contraste mesuré malgré tout sur la page entière, sections d'action comprises — 108 éléments textuels, **zéro échec AA**. En revanche les **trois seules cibles tactiles sous 44 px** du site restent là : les deux liens « Continuer » et le bouton « Expirer les propositions dépassées », à 38 px. Elles disparaîtront avec la conversion, `toucheBase` portant `min-h-11`.

**`/mentions` et `/rejoindre` — en dehors du vocabulaire de composants.** Ni l'un ni l'autre n'importe `Legende` ou `Panneau`. Leurs `<h1>` utilisent `text-xl font-semibold` (`mentions/page.tsx:27` ; `rejoindre/page.tsx:32` et `:42`, dupliqué sur deux chemins de rendu) — un troisième style de titre, distinct à la fois du `legende text-mastic` des écrans-outils (`/moi`, `/declarer`, `/proposition/[id]`, `/accord/[id]`, `/groupe/[code]`) et du `font-mono text-2xl/3xl` des pages éditoriales (`/`, `/comment-ca-marche`). Les `<h2>` de `/rejoindre` utilisent `text-sm uppercase tracking-wide text-mastic` (`rejoindre/page.tsx:51,66`) : capitales et espacement à l'œil, mais ni la taille (14px contre `0.6875rem`), ni le tracé de lettres (`tracking-wide` = 0.025em contre `0.16em`), ni la couleur (`mastic`, plus clair, contre `legende`) de l'utilitaire `legende` réel — ces intitulés sont visiblement plus lumineux que les mêmes rôles ailleurs sur le site. `/mentions` fait mieux sur ce point précis : ses `<h2>` utilisent la vraie classe utilitaire `legende font-mono text-legende` (`mentions/page.tsx:30` etc.), pixel-identique au composant — mais toujours sans passer par `<Legende>`.

**Compteurs de l'accueil — duplication de `Afficheur`, pas une entorse à l'ambre.** `app/page.tsx:116-125` reconstruit à la main exactement le motif d'`Afficheur` — `encastre bg-chassis`, étiquette `legende text-legende`, valeur `chiffres … text-ambre` — via un `<dl><dt><dd>` plutôt que d'instancier le composant. Visuellement indiscernable d'un `Afficheur`, mais perd au passage `role="status"` (`bench.tsx:62`), et deux blocs de classes à maintenir en double si le style de l'un dérive de l'autre.

**Les gabarits d'email restent hors du système.** `lib/email/templates/{magic-link,proposition,accord,recap}.ts` — seul canal de notification du produit — sont du HTML à styles en ligne : `font-family: sans-serif` générique (ni Azeret Mono ni Archivo), couleurs `#1a1a1a`, `#666`, `#111`, `#eee`, `#f5f5f5`, `#eef7ee`, sans rapport avec les tokens `@theme`. Attendu pour du HTML email — les clients de messagerie n'exécutent pas Tailwind — mais notable : l'instrument s'arrête à la frontière du navigateur, sur le seul canal que le produit utilise pour joindre quelqu'un entre deux visites.

---

## 9. Corrigé depuis la première rédaction de ce document

Consigné pour que ces défauts ne soient pas réintroduits, et parce que chacun
enseigne quelque chose de réutilisable.

| Défaut | Correction | Leçon |
|---|---|---|
| `text-legende` à 4.02:1 sur `Panneau` — sous AA, sur trois des quatre écrans ciblés | Token éclairci de `#8b8779` à `#979284` → **4.64:1** mesuré | Calibrer une teinte de texte sur le fond le plus **clair** où elle apparaît, jamais sur le fond de page |
| Halo de porte visée en ambre dans `PlanPortes` | Anneau extérieur `text-os`, épaisseur 3 ; `RAYON_HALO` exporté pour les tests | « C'est un afficheur d'état » est une rationalisation : la règle lie l'ambre à une **forme**, pas à une fonction |
| Texte et filet ambre dans `/proposition/[id]` | Contraste `os` / `mastic` | Une couleur sémantique employée pour de la simple emphase vide la sémantique |
| `lienPanneau` à ~20px de haut | `inline-flex min-h-11 items-center` | Un lien qui est la seule route vers un panneau entier est une cible, pas un lien de phrase |
| Rayon `rounded` (4px) orphelin | `rounded-touche` | Deux rayons déclarés, deux rayons employés |
| Commentaire des rayons annonçant 4px pour une valeur de 5px | Commentaire corrigé | — |

---

## 10. Corrections issues de l'inspection sous session

Les quatre écrans ciblés AA n'avaient jamais été vus rendus. Les ouvrir a produit cinq
défauts qu'aucune lecture de code n'avait relevés — c'est la meilleure justification de
cette section.

| Défaut | Correction | Leçon |
|---|---|---|
| `/moi` sans proposition n'avait **aucun orange** : la seule action possible (« Créer ou rejoindre un groupe ») était rendue en touche mastic, donc l'écran n'avait pas de point focal | La touche bascule en `touchePrimaire` quand l'orange n'est pas déjà pris par une proposition à traiter | La règle est « une action qui engage par écran », pas « une touche orange dans le fichier » |
| L'afficheur de `/proposition` contenait une **phrase** (« Il te reste 1 jour et 6 heures pour répondre. ») débordant sur deux lignes | `valeurTempsRestant()` ajouté dans `app/proposition/temps.ts` : `1 j 06 h`, deux chiffres partout pour une largeur constante. La phrase descend dans la ligne de détail | Un afficheur montre « combien » ; la phrase répond à « qu'est-ce que ça veut dire ». Deux fonctions, deux emplacements |
| `/groupe/[code]` n'avait **qu'un seul panneau** sur cinq sections : membres, diagnostic et plan des portes flottaient sur le châssis | Les cinq sections passent en `Panneau`, `ControlesProprietaire` et `QuitterGroupe` compris | Une page convertie section par section dérive sans qu'on le voie dans le diff |
| `/accord` mettait la **date de conclusion** dans l'afficheur | L'afficheur porte la place où l'on s'assoit ; la date rejoint le titre | Au moment de la résolution, personne ne se demande « quand » — on se demande « où » |
| Bandeau « pas encore verrouillé » en `Panneau accent` **plus** touche orange en dessous : deux points focaux pour une seule action | Le bandeau perd son accent et passe en `Voyant etat="attente"` | L'orange appartient à l'acte, jamais au panneau qui le désigne |

---

## 11. Tableau de bord d'administration

Ajouté pour répondre à une question d'opérateur — « est-ce que ça marche ? » — sur une
console qui ne montrait jusque-là que sept compteurs sans rapport entre eux.

### Ce que la forme a dû trancher

| Décision | Pourquoi |
|---|---|
| **Trois afficheurs en tête, tout le reste en dessous** | Une console de six panneaux frères reproduirait exactement le défaut d'origine du site : sept pages où tout pesait le même poids. La colonne vertébrale est le regroupement ; le reste l'explique |
| **Étiquettes d'afficheur tenues sur une ligne** (« Dont par échange », « Éligibles au tour ») | Trois afficheurs côte à côte posent leurs valeurs sur la même ligne de base ; une étiquette qui passe à la ligne décale la sienne. Une étiquette trop longue pour son instrument est trop longue, pas l'instrument trop étroit |
| **De vraies tables HTML** (`<caption>` en `sr-only`, `<th scope>`) | Ces données sont tabulaires. Sans en-têtes, un lecteur d'écran annonce trois nombres orphelins au lieu de « porte K, Argent, 4 » |
| **`whitespace-nowrap` plutôt qu'une largeur minimale** | Une coordonnée (« K · M · O ») cassée en deux lignes fait mentir l'alignement des colonnes. Les cellules restent entières, l'enveloppe défile si besoin — jamais le corps du document |
| **Colonne « État » avant « Tour »** | Sur une table qui peut défiler, la colonne qui répond à la question ne se met pas derrière celle qui donne le contexte |
| **« Dispersé », pas « Dispersé sur 3 »** | La colonne précédente montre déjà les trois portes. Le compte répété volait la largeur qui manquait à la colonne de réponse |
| **Un seul orange, et seulement certains jours** | Les statistiques ne s'engagent en rien et les trois actions gardent leurs touches d'origine : la page est orange-libre la plupart du temps. Le panneau « Calendrier » fait exception — un tour dont la date est arrivée porte `Voyant etat="action"`, le registre documenté du « à toi de jouer ». Ces trois lancements sont manuels, aucune tâche planifiée ne les déclenche, et ce voyant est le seul rappel qui existe : les jours où la console a une action qui engage, elle le dit |

### Ce que le contenu a dû trancher

Ces choix-là ne sont pas visuels, mais ils décident de ce que la page a le droit de montrer.

- **Jamais le code d'un groupe.** Ces quatre lettres ne sont pas une étiquette, c'est un
  droit d'entrée : `rejoindreGroupePour` n'exige rien d'autre. Une page faite pour être
  regardée finit en capture d'écran sur Discord. Chaque groupe porte donc une référence de
  six hexadécimaux dérivée de son **UUID** — jamais du code, dont quelques centaines de
  milliers de candidats se retrouveraient par force brute en quelques secondes.
- **Jamais sous la granularité de la porte.** Ni rang, ni place. C'est d'abord une règle
  produit avant d'être une règle de confidentialité : le rang et la place n'entrent jamais
  dans l'algorithme, et une vue admin au siège près inviterait à juger le produit sur une
  promesse qu'il refuse de faire.
- **La place occupée, jamais celle du billet.** Un accord exécuté n'écrit pas sur
  `participants.porte`. Compter la porte déclarée aurait affiché « rien n'a bougé » sur la
  seule page censée montrer que quelque chose bouge.
- **Six situations qui se partagent tout le monde.** Leur somme fait le total des
  déclarations : chaque personne hors du matching l'est pour une raison nommée et
  corrigeable, au lieu d'un compteur d'« éligibles » qu'on ne saurait pas expliquer.

### Le piège de vérification

Vérifier à l'écran sur la base de développement **ne discriminait pas** : les deux seuls
accords y formaient un échange (K→O et O→K), et un échange est une permutation — les
portes K et O gardent exactement les mêmes totaux. La page aurait affiché la même chose
en lisant la porte du billet. `tests/admin/tableau-base.test.ts` construit donc un accord
volontairement déséquilibré, le seul jeu de données où la différence devient visible ;
sabotage de contrôle passé : **3 échecs sur 3** en remplaçant la position effective par la
porte déclarée, vert sans.

### Trois défauts que seule la projection sur les données réelles a révélés

Aucun n'était un bug de rendu : la page était juste, jolie, et fausse sur ce qu'elle
affirmait. Ils ne se voient qu'en jouant le calendrier réel plutôt que l'état du moment.

| Défaut | Ce qu'il aurait affiché | Correction |
|---|---|---|
| Un lot d'**un seul membre** est toujours derrière une seule porte, donc compté comme réuni | Quelqu'un crée un groupe, poste le code sur Discord, personne n'a rejoint : **« Réunis 1 / 1 »**, 100 %, pendant la semaine même où l'opérateur regarde si les gens se regroupent. Vérifié par sonde : un créateur seul plus un groupe de 3 éparpillé donnaient « 1 / 2 » | Troisième état `seul`, exclu du dénominateur et signalé dans le détail. `diagnostiquer()` traçait déjà la même frontière côté participant (« Rien à échanger ») |
| La flèche `déclarées → effectives` n'apparaissait qu'à la **réunion complète** | Un lot passant de quatre portes à deux — le résultat normal d'un tour intermédiaire — s'affichait comme un statu quo. Le site montré inerte au milieu de la campagne, sur son travail le plus visible | Flèche dès que les ensembles diffèrent ; compteur `enProgres` sur la réduction stricte du nombre de portes |
| La flèche apparaissait aussi quand les membres avaient **simplement permuté entre eux** | « K · M · O → K · M · O » sur les données réelles : une flèche qui ne dit rien et qui vole de la largeur à la seule colonne qui manque de place | Comparaison sur les **ensembles** de portes, pas membre à membre. Une permutation interne laisse le groupe exactement où il était |

### La largeur de la colonne des portes : deux quirks CSS enchaînés

Un lot éparpillé sur six portes portait la table à **872 px pour 608 px d'enveloppe**, sortant
la colonne « État » de l'écran — sur les groupes les plus dispersés, c'est-à-dire exactement
ceux qu'on vient regarder. Deux fausses pistes mesurées avant la bonne :

1. **`whitespace-normal` sur le `<td>` ne se déclenche pas.** Dans une enveloppe
   `overflow-x-auto`, une table n'est jamais contrainte : elle grandit au lieu de faire
   passer son contenu à la ligne.
2. **`max-width` sur un `<td>` est ignoré** par l'algorithme de table (mesuré : 679 px avec
   la règle posée). Il faut un bloc ordinaire à l'intérieur de la cellule.
3. **`whitespace-normal` écrit après `whitespace-nowrap` dans la même chaîne de classes ne
   gagne pas** : à spécificité égale, c'est l'ordre dans la feuille Tailwind qui tranche,
   pas celui de l'attribut `class`. Sur le bloc interne, la règle n'a plus de concurrente —
   elle ne fait qu'écraser une valeur héritée.

Résultat mesuré : `608 px = 608 px`, aucun défilement, ligne à 97 px de haut au lieu de 36,
colonne « Tour » entièrement visible, corps du document jamais en défilement horizontal.
