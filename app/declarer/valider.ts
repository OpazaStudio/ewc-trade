import { isPorte, isCategorie, type Categorie } from '@/lib/arena'

export interface EntreeDeclaration {
  email?: string
  categorie?: string
  porte?: string
  rang?: string
  place?: string
  pseudo?: string
  flexible?: string
}

export interface ValeursDeclaration {
  email: string
  categorie: Categorie
  porte: string
  rang: number
  place: number
  pseudo: string | null
  isFlexible: boolean
}

export type ResultatValidation =
  | { ok: true; valeurs: ValeursDeclaration }
  | { ok: false; erreur: string }

const LONGUEUR_PSEUDO_MAX = 40

export function validerDeclaration(entree: EntreeDeclaration): ResultatValidation {
  const email = (entree.email ?? '').trim().toLowerCase()
  if (!email.includes('@') || email.length < 5 || email.length > 254) {
    return { ok: false, erreur: 'Adresse email invalide.' }
  }

  const categorie = (entree.categorie ?? '').trim()
  if (!isCategorie(categorie)) {
    return { ok: false, erreur: 'Catégorie inconnue.' }
  }

  const porte = (entree.porte ?? '').trim().toUpperCase()
  if (!isPorte(porte)) {
    return { ok: false, erreur: 'Porte inconnue.' }
  }

  const rang = entierPositif(entree.rang)
  if (rang === null) return { ok: false, erreur: 'Rang invalide.' }

  const place = entierPositif(entree.place)
  if (place === null) return { ok: false, erreur: 'Place invalide.' }

  const brut = (entree.pseudo ?? '').trim()
  const pseudo = brut.length === 0 ? null : brut.slice(0, LONGUEUR_PSEUDO_MAX)

  return {
    ok: true,
    valeurs: { email, categorie, porte, rang, place, pseudo, isFlexible: entree.flexible === 'on' },
  }
}

function entierPositif(brut: string | undefined): number | null {
  if (brut === undefined) return null
  const trimmed = brut.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const n = Number(trimmed)
  return n > 0 && n < 32768 ? n : null
}
