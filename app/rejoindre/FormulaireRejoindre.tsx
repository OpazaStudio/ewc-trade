'use client'

import { useActionState } from 'react'
import { touchePrimaire } from '@/components/bench'
import { rejoindreGroupe } from '@/app/groupe/actions'

type Etat = { erreur: string } | null

export function FormulaireRejoindre() {
  const [etat, action, enCours] = useActionState<Etat, FormData>(
    async (precedent, formData) => (await rejoindreGroupe(precedent, formData)) ?? null,
    null,
  )

  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <div>
        <label htmlFor="code" className="mb-1 block text-sm text-mastic">
          Code du groupe
        </label>
        <input
          id="code"
          name="code"
          type="text"
          required
          maxLength={8}
          autoComplete="off"
          placeholder="ABCD"
          className="encastre chiffres min-h-11 w-36 bg-chassis px-3 py-2.5 uppercase tracking-[0.3em] text-os placeholder:normal-case placeholder:tracking-normal placeholder:text-legende"
        />
      </div>
      <button
        type="submit"
        disabled={enCours}
        className={touchePrimaire}
      >
        Rejoindre
      </button>
      {etat?.erreur ? (
        <p role="alert" className="w-full text-sm text-alerte">
          {etat.erreur}
        </p>
      ) : null}
    </form>
  )
}
