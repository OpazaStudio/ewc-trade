-- ===================================================================
-- Schéma complet — « Se regrouper », finale CS2 du 23 août 2026
--
-- Équivalent exact de `npx drizzle-kit migrate`, en un seul fichier à
-- passer directement sur la base de production :
--
--   psql "postgres://...?sslmode=require" -v ON_ERROR_STOP=1 \
--        -f docs/schema-production.sql
--
-- `-v ON_ERROR_STOP=1` n'est pas facultatif : sans lui, psql continue
-- après une erreur et laisse une base à moitié créée — bien pire
-- qu'une base vide.
--
-- Contient les 2 migrations du dossier `drizzle/` :
--   0000_orange_the_hood
--   0001_tidy_goliath
--
-- ET leur enregistrement dans `drizzle.__drizzle_migrations`, la table
-- de suivi de drizzle-kit. Sans cet enregistrement, un futur
-- `npx drizzle-kit migrate` croirait la base vierge et retenterait de
-- tout créer : il échouerait sur la première table déjà existante.
-- C'est LE piège de l'installation par SQL brut, et la seule raison
-- pour laquelle ce fichier ne se réduit pas à la concaténation des
-- deux autres.
--
-- Tout est dans UNE transaction : à la moindre erreur, rien n'est
-- créé. Le fichier n'est PAS rejouable — le relancer sur une base
-- déjà installée échoue sur `CREATE TABLE` sans rien modifier. C'est
-- voulu : une installation de schéma qui se rejoue en silence est
-- une installation dont on ne sait plus si elle a eu lieu.
--
-- Généré depuis `drizzle/`. Ne pas modifier à la main : régénérer.
-- ===================================================================

BEGIN;

-- -----------------------------------------------------------------
-- Migration 0 : 0000_orange_the_hood
-- -----------------------------------------------------------------

CREATE TYPE "public"."categorie" AS ENUM('GOLD', 'SILVER', 'BRONZE');
CREATE TABLE "accords" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cycle_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL,
	"takes_seat_from" uuid NOT NULL,
	"assigned_porte" text NOT NULL,
	"assigned_rang" smallint NOT NULL,
	"assigned_place" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "cycles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"round_id" uuid NOT NULL,
	"length" smallint NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "cycles_length_2_ou_3" CHECK ("cycles"."length" in (2, 3))
);

CREATE TABLE "groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"preferred_porte" text,
	"owner_id" uuid NOT NULL,
	"locked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "groups_preferred_porte_valide" CHECK ("groups"."preferred_porte" is null or "groups"."preferred_porte" in ('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'R', 'S', 'T', 'U', 'X', 'Y', 'Z'))
);

CREATE TABLE "magic_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"email" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "participants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"pseudo" text,
	"categorie" "categorie" NOT NULL,
	"porte" text NOT NULL,
	"rang" smallint NOT NULL,
	"place" smallint NOT NULL,
	"is_flexible" boolean DEFAULT false NOT NULL,
	"group_id" uuid,
	"settled_at" timestamp with time zone,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "participants_porte_valide" CHECK ("participants"."porte" in ('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'R', 'S', 'T', 'U', 'X', 'Y', 'Z')),
	CONSTRAINT "participants_rang_positif" CHECK ("participants"."rang" > 0),
	CONSTRAINT "participants_place_positive" CHECK ("participants"."place" > 0)
);

CREATE TABLE "proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cycle_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL,
	"from_porte" text NOT NULL,
	"to_porte" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"responded_at" timestamp with time zone
);

CREATE TABLE "rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"label" text NOT NULL,
	"scheduled_for" date NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"executed_at" timestamp with time zone
);

ALTER TABLE "accords" ADD CONSTRAINT "accords_cycle_id_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."cycles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "accords" ADD CONSTRAINT "accords_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "accords" ADD CONSTRAINT "accords_takes_seat_from_participants_id_fk" FOREIGN KEY ("takes_seat_from") REFERENCES "public"."participants"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "cycles" ADD CONSTRAINT "cycles_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "participants" ADD CONSTRAINT "participants_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_cycle_id_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."cycles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE cascade ON UPDATE no action;
CREATE UNIQUE INDEX "accords_siege_occupe_key" ON "accords" USING btree ("assigned_porte","assigned_rang","assigned_place");
CREATE INDEX "accords_participant_idx" ON "accords" USING btree ("participant_id");
CREATE UNIQUE INDEX "groups_code_key" ON "groups" USING btree ("code");
CREATE UNIQUE INDEX "magic_tokens_hash_key" ON "magic_tokens" USING btree ("token_hash");
CREATE UNIQUE INDEX "participants_email_key" ON "participants" USING btree (lower("email"));
CREATE UNIQUE INDEX "participants_siege_key" ON "participants" USING btree ("categorie","porte","rang","place");
CREATE INDEX "participants_group_idx" ON "participants" USING btree ("group_id");
CREATE UNIQUE INDEX "proposals_cycle_participant_key" ON "proposals" USING btree ("cycle_id","participant_id");
CREATE UNIQUE INDEX "proposals_une_seule_en_attente" ON "proposals" USING btree ("participant_id") WHERE "proposals"."status" = 'pending';
CREATE INDEX "proposals_cycle_idx" ON "proposals" USING btree ("cycle_id");

-- -----------------------------------------------------------------
-- Migration 1 : 0001_tidy_goliath
-- -----------------------------------------------------------------

CREATE TABLE "recap_envois" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"envoyes" smallint,
	"ignores" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);

-- -----------------------------------------------------------------
-- Comptabilité de drizzle-kit
-- -----------------------------------------------------------------
-- `hash` est le sha256 du contenu brut de chaque fichier de migration,
-- `created_at` l'horodatage `when` de `meta/_journal.json` en
-- millisecondes. drizzle-kit compare ce dernier au journal pour
-- décider ce qui reste à appliquer : renseignés ainsi, les deux
-- migrations sont vues comme déjà passées.

CREATE SCHEMA IF NOT EXISTS "drizzle";

CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (
	id SERIAL PRIMARY KEY,
	hash text NOT NULL,
	created_at bigint
);

INSERT INTO "drizzle"."__drizzle_migrations" ("hash", "created_at") VALUES
  ('cdeeb3de3191ff4314e6e0d1d5e41bea9567f7f4d57e86ac1bfc2fb5b7e58304', 1785387126465),
  ('4393d854d3772cf000bf7d31d919c0eae9be6605040267cb090fcc3265d682d3', 1785414248748);

COMMIT;

-- ===================================================================
-- Vérification, une fois le fichier passé :
--
--   psql "postgres://..." -c "\dt"
--
-- Huit tables attendues : accords, cycles, groups, magic_tokens,
-- participants, proposals, recap_envois, rounds.
--
--   npx drizzle-kit migrate      (DATABASE_URL sur cette base)
--
-- doit répondre qu'il n'y a rien à appliquer. S'il tente d'en
-- appliquer une, la comptabilité ci-dessus n'a pas été enregistrée.
-- ===================================================================
