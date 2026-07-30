# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Spectateurs francophones de la finale CS2 de l'Esports World Cup 2026 — dimanche 23 août 2026, Accor Arena, Paris. Ils ont acheté leurs billets chacun de leur côté, souvent à des moments différents, et se retrouvent éparpillés dans une salle de plus de 20 000 places. L'événement est complet : il n'existe plus aucun moyen d'acheter une place à côté d'un ami.

Public esport, organisé sur Discord — le formulaire de déclaration propose d'ailleurs un pseudo Discord et rien d'autre comme identité. Cible retenue : **100 à 500 personnes**, atteintes via un ou deux serveurs Discord et un subreddit francophone. L'audience est donc mixte : des gens envoyés par quelqu'un en qui ils ont confiance, et des inconnus complets qui découvrent le site froid.

Hypothèse de travail non confirmée : la consultation se fait majoritairement sur mobile (partage par lien Discord). À vérifier avant d'en faire une contrainte de conception forte.

## Product Purpose

Regrouper des spectateurs séparés **dans une même porte** de la salle, en coordonnant des échanges de sièges consentis.

Le site ne transfère aucun billet. Il produit un accord entre deux ou trois personnes qui acceptent de s'asseoir à la place de l'autre une fois à l'intérieur. Chacun garde son billet et le présente au contrôle comme d'habitude.

Le succès se mesure le jour J : des groupes qui étaient dispersés entrent par la même porte. Un regroupement partiel — trois personnes sur quatre — est un succès, annoncé comme tel sans arrondir.

## Positioning

Le mécanisme qu'un produit voisin ne pourrait pas copier honnêtement : **rien de valeur ne transite**. Pas de QR code, pas de numéro de billet, pas de PDF, pas d'argent. Le billet ne quitte jamais son propriétaire, et c'est lui qui compte au contrôle à l'entrée.

C'est ce qui rend le service sûr là où une revente ou un transfert ne le serait pas. C'est aussi, décision confirmée, **l'argument de confiance principal** auprès d'un public qui arrive sur un site s'annonçant lui-même comme non officiel : la sûreté se démontre par ce que le site ne demande pas, pas par une promesse de sécurité.

## Operating Context

- **Discord** — les codes de groupe (quatre lettres) circulent à la main entre potes. Le mauvais code finira par circuler aussi.
- **Email** — seul canal de notification. Lien magique pour se connecter (jamais de mot de passe), propositions d'échange, récapitulatif final. Acheminement via Brevo, domaine d'expédition authentifié SPF/DKIM/DMARC.
- **Calendrier fixe et non négociable** — trois tours de calcul les 9, 16 et 20 août 2026 (délais de réponse : 48 h, 48 h, puis 24 h). Récapitulatif le 22 août. Événement le 23 août. Purge complète de la base le 24 août.
- **Rythme d'usage** — entre deux tours, l'utilisateur n'a strictement rien à faire. Le site est consulté quelques fois sur trois semaines, jamais quotidiennement. Le silence entre deux tours est le comportement normal du produit.
- **Le jour J** — contrôle à l'entrée avec son propre billet, puis rejoindre la place convenue une fois à l'intérieur.

## Capabilities and Constraints

**Géographie de la salle**
- 23 portes : A à U sans Q (pourtour — gradins, balcons, corbeille), plus X, Y et Z (fosse et orchestre).
- 3 catégories : `GOLD`, `SILVER`, `BRONZE`, affichées Or, Argent, Bronze.

**Règles absolues, vérifiées côté serveur à chaque étape**
- Un échange ne franchit **jamais** une catégorie.
- Or / Argent / Bronze désigne un placement, **jamais un palier tarifaire**. Aucune notion d'argent nulle part : pas de prix, pas de paiement, pas de compensation, pas de mention de valeur.
- **Aucune promesse d'adjacence.** L'objectif est la porte, jamais le siège voisin. Rang et place sont collectés pour affichage uniquement et n'entrent jamais dans l'algorithme.
- Aucune donnée sensible de billet : jamais de QR code, code-barres, numéro de billet ni pièce jointe. Le QR *est* le billet.
- Collecte minimale : email, catégorie, porte, rang, place, pseudo optionnel. Pas de nom, pas de téléphone.
- Authentification par lien magique uniquement.
- Aucune route API publique ne renvoie d'email ni la liste des participants. Tout est rendu côté serveur.

