# Recovering an interrupted assistant material save

Material writes share a durable per-assistant lock in `assistantmaterialstates`.
A verified write clears `pending`. A crash or unverified storage response retains
it: a timer cannot safely release it because an old upload could overtake a new
save. Reads remain available. The retained history is author-only and never put
in the shared attachment context or runtime file index.

Recovery is an operator task, not an agent permission. Identify the exact
assistant and environment. Confirm the originating process/request has ended and
that no CFH upload/delete for that request remains active. Read `pending.path`
through the ordinary authorized materials route and compare its SHA-256 revision
with `pending.expectedRevision` and `pending.desiredRevision`. Preserve any
unexpected bytes and examine the retained prior text before deciding a repair.
Only after storage activity has settled, clear `pending` with an atomic filter on
both `_id` and the observed `pending.token`. The next edit must reread its revision.
Never clear every pending save, clear by age alone, or restore content into an
assistant whose current author has not authorized the repair.

History stores at most ten replaced text versions per assistant, each no more
than 200 KB. Binary content is not versioned. Current file storage remains CFH;
this collection is a bounded journal, not a second knowledge library. Raw
administrative storage writes bypass this writer and must be coordinated.
