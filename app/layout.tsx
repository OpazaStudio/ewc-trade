import type { Metadata } from 'next'
import { Azeret_Mono, Archivo } from 'next/font/google'
import { BandeauNonOfficiel } from '@/components/BandeauNonOfficiel'
import { Navigation } from '@/components/Navigation'
import { baseUrlOptionnel } from '@/lib/config/base-url'
import './globals.css'

/**
 * La voix de l'instrument. `display: 'swap'` pour que le texte reste lisible
 * pendant le chargement — sur une connexion Discord en mobilité, une page
 * muette le temps qu'une police arrive est pire qu'un rendu de repli.
 */
const mono = Azeret_Mono({
  subsets: ['latin'],
  variable: '--police-mono',
  display: 'swap',
})

/** Réservée aux paragraphes longs de `/comment-ca-marche` et `/mentions`. */
const sans = Archivo({
  subsets: ['latin'],
  variable: '--police-sans',
  display: 'swap',
})

const TITRE = 'Se regrouper — finale CS2, 23 août 2026'
const DESCRIPTION =
  'Coordination d’échanges de places entre spectateurs, pour finir dans la même porte. Aucun billet ne transite.'

/**
 * `metadataBase` est ce qui transforme l'URL relative de `opengraph-image`
 * en URL absolue. Sans elle, plusieurs robots d'aperçu ne résolvent pas
 * l'image : on livrerait la carte de partage et Discord afficherait quand
 * même un lien nu — l'exact problème qu'on cherche à corriger.
 *
 * Tirée de `BASE_URL`, comme tous les liens du produit, mais par la variante
 * qui ne lève pas : un aperçu dégradé n'empêche personne d'entrer, alors
 * qu'une exception ici ferait échouer le build — celui-là même où l'on
 * découvre qu'on a oublié la variable.
 *
 * `robots` : le site est explicitement non officiel et n'a aucune raison
 * d'apparaître dans un moteur de recherche sur le nom de l'événement, où il
 * ne pourrait qu'être pris pour ce qu'il n'est pas. Sa distribution est un
 * lien partagé, pas une requête.
 */
export const metadata: Metadata = {
  metadataBase: baseUrlOptionnel() ? new URL(baseUrlOptionnel()!) : undefined,
  title: TITRE,
  description: DESCRIPTION,
  robots: { index: false, follow: false },
  openGraph: {
    title: TITRE,
    description: DESCRIPTION,
    type: 'website',
    locale: 'fr_FR',
    siteName: 'Se regrouper',
  },
  twitter: { card: 'summary_large_image', title: TITRE, description: DESCRIPTION },
}

/**
 * Contrat de direction, émis comme vrai commentaire HTML.
 *
 * `dangerouslySetInnerHTML` est indispensable ici : un commentaire JSX
 * (`{/* … *\/}`) est un commentaire JavaScript, que React ne rend jamais dans
 * le markup. Écrit ainsi, le contrat disparaissait du build — vérifié, puis
 * corrigé. Un contrat que la construction efface n'est auditable par personne.
 */
const CONTRAT_DIRECTION = `
  THESIS: Un instrument posé sur un bureau, pas un tableau de bord. Une seule
  touche orange engage par écran ; refuse la grille de cartes de poids égal que
  la catégorie livre par défaut.
  OWN-WORLD: Châssis charbon grainé, panneaux gunmetal, touches PBT os et mastic
  à biseau court, légendes sérigraphiées en mono très espacé, afficheurs
  encastrés en ambre, orange sécurité rare.
  STORY: Le visiteur voit que le système tourne même quand il est silencieux,
  comprend qu'aucun billet ne transite, et déclare sa place.
  FIRST VIEWPORT: Sur /moi, l'afficheur ambre en tête, pleine largeur — une
  seule valeur : la prochaine échéance. Sous lui, les rangées de touches.
  L'action du moment est la seule chose orange de l'écran.
  FORM: Le Bench (design-canon-creator-hardware-bench), challenger retenu par
  l'utilisateur contre l'assignation 5/6 ; clé 692bdf00.
  FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, and DESIGN.md
`

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${mono.variable} ${sans.variable}`}>
      <body className="grain-chassis min-h-screen bg-charbon font-mono text-os antialiased">
        <div hidden aria-hidden="true" dangerouslySetInnerHTML={{ __html: `<!--${CONTRAT_DIRECTION}-->` }} />
        <BandeauNonOfficiel />
        <Navigation />
        <main className="mx-auto max-w-2xl px-4 py-10">{children}</main>
      </body>
    </html>
  )
}
