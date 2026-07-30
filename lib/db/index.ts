import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema'

const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL manquant')

/**
 * Le pool est mémorisé sur `globalThis` en développement.
 *
 * Sans ce garde-fou, chaque rechargement à chaud ré-évalue ce module et crée
 * un pool `postgres()` supplémentaire — dix connexions de plus — sans jamais
 * fermer le précédent. Une session de développement un peu longue épuise donc
 * la limite de connexions du serveur, et l'erreur qui finit par tomber
 * (`sorry, too many clients already`, code 53300) se manifeste d'abord
 * ailleurs : sur la suite de tests, qui ne peut plus ouvrir une seule
 * connexion alors qu'elle n'y est pour rien. Constaté en vrai : 100
 * connexions sur 100, dont 94 inactives réparties sur une dizaine de pools
 * abandonnés.
 *
 * En production le module n'est évalué qu'une fois par instance, donc le
 * garde-fou n'y change rien — c'est le motif recommandé par Next.js.
 */
const global_ = globalThis as typeof globalThis & {
  __clientPostgres?: ReturnType<typeof postgres>
}

const client = global_.__clientPostgres ?? postgres(url)

if (process.env.NODE_ENV !== 'production') {
  global_.__clientPostgres = client
}

export const db = drizzle(client, { schema })
export * from './schema'
