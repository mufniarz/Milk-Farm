"""Hard-delete job tests against the Firestore emulator."""
import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest

if not os.environ.get("FIRESTORE_EMULATOR_HOST"):
    pytest.skip("Firestore emulator required", allow_module_level=True)

import firebase_admin
from firebase_admin import firestore
from google.auth.credentials import AnonymousCredentials

if not firebase_admin._apps:
    firebase_admin.initialize_app(
        AnonymousCredentials(), {"projectId": "demo-milk-farm"}
    )

import farm_deletion as job_module

DB = firestore.client()


def _seed_scheduled_farm(now):
    farm_id = f"farm-{uuid.uuid4().hex}"
    owner_uid = f"owner-{uuid.uuid4().hex}"
    invitation_id = f"inv-{uuid.uuid4().hex}"
    transfer_id = f"transfer-{uuid.uuid4().hex}"
    DB.document(f"users/{owner_uid}").set(
        {
            "email": f"{owner_uid}@example.test",
            "displayName": "Deleting Owner",
            "farmId": farm_id,
        }
    )
    DB.document(f"farms/{farm_id}").set(
        {
            "name": "Due Farm",
            "ownerUid": owner_uid,
            "plan": "trial",
            "planStatus": "trial",
            "deletionScheduledAt": now,
            "deletionRequestedBy": owner_uid,
            "deletionRestoreToken": "restore-" + uuid.uuid4().hex,
        }
    )
    DB.document(f"farmMembers/{farm_id}_{owner_uid}").set(
        {
            "farmId": farm_id,
            "uid": owner_uid,
            "role": "owner",
            "status": "revoked",
            "revokedForFarmDeletion": True,
            "revokedReason": "farm_deletion",
        }
    )
    DB.document(f"farms/{farm_id}/feeds/feed1").set(
        {"farmId": farm_id, "name": "Feed", "category": "forage"}
    )
    DB.document(f"farms/{farm_id}/billing/account").set(
        {"stripeCustomerId": f"cus-{farm_id}"}
    )
    DB.document(f"farms/{farm_id}/teamState/main").set({"teamRevision": 4})
    DB.document(f"farms/{farm_id}/auditLog/a1").set({"action": "x"})
    DB.document(f"invitations/{invitation_id}").set(
        {
            "farmId": farm_id,
            "email": "invitee@example.test",
            "role": "consultant",
            "status": "revoked",
        }
    )
    DB.document(f"ownershipTransfers/{transfer_id}").set(
        {
            "farmId": farm_id,
            "fromUid": owner_uid,
            "toUid": "someone",
            "toEmail": "someone@example.test",
            "status": "revoked",
        }
    )
    DB.document(f"analyticsEvents/{uuid.uuid4().hex}").set(
        {
            "farmId": farm_id,
            "uid": owner_uid,
            "type": "trial_started",
            "ts": now,
            "source": "server",
        }
    )
    return {
        "farm_id": farm_id,
        "owner_uid": owner_uid,
        "invitation_id": invitation_id,
        "transfer_id": transfer_id,
    }


def test_job_hard_deletes_due_farm_and_leaves_future_farm_untouched(monkeypatch):
    now = datetime.now(timezone.utc)
    due = _seed_scheduled_farm(now - timedelta(hours=1))
    future = _seed_scheduled_farm(now + timedelta(hours=1))
    cancel_calls = []
    monkeypatch.setattr(
        job_module,
        "cancel_billing_for_farm",
        lambda db, farm_id: cancel_calls.append(farm_id)
        or {
            "customer": True,
            "subscriptionsCanceled": 0,
            "checkoutSessionsExpired": 0,
        },
    )

    result = job_module.farm_deletion_job.__wrapped__(None)

    assert due["farm_id"] in result["farmIds"]
    assert future["farm_id"] not in result["farmIds"]
    assert result["errors"] == []
    assert due["farm_id"] in cancel_calls
    assert future["farm_id"] not in cancel_calls

    assert not DB.document(f"farms/{due['farm_id']}").get().exists
    assert list(
        DB.collection("farms")
        .document(due["farm_id"])
        .collection("feeds")
        .stream()
    ) == []
    assert not list(
        DB.collection("farmMembers")
        .where("farmId", "==", due["farm_id"])
        .stream()
    )
    assert not list(
        DB.collection("invitations")
        .where("farmId", "==", due["farm_id"])
        .stream()
    )
    assert not list(
        DB.collection("ownershipTransfers")
        .where("farmId", "==", due["farm_id"])
        .stream()
    )
    assert not list(
        DB.collection("analyticsEvents")
        .where("farmId", "==", due["farm_id"])
        .stream()
    )
    assert DB.document(f"users/{due['owner_uid']}").get().to_dict()["farmId"] == ""

    assert DB.document(f"farms/{future['farm_id']}").get().exists
    assert DB.document(
        f"farmMembers/{future['farm_id']}_{future['owner_uid']}"
    ).get().exists
    assert DB.document(
        f"invitations/{future['invitation_id']}"
    ).get().exists
    assert DB.document(
        f"ownershipTransfers/{future['transfer_id']}"
    ).get().exists
    assert DB.document(f"users/{future['owner_uid']}").get().to_dict()[
        "farmId"
    ] == future["farm_id"]


def test_purge_claim_blocks_a_late_restore_and_retries_are_idempotent(monkeypatch):
    now = datetime.now(timezone.utc)
    seeded = _seed_scheduled_farm(now - timedelta(minutes=5))
    claimed = job_module._claim_due_farm(DB, seeded["farm_id"], now)
    assert claimed is not None
    assert DB.document(f"farms/{seeded['farm_id']}").get().to_dict()[
        "deletionPurgeStartedAt"
    ]

    # A claimed farm stays eligible for the purge, so a retry can finish it.
    claimed_again = job_module._claim_due_farm(DB, seeded["farm_id"], now)
    assert claimed_again is not None

    monkeypatch.setattr(
        job_module,
        "cancel_billing_for_farm",
        lambda db, farm_id: {"customer": False, "subscriptionsCanceled": 0},
    )
    first = job_module.hard_delete_farm(DB, seeded["farm_id"], now=now)
    assert first["deleted"] is True
    assert not DB.document(f"farms/{seeded['farm_id']}").get().exists
    second = job_module.hard_delete_farm(DB, seeded["farm_id"], now=now)
    assert second == {"deleted": False, "reason": "not_due"}


def test_farm_without_due_deletion_is_not_claimed():
    now = datetime.now(timezone.utc)
    seeded = _seed_scheduled_farm(now + timedelta(days=2))
    assert job_module._claim_due_farm(DB, seeded["farm_id"], now) is None
    assert "deletionPurgeStartedAt" not in DB.document(
        f"farms/{seeded['farm_id']}"
    ).get().to_dict()
