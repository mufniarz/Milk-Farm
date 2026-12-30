"""Self-service email preference callable tests against the Firestore emulator."""
import os
import uuid
from datetime import datetime, timezone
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

from email_preferences import set_email_preferences

DB = firestore.client()


def _unwrap(fn):
    while hasattr(fn, "__wrapped__"):
        fn = fn.__wrapped__
    return fn


SET = _unwrap(set_email_preferences)


def _req(uid, data):
    auth = None if uid is None else SimpleNamespace(uid=uid, token={})
    return SimpleNamespace(auth=auth, data=data or {})


def test_email_preferences_require_authentication_and_boolean_value():
    uid = f"u-{uuid.uuid4().hex}"
    with pytest.raises(https_fn.HttpsError):
        SET(_req(None, {"marketingConsent": True}))

    DB.document(f"users/{uid}").set({"email": "owner@example.test"})
    with pytest.raises(https_fn.HttpsError):
        SET(_req(uid, {"marketingConsent": "yes"}))
    with pytest.raises(https_fn.HttpsError):
        SET(_req(uid, {}))

    missing = f"u-{uuid.uuid4().hex}"
    with pytest.raises(https_fn.HttpsError):
        SET(_req(missing, {"marketingConsent": True}))


def test_email_preferences_write_consent_and_timestamp():
    uid = f"u-{uuid.uuid4().hex}"
    DB.document(f"users/{uid}").set({
        "email": "owner@example.test",
        "marketingConsent": False,
    })

    assert SET(_req(uid, {"marketingConsent": True})) == {"marketingConsent": True}
    user = DB.document(f"users/{uid}").get().to_dict()
    assert user["marketingConsent"] is True
    assert user.get("marketingConsentAt")

    assert SET(_req(uid, {"marketingConsent": False})) == {"marketingConsent": False}
    user = DB.document(f"users/{uid}").get().to_dict()
    assert user["marketingConsent"] is False
    assert user.get("marketingConsentAt")


def test_email_preferences_refuse_marketing_opt_in_after_global_unsubscribe():
    uid = f"u-{uuid.uuid4().hex}"
    DB.document(f"users/{uid}").set({
        "email": "owner@example.test",
        "marketingConsent": False,
        "trialEmailOptOutAt": datetime.now(timezone.utc),
    })

    with pytest.raises(https_fn.HttpsError):
        SET(_req(uid, {"marketingConsent": True}))

    user = DB.document(f"users/{uid}").get().to_dict()
    assert user["marketingConsent"] is False
    assert "marketingConsentAt" not in user
