CREATE TABLE `songs` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`trip_id` text NOT NULL,
	`day` text,
	`entry_id` text,
	`title` text NOT NULL,
	`artist` text DEFAULT '' NOT NULL,
	`url` text,
	`added_by_id` text,
	FOREIGN KEY (`trip_id`) REFERENCES `trips`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`entry_id`) REFERENCES `entries`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `songs_trip_day_idx` ON `songs` (`trip_id`,`day`);--> statement-breakpoint
CREATE INDEX `songs_entry_idx` ON `songs` (`entry_id`);--> statement-breakpoint
CREATE TABLE `trip_days` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`trip_id` text NOT NULL,
	`day` text NOT NULL,
	`cover_media_id` text,
	FOREIGN KEY (`trip_id`) REFERENCES `trips`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `trip_days_trip_day_idx` ON `trip_days` (`trip_id`,`day`);--> statement-breakpoint
ALTER TABLE `trips` ADD `place` text;