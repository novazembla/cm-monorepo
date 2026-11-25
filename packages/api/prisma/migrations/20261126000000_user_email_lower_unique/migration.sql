-- An e-mail address is unique whatever its letter case: a unique index on lower("email").
--
-- The index cannot be built while two stored addresses differ only in letter case. The migration
-- stops first and lists them; they are merged or renamed by hand before the deploy. Accounts are
-- never renamed here.
DO $$
DECLARE
  variants text;
BEGIN
  SELECT string_agg(addresses, '; ' ORDER BY addresses)
    INTO variants
    FROM (
      SELECT string_agg("email", ', ' ORDER BY "email") AS addresses
        FROM "User"
       GROUP BY lower("email")
      HAVING count(*) > 1
    ) AS groups;

  IF variants IS NOT NULL THEN
    RAISE EXCEPTION 'User e-mail addresses that differ only in letter case (merge or rename them by hand, then run: prisma migrate resolve --rolled-back 20261126000000_user_email_lower_unique, then deploy again): %', variants;
  END IF;
END $$;

-- CreateIndex
CREATE UNIQUE INDEX "User_email_lower_key" ON "User" (lower("email"));
