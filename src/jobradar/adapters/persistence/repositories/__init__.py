"""Queries the use cases run, one module per concern.

No repository port in front of them: Postgres is not going to be swapped, and
an in-memory fake would not reproduce ON CONFLICT nor the constraints
(IMPLEMENTATION.md §3). Tests run them against a real Postgres.
"""
