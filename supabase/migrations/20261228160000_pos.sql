CREATE TABLE public.pos_accounts (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  username text NOT NULL UNIQUE CHECK (username ~ '^[a-zA-Z0-9._-]{3,100}$'),
  email text NOT NULL UNIQUE,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.valid_household_members(member_docs jsonb, owner_nik text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
BEGIN
  IF jsonb_typeof(member_docs) <> 'array' OR jsonb_array_length(member_docs) NOT BETWEEN 1 AND 30 THEN
    RETURN false;
  END IF;

  RETURN (
    SELECT count(*) = count(DISTINCT value ->> 'nik')
      AND coalesce(bool_and(
        jsonb_typeof(value) = 'object'
        AND length(btrim(coalesce(value ->> 'name', ''))) BETWEEN 1 AND 140
        AND coalesce(value ->> 'nik', '') ~ '^[0-9]{16}$'
      ), false)
      AND coalesce(bool_or(value ->> 'nik' = owner_nik), false)
    FROM jsonb_array_elements(member_docs) AS member(value)
  );
END;
$$;

CREATE TABLE public.households (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sequence bigint NOT NULL UNIQUE CHECK (sequence > 0),
  kk text NOT NULL UNIQUE CHECK (kk ~ '^[0-9]{16}$'),
  nik text NOT NULL UNIQUE CHECK (nik ~ '^[0-9]{16}$'),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 140),
  address text NOT NULL CHECK (length(btrim(address)) BETWEEN 1 AND 600),
  members jsonb NOT NULL,
  ktp_photo text NOT NULL CHECK (length(ktp_photo) <= 1000000),
  kk_photo text NOT NULL CHECK (length(kk_photo) <= 1000000),
  stock integer NOT NULL CHECK (stock BETWEEN 0 AND 1000000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT households_members_valid CHECK (public.valid_household_members(members, nik))
);

CREATE TABLE public.household_member_index (
  nik text PRIMARY KEY CHECK (nik ~ '^[0-9]{16}$'),
  household_id uuid NOT NULL REFERENCES public.households (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 140)
);

CREATE TABLE public.pos_register (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sequence bigint NOT NULL UNIQUE CHECK (sequence > 0),
  kind text NOT NULL CHECK (kind IN ('stock', 'sale', 'close')),
  day text NOT NULL CHECK (day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  stock integer NOT NULL CHECK (stock BETWEEN 0 AND 1000000),
  household_id uuid REFERENCES public.households (id),
  week_key text UNIQUE,
  buyer text,
  amount bigint CHECK (amount BETWEEN 0 AND 10000000),
  count integer CHECK (count >= 0),
  note text CHECK (length(note) <= 400),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pos_register_kind_fields CHECK (
    (kind = 'stock' AND household_id IS NULL AND week_key IS NULL AND buyer IS NULL AND amount IS NULL AND count IS NULL)
    OR (kind = 'sale' AND household_id IS NOT NULL AND week_key IS NOT NULL AND buyer IS NOT NULL AND length(btrim(buyer)) BETWEEN 1 AND 140 AND amount IS NOT NULL AND amount BETWEEN 1 AND 10000000 AND count IS NULL)
    OR (kind = 'close' AND household_id IS NULL AND week_key IS NULL AND buyer IS NULL AND amount IS NOT NULL AND count IS NOT NULL)
  )
);

CREATE INDEX households_sequence_desc_idx ON public.households (sequence DESC);
CREATE INDEX pos_register_kind_day_sequence_idx ON public.pos_register (kind, day, sequence DESC);
CREATE INDEX pos_register_sequence_desc_idx ON public.pos_register (sequence DESC);
CREATE INDEX household_member_index_household_id_idx ON public.household_member_index (household_id);

CREATE OR REPLACE FUNCTION public.sync_household_member_index()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    DELETE FROM public.household_member_index WHERE household_id = OLD.id;
  END IF;

  INSERT INTO public.household_member_index (nik, household_id, name)
  SELECT value ->> 'nik', NEW.id, btrim(value ->> 'name')
  FROM jsonb_array_elements(NEW.members) AS member(value);

  RETURN NEW;
END;
$$;

CREATE TRIGGER households_sync_member_index
AFTER INSERT OR UPDATE OF nik, members ON public.households
FOR EACH ROW EXECUTE FUNCTION public.sync_household_member_index();
REVOKE ALL ON FUNCTION public.sync_household_member_index() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_pos_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.pos_accounts
    WHERE id = (SELECT auth.uid()) AND active
  );
$$;

CREATE OR REPLACE FUNCTION public.link_pos_account(account_email text, account_username text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF account_email IS NULL OR length(btrim(account_email)) = 0
    OR account_username IS NULL OR account_username !~ '^[a-zA-Z0-9._-]{3,100}$' THEN
    RAISE EXCEPTION 'Invalid account details' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM auth.users WHERE lower(email) = lower(btrim(account_email))
  ) THEN
    RAISE EXCEPTION 'Supabase Auth user not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.pos_accounts (id, username, email)
  SELECT id, lower(account_username), lower(btrim(account_email))
  FROM auth.users
  WHERE lower(email) = lower(btrim(account_email))
  ON CONFLICT (id) DO UPDATE
  SET username = EXCLUDED.username, email = EXCLUDED.email, active = true;
END;
$$;

CREATE OR REPLACE FUNCTION public.pos_search_households(search_term text, page_number integer)
RETURNS TABLE(docs jsonb, total_pages integer)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  WITH matching AS (
    SELECT h.id, h.sequence, h.kk, h.nik, h.name, h.address, h.members, h.stock, h.created_at
    FROM public.households AS h
    WHERE search_term IS NULL
      OR search_term = ''
      OR h.name ILIKE '%' || search_term || '%'
      OR h.kk ILIKE '%' || search_term || '%'
      OR h.nik ILIKE '%' || search_term || '%'
      OR EXISTS (
        SELECT 1
        FROM public.household_member_index AS member
        WHERE member.household_id = h.id
          AND (member.name ILIKE '%' || search_term || '%' OR member.nik ILIKE '%' || search_term || '%')
      )
  ),
  page_rows AS (
    SELECT * FROM matching ORDER BY sequence DESC
    LIMIT 12 OFFSET (greatest(coalesce(page_number, 1), 1) - 1) * 12
  )
  SELECT
    coalesce((SELECT jsonb_agg(to_jsonb(page_rows) ORDER BY page_rows.sequence DESC) FROM page_rows), '[]'::jsonb),
    greatest(1, ceil((SELECT count(*)::numeric FROM matching) / 12)::integer);
$$;

ALTER TABLE public.pos_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.households ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.household_member_index ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_register ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.pos_accounts, public.households, public.household_member_index, public.pos_register FROM anon, authenticated;
GRANT SELECT ON public.pos_accounts TO authenticated;
GRANT SELECT ON public.households TO authenticated;
GRANT SELECT ON public.household_member_index TO authenticated;
GRANT SELECT ON public.pos_register TO authenticated;

DROP POLICY IF EXISTS pos_accounts_select_self ON public.pos_accounts;
CREATE POLICY pos_accounts_select_self ON public.pos_accounts
FOR SELECT TO authenticated
USING (id = (SELECT auth.uid()) AND active);

DROP POLICY IF EXISTS households_admin_all ON public.households;
DROP POLICY IF EXISTS households_admin_read ON public.households;
CREATE POLICY households_admin_read ON public.households
FOR SELECT TO authenticated
USING (public.is_pos_admin());

DROP POLICY IF EXISTS household_member_index_admin_read ON public.household_member_index;
CREATE POLICY household_member_index_admin_read ON public.household_member_index
FOR SELECT TO authenticated
USING (public.is_pos_admin());

DROP POLICY IF EXISTS pos_register_admin_read ON public.pos_register;
CREATE POLICY pos_register_admin_read ON public.pos_register
FOR SELECT TO authenticated
USING (public.is_pos_admin());

DROP POLICY IF EXISTS pos_register_admin_insert ON public.pos_register;
REVOKE ALL ON FUNCTION public.is_pos_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_pos_admin() TO authenticated;
REVOKE ALL ON FUNCTION public.link_pos_account(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pos_search_households(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pos_search_households(text, integer) TO authenticated;
