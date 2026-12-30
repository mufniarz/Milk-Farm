"""Phase 1A start_trial and expiry job tests against the Firestore emulator."""
import json
import os
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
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

from start_trial import start_trial
from expiry_job import trial_expiry_job
from trial_identity import COOLDOWN_DAYS, email_hash

DB = firestore.client()


def _unwrap(fn):
    while hasattr(fn, "__wrapped__"):
        fn = fn.__wrapped__
    return fn


START = _unwrap(start_trial)
EXPIRY = _unwrap(trial_expiry_job)


def _req(uid, data=None, email=None, name="Trial User"):
    if email is None:
        email = f"{uid}@example.com" if uid else "anonymous@example.com"
    auth = None if uid is None else SimpleNamespace(uid=uid, token={"email": email, "name": name})
    return SimpleNamespace(auth=auth, data=data or {})


def _call(uid, data=None, email=None):
    payload = {"usAttestation": True, **(data or {})}
    return START(_req(uid, payload, email))


@pytest.fixture(autouse=True)
def flag_on():
    DB.document("system/featureFlags").set({"phase1Trial": True}, merge=True)
    for doc in DB.collection("trialIdentityUses").stream():
        doc.reference.delete()


@pytest.mark.parametrize("mode", ["unauth", "flagoff"])
def test_trial_entry_rejections(mode):
    uid = f"u-{uuid.uuid4().hex}"
    if mode == "flagoff":
        DB.document("system/featureFlags").set({"phase1Trial": False}, merge=True)
    with pytest.raises(https_fn.HttpsError):
        _call(None if mode == "unauth" else uid)


def test_happy_path_then_idempotent_retry():
    uid = f"u-{uuid.uuid4().hex}"
    result = _call(uid, {"marketingConsent": True})
    assert result["isNew"] is True
    farm = DB.document(f"farms/farm-{uid}").get().to_dict()
    assert farm["plan"] == "trial" and farm["planStatus"] == "trial"
    assert farm["currency"] == "USD"
    assert farm["sampleSeedVersion"] == 1
    assert DB.document(f"farmMembers/farm-{uid}_{uid}").get().exists
    assert DB.document(f"users/{uid}").get().to_dict()["marketingConsent"] is True
    assert DB.document(f"users/{uid}").get().to_dict()["marketingConsentAt"]
    assert DB.document(f"users/{uid}").get().to_dict()["trialUsedAt"]
    assert DB.document(f"users/{uid}").get().to_dict()["displayName"] == "Trial User"
    # 8 feeds, 1 recipe, 8 recipe lines and 1 group.
    assert len(DB.collection("feeds").where("farmId", "==", f"farm-{uid}").get()) == 8
    recipe = DB.collection("recipes").where("farmId", "==", f"farm-{uid}").get()[0]
    assert len(recipe.reference.collection("feeds").get()) == 8
    assert len(DB.collection(f"farms/farm-{uid}/groups").get()) == 1
    assert DB.document(f"feeds/farm-{uid}-sample-feed-00").get().to_dict()["name"] == "Farm corn silage"
    # Retry-after-commit: idempotent return, not trialUsedAt error.
    retry = _call(uid, {"marketingConsent": True})
    assert retry["isNew"] is False and retry["farmId"] == f"farm-{uid}"
    assert len(DB.collection("feeds").where("farmId", "==", f"farm-{uid}").get()) == 8


def test_trial_used_without_farm_is_already_exists():
    uid = f"u-{uuid.uuid4().hex}"
    DB.document(f"users/{uid}").set({"trialUsedAt": datetime.now(timezone.utc)})
    with pytest.raises(https_fn.HttpsError):
        _call(uid)


def test_start_trial_prefers_submitted_display_name():
    uid = f"u-{uuid.uuid4().hex}"
    _call(uid, {"displayName": "  Ada Farmer  "})
    assert DB.document(f"users/{uid}").get().to_dict()["displayName"] == "Ada Farmer"


@pytest.mark.parametrize("language,expected", [
    ("en", "Farm corn silage"),
    ("it", "mais trinciato aziendale"),
])
def test_sample_feed_names_follow_signup_language(language, expected):
    uid = f"u-{uuid.uuid4().hex}"
    _call(uid, {"language": language})
    farm = f"farm-{uid}"
    assert DB.document(f"feeds/{farm}-sample-feed-00").get().to_dict()["name"] == expected
    line = DB.document(
        f"recipes/{farm}-sample-recipe-lattazione/feeds/{farm}-sample-recipe-lattazione-line-00"
    ).get().to_dict()
    assert line["feedName"] == expected


