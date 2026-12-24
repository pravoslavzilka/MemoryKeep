CREATE TABLE `sync_files` (
	`storage_key` text PRIMARY KEY NOT NULL,
	`trip_id` text NOT NULL,
	`remote_key` text NOT NULL,
	`file_key` text NOT NULL,
	`mime` text NOT NULL,
	`bytes` integer NOT NULL,
	`uploaded_at` text
);
--> statement-breakpoint
CREATE TABLE `sync_records` (
	`trip_id` text NOT NULL,
	`kind` text NOT NULL,
	`id` text NOT NULL,
	`synced_updated_at` text NOT NULL,
	`server_version` integer NOT NULL,
	`owner_id` text NOT NULL,
	PRIMARY KEY(`trip_id`, `kind`, `id`)
);
--> statement-breakpoint
CREATE TABLE `sync_trips` (
	`trip_id` text PRIMARY KEY NOT NULL,
	`cursor` integer DEFAULT 0 NOT NULL,
	`state` text DEFAULT 'ok' NOT NULL
);
