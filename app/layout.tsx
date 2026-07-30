import type { Metadata } from 'next'
import { Azeret_Mono, Archivo } from 'next/font/google'
import { BandeauNonOfficiel } from '@/components/BandeauNonOfficiel'
import { Navigation } from '@/components/Navigation'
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

export const metadata: Metadata = {
  title: 'Se regrouper — finale CS2, 23 août 2026',
  description:
    'Coordination d’échanges de places entre spectateurs, pour finir dans la même porte. Aucun billet ne transite.',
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
