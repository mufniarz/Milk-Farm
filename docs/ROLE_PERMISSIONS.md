# Role permission intent — Milk Farm page testing

**STATUS: AWAITING APPROVAL** — draft by implementer, 20 December 2026.
Approval will be recorded here as `STATUS: APPROVED by <name> on <date>` and committed before page testing begins.

This is the intended access model, not a description of current code. It is the reference for page tests and Guide copy. If the UI or Firestore rules disagree, the disagreement is a defect. Small single-guard fixes can be made in the page pass; larger refactors are scoped separately. Rules disagreements escalate the affected page; unrelated pages may continue.

Legend: **V** = view only, **E** = view and edit/create, **—** = no access.

| Page | Action | Owner | Farm admin | Consultant | Feeder |
|---|---|---|---|---|---|
| Dashboard | View counts and quick actions | V | V | V | V |
| Feeds | View feed library and analysis | E | E | E | — |
| Feeds | Add/edit/import/delete/availability | E | E | E | — |
| Recipes | View saved recipes | E | E | E | — |
| Recipes | Open/duplicate/export/delete | E | E | E | — |
| Recipe builder | Build/calculate/save recipe or scenario | E | E | E | — |
| Scenarios | View/open/load/delete scenarios | E | E | E | — |
| Groups | View | E | E | E | — |
| Groups | Create/edit head count and active recipe | E | E | E | — |
| Inventory | View stock, use and days of cover | E | E | E | — |
| Inventory | Add item, delivery, correction | E | E | E | — |
| Inventory | Register unposted loads | E | E | — | — |
| Loading | View and enter called/loaded/refusal | E | E | E | E |
| Loading | Save draft and confirm load | E | E | E | E |
| Loading | Retry a single failure / Retry all | E | E | — | — |
| Loading | Write off, mark handled, acknowledge | E | E | — | — |
| Accuracy | View report | E | E | E | — |
| Accuracy | Export CSV | E | E | E | — |
| IOFC | View IOFC and trend | E | E | E | — |
| IOFC | Record milk/price, save, refresh snapshot | E | E | E | — |
| IOFC | Save default milk price | E | E | — | — |
| Targets | View reference and farm ranges | E | E | E | — |
| Targets | Edit/revert overrides | E | E | — | — |

## Notes

- “Retry a single failure” and “Retry all” are listed separately because they may have different gates.
- A feeder is a person who loads feed; the feeder role is limited to Dashboard and Loading.
- Owner-only farm/member management does not have a page in the current app; it is outside this test.
- Public registration creates a new farm and owner membership. Auth pages are excluded from testing.

## Approval

Pending product-owner approval before page 1 (Dashboard baseline).
