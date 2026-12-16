# Municipal Head migration notes

## What changed in the app
- Role `barangay_head` is now `municipal_head` ("Municipal Head"). Old accounts that still store `barangay_head` are read as Municipal Head, so nobody is locked out.
- Role `driver` keeps its stored id but is labelled "Waste Collector" everywhere.
- Teams removed (types, Users page, schedule form, dashboards, records, reports, CSV). Villanueva has one truck.
- Schedules now carry `collectorIds` / `collectorNames` (assigned waste collectors). Old schedules that only had `team` show as "Unassigned" until a collector is assigned.
- Municipal Head: sees all concerns (no barangay filter), adds/edits schedules and assigns collectors, and can press "Assign Collectors" on a concern to dispatch a collection (concern moves to In Review).
- Collectors see "My assignments" (schedules they are assigned to) or "All collections".
- Admin: Users page has no team or barangay fields; dashboard shows Collector Workload.

## Firebase changes you must make (rules are not in the zip)
1. Anywhere your Firestore rules check `role == 'barangay_head'`, also allow `'municipal_head'` (existing accounts keep the old value until edited).
2. Municipal Head needs: read all `concerns` (not only one area), create/update `schedules`, and read `users` where `role == 'driver'` (to list collectors).
3. Drivers still only need `updateDoc` on `schedules` for `status`.
4. The SMS backend (Cloud Function / gateway) that routes texts by `smsDeviceId` must look up role `municipal_head` (and old `barangay_head` until migrated) and no longer rely on the user's `barangay` field. Concerns it writes can use `area: 'Villanueva'` or the resident's barangay.
5. `residents` documents still get a `barangay` field from "Verify sender" (taken from the concern's area).
