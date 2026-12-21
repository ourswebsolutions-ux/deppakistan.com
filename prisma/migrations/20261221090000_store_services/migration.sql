-- CreateTable
CREATE TABLE `store_items` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `title` VARCHAR(160) NOT NULL,
    `category` ENUM('DATA_PACKAGE', 'CALL_PACKAGE', 'DIGITAL_SERVICE', 'AI_TOOL') NOT NULL,
    `network` VARCHAR(16) NOT NULL DEFAULT 'OTHER',
    `description` VARCHAR(1000) NOT NULL DEFAULT '',
    `specs` JSON NULL,
    `icon_url` VARCHAR(500) NULL,
    `price` DECIMAL(18, 4) NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `store_items_is_active_category_sort_order_idx`(`is_active`, `category`, `sort_order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `store_orders` (
    `id` CHAR(36) NOT NULL,
    `reference` VARCHAR(16) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `item_id` INTEGER NULL,
    `title` VARCHAR(160) NOT NULL,
    `category` ENUM('DATA_PACKAGE', 'CALL_PACKAGE', 'DIGITAL_SERVICE', 'AI_TOOL') NOT NULL,
    `network` VARCHAR(16) NOT NULL,
    `price` DECIMAL(18, 4) NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `deliver_to` VARCHAR(120) NOT NULL,
    `note` VARCHAR(300) NOT NULL DEFAULT '',
    `status` ENUM('PENDING', 'DELIVERED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    `admin_note` VARCHAR(500) NOT NULL DEFAULT '',
    `reviewed_by` CHAR(36) NULL,
    `reviewed_at` DATETIME(3) NULL,
    `idempotency_key` VARCHAR(64) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `store_orders_reference_key`(`reference`),
    INDEX `store_orders_user_id_created_at_idx`(`user_id`, `created_at`),
    INDEX `store_orders_item_id_idx`(`item_id`),
    INDEX `store_orders_status_created_at_idx`(`status`, `created_at`),
    UNIQUE INDEX `store_orders_user_id_idempotency_key_key`(`user_id`, `idempotency_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `store_orders` ADD CONSTRAINT `store_orders_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `store_orders` ADD CONSTRAINT `store_orders_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `store_items`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;


-- Prices are always positive.
ALTER TABLE `store_items` ADD CONSTRAINT `store_items_price_positive` CHECK (`price` > 0);
ALTER TABLE `store_orders` ADD CONSTRAINT `store_orders_price_positive` CHECK (`price` > 0);

-- Integrity guards (same approach as ready_made_orders): a paid order's buyer,
-- amount, currency, product snapshot, delivery target and reference never
-- change; a final status (DELIVERED / REJECTED) never changes again; orders
-- are never deleted (they back ledger entries). Deleting an item may still
-- clear item_id (ON DELETE SET NULL); the snapshot columns keep what was bought.
CREATE TRIGGER `store_orders_guarded_update` BEFORE UPDATE ON `store_orders`
FOR EACH ROW
IF NEW.`user_id` <> OLD.`user_id`
   OR NEW.`price` <> OLD.`price`
   OR NEW.`currency` <> OLD.`currency`
   OR NEW.`reference` <> OLD.`reference`
   OR NEW.`title` <> OLD.`title`
   OR NEW.`category` <> OLD.`category`
   OR NEW.`deliver_to` <> OLD.`deliver_to`
   OR NEW.`idempotency_key` <> OLD.`idempotency_key`
   OR (OLD.`status` <> 'PENDING' AND NEW.`status` <> OLD.`status`) THEN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'store order amounts, owner and final status are immutable';
END IF;

CREATE TRIGGER `store_orders_no_delete` BEFORE DELETE ON `store_orders`
FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'store orders cannot be deleted';
