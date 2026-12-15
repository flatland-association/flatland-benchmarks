# Flatland Benchmarks Administrator's Guide

> [!NOTE]  
> Documentation for technical platform admins.

## Submission deadline

A benchmark (a "Round" in the `COMPETITION` setup) can have a submission deadline, `benchmarks.deadline` (a
timestamp with time zone; `NULL` = no deadline). Once it has passed:

- the backend refuses new submissions from non-admins (`POST /submissions` and `POST /submissions/skip_enqueue`
  answer 410 "Submission deadline has passed."); admins can still submit;
- the frontend shows "Submit solution" disabled for non-admins, under a note that the deadline has passed and new
  submissions are no longer accepted; admins keep the button enabled, with a note that they can still submit.

No migration sets a deadline; set it per deployment on its database, e.g. for the end of 29 June 2026 AoE:

```sql
UPDATE benchmarks SET deadline = '2026-06-30T12:00:00Z' WHERE id = '<benchmark id>';
```

Reopen a benchmark with `deadline = NULL`.
