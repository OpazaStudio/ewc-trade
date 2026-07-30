/**
 * Le vocabulaire du Bench. Chaque écran compose avec ces pièces plutôt que de
 * réempiler des utilitaires Tailwind au cas par cas — c'est précisément ce
 * réempilement qui avait produit sept pages où tout pesait le même poids.
 *
 * Composants de présentation purs : aucun accès base, aucun état, aucun import
 * Next. Utilisables depuis un Server Component comme depuis un composant
 * client.
 *
 * Les trois règles du système, rappelées ici parce que c'est ici qu'on les
 * enfreint :
 *   1. Un seul `TouchePrimaire` par écran. C'est l'action qui engage.
 *   2. L'ambre n'appartient qu'à `Afficheur`. Jamais de texte ambre ailleurs.
 *   3. Une profondeur qui ne signifie rien ment : biseau = ça s'enfonce,
 *      creux = ça affiche.
 */
import type { ReactNode } from 'react'

/* ------------------------------------------------------------------ */
/* Légende sérigraphiée                                                */
/* ------------------------------------------------------------------ */

/**
 * L'étiquette d'un panneau, telle qu'elle serait sérigraphiée sur le châssis.
 * Remplace les anciens `<h2 className="text-sm uppercase tracking-wide">`, qui
 * donnaient exactement le même poids aux cinq sections de `/moi`.
 */
export function Legende({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <span id={id} className="legende block text-legende">
      {children}
    </span>
  )
}

/* ------------------------------------------------------------------ */
/* Afficheur encastré                                                  */
/* ------------------------------------------------------------------ */

/**
 * L'écran de l'instrument : creusé dans le châssis, ambre, et il n'affiche
 * qu'une valeur à la fois. C'est la règle du monde retenu, et c'est aussi ce
 * qui règle le premier défaut de compréhension du produit — le calendrier
 * n'était nulle part sur le tableau de bord.
 *
 * `role="status"` : un lecteur d'écran doit pouvoir atteindre cette valeur
 * comme un état du système, pas comme un titre décoratif.
 */
