import type { Categorie, Porte } from '@/lib/arena'

export interface MatchParticipant {
  id: string
  categorie: Categorie
  /** Position EFFECTIVE : porte du dernier accord, sinon porte déclarée. */
  porte: Porte
  groupId: string | null
  isFlexible: boolean
}

export interface MatchGroup {
  id: string
  preferredPorte: Porte | null
}

export interface Move {
  participantId: string
  fromPorte: Porte
  toPorte: Porte
}

export interface ProposedCycle {
  length: 2 | 3
  categorie: Categorie
  moves: Move[]
}

export interface MatchInput {
  participants: MatchParticipant[]
  groups: MatchGroup[]
}
