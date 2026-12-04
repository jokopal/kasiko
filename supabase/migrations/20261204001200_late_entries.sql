-- Decision #47: late entries ("transaksi susulan"). The cashier may record a sale or a
-- drawer expense with an earlier date and time (default: now). The receipt number keeps
-- the entry day's sequence, so it can never collide with a receipt already issued.
--
-- "Today" for the cashier now means: happened today OR reached the server today. A late
-- entry made this morning for yesterday stays visible, voidable and correctable all day;
-- older rows stay hidden as before. Totals (drawer, summary) still follow occurred_at.

create function public.assert_cashier_same_day(
  p_business_id uuid,
  p_occurred_at timestamptz,
  p_received_at timestamptz,
  p_at timestamptz,
  p_message text
)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_day date;
begin
  perform public.assert_plausible_device_time(p_at);
  v_day := public.business_day(p_business_id, p_at);
  if public.business_day(p_business_id, p_occurred_at) <> v_day
     and (p_received_at is null or public.business_day(p_business_id, p_received_at) <> v_day) then
    raise exception '%', p_message using errcode = '42501';
  end if;
end;
$$;

-- Internal helper: only the security definer RPCs below call it.
revoke execute on function public.assert_cashier_same_day(uuid, timestamptz, timestamptz, timestamptz, text)
  from public, anon, authenticated;

drop policy transactions_select on public.transactions;
create policy transactions_select on public.transactions
  for select to authenticated
  using (
    public.is_owner(business_id)
    or (
      public.is_cashier(business_id)
      and (
        occurred_at >= public.business_day_start(business_id)
        or received_at >= public.business_day_start(business_id)
      )
    )
  );

drop policy expenses_select on public.expenses;
create policy expenses_select on public.expenses
  for select to authenticated
  using (
    public.is_owner(business_id)
    or (
      source = 'drawer'
      and public.is_cashier(business_id)
      and (
        occurred_at >= public.business_day_start(business_id)
        or received_at >= public.business_day_start(business_id)
      )
    )
  );

