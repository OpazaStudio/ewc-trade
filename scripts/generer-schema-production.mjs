import fs from 'node:fs'
import crypto from 'node:crypto'

const journal = JSON.parse(fs.readFileSync('drizzle/meta/_journal.json', 'utf8'))
const L = []
const push = (s = '') => L.push(s)

const tags = []
const corps = []
const compta = []

for (const e of journal.entries) {
  const brut = fs.readFileSync(`drizzle/${e.tag}.sql`, 'utf8')
  const hash = crypto.createHash('sha256').update(brut).digest('hex')
  tags.push(`--   ${e.tag}`)
  corps.push(
    [
      '-- -----------------------------------------------------------------',
      `-- Migration ${e.idx} : ${e.tag}`,
      '-- -----------------------------------------------------------------',
      '',
      brut.split('--> statement-breakpoint').join('').replace(/\n{3,}/g, '\n\n').trim(),
      '',
    ].join('\n'),
  )
  compta.push(`  ('${hash}', ${e.when})`)
}

const B = '`'

push('-- ===================================================================')
push('-- Schéma complet — « Se regrouper », finale CS2 du 23 août 2026')
push('--')
push(`-- Équivalent exact de ${B}npx drizzle-kit migrate${B}, en un seul fichier à`)
push('-- passer directement sur la base de production :')
push('--')
push('--   psql "postgres://...?sslmode=require" -v ON_ERROR_STOP=1 \\')
push('--        -f docs/schema-production.sql')
push('--')
push(`-- ${B}-v ON_ERROR_STOP=1${B} n'est pas facultatif : sans lui, psql continue`)
push('-- après une erreur et laisse une base à moitié créée — bien pire')
push('-- qu\'une base vide.')
push('--')
push(`-- Contient les ${journal.entries.length} migrations du dossier ${B}drizzle/${B} :`)
push(tags.join('\n'))
push('--')
push(`-- ET leur enregistrement dans ${B}drizzle.__drizzle_migrations${B}, la table`)
push('-- de suivi de drizzle-kit. Sans cet enregistrement, un futur')
push(`-- ${B}npx drizzle-kit migrate${B} croirait la base vierge et retenterait de`)
push('-- tout créer : il échouerait sur la première table déjà existante.')
push('-- C\'est LE piège de l\'installation par SQL brut, et la seule raison')
push('-- pour laquelle ce fichier ne se réduit pas à la concaténation des')
push('-- deux autres.')
push('--')
push('-- Tout est dans UNE transaction : à la moindre erreur, rien n\'est')
push('-- créé. Le fichier n\'est PAS rejouable — le relancer sur une base')
push(`-- déjà installée échoue sur ${B}CREATE TABLE${B} sans rien modifier. C'est`)
push('-- voulu : une installation de schéma qui se rejoue en silence est')
push('-- une installation dont on ne sait plus si elle a eu lieu.')
push('--')
push(`-- Généré depuis ${B}drizzle/${B}. Ne pas modifier à la main : régénérer.`)
push('-- ===================================================================')
push('')
push('BEGIN;')
push('')
push(corps.join('\n'))
push('-- -----------------------------------------------------------------')
push('-- Comptabilité de drizzle-kit')
push('-- -----------------------------------------------------------------')
push(`-- ${B}hash${B} est le sha256 du contenu brut de chaque fichier de migration,`)
push(`-- ${B}created_at${B} l'horodatage ${B}when${B} de ${B}meta/_journal.json${B} en`)
push('-- millisecondes. drizzle-kit compare ce dernier au journal pour')
push('-- décider ce qui reste à appliquer : renseignés ainsi, les deux')
push('-- migrations sont vues comme déjà passées.')
push('')
push('CREATE SCHEMA IF NOT EXISTS "drizzle";')
push('')
push('CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (')
push('\tid SERIAL PRIMARY KEY,')
push('\thash text NOT NULL,')
push('\tcreated_at bigint')
push(');')
push('')
push('INSERT INTO "drizzle"."__drizzle_migrations" ("hash", "created_at") VALUES')
push(compta.join(',\n') + ';')
push('')
push('COMMIT;')
push('')
push('-- ===================================================================')
push('-- Vérification, une fois le fichier passé :')
push('--')
push('--   psql "postgres://..." -c "\\dt"')
push('--')
push('-- Huit tables attendues : accords, cycles, groups, magic_tokens,')
push('-- participants, proposals, recap_envois, rounds.')
push('--')
push('--   npx drizzle-kit migrate      (DATABASE_URL sur cette base)')
push('--')
push('-- doit répondre qu\'il n\'y a rien à appliquer. S\'il tente d\'en')
push('-- appliquer une, la comptabilité ci-dessus n\'a pas été enregistrée.')
push('-- ===================================================================')

fs.writeFileSync('docs/schema-production.sql', L.join('\n') + '\n')
console.log('ecrit :', L.join('\n').split('\n').length, 'lignes')
