CREATE OR REPLACE FUNCTION public.pos_delete_register_entry(p_entry_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target public.pos_register%ROWTYPE;
  previous_stock integer;
  stock_delta integer;
  previous_max bigint;
BEGIN
  BEGIN
    LOCK TABLE public.pos_register IN SHARE ROW EXCLUSIVE MODE;

    SELECT * INTO target
    FROM public.pos_register
    WHERE id = p_entry_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'status', 404, 'error', 'Catatan tidak ditemukan.');
    END IF;

    SELECT COALESCE((
      SELECT stock
      FROM public.pos_register
      WHERE sequence < target.sequence
      ORDER BY sequence DESC
      LIMIT 1
    ), 0) INTO previous_stock;

    stock_delta := target.stock - previous_stock;
    SELECT COALESCE(MAX(sequence), 0) INTO previous_max FROM public.pos_register;

    UPDATE public.pos_register
    SET stock = stock - stock_delta
    WHERE sequence > target.sequence;

    DELETE FROM public.pos_register WHERE id = target.id;

    IF target.kind = 'sale' THEN
      UPDATE public.pos_register AS close_entry
      SET
        count = (
          SELECT COUNT(*)::integer
          FROM public.pos_register AS sale_entry
          WHERE sale_entry.kind = 'sale' AND sale_entry.day = target.day
        ),
        amount = (
          SELECT COALESCE(SUM(sale_entry.amount), 0)::bigint
          FROM public.pos_register AS sale_entry
          WHERE sale_entry.kind = 'sale' AND sale_entry.day = target.day
        )
      WHERE close_entry.kind = 'close' AND close_entry.day = target.day;
    END IF;

    UPDATE public.pos_register
    SET sequence = previous_max + 1
    WHERE id = (
      SELECT id
      FROM public.pos_register
      ORDER BY sequence DESC
      LIMIT 1
    );
  EXCEPTION
    WHEN check_violation THEN
      RETURN jsonb_build_object(
        'ok', false,
        'status', 409,
        'error', 'Penghapusan ini akan membuat saldo stok tidak valid. Catatan tidak dihapus.'
      );
  END;

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.pos_delete_household(p_household_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  household_id uuid;
  sale_entry record;
  previous_stock integer;
  stock_delta integer;
  previous_max bigint;
  deleted_sales integer := 0;
BEGIN
  BEGIN
    LOCK TABLE public.pos_register IN SHARE ROW EXCLUSIVE MODE;

    SELECT id INTO household_id
    FROM public.households
    WHERE id = p_household_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'status', 404, 'error', 'Pelanggan tidak ditemukan.');
    END IF;

    SELECT COALESCE(MAX(sequence), 0) INTO previous_max FROM public.pos_register;

    FOR sale_entry IN
      SELECT id, day, sequence, stock
      FROM public.pos_register
      WHERE kind = 'sale' AND household_id = p_household_id
      ORDER BY sequence DESC
      FOR UPDATE
    LOOP
      SELECT COALESCE((
        SELECT stock
        FROM public.pos_register
        WHERE sequence < sale_entry.sequence
        ORDER BY sequence DESC
        LIMIT 1
      ), 0) INTO previous_stock;

      stock_delta := sale_entry.stock - previous_stock;

      UPDATE public.pos_register
      SET stock = stock - stock_delta
      WHERE sequence > sale_entry.sequence;

      DELETE FROM public.pos_register WHERE id = sale_entry.id;
      deleted_sales := deleted_sales + 1;

      UPDATE public.pos_register AS close_entry
      SET
        count = (
          SELECT COUNT(*)::integer
          FROM public.pos_register AS sale
          WHERE sale.kind = 'sale' AND sale.day = sale_entry.day
        ),
        amount = (
          SELECT COALESCE(SUM(sale.amount), 0)::bigint
          FROM public.pos_register AS sale
          WHERE sale.kind = 'sale' AND sale.day = sale_entry.day
        )
      WHERE close_entry.kind = 'close' AND close_entry.day = sale_entry.day;
    END LOOP;

    DELETE FROM public.households WHERE id = p_household_id;

    IF deleted_sales > 0 THEN
      UPDATE public.pos_register
      SET sequence = previous_max + 1
      WHERE id = (
        SELECT id
        FROM public.pos_register
        ORDER BY sequence DESC
        LIMIT 1
      );
    END IF;
  EXCEPTION
    WHEN check_violation THEN
      RETURN jsonb_build_object(
        'ok', false,
        'status', 409,
        'error', 'Penghapusan ini akan membuat saldo stok tidak valid. Pelanggan tidak dihapus.'
      );
  END;

  RETURN jsonb_build_object('ok', true, 'deletedSales', deleted_sales);
END;
$$;

REVOKE ALL ON FUNCTION public.pos_delete_register_entry(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pos_delete_household(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_delete_register_entry(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.pos_delete_household(uuid) TO service_role;
