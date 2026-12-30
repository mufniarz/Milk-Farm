"""Phase 1B measurement callables.

`record_trial_event` is the generic, server-validated event sink for the
events clients are allowed to report. Server-owned lifecycle and conversion
events cannot be submitted through it. `record_first_own_recipe_saved` verifies
a saved recipe uses at least one non-sample feed and sets
`farms/{farmId}.firstOwnRecipeSavedAt` exactly once, then emits the
corresponding analytics event.
"""
import uuid
from firebase_admin import firestore
from firebase_functions import https_fn, options

# Client-emitter types accepted by record_trial_event. These mirror the events
# emitted by TrialEventService and are explicitly client-reported metrics.
CLIENT_EVENT_TYPES = {
    "feed_created",
    "feed_imported",
    "recipe_saved",
    "group_created",
    "targets_viewed",
}

# Lifecycle, conversion and first-value events are written only by server
# jobs/callables. The generic callable must never accept these from a browser.
SERVER_EVENT_TYPES = {
    "trial_started",
    "trial_expired",
    "trial_converted",
    "subscription_active",
    "checkout_started",
    "first_own_recipe_saved",
}
ALLOWED_EVENT_TYPES = CLIENT_EVENT_TYPES | SERVER_EVENT_TYPES

_EDITOR_ROLES = ("owner", "farmAdmin", "consultant")


def _error(code, message):
    return https_fn.HttpsError(code=code, message=message)


def _member_db(uid, farm_id):
    db = firestore.client()
    member = db.collection("farmMembers").document(f"{farm_id}_{uid}").get()
    if not member.exists:
        raise _error(https_fn.FunctionsErrorCode.PERMISSION_DENIED, "No access to this farm.")
    data = member.to_dict() or {}
    if data.get("status") != "active":
        raise _error(https_fn.FunctionsErrorCode.PERMISSION_DENIED, "Membership is not active.")
    return db, data.get("role")


def _emit(db, farm_id, uid, event_type, data=None, event_id=None):
    doc_ref = db.collection("analyticsEvents").document(
        event_id or uuid.uuid4().hex
    )
    doc_ref.set({
        "uid": uid,
        "farmId": farm_id,
        "type": event_type,
        "ts": firestore.SERVER_TIMESTAMP,
        "data": data or {},
        "source": "server",
    })
    return doc_ref.id


def _update_onboarding_projection(db, farm_id, event_type):
    field = {
        "feed_created": "onboarding.feedsImportedAt",
        "feed_imported": "onboarding.feedsImportedAt",
        "targets_viewed": "onboarding.targetsViewedAt",
    }.get(event_type)
    if field:
        db.collection("farms").document(farm_id).update(
            {field: firestore.SERVER_TIMESTAMP}
        )


@https_fn.on_call(region="europe-west1", timeout_sec=60, memory=options.MemoryOption.MB_256)
def record_trial_event(req: https_fn.CallableRequest):
    """Append a validated analytics event for the caller's farm."""
    if req.auth is None:
        raise _error(https_fn.FunctionsErrorCode.UNAUTHENTICATED, "Sign in required.")
    uid = req.auth.uid
    data = req.data or {}
    farm_id = (data.get("farmId") or "").strip()
    event_type = (data.get("type") or "").strip()
    if not farm_id:
        raise _error(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, "farmId is required.")
    if event_type not in CLIENT_EVENT_TYPES:
        raise _error(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, "Unknown event type.")

    db, _ = _member_db(uid, farm_id)
    event_id = _emit(db, farm_id, uid, event_type, data.get("data"))
    _update_onboarding_projection(db, farm_id, event_type)
    return {"eventId": event_id}


@https_fn.on_call(region="europe-west1", timeout_sec=60, memory=options.MemoryOption.MB_256)
def record_first_own_recipe_saved(req: https_fn.CallableRequest):
    """Set firstOwnRecipeSavedAt once, after verifying the recipe uses a
    non-sample (user-owned) feed. Emits `first_own_recipe_saved` only once."""
    if req.auth is None:
        raise _error(https_fn.FunctionsErrorCode.UNAUTHENTICATED, "Sign in required.")
    uid = req.auth.uid
    data = req.data or {}
    farm_id = (data.get("farmId") or "").strip()
    recipe_id = (data.get("recipeId") or "").strip()
    if not farm_id or not recipe_id:
        raise _error(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, "farmId and recipeId are required.")

    db, role = _member_db(uid, farm_id)
    if role not in _EDITOR_ROLES:
        raise _error(https_fn.FunctionsErrorCode.PERMISSION_DENIED, "Insufficient farm role.")

    recipe = db.collection("recipes").document(recipe_id).get()
    if not recipe.exists or (recipe.to_dict() or {}).get("farmId") != farm_id:
        raise _error(https_fn.FunctionsErrorCode.NOT_FOUND, "Recipe not found on this farm.")

    uses_own_feed = False
    seen_feed_ids = set()
    for entry in recipe.reference.collection("feeds").stream():
        feed_id = (entry.to_dict() or {}).get("feedId")
        if not feed_id or feed_id in seen_feed_ids:
            continue
        seen_feed_ids.add(feed_id)
        feed = db.collection("feeds").document(feed_id).get()
        if not feed.exists:
            continue
        feed_data = feed.to_dict() or {}
        if feed_data.get("farmId") != farm_id:
            continue
        if feed_data.get("sample") is not True:
            uses_own_feed = True
            break

    if not uses_own_feed:
        return {"firstValue": False}

    farm_ref = db.collection("farms").document(farm_id)
    farm = farm_ref.get()
    if (farm.to_dict() or {}).get("firstOwnRecipeSavedAt"):
        return {"firstValue": False}

    farm_ref.update({"firstOwnRecipeSavedAt": firestore.SERVER_TIMESTAMP})
    event_id = _emit(
        db, farm_id, uid, "first_own_recipe_saved",
        {"recipeId": recipe_id},
        event_id=f"{farm_id}_first_own_recipe_saved",
    )
    return {"firstValue": True, "eventId": event_id}
