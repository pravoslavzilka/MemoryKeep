CREATE TABLE `day_posts` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`trip_id` text NOT NULL,
	`day` text NOT NULL,
	`author_id` text,
	`body` text NOT NULL,
	FOREIGN KEY (`trip_id`) REFERENCES `trips`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `day_posts_trip_day_idx` ON `day_posts` (`trip_id`,`day`);--> statement-breakpoint
CREATE TABLE `device_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text
);
--> statement-breakpoint
ALTER TABLE `entries` ADD `author_id` text;--> statement-breakpoint
ALTER TABLE `media` ADD `added_by_id` text;--> statement-breakpoint
ALTER TABLE `media` ADD `location_set_by_id` text;--> statement-breakpoint
ALTER TABLE `people` ADD `color` text;--> statement-breakpoint
ALTER TABLE `trips` ADD `icon` text;