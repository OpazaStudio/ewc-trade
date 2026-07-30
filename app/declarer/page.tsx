import { Legende } from '@/components/bench'
import { FormulaireDeclaration } from './FormulaireDeclaration'
import { messageErreur } from './erreurs'

export default async function DeclarerPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams
  const flexibleParDefaut = params.flexible === '1'
  const codeErreur = typeof params.erreur === 'string' ? params.erreur : undefined
  const erreur = messageErreur(codeErreur)

  return (
    <div className="space-y-6">
      <h1 className="legende text-mastic">Déclarer ma place</h1>
      {erreur ? (
        <div role="alert" className="encastre bg-chassis px-4 py-3">
          <Legende>Erreur</Legende>
          <p className="mt-1.5 text-sm text-alerte">{erreur}</p>
        </div>
      ) : null}
      <FormulaireDeclaration flexibleParDefaut={flexibleParDefaut} />
      <p className="text-sm text-mastic">
        On cherche à te mettre dans la même porte que tes potes. Pas des sièges collés — ça, ça se
        règle sur place.
      </p>
    </div>
  )
}
