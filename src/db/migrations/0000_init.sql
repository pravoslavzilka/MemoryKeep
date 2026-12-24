CREATE TABLE `entries` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`trip_id` text NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`happened_at` text,
	`tz_offset_min` integer,
	`lat` real,
	`lon` real,
	`media_ids` text DEFAULT '[]' NOT NULL,
	FOREIGN KEY (`trip_id`) REFERENCES `trips`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `entries_trip_time_idx` ON `entries` (`trip_id`,`happened_at`);--> statement-breakpoint
CREATE TABLE `media` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`trip_id` text NOT NULL,
	`kind` text NOT NULL,
	`mime` text NOT NULL,
	`original_filename` text NOT NULL,
	`taken_at` text,
	`taken_at_source` text,
	`tz_offset_min` integer,
	`lat` real,
	`lon` real,
	`location_source` text,
	`width` integer,
	`height` integer,
	`duration_s` real,
	`bytes` integer NOT NULL,
	`caption` text DEFAULT '' NOT NULL,
	`status` text NOT NULL,
	`status_reason` text,
	FOREIGN KEY (`trip_id`) REFERENCES `trips`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `media_trip_taken_idx` ON `media` (`trip_id`,`taken_at`);--> statement-breakpoint
CREATE INDEX `media_dedupe_idx` ON `media` (`trip_id`,`original_filename`,`bytes`);--> statement-breakpoint
CREATE TABLE `media_variants` (
	`media_id` text NOT NULL,
	`variant` text NOT NULL,
	`storage_key` text NOT NULL,
	`mime` text NOT NULL,
	`width` integer,
	`height` integer,
	`bytes` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	PRIMARY KEY(`media_id`, `variant`),
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `people` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `trip_people` (
	`trip_id` text NOT NULL,
	`person_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	PRIMARY KEY(`trip_id`, `person_id`),
	FOREIGN KEY (`trip_id`) REFERENCES `trips`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`person_id`) REFERENCES `people`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `trips` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`start_date` text,
	`end_date` text,
	`cover_media_id` text,
	`facts` text DEFAULT '[]' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `trips_updated_idx` ON `trips` (`updated_at`);