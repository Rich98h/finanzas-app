#!/usr/bin/env python
"""
One-shot backfill de la tabla tipos_cambio desde una fecha inicial hasta hoy.
Idempotente via UPSERT.

Uso:
    python scripts/backfill_tipos_cambio.py [YYYY-MM-DD]

Default fecha inicial: 2025-01-01

Requiere env vars: SUPABASE_URL, SUPABASE_KEY (service_role), BCCR_TOKEN, BCCR_EMAIL.
"""
import os
import sys
from datetime import date

# Append (no insert) for supabase package shadowing reasons
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def _check_env():
    missing = [v for v in ("SUPABASE_URL", "SUPABASE_KEY", "BCCR_TOKEN", "BCCR_EMAIL") if not os.getenv(v)]
    if missing:
        print(f"ERROR: missing env vars: {', '.join(missing)}")
        sys.exit(1)


def main():
    _check_env()

    # Parse fecha inicial
    if len(sys.argv) > 1:
        try:
            start = date.fromisoformat(sys.argv[1])
        except ValueError:
            print(f"ERROR: invalid date format. Use YYYY-MM-DD.")
            sys.exit(2)
    else:
        start = date(2025, 1, 1)

    end = date.today()
    if end < start:
        print(f"ERROR: start ({start}) is after today ({end})")
        sys.exit(1)

    import tipos_cambio_store as tcs

    print(f"Fetching BCCR rates from {start} to {end}...")
    rates = tcs.fetch_rates_bccr(start, end)
    print(f"  -> Fetched {len(rates)} rates")

    if not rates:
        print("WARNING: no rates returned. Check BCCR credentials and network.")
        sys.exit(1)

    print(f"Inserting into tipos_cambio (UPSERT)...")
    n = tcs.insertar_rates(rates)
    print(f"OK: {len(rates)} rates fetched, {n} rates upserted in DB")


if __name__ == "__main__":
    main()
