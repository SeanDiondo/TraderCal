CREATE INDEX "cryo_audit_at_idx" ON "cryo_audit" USING btree ("at");--> statement-breakpoint
CREATE INDEX "economic_scheduled_idx" ON "economic_events" USING btree ("scheduled_at");--> statement-breakpoint
CREATE INDEX "journal_owner_id_idx" ON "journal" USING btree ("user_id","id");--> statement-breakpoint
CREATE INDEX "cryo_feed_idx" ON "cryo_events" USING btree ("received","signal");