def test_firestore_indexes_cover_expiry_job_queries():
    data = json.loads(
        (Path(__file__).resolve().parents[2] / "firestore.indexes.json").read_text()
    )
    farm_indexes = {
        tuple(field["fieldPath"] for field in index["fields"])
        for index in data["indexes"]
        if index.get("collectionGroup") == "farms"
        and index.get("queryScope") == "COLLECTION"
    }
    assert ("planStatus", "trialEndsAt") in farm_indexes
    assert ("planStatus", "graceEndsAt") in farm_indexes


def test_expiry_trial_to_grace_and_grace_to_dormant():
    now = datetime.now(timezone.utc)
    trial_id = f"exp-{uuid.uuid4().hex}"
    grace_id = f"exp-{uuid.uuid4().hex}"
    future_id = f"exp-{uuid.uuid4().hex}"
    DB.document(f"farms/{trial_id}").set({"planStatus": "trial", "trialEndsAt": now - timedelta(hours=1)})
    DB.document(f"farms/{grace_id}").set({"planStatus": "grace", "graceEndsAt": now - timedelta(hours=1)})
    DB.document(f"farms/{future_id}").set({"planStatus": "trial", "trialEndsAt": now + timedelta(days=1)})
    EXPIRY(None)
    trial_doc = DB.document(f"farms/{trial_id}").get().to_dict()
    assert trial_doc["planStatus"] == "grace" and trial_doc["graceEndsAt"] > now
    assert DB.document(f"farms/{grace_id}").get().to_dict()["planStatus"] == "dormant"
    assert DB.document(f"farms/{grace_id}").get().to_dict().get("dormantSince")
    assert DB.document(f"farms/{future_id}").get().to_dict()["planStatus"] == "trial"


def test_expiry_grace_to_dormant_applies_to_cancelled_paid_subscription():
    """A cancelled paid farm in grace must expire like a trial-origin grace farm."""
    now = datetime.now(timezone.utc)
    farm_id = f"exp-{uuid.uuid4().hex}"
    DB.document(f"farms/{farm_id}").set({
        "plan": "professional",
        "planStatus": "grace",
        "cancelledAt": now - timedelta(days=30),
        "graceEndsAt": now - timedelta(hours=1),
        "featureGrants": {"all": True},
    })

    EXPIRY(None)

    farm = DB.document(f"farms/{farm_id}").get().to_dict()
    assert farm["planStatus"] == "dormant"
    assert farm.get("dormantSince")
    assert farm["plan"] == "professional"
    assert farm["featureGrants"] == {"all": True}


def test_start_trial_honours_requested_currency():
    uid = f"u-{uuid.uuid4().hex}"
    _call(uid, {"currency": "EUR"})
    assert DB.document(f"farms/farm-{uid}").get().to_dict()["currency"] == "EUR"


def test_start_trial_language_defaults_english_and_accepts_italian():
    uid_default = f"u-{uuid.uuid4().hex}"
    _call(uid_default)
    assert DB.document(f"users/{uid_default}").get().to_dict()["language"] == "en"
    uid_it = f"u-{uuid.uuid4().hex}"
    _call(uid_it, {"language": "it"})
    assert DB.document(f"users/{uid_it}").get().to_dict()["language"] == "it"


def test_start_trial_requires_us_attestation():
    uid = f"u-{uuid.uuid4().hex}"
    with pytest.raises(https_fn.HttpsError):
        _call(uid, {"usAttestation": False})
    assert not DB.document(f"farms/farm-{uid}").get().exists


def test_email_cooldown_blocks_second_account_with_same_normalized_email():
    first_uid = f"u-{uuid.uuid4().hex}"
    second_uid = f"u-{uuid.uuid4().hex}"
    email = "Farmer@Example.com "
    _call(first_uid, email=email)

    identity = DB.document(f"trialIdentityUses/{email_hash('farmer@example.com')}").get()
    assert identity.exists
    assert identity.to_dict()["lastTrialAt"]
    assert "farmer@example.com" not in identity.to_dict()

    with pytest.raises(https_fn.HttpsError):
        _call(second_uid, email="  FARMER@example.com")
    assert not DB.document(f"farms/farm-{second_uid}").get().exists
    assert not DB.document(f"users/{second_uid}").get().exists


def test_email_cooldown_expires_after_90_days_and_refreshes():
    first_uid = f"u-{uuid.uuid4().hex}"
    second_uid = f"u-{uuid.uuid4().hex}"
    email = f"cooldown-{uuid.uuid4().hex}@example.com"
    _call(first_uid, email=email)

    identity_ref = DB.document(f"trialIdentityUses/{email_hash(email)}")
    old = datetime.now(timezone.utc) - timedelta(days=COOLDOWN_DAYS + 1)
    identity_ref.set({"lastTrialAt": old})

    result = _call(second_uid, email=email)
    assert result["isNew"] is True
    assert identity_ref.get().to_dict()["lastTrialAt"] > old
