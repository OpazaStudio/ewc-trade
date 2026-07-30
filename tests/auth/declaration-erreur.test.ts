import { describe, it, expect } from 'vitest'
import { messageErreur } from '@/app/declarer/erreurs'

describe('message d\'erreur du lien magique', () => {
  it('traduit les trois codes connus', () => {
    expect(messageErreur('lien')).toBe(
      "Ce lien est incomplet. Redemande un lien de connexion en déclarant ta place ci-dessous.",
    )
    expect(messageErreur('expire')).toBe(
      "Ce lien n'est plus valable : il expire au bout de 30 minutes et ne fonctionne qu'une seule fois. Redemande-en un ci-dessous.",
    )
    expect(messageErreur('inconnu')).toBe(
      "Aucune place n'est déclarée pour cette adresse. Déclare la tienne ci-dessous.",
    )
  })

  it('renvoie null pour une valeur inconnue', () => {
    expect(messageErreur('autre-chose')).toBeNull()
  })

  it('renvoie null pour une valeur absente', () => {
    expect(messageErreur(undefined)).toBeNull()
  })
})
