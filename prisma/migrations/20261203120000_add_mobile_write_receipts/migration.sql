BEGIN;

CREATE TABLE "MobileWriteReceipt" (
    "userId" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "key" UUID NOT NULL,
    "requestDigest" BYTEA,
    "transactionId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MobileWriteReceipt_pkey" PRIMARY KEY ("userId", "operation", "key"),
    CONSTRAINT "MobileWriteReceipt_result_valid" CHECK (
        ("requestDigest" IS NULL AND "transactionId" IS NULL)
        OR ("requestDigest" IS NOT NULL AND octet_length("requestDigest") = 32
            AND "transactionId" IS NOT NULL AND "transactionId" <> '')
    ),
    CONSTRAINT "MobileWriteReceipt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

COMMIT;