export function Afficheur({
  etiquette,
  valeur,
  detail,
  id,
}: {
  etiquette: string
  valeur: string
  detail?: string
  /** Permet de rattacher l'afficheur à une commande via `aria-describedby`. */
  id?: string
}) {
  return (
    <div id={id} role="status" className="encastre bg-chassis px-4 py-3 sm:px-5 sm:py-4">
      <Legende>{etiquette}</Legende>
      <p className="chiffres mt-1.5 text-xl leading-tight text-ambre sm:text-2xl">{valeur}</p>
      {detail ? <p className="mt-2 text-sm leading-relaxed text-mastic">{detail}</p> : null}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Panneau                                                             */
/* ------------------------------------------------------------------ */

/**
 * Une zone du châssis. Légèrement surélevée par une arête claire en haut,
 * jamais par une bordure sur les quatre côtés : sur un panneau réel, c'est la
 * lumière qui vient d'en haut qui dessine le relief.
 */
export function Panneau({
  etiquette,
  children,
  accent = false,
}: {
  etiquette?: string
  children: ReactNode
  accent?: boolean
}) {
  return (
    <section
      className={[
        'rounded-touche bg-gunmetal/35 px-4 py-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] sm:px-5',
        accent ? 'ring-1 ring-orange/60' : '',
      ].join(' ')}
    >
      {etiquette ? <Legende>{etiquette}</Legende> : null}
      <div className={etiquette ? 'mt-3' : ''}>{children}</div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Touches                                                             */
/* ------------------------------------------------------------------ */

/**
 * Les classes de touche, exposées séparément des composants : `Link`, `button`
 * et `form action` ont chacun leur élément propre, mais tous doivent porter
 * exactement le même relief. Un bouton qui ne s'enfonce pas comme les autres
 * casse la seule métaphore du système.
 *
 * `min-h-11` = 44 px : la cible tactile minimale que PRODUCT.md fixe pour les
 * parcours clés. L'audit avait mesuré 11 éléments sur 11 en dessous.
 */
export const toucheBase =
  'touche inline-flex min-h-11 items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium tracking-wide active:touche-enfoncee disabled:opacity-45 disabled:active:transform-none'

/** L'unique action qui engage, sur un écran donné. Orange sécurité. */
export const touchePrimaire = `${toucheBase} bg-orange text-charbon hover:bg-orange/90 active:bg-orange-enfonce`

/** Tout le reste : touche PBT mastic, la même que sur un clavier. */
export const toucheSecondaire = `${toucheBase} bg-mastic text-charbon hover:bg-os`

/** Action discrète : gravée dans le châssis plutôt que posée dessus. */
export const toucheDiscrete = `${toucheBase} bg-gunmetal/60 text-os hover:bg-gunmetal`

/* ------------------------------------------------------------------ */
/* Lien de panneau                                                     */
/* ------------------------------------------------------------------ */

/**
 * Un lien à l'intérieur d'un panneau : souligné avec un décalage, jamais une
 * fausse touche. Une touche s'enfonce et déclenche ; un lien emmène ailleurs.
 * Les confondre rendrait le relief mensonger.
 */
export const lienPanneau =
  'inline-flex min-h-11 items-center underline decoration-legende underline-offset-4 hover:decoration-os hover:text-os'

/* ------------------------------------------------------------------ */
/* Voyant d'état                                                       */
/* ------------------------------------------------------------------ */

export type EtatVoyant = 'attente' | 'action' | 'fait' | 'annule'

const VOYANTS: Record<EtatVoyant, { pastille: string; texte: string; libelle: string }> = {
  attente: { pastille: 'bg-legende', texte: 'text-mastic', libelle: 'En attente' },
  action: { pastille: 'bg-orange', texte: 'text-orange', libelle: 'À toi de jouer' },
  fait: { pastille: 'bg-os', texte: 'text-os', libelle: 'Fait' },
  annule: { pastille: 'bg-gunmetal', texte: 'text-legende', libelle: 'Annulé' },
}

/**
 * L'état d'une ligne, dit par une pastille ET par un mot.
 *
 * Jamais par la couleur seule : c'est une exigence d'accessibilité (WCAG
 * 1.4.1), et sur cette interface c'est aussi une exigence de fond — une
 * proposition à traiter et une proposition expirée ne doivent pas se
 * distinguer d'un seul coup d'œil daltonien.
 */
export function Voyant({ etat, libelle }: { etat: EtatVoyant; libelle?: string }) {
  const v = VOYANTS[etat]
  return (
    <span className={`legende inline-flex items-center gap-2 ${v.texte}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${v.pastille}`} />
      {libelle ?? v.libelle}
    </span>
  )
}

/* ------------------------------------------------------------------ */
/* Ligne de registre                                                   */
/* ------------------------------------------------------------------ */

/**
 * Une entrée listée sur le panneau : membre, proposition, accord. Séparée par
 * un filet plutôt qu'encadrée — vingt cartes bordées côte à côte étaient
 * précisément le « bruit visuel » relevé à l'audit.
 */
export function Ligne({ children }: { children: ReactNode }) {
  return <li className="border-t border-arete/40 py-3 first:border-t-0 first:pt-0">{children}</li>
}

/* ------------------------------------------------------------------ */
/* Coordonnée de place                                                 */
/* ------------------------------------------------------------------ */

/**
 * Une place, telle qu'elle est écrite sur le billet. Toujours en chiffres
 * tabulaires : porte, rang et place forment une coordonnée, et deux
 * coordonnées superposées doivent s'aligner à la colonne près.
 *
 * Ne dessine jamais de siège, ni de voisinage : ce produit ne descend pas
 * sous la granularité de la porte, et la forme le tient plutôt que la
 * vigilance.
 */
export function Coordonnee({
  categorie,
  porte,
  rang,
  place,
  taille = 'normale',
}: {
  categorie: string
  porte: string
  rang: number
  place: number
  taille?: 'normale' | 'grande'
}) {
  return (
    <p className={taille === 'grande' ? 'text-lg' : 'text-base'}>
      <span className="legende mr-2 text-legende">{categorie}</span>
      <span className="chiffres text-os">
        Porte {porte} · rang {rang} · place {place}
      </span>
    </p>
  )
}
