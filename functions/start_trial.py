"""Phase 1A: create a trial farm, or return the existing one idempotently."""
import datetime
import uuid
from firebase_admin import firestore
from firebase_functions import https_fn, options

from sample_seed import CURRENT_SEED_VERSION, seed_sample_data
from trial_identity import check_email_cooldown, record_trial_identity

TRIAL_DAYS = 14


def _error(code, message):
    return https_fn.HttpsError(code=code, message=message)


@https_fn.on_call(region="europe-west1", timeout_sec=60, memory=options.MemoryOption.MB_256)
def start_trial(req: https_fn.CallableRequest):
    """Create the deterministic farm-{uid} trial. Order matters: flag, trialUsedAt, idempotency."""
    if req.auth is None:
        raise _error(https_fn.FunctionsErrorCode.UNAUTHENTICATED, "Sign in required.")
    uid = req.auth.uid
    db = firestore.client()
    data = req.data or {}
    consent = data.get("marketingConsent") is True
    farm_name = str(data.get("farmName") or "").strip()
    display_name = str(data.get("displayName") or "").strip()[:100]
    currency = data.get("currency") if data.get("currency") in ("USD", "EUR") else "USD"
    language = data.get("language") if data.get("language") in ("en", "it") else "en"

    flags = db.document("system/featureFlags").get()
    if not flags.exists or (flags.to_dict() or {}).get("phase1Trial") is not True:
        raise _error(https_fn.FunctionsErrorCode.FAILED_PRECONDITION, "Trial signup is not open yet.")

    # US-first launch: the signup form/Google setup must confirm the user is in
    # the United States and using the Service for business purposes.
    if data.get("usAttestation") is not True:
        raise _error(https_fn.FunctionsErrorCode.FAILED_PRECONDITION, "US business attestation is required.")

    # Idempotency MUST run before the trialUsedAt check: a retry after the
    # batch committed but the response dropped must return the existing trial.
    farm_id = f"farm-{uid}"
    farm_ref = db.document(f"farms/{farm_id}")
    existing = farm_ref.get()
    if existing.exists and (existing.to_dict() or {}).get("planStatus") == "trial":
        ends = existing.to_dict()["trialEndsAt"]
        return {"farmId": farm_id, "isNew": False, "trialEndsAt": int(ends.timestamp() * 1000)}

    user_ref = db.document(f"users/{uid}")
    user_doc = user_ref.get()
    if user_doc.exists and (user_doc.to_dict() or {}).get("trialUsedAt"):
        raise _error(https_fn.FunctionsErrorCode.ALREADY_EXISTS, "This account has already used the free trial.")

    email = (req.auth.token or {}).get("email") if getattr(req.auth, "token", None) else None
    if email and check_email_cooldown(db, email):
        raise _error(https_fn.FunctionsErrorCode.FAILED_PRECONDITION, "This email has recently used a trial.")

    now = datetime.datetime.now(datetime.timezone.utc)
    trial_ends = now + datetime.timedelta(days=TRIAL_DAYS)
    batch = db.batch()
    batch.set(farm_ref, {
        "name": farm_name or f"{(req.auth.token or {}).get('name') or 'My'} farm",
        "ownerUid": uid, "currency": currency, "plan": "trial", "planStatus": "trial",
        "trialStartedAt": firestore.SERVER_TIMESTAMP, "trialEndsAt": trial_ends,
        "featureGrants": {"all": True}, "sampleSeedVersion": CURRENT_SEED_VERSION,
        "seatLimitExceeded": False, "createdAt": firestore.SERVER_TIMESTAMP,
    })
    batch.set(db.document(f"farmMembers/{farm_id}_{uid}"), {
        "farmId": farm_id, "uid": uid, "role": "owner", "status": "active",
        "createdAt": firestore.SERVER_TIMESTAMP,
    })
    batch.set(user_ref, {
        "email": email,
        "displayName": display_name or (req.auth.token or {}).get("name", ""),
        "marketingConsent": consent, "marketingConsentAt": firestore.SERVER_TIMESTAMP,
        "trialUsedAt": firestore.SERVER_TIMESTAMP,
        "farmId": farm_id, "language": language, "createdAt": firestore.SERVER_TIMESTAMP,
        "usAttestationAt": firestore.SERVER_TIMESTAMP,
    }, merge=True)
    seed_sample_data(batch, farm_id, db, language)
    record_trial_identity(batch, db, email, firestore.SERVER_TIMESTAMP)
    batch.commit()

    # Phase 1B measurement: record the trial start event (Admin write, bypasses rules).
    db.collection("analyticsEvents").document(uuid.uuid4().hex).set({
        "uid": uid,
        "farmId": farm_id,
        "type": "trial_started",
        "ts": firestore.SERVER_TIMESTAMP,
        "data": {"plan": "trial"},
        "source": "server",
    })

    return {"farmId": farm_id, "isNew": True, "trialEndsAt": int(trial_ends.timestamp() * 1000)}
