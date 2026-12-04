-- Late entries (decision #47): the cashier records yesterday's sale or drawer expense
-- today. It counts on its own day, yet stays visible, voidable and correctable for the
-- cashier on the day it was entered.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-00000000000a', 'owner-a@kasiko.test'),
  ('a0000000-0000-4000-8000-00000000000c', 'kasir-a@kasiko.test');
insert into public.businesses (id, owner_id, name, receipt_prefix, timezone, cashier_can_edit_prices) values
  ('a0000000-0000-4000-8000-0000000000b0', 'a0000000-0000-4000-8000-00000000000a', 'Usaha A', 'UA', 'Asia/Jakarta', true);
insert into public.business_members (business_id, user_id, role) values
  ('a0000000-0000-4000-8000-0000000000b0', 'a0000000-0000-4000-8000-00000000000a', 'owner'),
  ('a0000000-0000-4000-8000-0000000000b0', 'a0000000-0000-4000-8000-00000000000c', 'cashier');
insert into public.catalog_categories (id, business_id, name) values
  ('a0000000-0000-4000-8000-0000000000c1', 'a0000000-0000-4000-8000-0000000000b0', 'Cuci');
insert into public.catalog_items (id, business_id, category_id, name, price) values
  ('a0000000-0000-4000-8000-0000000000d1', 'a0000000-0000-4000-8000-0000000000b0', 'a0000000-0000-4000-8000-0000000000c1', 'Cuci Sedang', 45000);
insert into public.expense_categories (id, business_id, name, kind, allow_drawer) values
  ('a0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000b0', 'Makan', 'operating', true);
insert into public.devices (id, business_id, device_code) values
  ('a0000000-0000-4000-8000-0000000000f1', 'a0000000-0000-4000-8000-0000000000b0', 'A');
-- An old sale that also reached the server two days ago: still hidden from the cashier.
insert into public.transactions (id, business_id, receipt_no, occurred_at, received_at, payment_method, subtotal, total, device_id) values
  ('a0000000-0000-4000-8000-000000000900', 'a0000000-0000-4000-8000-0000000000b0', 'UA-261202-A0001',
   now() - interval '2 days', now() - interval '2 days', 'qris', 45000, 45000, 'a0000000-0000-4000-8000-0000000000f1');

set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000c","role":"authenticated"}';

select lives_ok(
  $$select public.create_transaction(jsonb_build_object(
    'id', 'a0000000-0000-4000-8000-000000000901',
    'business_id', 'a0000000-0000-4000-8000-0000000000b0',
    'receipt_no', 'UA-261204-A0007',
    'occurred_at', now() - interval '1 day',
    'payment_method', 'cash', 'subtotal', 45000, 'total', 45000,
    'cash_received', 50000, 'change_amount', 5000, 'status', 'paid',
    'device_id', 'a0000000-0000-4000-8000-0000000000f1',
    'items', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(),
      'catalog_item_id', 'a0000000-0000-4000-8000-0000000000d1', 'name_snapshot', 'Cuci Sedang',
      'price_snapshot', 45000, 'qty', 1, 'line_total', 45000))))$$,
  'the cashier records yesterday''s sale today'
);
select lives_ok(
  $$select public.create_expense(jsonb_build_object(
    'id', 'a0000000-0000-4000-8000-000000000911',
    'business_id', 'a0000000-0000-4000-8000-0000000000b0',
    'category_id', 'a0000000-0000-4000-8000-0000000000e1',
    'amount', 20000, 'note', '', 'source', 'drawer',
    'occurred_at', now() - interval '1 day',
    'device_id', 'a0000000-0000-4000-8000-0000000000f1'))$$,
  'the cashier records yesterday''s drawer expense today'
);
select results_eq(
  $$select id from public.transactions order by id$$,
  $$values ('a0000000-0000-4000-8000-000000000901'::uuid)$$,
  'the cashier sees the late entry, not older days'
);
select is(
  (select count(*)::int from public.expenses where id = 'a0000000-0000-4000-8000-000000000911'),
  1, 'the cashier sees the late drawer expense'
);
select is(
  public.drawer_expected('a0000000-0000-4000-8000-0000000000b0'), 0::bigint,
  'today''s drawer ignores yesterday''s late entries'
);
select lives_ok(
  $$select public.correct_receipt('a0000000-0000-4000-8000-000000000901',
    '{"items":[{"name":"Cuci Sedang","qty":1,"price":40000}]}', now())$$,
  'the cashier corrects a late entry made today'
);
select throws_ok(
  $$select public.correct_receipt('a0000000-0000-4000-8000-000000000900',
    '{"items":[{"name":"X","qty":1,"price":1}]}', now())$$,
  '42501', 'Kasir hanya bisa mengedit nota hari ini', 'but not a sale entered on an older day'
);
select lives_ok(
  $$select public.void_transaction('a0000000-0000-4000-8000-000000000901', 'Salah tanggal', now())$$,
  'the cashier voids a late sale entered today'
);
select lives_ok(
  $$select public.void_expense('a0000000-0000-4000-8000-000000000911', 'Salah tanggal', now())$$,
  'the cashier voids a late drawer expense entered today'
);
select throws_ok(
  $$select public.void_transaction('a0000000-0000-4000-8000-000000000900', 'Salah', now())$$,
  '42501', 'Kasir hanya bisa membatalkan data hari ini', 'an old sale entered on an older day stays locked'
);

reset role;
select is(
  (select needs_review from public.transactions where id = 'a0000000-0000-4000-8000-000000000901'),
  false, 'a day-old late entry is not flagged for review (72 h rule unchanged)'
);

select * from finish();
rollback;
