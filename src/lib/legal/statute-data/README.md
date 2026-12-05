Official section headings, one entry per Act, in `index.json`.
Rebuild with `python3 scripts/fetch-india-code.py` (reads indiacode.gov.in, the official database, and stops if an Act looks incomplete).
To add an Act, add its India Code `act_id` to the table at the top of that script. The Constitution is not loaded: India Code holds it only as a PDF, whose layout `scripts/build-statute.mjs` does not read reliably.