create or replace function public.void_transaction(
  p_id uuid,
  p_reason text,
  p_voided_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.transactions;
  v_old jsonb;
  v_owner boolean;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_at timestamptz;
begin
  select * into v_row from public.transactions t where t.id = p_id for update;
  if not found then
    raise exception 'Transaksi tidak ditemukan' using errcode = 'P0002';
  end if;
  v_owner := public.is_owner(v_row.business_id);
  if not v_owner and not public.is_cashier(v_row.business_id) then
    raise exception 'Transaksi tidak ditemukan' using errcode = '42501';
  end if;
  v_at := case when v_owner then coalesce(p_voided_at, now()) else p_voided_at end;

  if v_row.status = 'void' then
    -- A retried offline void carries the same device timestamp: report success. Without a
    -- device timestamp (owner, online) a second void is a mistake, not a retry.
    if p_voided_at is not null and v_row.voided_at = p_voided_at then
      return public.transaction_json(v_row.id);
    end if;
    raise exception 'Data ini sudah dibatalkan' using errcode = '23514';
  end if;
  if length(v_reason) < 3 then
    raise exception 'Alasan pembatalan wajib diisi' using errcode = '23514';
  end if;
  if not v_owner then
    perform public.assert_cashier_same_day(
      v_row.business_id, v_row.occurred_at, v_row.received_at, v_at,
      'Kasir hanya bisa membatalkan data hari ini'
    );
  end if;

  v_old := to_jsonb(v_row);
  update public.transactions
  set status = 'void', void_reason = v_reason, voided_at = v_at, voided_by = auth.uid()
  where id = v_row.id
  returning * into v_row;

  if v_owner then
    insert into public.audit_log (business_id, actor_id, action, entity, entity_id, old_data, new_data)
    values (v_row.business_id, auth.uid(), 'void', 'transactions', v_row.id::text, v_old, to_jsonb(v_row));
  end if;
  return public.transaction_json(v_row.id);
end;
$$;

create or replace function public.void_expense(
  p_id uuid,
  p_reason text,
  p_voided_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.expenses;
  v_old jsonb;
  v_owner boolean;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_at timestamptz;
begin
  select * into v_row from public.expenses e where e.id = p_id for update;
  if not found then
    raise exception 'Pengeluaran tidak ditemukan' using errcode = 'P0002';
  end if;
  v_owner := public.is_owner(v_row.business_id);
  if not v_owner then
    if not public.is_cashier(v_row.business_id) then
      raise exception 'Pengeluaran tidak ditemukan' using errcode = '42501';
    end if;
    if v_row.source <> 'drawer' then
      raise exception 'Kasir hanya bisa membatalkan pengeluaran laci' using errcode = '42501';
    end if;
  end if;
  v_at := case when v_owner then coalesce(p_voided_at, now()) else p_voided_at end;

  if v_row.status = 'void' then
    if p_voided_at is not null and v_row.voided_at = p_voided_at then
      return to_jsonb(v_row);
    end if;
    raise exception 'Data ini sudah dibatalkan' using errcode = '23514';
  end if;
  if length(v_reason) < 3 then
    raise exception 'Alasan pembatalan wajib diisi' using errcode = '23514';
  end if;
  if not v_owner then
    perform public.assert_cashier_same_day(
      v_row.business_id, v_row.occurred_at, v_row.received_at, v_at,
      'Kasir hanya bisa membatalkan data hari ini'
    );
  end if;

  v_old := to_jsonb(v_row);
  update public.expenses
  set status = 'void', void_reason = v_reason, voided_at = v_at, voided_by = auth.uid()
  where id = v_row.id
  returning * into v_row;

  if v_owner then
    insert into public.audit_log (business_id, actor_id, action, entity, entity_id, old_data, new_data)
    values (v_row.business_id, auth.uid(), 'void', 'expenses', v_row.id::text, v_old, to_jsonb(v_row));
  end if;
  return to_jsonb(v_row);
end;
$$;

create or replace function public.correct_receipt(
  p_id uuid,
  p_correction jsonb,
  p_corrected_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.transactions;
  v_owner boolean;
  v_items jsonb := p_correction -> 'items';
  v_item jsonb;
  v_plate text := nullif(btrim(coalesce(p_correction ->> 'plate_number', '')), '');
  v_clean jsonb := '[]'::jsonb;
  v_name text;
  v_qty integer;
  v_price bigint;
begin
  if p_corrected_at is null then
    raise exception 'Waktu koreksi wajib diisi' using errcode = '22023';
  end if;
  select * into v_row from public.transactions t where t.id = p_id for update;
  if not found then
    raise exception 'Transaksi tidak ditemukan' using errcode = 'P0002';
  end if;
  v_owner := public.is_owner(v_row.business_id);
  if not v_owner and not public.is_cashier(v_row.business_id) then
    raise exception 'Transaksi tidak ditemukan' using errcode = '42501';
  end if;
  if v_row.status = 'void' then
    raise exception 'Transaksi sudah dibatalkan' using errcode = '23514';
  end if;
  if not v_owner then
    if not exists (
      select 1 from public.businesses b
      where b.id = v_row.business_id and b.cashier_can_edit_prices
    ) then
      raise exception 'Owner belum mengizinkan kasir mengedit nota' using errcode = '42501';
    end if;
    perform public.assert_cashier_same_day(
      v_row.business_id, v_row.occurred_at, v_row.received_at, p_corrected_at,
      'Kasir hanya bisa mengedit nota hari ini'
    );
  end if;

  -- Retry of the same correction, or an older one arriving late: nothing to do.
  if v_row.receipt_corrected_at is not null and v_row.receipt_corrected_at >= p_corrected_at then
    return;
  end if;

  if jsonb_typeof(v_items) is distinct from 'array'
    or jsonb_array_length(v_items) = 0 or jsonb_array_length(v_items) > 50 then
    raise exception 'Nota koreksi minimal satu baris' using errcode = '23514';
  end if;
  for v_item in select value from jsonb_array_elements(v_items) loop
    v_name := btrim(coalesce(v_item ->> 'name', ''));
    v_qty := (v_item ->> 'qty')::integer;
    v_price := (v_item ->> 'price')::bigint;
    if length(v_name) = 0 or length(v_name) > 60 then
      raise exception 'Nama baris nota tidak valid' using errcode = '23514';
    end if;
    if v_qty is null or v_qty < 1 or v_qty > 99 then
      raise exception 'Jumlah baris nota tidak valid' using errcode = '23514';
    end if;
    if v_price is null or v_price < 0 or v_price > 100000000 then
      raise exception 'Harga baris nota tidak valid' using errcode = '23514';
    end if;
    v_clean := v_clean || jsonb_build_array(
      jsonb_build_object('name', v_name, 'qty', v_qty, 'price', v_price)
    );
  end loop;
  if length(coalesce(v_plate, '')) > 15 then
    raise exception 'Plat nomor terlalu panjang' using errcode = '23514';
  end if;

  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, old_data, new_data)
  values (
    v_row.business_id, auth.uid(), 'correction', 'transactions', v_row.id::text,
    jsonb_build_object(
      'receipt_no', v_row.receipt_no,
      'total', v_row.total,
      'plate_number', coalesce(v_row.receipt_correction ->> 'plate_number', v_row.plate_number),
      'items', coalesce(v_row.receipt_correction -> 'items', (
        select jsonb_agg(jsonb_build_object('name', i.name_snapshot, 'qty', i.qty, 'price', i.price_snapshot)
          order by i.position)
        from public.transaction_items i
        where i.business_id = v_row.business_id and i.transaction_id = v_row.id
      ))
    ),
    jsonb_build_object(
      'receipt_no', v_row.receipt_no,
      'total', v_row.total,
      'printed_total', (select coalesce(sum((e ->> 'qty')::bigint * (e ->> 'price')::bigint), 0) from jsonb_array_elements(v_clean) e),
      'plate_number', v_plate,
      'items', v_clean
    )
  );

  update public.transactions
  set receipt_correction = jsonb_build_object('items', v_clean, 'plate_number', v_plate),
      receipt_corrected_at = p_corrected_at
  where id = v_row.id;
end;
$$;
