'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

/**
 * La rangée de touches de fonction du châssis.
 *
 * Composant client uniquement pour `usePathname` : lire le chemin ne force
 * aucune page en rendu dynamique, contrairement à la lecture du cookie de
 * session — c'est pourquoi la navigation continue de ne rien savoir de l'état
 * de connexion. `/moi` redirige de lui-même quand personne n'est connecté.
 *
 * L'audit avait relevé que « Se regrouper » était en permanence mis en avant
 * sur toutes les pages : ça ressemblait à un indicateur de page active sans en
 * être un. Ici la touche active s'allume vraiment, comme sur l'instrument.
 */

const LIENS = [
  { href: '/', libelle: 'Accueil' },
  { href: '/comment-ca-marche', libelle: 'Comment ça marche' },
  { href: '/moi', libelle: 'Mon espace' },
] as const

export function Navigation() {
  const chemin = usePathname()

  return (
    <nav aria-label="Navigation principale" className="border-b border-arete/50 bg-chassis">
      <div className="mx-auto flex max-w-2xl flex-wrap gap-2 px-4 py-3">
        {LIENS.map(({ href, libelle }) => {
          const actif = href === '/' ? chemin === '/' : chemin.startsWith(href)
          return (
            <Link
              key={href}
              href={href}
              aria-current={actif ? 'page' : undefined}
              className={[
                'touche legende flex min-h-11 items-center px-3 py-2 active:touche-enfoncee',
                actif
                  ? // Touche à verrouillage, enfoncée : c'est ainsi qu'un mode
                    // actif se lit sur un vrai panneau. Pas d'ambre ici —
                    // l'ambre n'appartient qu'aux afficheurs encastrés.
                    'translate-y-[2px] bg-mastic text-charbon shadow-[inset_0_1px_3px_rgba(0,0,0,0.45)]'
                  : 'bg-gunmetal/45 text-mastic hover:bg-gunmetal hover:text-os',
              ].join(' ')}
            >
              {libelle}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
