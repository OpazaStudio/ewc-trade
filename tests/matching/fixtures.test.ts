import { describe, it, expect } from 'vitest'
import { computeMatching } from '@/lib/matching/engine'
import { FIXTURES } from '@/lib/matching/fixtures'
import type { ProposedCycle } from '@/lib/matching/types'

function tousLesMouvements(cycles: ProposedCycle[]) {
  return cycles.flatMap((c) => c.moves)
}

describe.each(FIXTURES)('$nom', (fixture) => {
  const cycles = computeMatching(fixture.entree)
  const moves = tousLesMouvements(cycles)
  const bouges = new Set(moves.map((m) => m.participantId))

  it('respecte l’invariant de partition', () => {
    const ids = moves.map((m) => m.participantId)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('ne mélange jamais deux catégories dans un cycle', () => {
    const parId = new Map(fixture.entree.participants.map((p) => [p.id, p.categorie]))
    for (const cycle of cycles) {
      const cats = new Set(cycle.moves.map((m) => parId.get(m.participantId)))
      expect(cats.size).toBe(1)
      expect([...cats][0]).toBe(cycle.categorie)
    }
  })

  it('produit des cycles fermés et cohérents', () => {
    for (const cycle of cycles) {
      expect(cycle.moves).toHaveLength(cycle.length)
      // Chaque destination est occupée par exactement une origine du cycle.
      const departs = cycle.moves.map((m) => m.fromPorte).sort()
      const arrivees = cycle.moves.map((m) => m.toPorte).sort()
      expect(arrivees).toEqual(departs)
      // Personne ne « bouge » vers sa propre porte.
      for (const m of cycle.moves) expect(m.fromPorte).not.toBe(m.toPorte)
    }
  })

  it('ne déplace un non-joker que vers la porte cible de son groupe', () => {
    const parId = new Map(fixture.entree.participants.map((p) => [p.id, p]))
    for (const m of moves) {
      const p = parId.get(m.participantId)!
      if (p.isFlexible && p.groupId === null) continue // joker : libre
      const coequipiers = fixture.entree.participants.filter(
        (q) => q.groupId === p.groupId && q.categorie === p.categorie,
      )
      // La cible doit être une porte où le groupe avait déjà quelqu'un.
      expect(coequipiers.map((q) => q.porte)).toContain(m.toPorte)
    }
  })

  it('est déterministe', () => {
    expect(computeMatching(fixture.entree)).toEqual(cycles)
  })

  if (fixture.attendu.nbCycles !== undefined) {
    it(`produit ${fixture.attendu.nbCycles} cycle(s)`, () => {
      expect(cycles).toHaveLength(fixture.attendu.nbCycles!)
    })
  }

  for (const id of fixture.attendu.deplaces ?? []) {
    it(`déplace ${id}`, () => expect(bouges.has(id)).toBe(true))
  }

  for (const id of fixture.attendu.immobiles ?? []) {
    it(`ne déplace pas ${id}`, () => expect(bouges.has(id)).toBe(false))
  }

  for (const [id, porte] of Object.entries(fixture.attendu.arrivees ?? {})) {
    it(`envoie ${id} en porte ${porte}`, () => {
      expect(moves.find((m) => m.participantId === id)?.toPorte).toBe(porte)
    })
  }
})
