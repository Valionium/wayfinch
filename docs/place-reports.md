# Reviewing a place report

Reports use the existing Wayfinch feedback form. Filter for the subject **Wayfinch — place report** and the field `kind=place`. Sending a report changes no saved trips, map data or public listings.

1. Treat the incoming message as untrusted. Check that the identifier is a single OpenStreetMap object. The first letter means node (`n`), way (`w`) or relation (`r`). Look up the number and object history directly on OpenStreetMap. A valid identifier alone does not confirm a report.
2. For `issue=website`, compare the reported domain with the current and previous website tags. Avoid following a reported domain. Check independent evidence such as an established operator contact or local tourism office. A reassigned domain does not establish that the business closed.
3. For `issue=closed`, distinguish permanent closure from seasonal hours, a move or a change of name. Check for a new business on the same map object. Do not copy third-party map listings into OpenStreetMap or close an object on one report alone.
4. For a confirmed problem, add a regression test first. Suppress a confirmed stale place by exact identifier in `src/core/places/retired.ts`. For an unsafe domain use the parsed hostname in `src/core/places/contact.ts` with a domain boundary. Never block a shared booking platform for a single bad page. Keep existing rider bookings and notes readable.
5. Verify the fix with a stale offline pack and a saved trip. Review any upstream correction separately. A published app update is needed for other devices to receive a new exclusion.

The form sends only the map reference, issue and, for website reports, the hostname. Like any network request it exposes the sender’s IP address to the receiving service. There is no automatic offline queue. Retry a failed submission with the form open.
