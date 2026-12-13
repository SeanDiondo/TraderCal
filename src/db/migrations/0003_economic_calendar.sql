CREATE TABLE "economic_events" (
	"id" varchar(64) PRIMARY KEY NOT NULL,
	"provider" varchar(64) NOT NULL,
	"event_name" text NOT NULL,
	"source" varchar(64) NOT NULL,
	"importance" varchar(16) NOT NULL,
	"scheduled_at" timestamp with time zone NOT NULL,
	"period_label" text,
	"previous" text,
	"actual" text,
	"forecast" text,
	"unit" text
);
CREATE TABLE "economic_calendar_sync" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"last_success_at" timestamp with time zone,
	"last_error" text,
	"etag" text,
	"last_attempt_day" varchar(10),
	"lease_until" timestamp with time zone,
	CONSTRAINT "economic_calendar_sync_singleton" CHECK ("id" = 1)
);
