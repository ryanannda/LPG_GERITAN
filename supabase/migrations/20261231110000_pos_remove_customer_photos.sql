DROP FUNCTION IF EXISTS public.pos_update_household(uuid, text, text, text, text, jsonb, text, text);

ALTER TABLE public.households
  DROP COLUMN ktp_photo,
  DROP COLUMN kk_photo;

CREATE OR REPLACE FUNCTION public.pos_update_household(
  p_household_id uuid,
  p_nik text,
  p_kk text,
  p_name text,
  p_address text,
  p_members jsonb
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
      members = p_members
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

REVOKE ALL ON FUNCTION public.pos_update_household(uuid, text, text, text, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_update_household(uuid, text, text, text, text, jsonb)
  TO service_role;

NOTIFY pgrst, 'reload schema';
