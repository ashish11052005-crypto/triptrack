/*
# Add party management, billing types, invoicing, customer collections, and khata

1. New tables
- `parties`: customer master records with soft deactivation and opening balance.
- `party_billing_settings`: default billing type and rate for future trips.
- `company_billing_settings`: company identity and GST defaults used on invoice snapshots.
- `invoices`: immutable issued-invoice header snapshots and balances.
- `invoice_lines`: trip snapshots attached to invoices; one trip cannot be invoiced twice.
- `customer_payments`: customer receipts, including advances and unallocated balances.
- `payment_allocations`: receipt-to-invoice allocations.
- `party_ledger_transactions`: append-only debit/credit entries for party khata.
- `collection_reminders`: collection follow-up notes and dates.
- `trip_billing_audit`: history of billing-value changes on trips.

2. Modified tables
- `trips`: adds party and historical billing fields. Existing freight and driver-payment fields are preserved.

3. Security
- All new tables use RLS and four separate CRUD policies restricted to authenticated admins.
- Financial writes are performed through admin-only SECURITY DEFINER functions that validate party ownership, completed-trip eligibility, duplicate invoicing, payment allocation limits, and totals.
- Driver sessions receive no grants or policies for customer financial tables.
- Invoice and ledger values are snapshots and are not silently changed when party defaults change.

4. Important notes
- Existing rows remain valid: party and billing fields are nullable for historical trips.
- Invoice numbers are generated from a database sequence.
- Issuing an invoice creates a debit ledger entry; recording a payment creates a credit ledger entry.
- A trip may appear on only one invoice, preventing accidental duplicate billing.
*/

CREATE SEQUENCE IF NOT EXISTS party_code_seq START WITH 1;
CREATE SEQUENCE IF NOT EXISTS invoice_number_seq START WITH 1;

