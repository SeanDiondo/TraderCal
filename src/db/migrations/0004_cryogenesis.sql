CREATE TABLE "cryo_audit" (
	"id" serial PRIMARY KEY NOT NULL,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"signal" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cryo_decisions" (
	"owner" integer NOT NULL,
	"signal" text NOT NULL,
	"decision" text NOT NULL,
	"updated" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cryo_decisions_owner_signal_pk" PRIMARY KEY("owner","signal")
);
--> statement-breakpoint
CREATE TABLE "cryo_limits" (
	"actor" text PRIMARY KEY NOT NULL,
	"bucket" integer NOT NULL,
	"hits" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cryo_events" (
	"signal" text NOT NULL,
	"stage" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"received" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cryo_events_signal_stage_pk" PRIMARY KEY("signal","stage")
);
--> statement-breakpoint
CREATE TABLE "cryo_push" (
	"owner" integer PRIMARY KEY NOT NULL,
	"subscription" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "journal" ALTER COLUMN "pnl_usd" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "journal" ALTER COLUMN "usd_to_php" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "journal" ADD COLUMN "signal_id" text;--> statement-breakpoint
ALTER TABLE "journal" ADD COLUMN "trade" jsonb;--> statement-breakpoint
ALTER TABLE "cryo_decisions" ADD CONSTRAINT "cryo_decisions_owner_users_id_fk" FOREIGN KEY ("owner") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cryo_push" ADD CONSTRAINT "cryo_push_owner_users_id_fk" FOREIGN KEY ("owner") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal" ADD CONSTRAINT "journal_user_id_signal_id_unique" UNIQUE("user_id","signal_id");
--> statement-breakpoint
ALTER TABLE journal ADD CONSTRAINT journal_realized CHECK (
  (signal_id IS NOT NULL AND trade IS NOT NULL AND trade->>'status' = 'Open')
  OR (pnl_usd IS NOT NULL AND usd_to_php IS NOT NULL)
);
--> statement-breakpoint
CREATE FUNCTION reject_cryo_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Cryogenesis history is append-only';
END $$;
--> statement-breakpoint
CREATE TRIGGER immutable_features BEFORE UPDATE OR DELETE ON cryo_events
FOR EACH ROW EXECUTE FUNCTION reject_cryo_mutation();
--> statement-breakpoint
CREATE TRIGGER immutable_audit BEFORE UPDATE OR DELETE ON cryo_audit
FOR EACH ROW EXECUTE FUNCTION reject_cryo_mutation();
