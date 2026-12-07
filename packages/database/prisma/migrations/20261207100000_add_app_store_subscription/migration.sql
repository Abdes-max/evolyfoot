ALTER TABLE "educators" ADD COLUMN "app_store_expires_at" TIMESTAMP(3);
ALTER TABLE "educators" ADD COLUMN "app_store_product_id" TEXT;
ALTER TABLE "educators" ADD COLUMN "app_store_will_renew" BOOLEAN;
