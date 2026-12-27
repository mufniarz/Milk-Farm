"""Phase 2A billing status. Reads plan/seat state without any Stripe call."""
from firebase_admin import firestore
from firebase_functions import https_fn, options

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
