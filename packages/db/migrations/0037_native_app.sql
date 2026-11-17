CREATE TABLE `content_report` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`target_id` text NOT NULL,
	`reporter_id` text NOT NULL,
	`reported_id` text,
	`reason` text NOT NULL,
	`snapshot` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`resolved_at` integer,
	`resolved_by_id` text,
	`resolution` text,
	FOREIGN KEY (`reporter_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reported_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `content_report_reporter_target_uidx` ON `content_report` (`reporter_id`,`kind`,`target_id`);--> statement-breakpoint
CREATE INDEX `content_report_open_idx` ON `content_report` (`created_at`) WHERE "content_report"."resolved_at" IS NULL;--> statement-breakpoint
CREATE INDEX `content_report_reported_idx` ON `content_report` (`reported_id`);--> statement-breakpoint
CREATE TABLE `message_sender_block` (
	`receiver_id` text NOT NULL,
	`sender_id` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	PRIMARY KEY(`receiver_id`, `sender_id`),
	FOREIGN KEY (`receiver_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sender_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `push_device` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`session_id` text NOT NULL,
	`token` text NOT NULL,
	`platform` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `session`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_device_token_uidx` ON `push_device` (`token`);--> statement-breakpoint
CREATE INDEX `push_device_user_idx` ON `push_device` (`user_id`);--> statement-breakpoint
CREATE INDEX `push_device_session_idx` ON `push_device` (`session_id`);--> statement-breakpoint
CREATE TABLE `push_ticket` (
	`id` text PRIMARY KEY NOT NULL,
	`token` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `push_ticket_created_idx` ON `push_ticket` (`created_at`);--> statement-breakpoint
ALTER TABLE `oauth_account` ADD `refresh_token` text;