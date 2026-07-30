import { randomInt } from 'node:crypto'

/** Sans I ni O : illisibles à côté de 1 et 0 quand on dicte le code sur Discord. */
export const ALPHABET_CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ'

export const LONGUEUR_CODE = 4

export function genererCode(): string {
  let code = ''
  for (let i = 0; i < LONGUEUR_CODE; i++) {
    code += ALPHABET_CODE[randomInt(ALPHABET_CODE.length)]
  }
  return code
}

export function normaliserCode(brut: string): string | null {
  const code = brut.trim().toUpperCase()
  if (code.length !== LONGUEUR_CODE) return null
  for (const ch of code) if (!ALPHABET_CODE.includes(ch)) return null
  return code
}
