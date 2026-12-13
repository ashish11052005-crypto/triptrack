/*
# TripTrack: Fix party_ledger_transactions payment unique constraint

The previous migration added UNIQUE(transaction_type, payment_id) on
party_ledger_transactions. This prevents recording a second payment for a
different party (NULL payment_id also counts once). The constraint is too
broad — only the invoice debit entry genuinely needs uniqueness.

Changes:
- Drop the overly-broad UNIQUE(transaction_type, payment_id) constraint.
- Keep UNIQUE(transaction_type, invoice_id) so the same invoice cannot create
  two debit entries.
- Payment entries are uniquely identified by their payment_id FK and do not
  require a compound uniqueness constraint at the transaction level.

Additive / safe: no data removed.
*/

-- Remove the payment-side unique constraint that blocks multiple payments
ALTER TABLE public.party_ledger_transactions
  DROP CONSTRAINT IF EXISTS party_ledger_transactions_transaction_type_payment_id_key;

-- Keep the invoice-side constraint intact (it was already created as part of the
-- previous migration; this statement is a no-op if it already exists).
-- Name varies by Postgres version so we also attempt by convention:
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'party_ledger_transactions_transaction_type_invoice_id_key'
      AND conrelid = 'public.party_ledger_transactions'::regclass
  ) THEN
    ALTER TABLE public.party_ledger_transactions
      ADD CONSTRAINT party_ledger_transactions_transaction_type_invoice_id_key
      UNIQUE (transaction_type, invoice_id);
  END IF;
END $$;
