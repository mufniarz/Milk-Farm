"""Phase 1A: transition trial farms to read-only grace, then dormant."""
import datetime
from firebase_admin import firestore
from firebase_functions import scheduler_fn, options


@scheduler_fn.on_schedule(
    schedule="every 6 hours",
    timezone=scheduler_fn.Timezone("Etc/UTC"),
    region="europe-west1",
    memory=options.MemoryOption.MB_256,
    timeout_sec=120,
)
def trial_expiry_job(event):
    db = firestore.client()
    now = datetime.datetime.now(datetime.timezone.utc)
    grace_count = 0
    dormant_count = 0

    trial = (db.collection("farms").where("planStatus", "==", "trial")
             .where("trialEndsAt", "<=", now).stream())
    for doc in trial:
        data = doc.to_dict() or {}
        ends = data.get("trialEndsAt")
        if not ends:
            continue
        doc.reference.update({
            "planStatus": "grace",
            "graceEndsAt": ends + datetime.timedelta(days=30),
        })
        grace_count += 1

    grace = (db.collection("farms").where("planStatus", "==", "grace")
             .where("graceEndsAt", "<=", now).stream())
    for doc in grace:
        doc.reference.update({
            "planStatus": "dormant",
            "dormantSince": firestore.SERVER_TIMESTAMP,
        })
        dormant_count += 1

    print(f"Trial expiry: {grace_count} trial→grace, {dormant_count} grace→dormant")
    return {"trialToGrace": grace_count, "graceToDormant": dormant_count}