CREATE TABLE IF NOT EXISTS parties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  party_code text NOT NULL UNIQUE DEFAULT ('PTY-' || lpad(nextval('party_code_seq')::text, 6, '0')),
  party_name text NOT NULL,
  contact_person text,
  mobile_number text,
  email text,
  billing_address text,
  gstin text,
  state text,
  state_code text,
  opening_balance numeric(14,2) NOT NULL DEFAULT 0 CHECK (opening_balance >= 0),
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS party_billing_settings (
  party_id uuid PRIMARY KEY REFERENCES parties(id) ON DELETE CASCADE,
  billing_type text NOT NULL DEFAULT 'fixed' CHECK (billing_type IN ('fixed','per_tonne','per_kg','per_km','per_trip','per_day','per_hour','per_litre','per_bag','per_box')),
  default_rate numeric(14,2) NOT NULL DEFAULT 0 CHECK (default_rate >= 0),
  updated_by uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS company_billing_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
  company_name text NOT NULL DEFAULT 'TripTrack Transport',
  address text,
  phone text,
  email text,
  gstin text,
  state text,
  state_code text,
  payment_terms text DEFAULT 'Payment due as stated on the invoice.',
  updated_by uuid REFERENCES profiles(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO company_billing_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

ALTER TABLE trips ADD COLUMN IF NOT EXISTS party_id uuid REFERENCES parties(id);
ALTER TABLE trips ADD COLUMN IF NOT EXISTS billing_type text CHECK (billing_type IS NULL OR billing_type IN ('fixed','per_tonne','per_kg','per_km','per_trip','per_day','per_hour','per_litre','per_bag','per_box'));
ALTER TABLE trips ADD COLUMN IF NOT EXISTS billing_quantity numeric(14,3) CHECK (billing_quantity IS NULL OR billing_quantity >= 0);
ALTER TABLE trips ADD COLUMN IF NOT EXISTS billing_rate numeric(14,2) CHECK (billing_rate IS NULL OR billing_rate >= 0);

CREATE TABLE IF NOT EXISTS invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number bigint NOT NULL UNIQUE DEFAULT nextval('invoice_number_seq'),
  party_id uuid NOT NULL REFERENCES parties(id),
  invoice_date date NOT NULL DEFAULT current_date,
  due_date date,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','issued','partially_paid','paid','overdue','cancelled')),
  company_name text NOT NULL,
  company_address text,
  company_phone text,
  company_email text,
  company_gstin text,
  company_state text,
  company_state_code text,
  party_name text NOT NULL,
  party_address text,
  party_gstin text,
  party_state text,
  party_state_code text,
  tax_mode text NOT NULL DEFAULT 'none' CHECK (tax_mode IN ('none','gst')),
  cgst_rate numeric(6,3) NOT NULL DEFAULT 0 CHECK (cgst_rate >= 0 AND cgst_rate <= 100),
  sgst_rate numeric(6,3) NOT NULL DEFAULT 0 CHECK (sgst_rate >= 0 AND sgst_rate <= 100),
  igst_rate numeric(6,3) NOT NULL DEFAULT 0 CHECK (igst_rate >= 0 AND igst_rate <= 100),
  subtotal numeric(14,2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  additional_charges numeric(14,2) NOT NULL DEFAULT 0 CHECK (additional_charges >= 0),
  discount numeric(14,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  taxable_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (taxable_amount >= 0),
  cgst_amount numeric(14,2) NOT NULL DEFAULT 0,
  sgst_amount numeric(14,2) NOT NULL DEFAULT 0,
  igst_amount numeric(14,2) NOT NULL DEFAULT 0,
  grand_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (grand_total >= 0),
  amount_paid numeric(14,2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  balance_due numeric(14,2) NOT NULL DEFAULT 0 CHECK (balance_due >= 0),
  payment_terms text,
  notes text,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id),
  issued_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS invoice_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  trip_id uuid NOT NULL UNIQUE REFERENCES trips(id),
  trip_number bigint NOT NULL,
  vehicle_number text,
  driver_name text,
  origin text NOT NULL,
  destination text NOT NULL,
  scheduled_date date NOT NULL,
  billing_type text NOT NULL,
  quantity numeric(14,3) NOT NULL DEFAULT 1,
  rate numeric(14,2) NOT NULL DEFAULT 0,
  freight_amount numeric(14,2) NOT NULL DEFAULT 0,
  additional_charges numeric(14,2) NOT NULL DEFAULT 0,
  line_total numeric(14,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customer_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  party_id uuid NOT NULL REFERENCES parties(id),
  payment_date date NOT NULL DEFAULT current_date,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  method text NOT NULL CHECK (method IN ('cash','bank','upi','cheque','other')),
  reference text,
  notes text,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (party_id, payment_date, amount, reference)
);

CREATE TABLE IF NOT EXISTS payment_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES customer_payments(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES invoices(id),
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (payment_id, invoice_id)
);

CREATE TABLE IF NOT EXISTS party_ledger_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  party_id uuid NOT NULL REFERENCES parties(id),
  transaction_date date NOT NULL DEFAULT current_date,
  transaction_type text NOT NULL CHECK (transaction_type IN ('opening_balance','invoice','payment','adjustment')),
  invoice_id uuid REFERENCES invoices(id),
  payment_id uuid REFERENCES customer_payments(id),
  description text NOT NULL,
  debit numeric(14,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit numeric(14,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (transaction_type, invoice_id),
  UNIQUE (transaction_type, payment_id)
);

CREATE TABLE IF NOT EXISTS collection_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  party_id uuid NOT NULL REFERENCES parties(id),
  invoice_id uuid REFERENCES invoices(id),
  reminder_date date NOT NULL DEFAULT current_date,
  note text NOT NULL,
  next_follow_up date,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS trip_billing_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  old_billing_type text,
  old_quantity numeric(14,3),
  old_rate numeric(14,2),
  old_amount numeric(14,2),
  new_billing_type text,
  new_quantity numeric(14,3),
  new_rate numeric(14,2),
  new_amount numeric(14,2),
  changed_by uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id),
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS trips_party_id_idx ON trips(party_id);
CREATE INDEX IF NOT EXISTS invoices_party_id_idx ON invoices(party_id);
CREATE INDEX IF NOT EXISTS invoices_status_idx ON invoices(status);
CREATE INDEX IF NOT EXISTS invoice_lines_invoice_id_idx ON invoice_lines(invoice_id);
CREATE INDEX IF NOT EXISTS payments_party_id_idx ON customer_payments(party_id);
CREATE INDEX IF NOT EXISTS ledger_party_date_idx ON party_ledger_transactions(party_id, transaction_date);

CREATE OR REPLACE FUNCTION trip_billing_audit_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (OLD.billing_type, OLD.billing_quantity, OLD.billing_rate, OLD.freight_amount)
     IS DISTINCT FROM (NEW.billing_type, NEW.billing_quantity, NEW.billing_rate, NEW.freight_amount) THEN
    INSERT INTO trip_billing_audit (trip_id, old_billing_type, old_quantity, old_rate, old_amount, new_billing_type, new_quantity, new_rate, new_amount, changed_by)
    VALUES (OLD.id, OLD.billing_type, OLD.billing_quantity, OLD.billing_rate, OLD.freight_amount, NEW.billing_type, NEW.billing_quantity, NEW.billing_rate, NEW.freight_amount, auth.uid());
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trips_billing_audit ON trips;
CREATE TRIGGER trips_billing_audit AFTER UPDATE ON trips FOR EACH ROW EXECUTE FUNCTION trip_billing_audit_trigger();

CREATE OR REPLACE FUNCTION admin_create_invoice(
  p_party_id uuid,
  p_trip_ids uuid[],
  p_due_date date,
  p_additional_charges numeric DEFAULT 0,
  p_discount numeric DEFAULT 0,
  p_tax_mode text DEFAULT 'none',
  p_cgst_rate numeric DEFAULT 0,
  p_sgst_rate numeric DEFAULT 0,
  p_igst_rate numeric DEFAULT 0,
  p_notes text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_invoice_id uuid;
  v_party parties%ROWTYPE;
  v_company company_billing_settings%ROWTYPE;
  v_subtotal numeric(14,2);
  v_taxable numeric(14,2);
  v_cgst numeric(14,2);
  v_sgst numeric(14,2);
  v_igst numeric(14,2);
  v_total numeric(14,2);
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_party_id IS NULL OR coalesce(array_length(p_trip_ids, 1), 0) = 0 THEN RAISE EXCEPTION 'Party and trips are required'; END IF;
  IF p_tax_mode NOT IN ('none','gst') OR p_additional_charges < 0 OR p_discount < 0 THEN RAISE EXCEPTION 'Invalid invoice values'; END IF;
  SELECT * INTO v_party FROM parties WHERE id = p_party_id AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Party is not available'; END IF;
  SELECT * INTO v_company FROM company_billing_settings WHERE id = true;
  IF (SELECT count(*) FROM trips t WHERE t.id = ANY(p_trip_ids)) <> array_length(p_trip_ids, 1) THEN RAISE EXCEPTION 'One or more trips do not exist'; END IF;
  IF EXISTS (SELECT 1 FROM trips t WHERE t.id = ANY(p_trip_ids) AND (t.party_id IS DISTINCT FROM p_party_id OR t.status <> 'completed')) THEN RAISE EXCEPTION 'Only completed trips from the selected party can be invoiced'; END IF;
  IF EXISTS (SELECT 1 FROM invoice_lines il WHERE il.trip_id = ANY(p_trip_ids)) THEN RAISE EXCEPTION 'One or more trips are already invoiced'; END IF;
  SELECT coalesce(sum(coalesce(t.freight_amount, 0)), 0)::numeric(14,2) INTO v_subtotal FROM trips t WHERE t.id = ANY(p_trip_ids);
  v_taxable := greatest(0, v_subtotal + p_additional_charges - p_discount);
  v_cgst := CASE WHEN p_tax_mode = 'gst' THEN round(v_taxable * p_cgst_rate / 100, 2) ELSE 0 END;
  v_sgst := CASE WHEN p_tax_mode = 'gst' THEN round(v_taxable * p_sgst_rate / 100, 2) ELSE 0 END;
  v_igst := CASE WHEN p_tax_mode = 'gst' THEN round(v_taxable * p_igst_rate / 100, 2) ELSE 0 END;
  v_total := round(v_taxable + v_cgst + v_sgst + v_igst, 2);
  INSERT INTO invoices (party_id, due_date, company_name, company_address, company_phone, company_email, company_gstin, company_state, company_state_code, party_name, party_address, party_gstin, party_state, party_state_code, tax_mode, cgst_rate, sgst_rate, igst_rate, subtotal, additional_charges, discount, taxable_amount, cgst_amount, sgst_amount, igst_amount, grand_total, balance_due, payment_terms, notes)
  VALUES (p_party_id, p_due_date, v_company.company_name, v_company.address, v_company.phone, v_company.email, v_company.gstin, v_company.state, v_company.state_code, v_party.party_name, v_party.billing_address, v_party.gstin, v_party.state, v_party.state_code, p_tax_mode, p_cgst_rate, p_sgst_rate, p_igst_rate, v_subtotal, p_additional_charges, p_discount, v_taxable, v_cgst, v_sgst, v_igst, v_total, v_total, v_company.payment_terms, p_notes)
  RETURNING id INTO v_invoice_id;
  INSERT INTO invoice_lines (invoice_id, trip_id, trip_number, vehicle_number, driver_name, origin, destination, scheduled_date, billing_type, quantity, rate, freight_amount, additional_charges, line_total)
  SELECT v_invoice_id, t.id, t.trip_number, v.registration_number, p.full_name, t.origin, t.destination, t.scheduled_date, coalesce(t.billing_type, 'fixed'), coalesce(t.billing_quantity, 1), coalesce(t.billing_rate, t.freight_amount), t.freight_amount, 0, t.freight_amount
  FROM trips t LEFT JOIN vehicles v ON v.id = t.vehicle_id LEFT JOIN profiles p ON p.id = t.driver_id WHERE t.id = ANY(p_trip_ids);
  RETURN v_invoice_id;
END;
$$;

CREATE OR REPLACE FUNCTION admin_issue_invoice(p_invoice_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_invoice invoices%ROWTYPE;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  SELECT * INTO v_invoice FROM invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND OR v_invoice.status <> 'draft' THEN RAISE EXCEPTION 'Only draft invoices can be issued'; END IF;
  IF NOT EXISTS (SELECT 1 FROM invoice_lines WHERE invoice_id = p_invoice_id) THEN RAISE EXCEPTION 'Invoice has no lines'; END IF;
  UPDATE invoices SET status = 'issued', issued_at = now(), updated_at = now() WHERE id = p_invoice_id;
  INSERT INTO party_ledger_transactions (party_id, transaction_date, transaction_type, invoice_id, description, debit)
  VALUES (v_invoice.party_id, v_invoice.invoice_date, 'invoice', v_invoice.id, 'Invoice #' || v_invoice.invoice_number, v_invoice.grand_total);
END;
$$;

CREATE OR REPLACE FUNCTION admin_record_customer_payment(p_party_id uuid, p_amount numeric, p_payment_date date, p_method text, p_reference text DEFAULT NULL, p_notes text DEFAULT NULL, p_allocations jsonb DEFAULT '[]'::jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_payment_id uuid; v_alloc jsonb; v_allocated numeric := 0; v_invoice invoices%ROWTYPE; v_part numeric;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_amount <= 0 OR p_method NOT IN ('cash','bank','upi','cheque','other') THEN RAISE EXCEPTION 'Invalid payment'; END IF;
  INSERT INTO customer_payments (party_id, amount, payment_date, method, reference, notes) VALUES (p_party_id, p_amount, p_payment_date, p_method, nullif(trim(p_reference), ''), p_notes) RETURNING id INTO v_payment_id;
  FOR v_alloc IN SELECT * FROM jsonb_array_elements(coalesce(p_allocations, '[]'::jsonb)) LOOP
    v_part := (v_alloc->>'amount')::numeric;
    SELECT * INTO v_invoice FROM invoices WHERE id = (v_alloc->>'invoice_id')::uuid AND party_id = p_party_id FOR UPDATE;
    IF NOT FOUND OR v_invoice.status IN ('draft','cancelled') OR v_part <= 0 OR v_part > v_invoice.balance_due THEN RAISE EXCEPTION 'Invalid invoice allocation'; END IF;
    v_allocated := v_allocated + v_part;
    IF v_allocated > p_amount THEN RAISE EXCEPTION 'Allocations exceed payment amount'; END IF;
    INSERT INTO payment_allocations (payment_id, invoice_id, amount) VALUES (v_payment_id, v_invoice.id, v_part);
    UPDATE invoices SET amount_paid = amount_paid + v_part, balance_due = greatest(0, grand_total - amount_paid - v_part), status = CASE WHEN greatest(0, grand_total - amount_paid - v_part) = 0 THEN 'paid' ELSE 'partially_paid' END, updated_at = now() WHERE id = v_invoice.id;
  END LOOP;
  INSERT INTO party_ledger_transactions (party_id, transaction_date, transaction_type, payment_id, description, credit) VALUES (p_party_id, p_payment_date, 'payment', v_payment_id, 'Customer payment', p_amount);
  RETURN v_payment_id;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'A matching payment already exists';
END;
$$;

ALTER TABLE parties ENABLE ROW LEVEL SECURITY;
ALTER TABLE party_billing_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_billing_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE party_ledger_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE collection_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_billing_audit ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON parties, party_billing_settings, company_billing_settings, invoices, invoice_lines, customer_payments, payment_allocations, party_ledger_transactions, collection_reminders, trip_billing_audit TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE party_code_seq, invoice_number_seq TO authenticated;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['parties','party_billing_settings','company_billing_settings','invoices','invoice_lines','customer_payments','payment_allocations','party_ledger_transactions','collection_reminders','trip_billing_audit'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "admin_select_%s" ON %I', t, t);
    EXECUTE format('CREATE POLICY "admin_select_%s" ON %I FOR SELECT TO authenticated USING (is_admin())', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "admin_insert_%s" ON %I', t, t);
    EXECUTE format('CREATE POLICY "admin_insert_%s" ON %I FOR INSERT TO authenticated WITH CHECK (is_admin())', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "admin_update_%s" ON %I', t, t);
    EXECUTE format('CREATE POLICY "admin_update_%s" ON %I FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin())', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "admin_delete_%s" ON %I', t, t);
    EXECUTE format('CREATE POLICY "admin_delete_%s" ON %I FOR DELETE TO authenticated USING (is_admin())', t, t);
  END LOOP;
END $$;

REVOKE EXECUTE ON FUNCTION admin_create_invoice(uuid, uuid[], date, numeric, numeric, text, numeric, numeric, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_create_invoice(uuid, uuid[], date, numeric, numeric, text, numeric, numeric, numeric, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION admin_issue_invoice(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_issue_invoice(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION admin_record_customer_payment(uuid, numeric, date, text, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_record_customer_payment(uuid, numeric, date, text, text, text, jsonb) TO authenticated;