**Mécanique**
- Matching **par tours**, jamais au fil de l'eau : un calcul global replace beaucoup plus de monde qu'un appariement à l'inscription, qui laisserait deux personnes se bloquer mutuellement très tôt.
- Cycles de 2 ou 3 personnes uniquement.
- Une proposition n'aboutit que si **toutes** les personnes concernées acceptent. Un seul refus l'annule entièrement, sans pénaliser ceux qui avaient accepté.
- « Solo flexible » : quelqu'un dont la place lui est égale et qui peut, à lui seul, débloquer le regroupement d'un groupe entier.
- Un groupe doit être verrouillé par son propriétaire pour entrer dans les calculs.
- Un accord verrouille définitivement ses participants : ils sortent du matching des tours suivants.

**Décisions explicitement non tranchées**
- Le responsable du traitement RGPD n'est pas renseigné dans `/mentions` — le placeholder y est encore visible en clair.
- Les canaux de diffusion exacts (quels serveurs Discord, quel subreddit) ne sont pas arrêtés.
- L'écart de voix entre tutoiement (interface produit) et vouvoiement (pages d'explication) n'a pas été tranché.

## Brand Commitments

- **Bandeau permanent, sur toutes les routes, sans condition** : « Site non officiel, sans lien avec l'EWC, l'ESL ou l'Accor Arena. » C'est une contrainte d'identité contraignante, pas une mention légale décorative — rien dans la conception ne doit laisser croire à une affiliation.
- **Aucun logo tiers**, aucune imagerie de l'événement, de la salle ou des équipes qui suggérerait une affiliation officielle.
- **Voix** : français soigné et direct, sans jargon. Le texte annonce ses limites plutôt que de les masquer — la section « Ce qu'on vise, et ce qu'on ne promet pas » est le modèle de ton du produit.
- Nom d'usage : « Se regrouper — finale CS2 ».

## Evidence on Hand

- **Deux compteurs en direct** sur l'accueil, rendus côté serveur : places déclarées (vérifiées par email) et personnes regroupées. Ce sont de vraies valeurs lues en base, jamais des chiffres d'illustration. Ils afficheront 0 et 0 au lancement.
- **`components/PlanPortes.tsx`** — schéma SVG des 23 portes, avec partition pourtour/centre fidèle au plan réel et libellés d'accessibilité par porte. Seul actif visuel propre au produit.
- **Aucun témoignage, aucune couverture presse, aucun utilisateur passé.** Le produit est pré-lancement, pour un événement unique. Ne jamais fabriquer de preuve sociale, de citation ni de chiffre d'adoption.
- Rapport de critique du 30 juillet 2026 : `.impeccable/critique/2026-07-30T15-54-52Z__app.md`.

## Product Principles

1. **Ne jamais promettre plus que la porte.** Un regroupement partiel est un résultat normal, annoncé tel quel. Se décaler d'un siège se règle sur place le jour J ; le site prépare ce moment, il ne le remplace pas.
2. **La sûreté vient de ce qui n'est pas demandé.** Le meilleur argument de confiance est l'absence de données sensibles, pas une promesse de sécurité. Il doit se voir tôt, pas être enterré dans une page annexe.
3. **La catégorie est une frontière, jamais une hiérarchie de valeur.** Or, Argent et Bronze ne doivent jamais se lire comme un classement ni comme un prix.
4. **Le calendrier fait partie du produit.** Un service qui ne calcule que trois fois doit dire en permanence où l'on en est : sans date affichée, le silence entre deux tours se lit comme une panne.
5. **Ne jamais laisser croire à une affiliation officielle** — ni par un logo, ni par une imagerie, ni par un ton institutionnel.

## Accessibility & Inclusion

Cible confirmée : **WCAG 2.1 niveau AA sur les parcours clés** — `/declarer`, `/moi`, `/proposition/[id]` et `/accord/[id]`, c'est-à-dire les écrans où une erreur coûte une place.

Concrètement :
- Contrastes ≥ 4.5:1 pour le texte normal, ≥ 3:1 pour le texte large.
- Indicateur de focus **défini par le site**, pas hérité du navigateur — aujourd'hui l'anneau visible vient du moteur de rendu et n'est garanti par aucune règle CSS du projet.
- Cibles tactiles ≥ 44 × 44 px.

Le reste du site suit la même règle sans en faire un critère bloquant.
