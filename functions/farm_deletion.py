"""Scheduled hard deletion for farms whose 30-day restore window has closed.

Owner-requested farm deletion first enters a restorable state in
``team.request_farm_deletion``: access is revoked, billing is canceled and the
farm document keeps the data plus ``deletionScheduledAt``. This job purges only
farms that are still due after that window. It claims the purge atomically, so
a restore that commits before the claim prevents deletion; once claimed, the
farm can no longer be restored.

This is separate from the 24-month dormant-data deletion job (not implemented).
"""
import datetime as dt
import logging

from firebase_admin import firestore
from firebase_functions import options, scheduler_fn

from billing import BillingCancellationError, cancel_billing_for_farm

logger = logging.getLogger(__name__)
_DELETE_BATCH_SIZE = 400


def _as_utc(value):
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=dt.timezone.utc)
    return value.astimezone(dt.timezone.utc)


def _claim_due_farm(db, farm_id, now):
    """Atomically mark a due farm as purging. Returns None when not due."""
    farm_ref = db.collection("farms").document(farm_id)

    @firestore.transactional
    def apply(transaction):
        snapshot = farm_ref.get(transaction=transaction)
        if not snapshot.exists:
            return None
        farm = snapshot.to_dict() or {}
        scheduled = _as_utc(farm.get("deletionScheduledAt"))
        if scheduled is None or scheduled > now:
            return None
        if not farm.get("deletionPurgeStartedAt"):
            transaction.update(farm_ref, {"deletionPurgeStartedAt": now})
        return farm

    return apply(db.transaction())


def _delete_farm_query(db, collection_name, farm_id):
    deleted = 0
    while True:
        snapshots = list(
            db.collection(collection_name)
            .where("farmId", "==", farm_id)
            .limit(_DELETE_BATCH_SIZE)
            .stream()
        )
        if not snapshots:
            return deleted
        batch = db.batch()
        for snapshot in snapshots:
            batch.delete(snapshot.reference)
        batch.commit()
        deleted += len(snapshots)


def _clear_user_farm_references(db, farm_id):
    cleared = 0
    while True:
        snapshots = list(
            db.collection("users")
            .where("farmId", "==", farm_id)
            .limit(_DELETE_BATCH_SIZE)
            .stream()
        )
        if not snapshots:
            return cleared
        batch = db.batch()
        for snapshot in snapshots:
            batch.update(snapshot.reference, {"farmId": ""})
        batch.commit()
        cleared += len(snapshots)


def hard_delete_farm(db, farm_id, now=None):
    """Purge a due, still-pending farm. Returns counts or a skip reason."""
    now = now or dt.datetime.now(dt.timezone.utc)
    claimed = _claim_due_farm(db, farm_id, now)
    if claimed is None:
        return {"deleted": False, "reason": "not_due"}
    try:
        cancel_billing_for_farm(db, farm_id)
    except BillingCancellationError as exc:
        return {"deleted": False, "reason": "billing", "error": str(exc)}

    members_deleted = _delete_farm_query(db, "farmMembers", farm_id)
    invitations_deleted = _delete_farm_query(db, "invitations", farm_id)
    transfers_deleted = _delete_farm_query(
        db, "ownershipTransfers", farm_id
    )
    analytics_deleted = _delete_farm_query(db, "analyticsEvents", farm_id)
    profiles_cleared = _clear_user_farm_references(db, farm_id)
    subcollection_docs_deleted = db.recursive_delete(
        db.collection("farms").document(farm_id)
    )
    return {
        "deleted": True,
        "farmId": farm_id,
        "farmMembersDeleted": members_deleted,
        "invitationsDeleted": invitations_deleted,
        "ownershipTransfersDeleted": transfers_deleted,
        "analyticsEventsDeleted": analytics_deleted,
        "profilesCleared": profiles_cleared,
        "subcollectionDocsDeleted": subcollection_docs_deleted,
    }


@scheduler_fn.on_schedule(
    schedule="every 6 hours",
    timezone=scheduler_fn.Timezone("Etc/UTC"),
    region="europe-west1",
    memory=options.MemoryOption.MB_256,
    timeout_sec=540,
)
def farm_deletion_job(event):
    """Purge farms whose 30-day restore window has closed."""
    db = firestore.client()
    now = dt.datetime.now(dt.timezone.utc)
    due = list(
        db.collection("farms")
        .where("deletionScheduledAt", "<=", now)
        .stream()
    )
    deleted = []
    errors = []
    for snapshot in due:
        farm_id = snapshot.id
        try:
            outcome = hard_delete_farm(db, farm_id, now=now)
        except Exception as exc:
            logger.exception("Farm deletion job failed for %s", farm_id)
            errors.append({"farmId": farm_id, "error": str(exc)})
            continue
        if outcome.get("deleted"):
            deleted.append(farm_id)
        else:
            reason = outcome.get("error") or outcome.get("reason") or "unknown"
            errors.append({"farmId": farm_id, "error": reason})
    print(
        f"Farm deletion job: {len(deleted)} farms purged, "
        f"{len(errors)} errors"
    )
    return {
        "deleted": len(deleted),
        "farmIds": deleted,
        "errors": errors,
        "scanned": len(due),
    }
