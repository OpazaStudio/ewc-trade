import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { PORTES } from '@/lib/arena'
import {
  PlanPortes,
  calculerPositions,
  calculerEtatPorte,
  libelleEtatPorte,
  compterMembresParPorte,
  choisirPorteCible,
  RAYON_HALO,
} from '@/components/PlanPortes'

// Pas de @testing-library/react installé dans ce projet : la plupart des cas portent sur les
// fonctions pures extraites du composant. `react-dom/server` (déjà une dépendance, aucun jsdom
// requis) sert uniquement à vérifier que le composant appelle bien ces fonctions pour produire
// son SVG — voir le dernier bloc `describe` ci-dessous.

describe('calculerPositions', () => {
  it('positionne les 23 portes', () => {
    expect(calculerPositions()).toHaveLength(23)
  })

  it('positionne exactement les portes de lib/arena, sans doublon ni porte inventée', () => {
    const lettres = calculerPositions().map((p) => p.porte)
    expect(new Set(lettres)).toEqual(new Set(PORTES))
    expect(lettres).toHaveLength(new Set(lettres).size)
  })

  it('place X, Y et Z au centre, les 20 autres sur le pourtour', () => {
    const positions = calculerPositions()
    const centre = positions.filter((p) => p.zone === 'centre').map((p) => p.porte)
    const pourtour = positions.filter((p) => p.zone === 'pourtour').map((p) => p.porte)

    expect(new Set(centre)).toEqual(new Set(['X', 'Y', 'Z']))
    expect(pourtour).toHaveLength(20)
    expect(pourtour).not.toContain('Q')
  })

  it('les portes du centre sont nettement plus proches du milieu de la figure que celles du pourtour', () => {
    const positions = calculerPositions()
    const xs = positions.map((p) => p.x)
    const ys = positions.map((p) => p.y)
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2
    const distance = (p: { x: number; y: number }) => Math.hypot(p.x - cx, p.y - cy)

    const distancesCentre = positions.filter((p) => p.zone === 'centre').map(distance)
    const distancesPourtour = positions.filter((p) => p.zone === 'pourtour').map(distance)

    expect(Math.max(...distancesCentre)).toBeLessThan(Math.min(...distancesPourtour))
  })

  it('répartit les portes du pourtour régulièrement (aucune position dupliquée)', () => {
    const pourtour = calculerPositions().filter((p) => p.zone === 'pourtour')
    const coordonnees = new Set(pourtour.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`))
    expect(coordonnees.size).toBe(pourtour.length)
  })
})

describe('calculerEtatPorte', () => {
  it('une porte absente de portesOccupees est dans l’état « personne »', () => {
    expect(calculerEtatPorte('A', {}, null)).toBe('vide')
  })

  it('une porte présente avec 0 membre explicite est aussi dans l’état « personne »', () => {
    expect(calculerEtatPorte('A', { A: 0 }, null)).toBe('vide')
  })

  it('une porte avec des membres, non ciblée, est « occupee »', () => {
    expect(calculerEtatPorte('O', { O: 3 }, null)).toBe('occupee')
  })

  it('la porte cible est distinguée même lorsqu’elle contient déjà des membres', () => {
    expect(calculerEtatPorte('O', { O: 3 }, 'O')).toBe('cible')
    expect(calculerEtatPorte('O', { O: 3 }, 'O')).not.toBe('occupee')
  })

  it('la porte cible reste distinguée quand elle est encore vide', () => {
    expect(calculerEtatPorte('B', {}, 'B')).toBe('cible')
  })

  it('porteCible: null ne met aucune porte en évidence', () => {
    const occupation = { A: 2, B: 5, O: 1 }
    for (const porte of PORTES) {
      expect(calculerEtatPorte(porte, occupation, null)).not.toBe('cible')
    }
  })

  it('seule la porte cible est mise en évidence, jamais les autres', () => {
    for (const porte of PORTES) {
      const etat = calculerEtatPorte(porte, {}, 'O')
      if (porte === 'O') {
        expect(etat).toBe('cible')
      } else {
        expect(etat).not.toBe('cible')
      }
    }
  })
})

describe('libelleEtatPorte', () => {
  it('décrit une porte vide', () => {
    expect(libelleEtatPorte('A', 'vide', 0)).toBe('Porte A : aucun membre du groupe.')
  })

  it('accorde au singulier pour un membre', () => {
    expect(libelleEtatPorte('A', 'occupee', 1)).toBe('Porte A : 1 membre du groupe.')
  })

  it('accorde au pluriel pour plusieurs membres', () => {
    expect(libelleEtatPorte('A', 'occupee', 3)).toBe('Porte A : 3 membres du groupe.')
  })

  it('mentionne la porte cible même sans membre', () => {
    expect(libelleEtatPorte('B', 'cible', 0)).toBe(
      'Porte B : porte visée pour regrouper le groupe.',
    )
  })

  it('mentionne la porte cible et accorde le nombre de membres déjà présents', () => {
    expect(libelleEtatPorte('B', 'cible', 1)).toContain('1 membre présent.')
    expect(libelleEtatPorte('B', 'cible', 2)).toContain('2 membres présents.')
  })

  it('ne suggère jamais des sièges côte à côte, quel que soit l’état', () => {
    const interdits = ['côte à côte', 'à côté', 'siège']
    const echantillons = [
      libelleEtatPorte('A', 'vide', 0),
      libelleEtatPorte('A', 'occupee', 4),
      libelleEtatPorte('A', 'cible', 0),
      libelleEtatPorte('A', 'cible', 4),
    ]
    for (const texte of echantillons) {
      for (const mot of interdits) {
        expect(texte.toLowerCase()).not.toContain(mot)
      }
    }
  })
})

describe('compterMembresParPorte', () => {
  it('renvoie un objet vide pour une liste vide', () => {
    expect(compterMembresParPorte([])).toEqual({})
  })

  it('compte les membres par porte', () => {
    const membres = [{ porte: 'A' }, { porte: 'A' }, { porte: 'B' }, { porte: 'A' }]
    expect(compterMembresParPorte(membres)).toEqual({ A: 3, B: 1 })
  })

  it('ne fait apparaître que les portes réellement occupées', () => {
    expect(compterMembresParPorte([{ porte: 'C' }])).toEqual({ C: 1 })
  })
})

describe('choisirPorteCible', () => {
  // Les trois cas explicitement distincts de la règle de dérivation.

  it('cas 1 — un groupe déjà réuni n’a pas de cible, même si la porte préférée correspond', () => {
    const ligne = { deja: true, portes: ['O'], porteMajoritaire: 'O' }
    expect(choisirPorteCible(ligne, 'O')).toBeNull()
    expect(choisirPorteCible(ligne, null)).toBeNull()
  })

  it('cas 2 — une porte préférée déjà occupée par le groupe prime sur la porte majoritaire', () => {
    const ligne = { deja: false, portes: ['A', 'B'], porteMajoritaire: 'A' }
    expect(choisirPorteCible(ligne, 'B')).toBe('B')
  })

  it('cas 3 — sans porte préférée exploitable, c’est la porte majoritaire', () => {
    const ligne = { deja: false, portes: ['A', 'B'], porteMajoritaire: 'A' }
    expect(choisirPorteCible(ligne, null)).toBe('A')
  })

  it('une porte préférée où le groupe n’a encore personne ne prime pas : repli sur la majoritaire', () => {
    const ligne = { deja: false, portes: ['A', 'B'], porteMajoritaire: 'A' }
    expect(choisirPorteCible(ligne, 'Z')).toBe('A')
  })
})

describe('PlanPortes (rendu réel, via renderToStaticMarkup)', () => {
  // Les blocs ci-dessus testent les fonctions pures isolément ; celui-ci vérifie que le composant
  // les appelle réellement pour produire son SVG (pas seulement au sens « les mêmes lignes
  // existent dans le fichier », mais au sens « le HTML produit en dépend »).

  it('rend les 23 portes, chacune avec un <title>', () => {
    const html = renderToStaticMarkup(<PlanPortes portesOccupees={{}} porteCible={null} />)
    const titres = html.match(/<title>/g) ?? []
    expect(titres).toHaveLength(23)
  })

  it('porteCible: null ne rend aucun halo de porte cible', () => {
    const html = renderToStaticMarkup(<PlanPortes portesOccupees={{ A: 2 }} porteCible={null} />)
    // On teste la géométrie de l'anneau, pas une couleur : la porte visée se
    // distingue par sa forme (un anneau extérieur que n'a aucun autre état) et
    // l'épaisseur de son trait, jamais par une teinte. Une assertion sur une
    // classe de couleur se serait cassée au moindre changement de palette tout
    // en ne prouvant rien sur ce qui distingue réellement l'état.
    expect(html).not.toContain(`r="${RAYON_HALO}"`)
  })

  it('une porte cible rend un halo, et le nombre de membres reste affiché malgré le halo', () => {
    const html = renderToStaticMarkup(<PlanPortes portesOccupees={{ O: 3 }} porteCible="O" />)
    expect(html).toContain(`r="${RAYON_HALO}"`)
    expect(html).toContain('>3</text>')
  })

  it('une porte vide (pointillé) et une porte occupée (pleine) rendent des styles différents', () => {
    const html = renderToStaticMarkup(<PlanPortes portesOccupees={{ A: 1 }} porteCible={null} />)
    expect(html).toContain('stroke-dasharray="3 3"') // la porte B (et 21 autres) sont vides
    expect(html).toContain('text-os') // la porte A est occupée : contour plein, teinte des touches
  })

  it('le SVG expose un role et un libellé accessibles', () => {
    const html = renderToStaticMarkup(<PlanPortes portesOccupees={{}} porteCible="B" />)
    expect(html).toContain('role="img"')
    expect(html).toContain(
      'aria-label="Schéma des 23 portes de la salle. Porte visée pour regrouper le groupe : porte B."',
    )
  })
})
