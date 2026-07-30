import { describe, it, expect, afterEach } from 'vitest'
import { baseUrl, baseUrlOptionnel } from '@/lib/config/base-url'

/**
 * Une garde dont tout l'intérêt est de lever : elle mérite un test qui la
 * voie lever, sans quoi on ne saurait jamais si elle protège quoi que ce
 * soit.
 */

const ORIGINAL = process.env.BASE_URL
afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.BASE_URL
  else process.env.BASE_URL = ORIGINAL
})

describe('BASE_URL', () => {
  it('refuse de fabriquer un lien quand la variable manque', () => {
    // Le cas qu'on veut voir échouer bruyamment : sans origine, tous les
    // liens envoyés par email sont morts, et le lien magique est le SEUL
    // moyen d'entrer sur le site — personne ne peut signaler la panne.
    delete process.env.BASE_URL
    expect(() => baseUrl()).toThrow(/BASE_URL/)
  })

  it('refuse aussi une chaîne vide, pas seulement une variable absente', () => {
    // C'est la forme qu'une variable « définie mais oubliée » prend sur un
    // tableau de bord d'hébergeur.
    process.env.BASE_URL = ''
    expect(() => baseUrl()).toThrow(/BASE_URL/)
  })

  it('retire la barre finale, quelle qu’en soit la quantité', () => {
    process.env.BASE_URL = 'https://exemple.fr///'
    expect(baseUrl()).toBe('https://exemple.fr')
    expect(`${baseUrl()}/auth/verifier`).toBe('https://exemple.fr/auth/verifier')
  })

  it('laisse intacte une URL déjà propre', () => {
    process.env.BASE_URL = 'https://exemple.fr'
    expect(baseUrl()).toBe('https://exemple.fr')
  })

  it('la variante optionnelle rend null au lieu de lever', () => {
    // Réservée aux métadonnées : un aperçu de partage dégradé n'empêche
    // personne d'entrer, et faire échouer le build pour ça bloquerait le
    // premier déploiement — celui-là même où l'on découvre la variable.
    delete process.env.BASE_URL
    expect(baseUrlOptionnel()).toBeNull()
    process.env.BASE_URL = 'https://exemple.fr/'
    expect(baseUrlOptionnel()).toBe('https://exemple.fr')
  })
})
