-- Members may sign in with a verified email instead of a verified phone (sign-in by text message can be off
-- before DLT registration), so app.my_gyms() also links member records whose email matches. Members' email is
-- stored lower-cased; users' email is lower-cased here too. Replacing the function keeps its owner and grants
-- (0038); its owner may now read the email columns it compares.
GRANT SELECT (email, email_verified_at) ON users TO app_member_directory;
--> statement-breakpoint
GRANT SELECT (email) ON members TO app_member_directory;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.my_gyms()
RETURNS TABLE (tenant_id uuid, org_name text, member_id uuid, member_name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  uid uuid := app.current_user_id();
BEGIN
  IF uid IS NULL THEN
    RETURN;
  END IF;
  UPDATE members m SET user_id = uid
    FROM users u
    WHERE u.id = uid AND m.user_id IS NULL AND m.deleted_at IS NULL
      AND ((u.phone_verified_at IS NOT NULL AND m.phone = u.phone)
        OR (u.email_verified_at IS NOT NULL AND m.email = lower(u.email)));
  RETURN QUERY
    SELECT m.tenant_id, o.name, m.id, m.name
    FROM members m JOIN organisations o ON o.id = m.tenant_id
    WHERE m.user_id = uid AND m.deleted_at IS NULL AND o.deleted_at IS NULL
    ORDER BY o.name, m.id;
END
$$;
