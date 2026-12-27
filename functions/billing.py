"""Phase 2A billing status. Reads plan/seat state without any Stripe call."""
from firebase_admin import firestore
from firebase_functions import https_fn, scheduler_fn, options

# Seat limits per plan. None = unlimited / not applicable.
SEAT_LIMITS = {
    "starter": 3,
    "professional": 10,
    "enterprise": None,
    "trial": None,
    "legacy": None,
}


def _error(code, message):
    return https_fn.HttpsError(code=code, message=message)


def _require_owner(uid, farm_id):
    db = firestore.client()
    member = db.collection("farmMembers").document(f"{farm_id}_{uid}").get()
    if not member.exists or (member.to_dict() or {}).get("status") != "active":
        raise _error(https_fn.FunctionsErrorCode.PERMISSION_DENIED, "No active membership on this farm.")
    if (member.to_dict() or {}).get("role") != "owner":
        raise _error(https_fn.FunctionsErrorCode.PERMISSION_DENIED, "Only the owner can start checkout.")
    return db


def _millis(value):
    if value is None:
        return None
    if hasattr(value, "timestamp"):
        return int(value.timestamp() * 1000)
    return None


@https_fn.on_call(region="europe-west1", timeout_sec=30, memory=options.MemoryOption.MB_256)
def get_billing_status(req: https_fn.CallableRequest):
    """Return the current plan/seat state for a farm, for any active member."""
    if req.auth is None:
        raise _error(https_fn.FunctionsErrorCode.UNAUTHENTICATED, "Sign in required.")
    uid = req.auth.uid
    data = req.data or {}
    farm_id = (data.get("farmId") or "").strip()
    if not farm_id:
        raise _error(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, "farmId is required.")

    db = firestore.client()
    member = db.collection("farmMembers").document(f"{farm_id}_{uid}").get()
    if not member.exists or (member.to_dict() or {}).get("status") != "active":
        raise _error(https_fn.FunctionsErrorCode.PERMISSION_DENIED, "No active membership on this farm.")

    farm = db.collection("farms").document(farm_id).get()
    if not farm.exists:
        raise _error(https_fn.FunctionsErrorCode.NOT_FOUND, "Farm not found.")
    fd = farm.to_dict() or {}

    billing = db.collection("farms").document(farm_id).collection("billing").document("account").get()
    bd = billing.to_dict() if billing.exists else {}

    active_seats = sum(
        1 for m in db.collection("farmMembers").where("farmId", "==", farm_id).stream()
        if (m.to_dict() or {}).get("status") == "active"
    )

    plan = fd.get("plan")
    seat_limit = SEAT_LIMITS.get(plan, None)
    return {
        "farmId": farm_id,
        "plan": plan,
        "planStatus": fd.get("planStatus"),
        "trialEndsAt": _millis(fd.get("trialEndsAt")),
        "graceEndsAt": _millis(fd.get("graceEndsAt")),
        "featureGrants": fd.get("featureGrants") or {},
        "seatLimit": seat_limit,
        "activeSeats": active_seats,
        "seatLimitExceeded": bool(fd.get("seatLimitExceeded")),
        "manualBilling": bool(bd.get("manualBilling")),
        "contractStartAt": _millis(bd.get("contractStartAt")),
        "contractEndAt": _millis(bd.get("contractEndAt")),
    }


def recompute_seat_hold(db, farm_id):
    """Recompute seatLimitExceeded for a farm. Returns the computed state."""
    farm = db.collection("farms").document(farm_id).get()
    if not farm.exists:
        return None
    fd = farm.to_dict() or {}
    plan = fd.get("plan")
    seat_limit = SEAT_LIMITS.get(plan, None)
    active_seats = sum(
        1 for m in db.collection("farmMembers").where("farmId", "==", farm_id).stream()
        if (m.to_dict() or {}).get("status") == "active"
    )
    exceeded = seat_limit is not None and active_seats > seat_limit
    db.collection("farms").document(farm_id).update({"seatLimitExceeded": exceeded})
    return {"seatLimit": seat_limit, "activeSeats": active_seats, "seatLimitExceeded": exceeded}


@scheduler_fn.on_schedule(
    schedule="every 24 hours",
    timezone=scheduler_fn.Timezone("Etc/UTC"),
    region="europe-west1",
    memory=options.MemoryOption.MB_256,
    timeout_sec=120,
)
def seat_hold_refresh(event):
    """Nightly recompute of seatLimitExceeded for limited-seat plans."""
    db = firestore.client()
    changed = 0
    for doc in db.collection("farms").where("plan", "in", ["starter", "professional"]).stream():
        result = recompute_seat_hold(db, doc.id)
        if result and result["seatLimitExceeded"]:
            changed += 1
    return {"seatHeld": changed}


@https_fn.on_call(region="europe-west1", timeout_sec=30, memory=options.MemoryOption.MB_256)
def create_checkout_session(req: https_fn.CallableRequest):
    """2A stub. 2B replaces this with a real Stripe Checkout session."""
    if req.auth is None:
        raise _error(https_fn.FunctionsErrorCode.UNAUTHENTICATED, "Sign in required.")
    uid = req.auth.uid
    data = req.data or {}
    farm_id = (data.get("farmId") or "").strip()
    if not farm_id:
        raise _error(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, "farmId is required.")
    db = _require_owner(uid, farm_id)
    flags = db.document("system/featureFlags").get()
    if (flags.to_dict() or {}).get("phase2Billing") is not True:
        return {"available": False, "url": None}
    # Phase 2B: create a real Stripe Checkout session here and return its URL.
    return {"available": False, "url": None}
