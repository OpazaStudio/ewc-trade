import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { envoyer, envoiDesactive } from '@/lib/email/client'

/**
 * Ces tests verrouillent la garde qui a manqué une fois : la suite complète a
 * expédié de vrais emails vers les adresses inventées des fixtures, parce que
 * `vitest.config.ts` charge `dotenv/config` et qu'une clé d’API avait été
 * renseignée dans `.env` pour le développement. Quota consommé, et surtout des
 * rebonds en série sur un domaine d'expédition tout neuf.
 *
 * L'ancienne protection reposait sur l'absence de clé — une hypothèse, pas une
 * garantie. Celle-ci est explicite.
 */

const original = {
  cle: process.env.BREVO_API_KEY,
  from: process.env.EMAIL_FROM,
  disabled: process.env.EMAIL_DISABLED,
}

beforeEach(() => {
  // On se place volontairement dans la configuration la plus dangereuse :
  // clé et expéditeur présents, comme sur un poste de développement.
  process.env.BREVO_API_KEY = 'xkeysib-cle-bidon-jamais-valide'
  process.env.EMAIL_FROM = 'contact@exemple.fr'
})

afterEach(() => {
  vi.restoreAllMocks()
  process.env.BREVO_API_KEY = original.cle ?? ''
  process.env.EMAIL_FROM = original.from ?? ''
  process.env.EMAIL_DISABLED = original.disabled ?? ''
})

describe('garde contre les envois réels depuis les tests', () => {
  it('détecte l’environnement de test', () => {
    expect(envoiDesactive()).toBe(true)
  })

  it('n’ouvre aucune connexion réseau, même clé et expéditeur renseignés', async () => {
    const reseau = vi.spyOn(globalThis, 'fetch')

    await envoyer('quelquun@test.fr', 'Sujet de test', '<p>corps</p>')

    expect(reseau).not.toHaveBeenCalled()
  })

  it('ne lève pas : un test qui envoie un email doit passer sans rien expédier', async () => {
    await expect(
      envoyer('quelquun@test.fr', 'Sujet de test', '<p>corps</p>'),
    ).resolves.toBeUndefined()
  })

  it('reste désactivé même si l’on retire le drapeau explicite', async () => {
    // `VITEST` suffit à lui seul : la garde ne dépend pas d'une seule source.
    delete process.env.EMAIL_DISABLED
    expect(envoiDesactive()).toBe(true)

    const reseau = vi.spyOn(globalThis, 'fetch')
    await envoyer('quelquun@test.fr', 'Sujet', '<p>corps</p>')
    expect(reseau).not.toHaveBeenCalled()
  })
})
