"""Phase 1B analytics callable tests against the Firestore emulator."""
import os
import uuid
from types import SimpleNamespace

import pytest

if not os.environ.get("FIRESTORE_EMULATOR_HOST"):
    pytest.skip("Firestore emulator required", allow_module_level=True)

import firebase_admin
from firebase_admin import firestore
from google.auth.credentials import AnonymousCredentials

if not firebase_admin._apps:
    firebase_admin.initialize_app(AnonymousCredentials(), {"projectId": "demo-milk-farm"})

from firebase_functions import https_fn

from analytics import (
    CLIENT_EVENT_TYPES,
    SERVER_EVENT_TYPES,
    record_trial_event,
    record_first_own_recipe_saved,
)

DB = firestore.client()


def _unwrap(fn):
    while hasattr(fn, "__wrapped__"):
        fn = fn.__wrapped__
    return fn


RECORD = _unwrap(record_trial_event)
FIRST_VALUE = _unwrap(record_first_own_recipe_saved)


def _req(uid, data):
    auth = None if uid is None else SimpleNamespace(uid=uid, token={})
    return SimpleNamespace(auth=auth, data=data or {})


def _seed(uid, farm_id):
    DB.document(f"farms/{farm_id}").set({"name": farm_id, "ownerUid": uid, "plan": "legacy", "planStatus": "active"})
    DB.document(f"farmMembers/{farm_id}_{uid}").set(
        {"farmId": farm_id, "uid": uid, "role": "owner", "status": "active"}
    )


@pytest.mark.parametrize("event_type", sorted(CLIENT_EVENT_TYPES))
def test_record_trial_event_writes_allowed_client_event(event_type):
    uid = f"u-{uuid.uuid4().hex}"
    farm_id = f"f-{uuid.uuid4().hex}"
    _seed(uid, farm_id)
    result = RECORD(_req(uid, {"farmId": farm_id, "type": event_type, "data": {"feedId": "x"}}))
    doc = DB.document(f"analyticsEvents/{result['eventId']}").get().to_dict()
    assert doc["farmId"] == farm_id and doc["type"] == event_type and doc["uid"] == uid


@pytest.mark.parametrize("event_type", sorted(SERVER_EVENT_TYPES))
def test_record_trial_event_rejects_server_owned_events(event_type):
    uid = f"u-{uuid.uuid4().hex}"
    farm_id = f"f-{uuid.uuid4().hex}"
    _seed(uid, farm_id)
    with pytest.raises(https_fn.HttpsError):
        RECORD(_req(uid, {"farmId": farm_id, "type": event_type, "data": {}}))
    assert not DB.collection("analyticsEvents").where("farmId", "==", farm_id).get()


def test_record_trial_event_rejects_unknown_type_and_nonmember():
    uid = f"u-{uuid.uuid4().hex}"
    farm_id = f"f-{uuid.uuid4().hex}"
    _seed(uid, farm_id)
    with pytest.raises(https_fn.HttpsError):
        RECORD(_req(uid, {"farmId": farm_id, "type": "nope"}))
    with pytest.raises(https_fn.HttpsError):
        RECORD(_req(f"u-{uuid.uuid4().hex}", {"farmId": farm_id, "type": "feed_created"}))


def test_first_own_recipe_saved_verifies_feed_and_sets_once():
    uid = f"u-{uuid.uuid4().hex}"
    farm_id = f"f-{uuid.uuid4().hex}"
    _seed(uid, farm_id)
    recipe_id = f"r-{uuid.uuid4().hex}"
    DB.collection("feeds").document("samplefeed").set({"farmId": farm_id, "name": "Sample", "sample": True})
    DB.collection("feeds").document("userfeed").set({"farmId": farm_id, "name": "Own feed"})
    DB.document(f"recipes/{recipe_id}").set({"farmId": farm_id, "name": "R"})
    DB.document(f"recipes/{recipe_id}/feeds/line1").set({"feedId": "samplefeed"})
    DB.document(f"recipes/{recipe_id}/feeds/line2").set({"feedId": "userfeed"})

    result = FIRST_VALUE(_req(uid, {"farmId": farm_id, "recipeId": recipe_id}))
    assert result["firstValue"] is True
    assert DB.document(f"farms/{farm_id}").get().to_dict()["firstOwnRecipeSavedAt"]

    again = FIRST_VALUE(_req(uid, {"farmId": farm_id, "recipeId": recipe_id}))
    assert again["firstValue"] is False


def test_first_own_recipe_saved_no_non_sample_feed():
    uid = f"u-{uuid.uuid4().hex}"
    farm_id = f"f-{uuid.uuid4().hex}"
    _seed(uid, farm_id)
    recipe_id = f"r-{uuid.uuid4().hex}"
    DB.collection("feeds").document("samplefeed").set({"farmId": farm_id, "name": "Sample", "sample": True})
    DB.document(f"recipes/{recipe_id}").set({"farmId": farm_id, "name": "R"})
    DB.document(f"recipes/{recipe_id}/feeds/line1").set({"feedId": "samplefeed"})
    result = FIRST_VALUE(_req(uid, {"farmId": farm_id, "recipeId": recipe_id}))
    assert result["firstValue"] is False
    assert not (DB.document(f"farms/{farm_id}").get().to_dict() or {}).get("firstOwnRecipeSavedAt")
