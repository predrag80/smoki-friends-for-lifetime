-- V2 step 2c: everyone on a shared photo has the same age (client's visual direction). The age the owner chose
-- replaces the years offset; Danas keeps NULL (everyone at their own age).

-- AlterTable
ALTER TABLE "SharedMoment" ADD COLUMN "targetAge" INTEGER;

-- Existing Juče / Jednog dana moments: the owner's age on the photo (same rule as getAge: the birth month counts
-- as "birthday not yet passed").
UPDATE "SharedMoment" s
SET "targetAge" = (
    EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'UTC'))::int - u."birthYear"
    - CASE WHEN EXTRACT(MONTH FROM (NOW() AT TIME ZONE 'UTC'))::int > u."birthMonth" THEN 0 ELSE 1 END
  ) + s."yearsOffset"
FROM "User" u
WHERE u.id = s."ownerId" AND s.period <> 'TODAY';

ALTER TABLE "SharedMoment" DROP COLUMN "yearsOffset";
