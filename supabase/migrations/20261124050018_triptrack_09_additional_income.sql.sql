/*
# TripTrack: additional trip income

1. Plain-English explanation
   A trip can earn money beyond the base freight (e.g. loading charges billed to
   the customer). Adds an `additional_income` column to trips. Trip Income is
   then Freight + Additional Income everywhere in the app.

2. Modified tables
   - `trips`: + `additional_income` (numeric, default 0, cannot be negative).

3. Security
   - Column is covered by existing trips policies (admin writes, driver reads
     own trips). No policy changes.
*/

ALTER TABLE public.trips
  ADD COLUMN IF NOT EXISTS additional_income numeric(12,2) NOT NULL DEFAULT 0
    CHECK (additional_income >= 0);
