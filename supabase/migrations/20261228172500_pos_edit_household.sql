CREATE OR REPLACE FUNCTION public.pos_update_household(
  p_household_id uuid,
  p_nik text,
  p_kk text,
  p_name text,
  p_address text,
  p_members jsonb,
  p_ktp_photo text,
  p_kk_photo text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  old_kk text;
BEGIN
  BEGIN
    LOCK TABLE public.pos_register IN SHARE ROW EXCLUSIVE MODE;

    SELECT kk INTO old_kk
    FROM public.households
    WHERE id = p_household_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'status', 404, 'error', 'Pelanggan tidak ditemukan.');
    END IF;

    IF p_nik IS NULL
      OR p_kk IS NULL
      OR p_nik !~ '^[0-9]{16}$'
      OR p_kk !~ '^[0-9]{16}$'
      OR p_name IS NULL
      OR length(btrim(p_name)) NOT BETWEEN 1 AND 140
      OR p_address IS NULL
      OR length(btrim(p_address)) NOT BETWEEN 1 AND 600
      OR p_members IS NULL
      OR jsonb_typeof(p_members) <> 'array'
      OR (p_ktp_photo IS NOT NULL AND length(p_ktp_photo) > 1000000)
      OR (p_kk_photo IS NOT NULL AND length(p_kk_photo) > 1000000)
    THEN
      RETURN jsonb_build_object('ok', false, 'status', 400, 'error', 'Data pelanggan tidak valid.');
    END IF;

    IF jsonb_array_length(p_members) NOT BETWEEN 1 AND 30 THEN
      RETURN jsonb_build_object('ok', false, 'status', 400, 'error', 'Data anggota keluarga tidak valid.');
    END IF;

    UPDATE public.households
    SET
      nik = btrim(p_nik),
      kk = btrim(p_kk),
      name = btrim(p_name),
      address = btrim(p_address),
      members = p_members,
      ktp_photo = COALESCE(p_ktp_photo, ktp_photo),
      kk_photo = COALESCE(p_kk_photo, kk_photo)
    WHERE id = p_household_id;

    IF old_kk <> btrim(p_kk) THEN
      UPDATE public.pos_register
      SET week_key = btrim(p_kk) || ':' || to_char(date_trunc('week', day::date), 'YYYY-MM-DD')
      WHERE kind = 'sale' AND household_id = p_household_id;
    END IF;
  EXCEPTION
    WHEN unique_violation THEN
      RETURN jsonb_build_object(
        'ok', false,
        'status', 409,
        'error', 'NIK pemilik, nomor KK, atau kuota penjualan baru saja bertabrakan dengan data lain.'
      );
    WHEN check_violation THEN
      RETURN jsonb_build_object('ok', false, 'status', 400, 'error', 'Data anggota keluarga tidak valid.');
  END;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.pos_update_household(uuid, text, text, text, text, jsonb, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_update_household(uuid, text, text, text, text, jsonb, text, text)
  TO service_role;

CREATE OR REPLACE FUNCTION public.validate_pos_sale_week_key()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  household_kk text;
  expected_week_key text;
BEGIN
  IF NEW.kind <> 'sale' THEN
    RETURN NEW;
  END IF;

  SELECT kk INTO household_kk
  FROM public.households
  WHERE id = NEW.household_id
  FOR KEY SHARE;

  expected_week_key :=
    household_kk || ':' || to_char(date_trunc('week', NEW.day::date), 'YYYY-MM-DD');

  IF household_kk IS NULL OR NEW.week_key IS DISTINCT FROM expected_week_key THEN
    RAISE EXCEPTION 'Sale week key does not match the household and transaction date.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_pos_sale_week_key() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS pos_register_sale_week_key ON public.pos_register;
CREATE TRIGGER pos_register_sale_week_key
  BEFORE INSERT OR UPDATE OF kind, household_id, week_key, day
  ON public.pos_register
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_pos_sale_week_key();
