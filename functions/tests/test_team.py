"""Team invitation/acceptance callable tests against the Firestore emulator."""
import logging
import os
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from urllib.parse import parse_qs, urlparse

import pytest

if not os.environ.get("FIRESTORE_EMULATOR_HOST"):
    pytest.skip("Firestore emulator required", allow_module_level=True)

import firebase_admin
from firebase_admin import firestore
from firebase_functions import https_fn
from google.auth.credentials import AnonymousCredentials

if not firebase_admin._apps:
    firebase_admin.initialize_app(
        AnonymousCredentials(), {"projectId": "demo-milk-farm"}
    )

import team as team_module
from team import (
    accept_invitation,
    cancel_ownership_transfer,
    confirm_ownership_transfer,
    get_farm_restore,
    get_invitation,
    get_ownership_transfer,
    get_team,
    initiate_ownership_transfer,
    request_farm_deletion,
    resend_ownership_transfer,
    revoke_member,
    resend_invitation,
    revoke_invitation,
    restore_farm,
    send_invitation,
    set_active_farm,
    update_member_role,
)

DB = firestore.client()


def _unwrap(fn):
    while hasattr(fn, "__wrapped__"):
        fn = fn.__wrapped__
    return fn


SEND = _unwrap(send_invitation)
RESEND = _unwrap(resend_invitation)
REVOKE = _unwrap(revoke_invitation)
GET_TEAM = _unwrap(get_team)
ACCEPT = _unwrap(accept_invitation)
PREVIEW = _unwrap(get_invitation)
SET_ACTIVE = _unwrap(set_active_farm)
UPDATE_ROLE = _unwrap(update_member_role)
REVOKE_MEMBER = _unwrap(revoke_member)
INITIATE_TRANSFER = _unwrap(initiate_ownership_transfer)
GET_TRANSFER = _unwrap(get_ownership_transfer)
RESEND_TRANSFER = _unwrap(resend_ownership_transfer)
CANCEL_TRANSFER = _unwrap(cancel_ownership_transfer)
CONFIRM_TRANSFER = _unwrap(confirm_ownership_transfer)
REQUEST_DELETION = _unwrap(request_farm_deletion)
RESTORE_PREVIEW = _unwrap(get_farm_restore)
RESTORE_FARM = _unwrap(restore_farm)


class _Auth:
    def __init__(self, uid, email="", name=""):
        self.uid = uid
        self.token = {"email": email, "name": name}


class _Req:
    def __init__(self, uid, data=None, email="", name=""):
        self.auth = None if uid is None else _Auth(uid, email, name)
        self.data = data or {}


def _new_id(prefix):
    return f"{prefix}-{uuid.uuid4().hex[:12]}"


def _email(prefix="user"):
    return f"{prefix}-{uuid.uuid4().hex[:10]}@example.test"


def _add_member(
    farm_id,
    *,
    uid=None,
    email=None,
    role="consultant",
    status="active",
    display_name="Team Member",
    created_at=None,
    revoked=False,
):
    uid = uid or _new_id("u")
    email = email or _email(role)
    created_at = created_at or datetime.now(timezone.utc)
    DB.document(f"users/{uid}").set(
        {
            "email": email,
            "displayName": display_name,
            "language": "en",
            "farmId": farm_id,
        },
        merge=True,
    )
    membership = {
        "farmId": farm_id,
        "uid": uid,
        "role": role,
        "status": status,
        "invitedBy": None,
        "createdAt": created_at,
        "updatedAt": created_at,
    }
    if revoked:
        membership.update(
            {"revokedAt": created_at, "revokedBy": "u-owner"}
        )
    DB.document(f"farmMembers/{farm_id}_{uid}").set(membership)
    return uid, email


def _seed_farm(plan="starter", plan_status="active", name="Test Farm"):
    farm_id = _new_id("farm")
    owner_uid = _new_id("owner")
    owner_email = _email("owner")
    now = datetime.now(timezone.utc)
    farm = {
        "name": name,
        "ownerUid": owner_uid,
        "plan": plan,
        "planStatus": plan_status,
        "currency": "USD",
        "featureGrants": {"all": True},
        "createdAt": now,
    }
    if plan_status == "trial":
        farm["trialEndsAt"] = now + timedelta(days=14)
    DB.document(f"farms/{farm_id}").set(farm)
    _add_member(
        farm_id,
        uid=owner_uid,
        email=owner_email,
        role="owner",
        display_name="Farm Owner",
    )
    return SimpleNamespace(
        farm_id=farm_id, owner_uid=owner_uid, owner_email=owner_email
    )


def _send(farm, to, role, *, uid=None, email=None):
    return SEND(
        _Req(
            uid or farm.owner_uid,
            {"farmId": farm.farm_id, "email": to, "role": role},
            email=email or farm.owner_email,
        )
    )


def _accept(token, uid, email, *, display_name="Invited Person", language="en"):
    return ACCEPT(
        _Req(
            uid,
            {"token": token, "displayName": display_name, "language": language},
            email=email,
            name=display_name,
        )
    )


def _audit_actions(farm_id):
    return [
        (snap.to_dict() or {}).get("action")
        for snap in DB.collection("farms")
        .document(farm_id)
        .collection("auditLog")
        .stream()
    ]


def _path_token(path):
    return parse_qs(urlparse(path).query)["token"][0]


@pytest.fixture(autouse=True)
def fake_email(monkeypatch):
    sent = []
    config = {
        "provider": "smtp",
        "from_email": "RationProfit <no-reply@example.test>",
        "reply_to": "support@example.test",
        "app_url": "https://app.example.test/",
    }
    monkeypatch.setattr(team_module, "_email_config", lambda: (config, []))

    def _send_email(_config, **kwargs):
        sent.append(kwargs)
        return "message-id"

    monkeypatch.setattr(team_module, "_send_email", _send_email)
    return sent


def test_send_invitation_creates_pending_invite_and_emails_link(fake_email):
    farm = _seed_farm()
    to = _email("invitee").upper()
    result = _send(farm, to, "consultant")

    assert result["email"] == to.lower()
    assert result["role"] == "consultant"
    assert result["emailSent"] is True
    invitation = DB.document(
        f"invitations/{result['invitationId']}"
    ).get().to_dict()
    assert invitation["farmId"] == farm.farm_id
    assert invitation["email"] == to.lower()
    assert invitation["role"] == "consultant"
    assert invitation["invitedBy"] == farm.owner_uid
    assert invitation["status"] == "pending"
    assert invitation["resendCount"] == 0
    assert invitation["expiresAt"] > datetime.now(timezone.utc) + timedelta(days=6)
    assert invitation["expiresAt"] < datetime.now(timezone.utc) + timedelta(days=8)

    # Pending invitations are not members and do not consume a seat.
    memberships = list(
        DB.collection("farmMembers").where("farmId", "==", farm.farm_id).stream()
    )
    assert len([m for m in memberships if m.to_dict().get("status") == "active"]) == 1

    assert len(fake_email) == 1
    email = fake_email[0]
    assert email["to"] == to.lower()
    assert "invited" in email["subject"].lower()
    assert "Test Farm" in email["subject"]
    assert email["unsubscribe_url"] is None
    assert (
        f"https://app.example.test/accept-invite?token={result['invitationId']}"
        in email["html_body"]
    )
    assert "consultant" in email["text_body"].lower()
    assert "team.invitation.sent" in _audit_actions(farm.farm_id)


def test_invite_role_permissions_and_existing_owner():
    farm = _seed_farm(plan="professional")
    admin_uid, admin_email = _add_member(
        farm.farm_id, role="farmAdmin", display_name="Farm Admin"
    )

    with pytest.raises(https_fn.HttpsError) as denied:
        _send(farm, _email("newadmin"), "farmAdmin", uid=admin_uid, email=admin_email)
    assert denied.value.code == https_fn.FunctionsErrorCode.PERMISSION_DENIED

    allowed = _send(farm, _email("newconsultant"), "consultant", uid=admin_uid, email=admin_email)
    assert allowed["role"] == "consultant"

    with pytest.raises(https_fn.HttpsError) as owner:
        _send(farm, _email("secondowner"), "owner")
    assert owner.value.code == https_fn.FunctionsErrorCode.INVALID_ARGUMENT

    with pytest.raises(https_fn.HttpsError) as unknown:
        _send(farm, _email("unknown"), "superuser")
    assert unknown.value.code == https_fn.FunctionsErrorCode.INVALID_ARGUMENT


def test_invite_blocks_at_seat_limit_and_in_read_only_state():
    farm = _seed_farm()
    _add_member(farm.farm_id, role="consultant")
    _add_member(farm.farm_id, role="feeder")

    with pytest.raises(https_fn.HttpsError) as full:
        _send(farm, _email("overflow"), "consultant")
    assert full.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION
    assert "3-seat limit" in full.value.message

    grace = _seed_farm(plan="starter", plan_status="grace")
    with pytest.raises(https_fn.HttpsError) as read_only:
        _send(grace, _email("graceinvite"), "consultant")
    assert read_only.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION
    assert "read-only" in read_only.value.message.lower()


def test_pending_invites_do_not_consume_seats_and_duplicates_are_blocked():
    farm = _seed_farm()
    first_email = _email("pending1")
    _send(farm, first_email, "consultant")
    _send(farm, _email("pending2"), "feeder")

    active = [
        m
        for m in DB.collection("farmMembers")
        .where("farmId", "==", farm.farm_id)
        .stream()
        if m.to_dict().get("status") == "active"
    ]
    assert len(active) == 1

    with pytest.raises(https_fn.HttpsError) as duplicate:
        _send(farm, first_email, "feeder")
    assert duplicate.value.code == https_fn.FunctionsErrorCode.ALREADY_EXISTS
    assert "pending" in duplicate.value.message.lower()

    member_uid, member_email = _add_member(farm.farm_id, role="consultant")
    with pytest.raises(https_fn.HttpsError) as existing:
        _send(farm, member_email, "feeder")
    assert existing.value.code == https_fn.FunctionsErrorCode.ALREADY_EXISTS
    assert "already belongs" in existing.value.message.lower()


def test_invitation_email_cap_counts_new_invites_and_resends(
    monkeypatch, fake_email
):
    fixed = datetime(2027, 1, 20, 12, 0, tzinfo=timezone.utc)
    monkeypatch.setattr(team_module, "_now", lambda: fixed)
    farm = _seed_farm()
    team_state = (
        DB.collection("farms")
        .document(farm.farm_id)
        .collection("teamState")
        .document("main")
    )
    team_state.set(
        {"invitationEmailDay": "2027-01-20", "invitationEmailCount": 9}
    )

    first = _send(farm, _email("capfirst"), "consultant")
    assert team_state.get().to_dict()["invitationEmailCount"] == 10

    with pytest.raises(https_fn.HttpsError) as send_capped:
        _send(farm, _email("capsecond"), "feeder")
    assert send_capped.value.code == https_fn.FunctionsErrorCode.RESOURCE_EXHAUSTED
    assert "daily invitation email limit" in send_capped.value.message.lower()

    with pytest.raises(https_fn.HttpsError) as resend_capped:
        RESEND(
            _Req(
                farm.owner_uid,
                {"invitationId": first["invitationId"]},
                email=farm.owner_email,
            )
        )
    assert resend_capped.value.code == https_fn.FunctionsErrorCode.RESOURCE_EXHAUSTED
    assert team_state.get().to_dict()["invitationEmailCount"] == 10

    tomorrow = fixed + timedelta(days=1)
    monkeypatch.setattr(team_module, "_now", lambda: tomorrow)
    _send(farm, _email("captomorrow"), "consultant")
    state = team_state.get().to_dict()
    assert state["invitationEmailDay"] == "2027-01-21"
    assert state["invitationEmailCount"] == 1


def test_invitation_email_failure_keeps_invite_and_warns(monkeypatch):
    def _fail(_config, **_kwargs):
        raise team_module.EmailSendError("smtp down")

    monkeypatch.setattr(team_module, "_send_email", _fail)
    farm = _seed_farm()
    result = _send(farm, _email("emailfail"), "feeder")

    assert result["emailSent"] is False
    assert "could not be sent" in result["warning"].lower()
    assert DB.document(
        f"invitations/{result['invitationId']}"
    ).get().exists


def test_get_team_roster_pending_invites_seats_and_manager_only_access():
    farm = _seed_farm()
    consultant_uid, consultant_email = _add_member(
        farm.farm_id, role="consultant", display_name="Consultant One"
    )
    invite = _send(farm, _email("pendingview"), "feeder")

    team = GET_TEAM(
        _Req(farm.owner_uid, {"farmId": farm.farm_id}, email=farm.owner_email)
    )
    assert team["activeSeats"] == 2
    assert team["seatLimit"] == 3
    assert team["canInvite"] is True
    assert team["inviteBlockedReason"] is None
    assert team["invitableRoles"] == ["farmAdmin", "consultant", "feeder"]
    assert [m["role"] for m in team["members"]] == ["owner", "consultant"]
    assert team["members"][0]["email"] == farm.owner_email
    assert team["members"][1]["email"] == consultant_email
    assert team["members"][1]["displayName"] == "Consultant One"
    assert len(team["invitations"]) == 1
    assert team["invitations"][0]["id"] == invite["invitationId"]
    assert team["invitations"][0]["canManage"] is True

    with pytest.raises(https_fn.HttpsError) as denied:
        GET_TEAM(
            _Req(consultant_uid, {"farmId": farm.farm_id}, email=consultant_email)
        )
    assert denied.value.code == https_fn.FunctionsErrorCode.PERMISSION_DENIED

    DB.document(f"farms/{farm.farm_id}").update({"planStatus": "grace"})
    read_only = GET_TEAM(
        _Req(farm.owner_uid, {"farmId": farm.farm_id}, email=farm.owner_email)
    )
    assert read_only["writeable"] is False
    assert read_only["canInvite"] is False
    assert read_only["inviteBlockedReason"] == "read_only"
    assert len(read_only["members"]) == 2


def test_acceptance_rechecks_seats_then_creates_profile_without_trial():
    farm = _seed_farm()
    invitee_uid = _new_id("invitee")
    invitee_email = _email("invitee")
    invite = _send(farm, invitee_email, "consultant")
    _add_member(farm.farm_id, role="consultant")
    _add_member(farm.farm_id, role="feeder")

    with pytest.raises(https_fn.HttpsError) as full:
        _accept(invite["invitationId"], invitee_uid, invitee_email)
    assert full.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION
    assert not DB.document(f"users/{invitee_uid}").get().exists
    assert not DB.document(f"farmMembers/{farm.farm_id}_{invitee_uid}").get().exists

    members = list(
        DB.collection("farmMembers").where("farmId", "==", farm.farm_id).stream()
    )
    filler = next(
        m for m in members if m.to_dict().get("role") == "feeder"
    )
    filler.reference.update({"status": "revoked"})

    result = _accept(
        invite["invitationId"], invitee_uid, invitee_email, language="it"
    )
    assert result["farmId"] == farm.farm_id
    assert result["role"] == "consultant"

    membership = DB.document(
        f"farmMembers/{farm.farm_id}_{invitee_uid}"
    ).get().to_dict()
    assert membership["status"] == "active"
    assert membership["role"] == "consultant"
    assert membership["invitedBy"] == farm.owner_uid
    assert membership["joinedAt"]

    profile = DB.document(f"users/{invitee_uid}").get().to_dict()
    assert profile["email"] == invitee_email.lower()
    assert profile["displayName"] == "Invited Person"
    assert profile["farmId"] == farm.farm_id
    assert profile["language"] == "it"
    assert profile["marketingConsent"] is False
    assert "trialUsedAt" not in profile
    assert "usAttestationAt" not in profile

    accepted = DB.document(f"invitations/{invite['invitationId']}").get().to_dict()
    assert accepted["status"] == "accepted"
    assert accepted["acceptedBy"] == invitee_uid
    assert "team.invitation.accepted" in _audit_actions(farm.farm_id)

    owned_trials = list(
        DB.collection("farms").where("ownerUid", "==", invitee_uid).stream()
    )
    assert owned_trials == []


def test_reinviting_revoked_member_reactivates_same_document():
    farm = _seed_farm()
    original_created = datetime.now(timezone.utc) - timedelta(days=30)
    uid, email = _add_member(
        farm.farm_id,
        role="consultant",
        status="revoked",
        created_at=original_created,
        revoked=True,
        display_name="Returning Member",
    )
    invite = _send(farm, email, "feeder")
    _accept(invite["invitationId"], uid, email, display_name="Ignored Existing Name")

    membership = DB.document(f"farmMembers/{farm.farm_id}_{uid}").get().to_dict()
    assert membership["status"] == "active"
    assert membership["role"] == "feeder"
    assert membership["createdAt"] == original_created
    assert "revokedAt" not in membership
    assert "revokedBy" not in membership
    profile = DB.document(f"users/{uid}").get().to_dict()
    assert profile["displayName"] == "Returning Member"


def test_acceptance_rejects_wrong_email_and_expired_invite():
    farm = _seed_farm()
    invitee_email = _email("invitee")
    owner_email = _email("owner2")
    invite = _send(farm, invitee_email, "consultant")

    wrong_uid = _new_id("wrong")
    with pytest.raises(https_fn.HttpsError) as mismatch:
        _accept(invite["invitationId"], wrong_uid, owner_email)
    assert mismatch.value.code == https_fn.FunctionsErrorCode.PERMISSION_DENIED
    assert invitee_email in mismatch.value.message
    assert DB.document(
        f"invitations/{invite['invitationId']}"
    ).get().to_dict()["status"] == "pending"

    expired_email = _email("expired")
    expired = _send(farm, expired_email, "feeder")
    late_uid = _new_id("late")
    DB.document(f"invitations/{expired['invitationId']}").update(
        {"expiresAt": datetime.now(timezone.utc) - timedelta(minutes=1)}
    )
    with pytest.raises(https_fn.HttpsError) as expired_accept:
        _accept(expired["invitationId"], late_uid, expired_email)
    assert expired_accept.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION
    assert "expired" in expired_accept.value.message.lower()
    assert not DB.document(f"farmMembers/{farm.farm_id}_{late_uid}").get().exists

    with pytest.raises(https_fn.HttpsError) as expired_preview:
        PREVIEW(_Req(None, {"token": expired["invitationId"]}))
    assert expired_preview.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION


def test_resend_uses_same_token_revoke_cancels_and_expiry_requires_new_invite(fake_email):
    farm = _seed_farm()
    to = _email("resend")
    invite = _send(farm, to, "consultant")
    old = DB.document(f"invitations/{invite['invitationId']}").get().to_dict()

    resent = RESEND(
        _Req(
            farm.owner_uid,
            {"invitationId": invite["invitationId"]},
            email=farm.owner_email,
        )
    )
    assert resent["invitationId"] == invite["invitationId"]
    assert resent["emailSent"] is True
    updated = DB.document(f"invitations/{invite['invitationId']}").get().to_dict()
    assert updated["status"] == "pending"
    assert updated["resendCount"] == 1
    assert updated["expiresAt"] > old["expiresAt"]
    assert len(fake_email) == 2
    assert "team.invitation.resent" in _audit_actions(farm.farm_id)

    revoked = REVOKE(
        _Req(
            farm.owner_uid,
            {"invitationId": invite["invitationId"]},
            email=farm.owner_email,
        )
    )
    assert revoked == {"ok": True}
    assert DB.document(
        f"invitations/{invite['invitationId']}"
    ).get().to_dict()["status"] == "revoked"
    with pytest.raises(https_fn.HttpsError):
        _accept(invite["invitationId"], _new_id("revoked"), to)
    with pytest.raises(https_fn.HttpsError):
        RESEND(
            _Req(
                farm.owner_uid,
                {"invitationId": invite["invitationId"]},
                email=farm.owner_email,
            )
        )

    expired = _send(farm, _email("oldlink"), "feeder")
    DB.document(f"invitations/{expired['invitationId']}").update(
        {"expiresAt": datetime.now(timezone.utc) - timedelta(hours=1)}
    )
    with pytest.raises(https_fn.HttpsError):
        RESEND(
            _Req(
                farm.owner_uid,
                {"invitationId": expired["invitationId"]},
                email=farm.owner_email,
            )
        )
    replacement = _send(farm, DB.document(f"invitations/{expired['invitationId']}").get().to_dict()["email"], "consultant")
    assert replacement["invitationId"] != expired["invitationId"]
    assert DB.document(
        f"invitations/{expired['invitationId']}"
    ).get().to_dict()["status"] == "expired"
    assert DB.document(
        f"invitations/{replacement['invitationId']}"
    ).get().to_dict()["status"] == "pending"


def test_admin_cannot_manage_a_farm_admin_invite():
    farm = _seed_farm(plan="professional")
    admin_uid, admin_email = _add_member(farm.farm_id, role="farmAdmin")
    invite = _send(farm, _email("admininvite"), "farmAdmin")

    team = GET_TEAM(
        _Req(admin_uid, {"farmId": farm.farm_id}, email=admin_email)
    )
    view = next(i for i in team["invitations"] if i["id"] == invite["invitationId"])
    assert view["canManage"] is False
    assert team["invitableRoles"] == ["consultant", "feeder"]
    with pytest.raises(https_fn.HttpsError):
        REVOKE(
            _Req(
                admin_uid,
                {"invitationId": invite["invitationId"]},
                email=admin_email,
            )
        )
    with pytest.raises(https_fn.HttpsError):
        RESEND(
            _Req(
                admin_uid,
                {"invitationId": invite["invitationId"]},
                email=admin_email,
            )
        )


def test_public_preview_shows_invitation_without_token_and_reports_seat_blocks():
    farm = _seed_farm()
    to = _email("preview")
    invite = _send(farm, to, "consultant")

    preview = PREVIEW(_Req(None, {"token": invite["invitationId"]}))
    assert preview["farmName"] == "Test Farm"
    assert preview["email"] == to
    assert preview["role"] == "consultant"
    assert preview["inviterName"] == "Farm Owner"
    assert preview["acceptAvailable"] is True
    assert preview["blockedReason"] is None
    assert invite["invitationId"] not in str(preview)

    _add_member(farm.farm_id, role="consultant")
    _add_member(farm.farm_id, role="feeder")
    full = PREVIEW(_Req(None, {"token": invite["invitationId"]}))
    assert full["acceptAvailable"] is False
    assert full["blockedReason"] == "seat_limit"

    DB.document(f"farms/{farm.farm_id}").update({"planStatus": "grace"})
    grace = PREVIEW(_Req(None, {"token": invite["invitationId"]}))
    assert grace["acceptAvailable"] is False
    assert grace["blockedReason"] == "read_only"


def test_set_active_farm_requires_active_membership_and_updates_profile():
    farm = _seed_farm()
    other_farm_id = _new_id("otherfarm")
    DB.document(f"farms/{other_farm_id}").set(
        {"name": "Other Farm", "ownerUid": "someone-else", "planStatus": "active"}
    )
    DB.document(f"farmMembers/{other_farm_id}_{farm.owner_uid}").set(
        {
            "farmId": other_farm_id,
            "uid": farm.owner_uid,
            "role": "consultant",
            "status": "active",
        }
    )
    result = SET_ACTIVE(
        _Req(
            farm.owner_uid, {"farmId": other_farm_id}, email=farm.owner_email
        )
    )
    assert result == {"farmId": other_farm_id}
    assert DB.document(f"users/{farm.owner_uid}").get().to_dict()["farmId"] == other_farm_id

    no_membership_farm = _new_id("nofarm")
    DB.document(f"farms/{no_membership_farm}").set(
        {"name": "No Membership", "ownerUid": "someone-else", "planStatus": "active"}
    )
    with pytest.raises(https_fn.HttpsError) as denied:
        SET_ACTIVE(
            _Req(
                farm.owner_uid,
                {"farmId": no_membership_farm},
                email=farm.owner_email,
            )
        )
    assert denied.value.code == https_fn.FunctionsErrorCode.PERMISSION_DENIED
    assert DB.document(f"users/{farm.owner_uid}").get().to_dict()["farmId"] == other_farm_id


def test_concurrent_accepts_cannot_exceed_the_last_seat():
    farm = _seed_farm()
    _add_member(farm.farm_id, role="consultant")
    pending = []
    for index in range(2):
        email = _email(f"race{index}")
        invite = _send(farm, email, "feeder")
        pending.append((_new_id(f"race{index}"), email, invite["invitationId"]))

    def _attempt(item):
        uid, email, token = item
        try:
            return ("ok", _accept(token, uid, email))
        except https_fn.HttpsError as exc:
            return ("error", exc)

    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes = list(pool.map(_attempt, pending))

    statuses = sorted(status for status, _ in outcomes)
    assert statuses == ["error", "ok"]
    loser = next(value for status, value in outcomes if status == "error")
    assert loser.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION
    active = [
        m
        for m in DB.collection("farmMembers")
        .where("farmId", "==", farm.farm_id)
        .stream()
        if m.to_dict().get("status") == "active"
    ]
    assert len(active) == 3


def test_owner_and_admin_role_change_permissions_and_last_owner_protection():
    farm = _seed_farm(plan="professional")
    admin_uid, admin_email = _add_member(
        farm.farm_id, role="farmAdmin", display_name="Admin One"
    )
    consultant_uid, consultant_email = _add_member(
        farm.farm_id, role="consultant", display_name="Consultant One"
    )
    feeder_uid, feeder_email = _add_member(
        farm.farm_id, role="feeder", display_name="Feeder One"
    )

    promoted = UPDATE_ROLE(
        _Req(
            farm.owner_uid,
            {"farmId": farm.farm_id, "memberUid": consultant_uid, "role": "farmAdmin"},
            email=farm.owner_email,
        )
    )
    assert promoted["role"] == "farmAdmin"
    assert promoted["unchanged"] is False
    assert DB.document(
        f"farmMembers/{farm.farm_id}_{consultant_uid}"
    ).get().to_dict()["role"] == "farmAdmin"
    assert "team.member.role_changed" in _audit_actions(farm.farm_id)

    with pytest.raises(https_fn.HttpsError) as promote_by_admin:
        UPDATE_ROLE(
            _Req(
                admin_uid,
                {"farmId": farm.farm_id, "memberUid": feeder_uid, "role": "farmAdmin"},
                email=admin_email,
            )
        )
    assert promote_by_admin.value.code == https_fn.FunctionsErrorCode.PERMISSION_DENIED

    demoted = UPDATE_ROLE(
        _Req(
            admin_uid,
            {"farmId": farm.farm_id, "memberUid": feeder_uid, "role": "consultant"},
            email=admin_email,
        )
    )
    assert demoted["role"] == "consultant"

    with pytest.raises(https_fn.HttpsError) as peer_admin:
        UPDATE_ROLE(
            _Req(
                admin_uid,
                {
                    "farmId": farm.farm_id,
                    "memberUid": consultant_uid,
                    "role": "feeder",
                },
                email=admin_email,
            )
        )
    assert peer_admin.value.code == https_fn.FunctionsErrorCode.PERMISSION_DENIED

    with pytest.raises(https_fn.HttpsError) as owner_target:
        UPDATE_ROLE(
            _Req(
                admin_uid,
                {"farmId": farm.farm_id, "memberUid": farm.owner_uid, "role": "consultant"},
                email=admin_email,
            )
        )
    assert owner_target.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION

    with pytest.raises(https_fn.HttpsError) as self_change:
        UPDATE_ROLE(
            _Req(
                farm.owner_uid,
                {"farmId": farm.farm_id, "memberUid": farm.owner_uid, "role": "consultant"},
                email=farm.owner_email,
            )
        )
    assert self_change.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION

    with pytest.raises(https_fn.HttpsError) as owner_role:
        UPDATE_ROLE(
            _Req(
                farm.owner_uid,
                {"farmId": farm.farm_id, "memberUid": admin_uid, "role": "owner"},
                email=farm.owner_email,
            )
        )
    assert owner_role.value.code == https_fn.FunctionsErrorCode.INVALID_ARGUMENT

    revoked_uid, _ = _add_member(
        farm.farm_id, role="consultant", status="revoked", revoked=True
    )
    with pytest.raises(https_fn.HttpsError) as revoked_target:
        UPDATE_ROLE(
            _Req(
                farm.owner_uid,
                {
                    "farmId": farm.farm_id,
                    "memberUid": revoked_uid,
                    "role": "feeder",
                },
                email=farm.owner_email,
            )
        )
    assert revoked_target.value.code == https_fn.FunctionsErrorCode.NOT_FOUND

    # The owner can demote an admin back to consultant.
    demoted_admin = UPDATE_ROLE(
        _Req(
            farm.owner_uid,
            {"farmId": farm.farm_id, "memberUid": admin_uid, "role": "consultant"},
            email=farm.owner_email,
        )
    )
    assert demoted_admin["role"] == "consultant"


def test_revoke_member_permissions_preserves_document_and_releases_seat_hold():
    farm = _seed_farm(plan="starter")
    admin1_uid, admin1_email = _add_member(
        farm.farm_id, role="farmAdmin", display_name="Admin One"
    )
    admin2_uid, admin2_email = _add_member(
        farm.farm_id, role="farmAdmin", display_name="Admin Two"
    )
    admin1_before = DB.document(
        f"farmMembers/{farm.farm_id}_{admin1_uid}"
    ).get().to_dict()
    DB.document(f"farms/{farm.farm_id}").update(
        {"seatLimitExceeded": True, "featureGrants": {"all": True}}
    )

    with pytest.raises(https_fn.HttpsError) as owner_target:
        REVOKE_MEMBER(
            _Req(
                admin1_uid,
                {"farmId": farm.farm_id, "memberUid": farm.owner_uid},
                email=admin1_email,
            )
        )
    assert owner_target.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION

    with pytest.raises(https_fn.HttpsError) as self_remove:
        REVOKE_MEMBER(
            _Req(
                admin1_uid,
                {"farmId": farm.farm_id, "memberUid": admin1_uid},
                email=admin1_email,
            )
        )
    assert self_remove.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION

    with pytest.raises(https_fn.HttpsError) as peer_admin:
        REVOKE_MEMBER(
            _Req(
                admin1_uid,
                {"farmId": farm.farm_id, "memberUid": admin2_uid},
                email=admin1_email,
            )
        )
    assert peer_admin.value.code == https_fn.FunctionsErrorCode.PERMISSION_DENIED

    with pytest.raises(https_fn.HttpsError) as owner_self:
        REVOKE_MEMBER(
            _Req(
                farm.owner_uid,
                {"farmId": farm.farm_id, "memberUid": farm.owner_uid},
                email=farm.owner_email,
            )
        )
    assert owner_self.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION

    removed = REVOKE_MEMBER(
        _Req(
            farm.owner_uid,
            {"farmId": farm.farm_id, "memberUid": admin1_uid},
            email=farm.owner_email,
        )
    )
    assert removed["ok"] is True
    assert removed["seatLimitExceeded"] is False
    assert removed["grantsApplied"] is True

    admin1_after = DB.document(
        f"farmMembers/{farm.farm_id}_{admin1_uid}"
    ).get().to_dict()
    assert admin1_after["status"] == "revoked"
    assert admin1_after["role"] == "farmAdmin"
    assert admin1_after["createdAt"] == admin1_before["createdAt"]
    assert admin1_after["revokedBy"] == farm.owner_uid
    assert admin1_after["revokedAt"]
    assert DB.document(f"users/{admin1_uid}").get().to_dict()["farmId"] == ""
    assert "team.member.revoked" in _audit_actions(farm.farm_id)

    farm_after = DB.document(f"farms/{farm.farm_id}").get().to_dict()
    assert farm_after["seatLimitExceeded"] is False
    from billing import PLAN_GRANTS

    assert farm_after["featureGrants"] == PLAN_GRANTS["starter"]

    team = GET_TEAM(
        _Req(farm.owner_uid, {"farmId": farm.farm_id}, email=farm.owner_email)
    )
    assert team["activeSeats"] == 2
    assert {member["uid"] for member in team["members"]} == {
        farm.owner_uid,
        admin2_uid,
    }

    # Farm admins may remove consultants/feeders (not other admins or owners).
    consultant_uid, _ = _add_member(farm.farm_id, role="consultant")
    removed_consultant = REVOKE_MEMBER(
        _Req(
            admin2_uid,
            {"farmId": farm.farm_id, "memberUid": consultant_uid},
            email=admin2_email,
        )
    )
    assert removed_consultant["ok"] is True
    assert DB.document(
        f"farmMembers/{farm.farm_id}_{consultant_uid}"
    ).get().to_dict()["status"] == "revoked"


def test_revoked_member_can_be_reinvited_and_reactivates_the_same_document():
    farm = _seed_farm(plan="starter")
    member_uid, member_email = _add_member(farm.farm_id, role="consultant")
    original = DB.document(
        f"farmMembers/{farm.farm_id}_{member_uid}"
    ).get().to_dict()

    REVOKE_MEMBER(
        _Req(
            farm.owner_uid,
            {"farmId": farm.farm_id, "memberUid": member_uid},
            email=farm.owner_email,
        )
    )
    assert DB.document(
        f"farmMembers/{farm.farm_id}_{member_uid}"
    ).get().to_dict()["status"] == "revoked"

    invite = _send(farm, member_email, "feeder")
    _accept(invite["invitationId"], member_uid, member_email)

    reactivated = DB.document(
        f"farmMembers/{farm.farm_id}_{member_uid}"
    ).get().to_dict()
    assert reactivated["status"] == "active"
    assert reactivated["role"] == "feeder"
    assert reactivated["createdAt"] == original["createdAt"]
    assert "revokedAt" not in reactivated
    assert "revokedBy" not in reactivated
    assert len(
        list(
            DB.collection("farmMembers")
            .where("farmId", "==", farm.farm_id)
            .stream()
        )
    ) == 2


def test_revoking_a_member_moves_their_active_farm_to_another_membership():
    farm_a = _seed_farm(plan="professional")
    farm_b = _seed_farm(plan="professional")
    target_uid, target_email = _add_member(
        farm_a.farm_id, role="consultant", display_name="Multi Farm Person"
    )
    _add_member(
        farm_b.farm_id,
        uid=target_uid,
        email=target_email,
        role="feeder",
        display_name="Multi Farm Person",
    )
    DB.document(f"users/{target_uid}").update({"farmId": farm_a.farm_id})

    REVOKE_MEMBER(
        _Req(
            farm_a.owner_uid,
            {"farmId": farm_a.farm_id, "memberUid": target_uid},
            email=farm_a.owner_email,
        )
    )

    assert DB.document(f"users/{target_uid}").get().to_dict()["farmId"] == farm_b.farm_id
    assert DB.document(
        f"farmMembers/{farm_a.farm_id}_{target_uid}"
    ).get().to_dict()["status"] == "revoked"
    assert DB.document(
        f"farmMembers/{farm_b.farm_id}_{target_uid}"
    ).get().to_dict()["status"] == "active"


def test_get_team_exposes_member_management_flags():
    farm = _seed_farm(plan="professional")
    admin_uid, admin_email = _add_member(farm.farm_id, role="farmAdmin")
    consultant_uid, _ = _add_member(farm.farm_id, role="consultant")

    owner_view = GET_TEAM(
        _Req(farm.owner_uid, {"farmId": farm.farm_id}, email=farm.owner_email)
    )
    by_uid = {member["uid"]: member for member in owner_view["members"]}
    assert by_uid[farm.owner_uid]["canChangeRole"] is False
    assert by_uid[farm.owner_uid]["canRevoke"] is False
    assert by_uid[admin_uid]["canChangeRole"] is True
    assert by_uid[admin_uid]["canRevoke"] is True
    assert by_uid[admin_uid]["availableRoles"] == [
        "farmAdmin",
        "consultant",
        "feeder",
    ]
    assert by_uid[consultant_uid]["canChangeRole"] is True

    admin_view = GET_TEAM(
        _Req(admin_uid, {"farmId": farm.farm_id}, email=admin_email)
    )
    admin_by_uid = {member["uid"]: member for member in admin_view["members"]}
    assert admin_by_uid[farm.owner_uid]["canChangeRole"] is False
    assert admin_by_uid[admin_uid]["canChangeRole"] is False
    assert admin_by_uid[consultant_uid]["canChangeRole"] is True
    assert admin_by_uid[consultant_uid]["availableRoles"] == [
        "consultant",
        "feeder",
    ]


def test_ownership_transfer_request_preview_and_single_pending(fake_email):
    farm = _seed_farm(plan="professional")
    admin_uid, admin_email = _add_member(
        farm.farm_id, role="farmAdmin", display_name="Admin Successor"
    )

    with pytest.raises(https_fn.HttpsError) as non_owner:
        INITIATE_TRANSFER(
            _Req(
                admin_uid,
                {"farmId": farm.farm_id, "toUid": farm.owner_uid},
                email=admin_email,
            )
        )
    assert non_owner.value.code == https_fn.FunctionsErrorCode.PERMISSION_DENIED

    with pytest.raises(https_fn.HttpsError) as self_transfer:
        INITIATE_TRANSFER(
            _Req(
                farm.owner_uid,
                {"farmId": farm.farm_id, "toUid": farm.owner_uid},
                email=farm.owner_email,
            )
        )
    assert self_transfer.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION

    result = INITIATE_TRANSFER(
        _Req(
            farm.owner_uid,
            {"farmId": farm.farm_id, "toUid": admin_uid},
            email=farm.owner_email,
        )
    )
    assert result["emailSent"] is True
    transfer = DB.document(
        f"ownershipTransfers/{result['transferId']}"
    ).get().to_dict()
    assert transfer["farmId"] == farm.farm_id
    assert transfer["fromUid"] == farm.owner_uid
    assert transfer["toUid"] == admin_uid
    assert transfer["toEmail"] == admin_email.lower()
    assert transfer["status"] == "pending"
    assert transfer["resendCount"] == 0
    assert "team.ownership_transfer.requested" in _audit_actions(farm.farm_id)

    assert len(fake_email) == 1
    email = fake_email[0]
    assert email["to"] == admin_email.lower()
    assert "ownership" in email["subject"].lower()
    assert email["unsubscribe_url"] is None
    assert (
        f"https://app.example.test/confirm-ownership?token={result['transferId']}"
        in email["html_body"]
    )

    preview = GET_TRANSFER(_Req(None, {"token": result["transferId"]}))
    assert preview["farmName"] == "Test Farm"
    assert preview["fromOwnerName"] == "Farm Owner"
    assert preview["toName"] == "Admin Successor"
    assert preview["toEmail"] == admin_email.lower()
    assert preview["expiresAt"]

    owner_team = GET_TEAM(
        _Req(farm.owner_uid, {"farmId": farm.farm_id}, email=farm.owner_email)
    )
    pending = owner_team["pendingOwnershipTransfer"]
    assert pending["id"] == result["transferId"]
    assert pending["toUid"] == admin_uid
    assert pending["toName"] == "Admin Successor"
    owner_team = None

    admin_team = GET_TEAM(
        _Req(admin_uid, {"farmId": farm.farm_id}, email=admin_email)
    )
    assert admin_team["pendingOwnershipTransfer"] is None

    with pytest.raises(https_fn.HttpsError) as second_pending:
        INITIATE_TRANSFER(
            _Req(
                farm.owner_uid,
                {"farmId": farm.farm_id, "toUid": admin_uid},
                email=farm.owner_email,
            )
        )
    assert second_pending.value.code == https_fn.FunctionsErrorCode.ALREADY_EXISTS
    assert len(fake_email) == 1


def test_ownership_transfer_resend_cancel_and_expiry(fake_email):
    farm = _seed_farm(plan="professional")
    admin_uid, admin_email = _add_member(
        farm.farm_id, role="farmAdmin", display_name="Admin Successor"
    )
    first = INITIATE_TRANSFER(
        _Req(
            farm.owner_uid,
            {"farmId": farm.farm_id, "toUid": admin_uid},
            email=farm.owner_email,
        )
    )

    with pytest.raises(https_fn.HttpsError) as target_resend:
        RESEND_TRANSFER(
            _Req(
                admin_uid,
                {"transferId": first["transferId"]},
                email=admin_email,
            )
        )
    assert target_resend.value.code == https_fn.FunctionsErrorCode.PERMISSION_DENIED

    old = DB.document(
        f"ownershipTransfers/{first['transferId']}"
    ).get().to_dict()
    resent = RESEND_TRANSFER(
        _Req(
            farm.owner_uid,
            {"transferId": first["transferId"]},
            email=farm.owner_email,
        )
    )
    assert resent["transferId"] == first["transferId"]
    assert resent["emailSent"] is True
    updated = DB.document(
        f"ownershipTransfers/{first['transferId']}"
    ).get().to_dict()
    assert updated["resendCount"] == 1
    assert updated["expiresAt"] > old["expiresAt"]
    assert len(fake_email) == 2

    with pytest.raises(https_fn.HttpsError) as target_cancel:
        CANCEL_TRANSFER(
            _Req(
                admin_uid,
                {"transferId": first["transferId"]},
                email=admin_email,
            )
        )
    assert target_cancel.value.code == https_fn.FunctionsErrorCode.PERMISSION_DENIED

    canceled = CANCEL_TRANSFER(
        _Req(
            farm.owner_uid,
            {"transferId": first["transferId"]},
            email=farm.owner_email,
        )
    )
    assert canceled == {"ok": True}
    assert DB.document(
        f"ownershipTransfers/{first['transferId']}"
    ).get().to_dict()["status"] == "revoked"
    with pytest.raises(https_fn.HttpsError) as canceled_confirm:
        CONFIRM_TRANSFER(
            _Req(
                admin_uid,
                {"token": first["transferId"]},
                email=admin_email,
            )
        )
    assert canceled_confirm.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION

    second = INITIATE_TRANSFER(
        _Req(
            farm.owner_uid,
            {"farmId": farm.farm_id, "toUid": admin_uid},
            email=farm.owner_email,
        )
    )
    DB.document(
        f"ownershipTransfers/{second['transferId']}"
    ).update({"expiresAt": datetime.now(timezone.utc) - timedelta(hours=1)})
    with pytest.raises(https_fn.HttpsError) as expired_preview:
        GET_TRANSFER(_Req(None, {"token": second["transferId"]}))
    assert expired_preview.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION
    with pytest.raises(https_fn.HttpsError) as expired_resend:
        RESEND_TRANSFER(
            _Req(
                farm.owner_uid,
                {"transferId": second["transferId"]},
                email=farm.owner_email,
            )
        )
    assert expired_resend.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION

    third = INITIATE_TRANSFER(
        _Req(
            farm.owner_uid,
            {"farmId": farm.farm_id, "toUid": admin_uid},
            email=farm.owner_email,
        )
    )
    assert third["transferId"] != second["transferId"]
    assert DB.document(
        f"ownershipTransfers/{second['transferId']}"
    ).get().to_dict()["status"] == "expired"


def test_ownership_transfer_confirmation_swaps_roles_and_syncs_billing(monkeypatch):
    farm = _seed_farm(plan="professional")
    admin_uid, admin_email = _add_member(
        farm.farm_id, role="farmAdmin", display_name="New Owner"
    )
    consultant_uid, consultant_email = _add_member(
        farm.farm_id, role="consultant", display_name="Consultant"
    )
    from_created = DB.document(
        f"farmMembers/{farm.farm_id}_{farm.owner_uid}"
    ).get().to_dict()
    transfer = INITIATE_TRANSFER(
        _Req(
            farm.owner_uid,
            {"farmId": farm.farm_id, "toUid": admin_uid},
            email=farm.owner_email,
        )
    )

    with pytest.raises(https_fn.HttpsError) as not_target:
        CONFIRM_TRANSFER(
            _Req(
                consultant_uid,
                {"token": transfer["transferId"]},
                email=consultant_email,
            )
        )
    assert not_target.value.code == https_fn.FunctionsErrorCode.PERMISSION_DENIED

    sync_calls = []

    def fake_sync(db, farm_id, new_owner_uid):
        sync_calls.append((farm_id, new_owner_uid))
        return {"needed": True, "updated": True, "reason": None}

    monkeypatch.setattr(team_module, "sync_billing_owner_contact", fake_sync)
    result = CONFIRM_TRANSFER(
        _Req(
            admin_uid,
            {"token": transfer["transferId"]},
            email=admin_email,
        )
    )
    assert result["farmId"] == farm.farm_id
    assert result["previousOwnerUid"] == farm.owner_uid
    assert result["newOwnerUid"] == admin_uid
    assert result["billingContactSynced"] is True
    assert result["warning"] is None
    assert sync_calls == [(farm.farm_id, admin_uid)]

    old_owner_member = DB.document(
        f"farmMembers/{farm.farm_id}_{farm.owner_uid}"
    ).get().to_dict()
    new_owner_member = DB.document(
        f"farmMembers/{farm.farm_id}_{admin_uid}"
    ).get().to_dict()
    assert old_owner_member["status"] == "active"
    assert old_owner_member["role"] == "farmAdmin"
    assert old_owner_member["createdAt"] == from_created["createdAt"]
    assert new_owner_member["status"] == "active"
    assert new_owner_member["role"] == "owner"
    assert DB.document(f"farms/{farm.farm_id}").get().to_dict()["ownerUid"] == admin_uid
    assert DB.document(f"users/{admin_uid}").get().to_dict()["farmId"] == farm.farm_id
    accepted = DB.document(
        f"ownershipTransfers/{transfer['transferId']}"
    ).get().to_dict()
    assert accepted["status"] == "accepted"
    assert accepted["confirmedBy"] == admin_uid
    assert "team.ownership_transferred" in _audit_actions(farm.farm_id)

    new_owner_team = GET_TEAM(
        _Req(admin_uid, {"farmId": farm.farm_id}, email=admin_email)
    )
    assert new_owner_team["callerRole"] == "owner"
    assert new_owner_team["pendingOwnershipTransfer"] is None
    owner_member = next(
        member for member in new_owner_team["members"] if member["uid"] == admin_uid
    )
    assert owner_member["role"] == "owner"
    assert owner_member["canChangeRole"] is False
    old_owner_team = GET_TEAM(
        _Req(farm.owner_uid, {"farmId": farm.farm_id}, email=farm.owner_email)
    )
    assert old_owner_team["callerRole"] == "farmAdmin"
    assert old_owner_team["pendingOwnershipTransfer"] is None

    with pytest.raises(https_fn.HttpsError) as already_accepted:
        CONFIRM_TRANSFER(
            _Req(
                admin_uid,
                {"token": transfer["transferId"]},
                email=admin_email,
            )
        )
    assert already_accepted.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION


def test_ownership_transfer_billing_sync_failure_still_transfers_and_warns(
    monkeypatch, caplog
):
    farm = _seed_farm(plan="professional")
    admin_uid, admin_email = _add_member(farm.farm_id, role="farmAdmin")
    transfer = INITIATE_TRANSFER(
        _Req(
            farm.owner_uid,
            {"farmId": farm.farm_id, "toUid": admin_uid},
            email=farm.owner_email,
        )
    )
    monkeypatch.setattr(
        team_module,
        "sync_billing_owner_contact",
        lambda db, farm_id, new_owner_uid: {
            "needed": True,
            "updated": False,
            "reason": "stripe_error",
        },
    )
    caplog.set_level(logging.ERROR)
    result = CONFIRM_TRANSFER(
        _Req(
            admin_uid,
            {"token": transfer["transferId"]},
            email=admin_email,
        )
    )
    assert result["billingContactSynced"] is False
    assert "billing contact email could not be updated" in result["warning"]
    assert (
        "OPERATOR_ALERT ownership_transfer_billing_sync_failed"
        in caplog.text
    )
    assert DB.document(
        f"ownershipTransfers/{transfer['transferId']}"
    ).get().to_dict()["status"] == "accepted"
    assert DB.document(f"farms/{farm.farm_id}").get().to_dict()["ownerUid"] == admin_uid


def test_pending_ownership_transfer_blocks_revoking_its_target():
    farm = _seed_farm(plan="professional")
    admin_uid, admin_email = _add_member(farm.farm_id, role="farmAdmin")
    transfer = INITIATE_TRANSFER(
        _Req(
            farm.owner_uid,
            {"farmId": farm.farm_id, "toUid": admin_uid},
            email=farm.owner_email,
        )
    )
    with pytest.raises(https_fn.HttpsError) as blocked:
        REVOKE_MEMBER(
            _Req(
                farm.owner_uid,
                {"farmId": farm.farm_id, "memberUid": admin_uid},
                email=farm.owner_email,
            )
        )
    assert blocked.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION

    CANCEL_TRANSFER(
        _Req(
            farm.owner_uid,
            {"transferId": transfer["transferId"]},
            email=farm.owner_email,
        )
    )
    removed = REVOKE_MEMBER(
        _Req(
            farm.owner_uid,
            {"farmId": farm.farm_id, "memberUid": admin_uid},
            email=farm.owner_email,
        )
    )
    assert removed["ok"] is True


def test_farm_deletion_request_revokes_team_access_cancels_pending_actions_and_notifies(fake_email):
    farm = _seed_farm(plan="professional")
    admin_uid, admin_email = _add_member(
        farm.farm_id, role="farmAdmin", display_name="Farm Admin"
    )
    consultant_uid, consultant_email = _add_member(
        farm.farm_id, role="consultant", display_name="Consultant"
    )
    pre_revoked_uid, _ = _add_member(
        farm.farm_id, role="feeder", status="revoked", revoked=True
    )
    now = datetime.now(timezone.utc)
    DB.document("invitations/pending-delete-invite").set(
        {
            "farmId": farm.farm_id,
            "email": "delete-invitee@example.test",
            "role": "consultant",
            "status": "pending",
            "invitedBy": farm.owner_uid,
            "createdAt": now,
            "updatedAt": now,
            "expiresAt": now + timedelta(days=7),
            "resendCount": 0,
        }
    )
    DB.document("ownershipTransfers/pending-delete-transfer").set(
        {
            "farmId": farm.farm_id,
            "fromUid": farm.owner_uid,
            "toUid": admin_uid,
            "toEmail": admin_email,
            "status": "pending",
            "createdAt": now,
            "updatedAt": now,
            "expiresAt": now + timedelta(days=7),
        }
    )

    result = REQUEST_DELETION(
        _Req(
            farm.owner_uid,
            {"farmId": farm.farm_id, "confirmation": "Test Farm"},
            email=farm.owner_email,
        )
    )
    assert result["farmId"] == farm.farm_id
    assert result["subscriptionCanceled"] is False
    assert result["notificationsSent"] == 3
    assert result["notificationsFailed"] == 0
    assert result["ownerEmailSent"] is True
    assert result["profileCleanupFailed"] == 0
    token = _path_token(result["restorePath"])
    assert result["restorePath"] == (
        f"/restore-farm?farm={farm.farm_id}&token={token}"
    )

    farm_data = DB.document(f"farms/{farm.farm_id}").get().to_dict()
    assert farm_data["deletionRestoreToken"] == token
    assert farm_data["deletionRequestedBy"] == farm.owner_uid
    assert farm_data["deletionSubscriptionCanceled"] is False
    assert farm_data["deletionScheduledAt"] > datetime.now(timezone.utc) + timedelta(days=29)
    assert "deletionPurgeStartedAt" not in farm_data

    for uid in (farm.owner_uid, admin_uid, consultant_uid):
        member = DB.document(f"farmMembers/{farm.farm_id}_{uid}").get().to_dict()
        assert member["status"] == "revoked"
        assert member["revokedForFarmDeletion"] is True
        assert member["revokedReason"] == "farm_deletion"
        assert member["revokedBy"] == farm.owner_uid
        assert DB.document(f"users/{uid}").get().to_dict()["farmId"] == ""
    pre_revoked = DB.document(
        f"farmMembers/{farm.farm_id}_{pre_revoked_uid}"
    ).get().to_dict()
    assert pre_revoked["status"] == "revoked"
    assert "revokedForFarmDeletion" not in pre_revoked

    invitation = DB.document(
        "invitations/pending-delete-invite"
    ).get().to_dict()
    assert invitation["status"] == "revoked"
    assert invitation["revokedReason"] == "farm_deletion"
    transfer = DB.document(
        "ownershipTransfers/pending-delete-transfer"
    ).get().to_dict()
    assert transfer["status"] == "revoked"
    assert transfer["revokedReason"] == "farm_deletion"
    assert "team.farm.deletion_requested" in _audit_actions(farm.farm_id)

    emails = {sent["to"].lower(): sent for sent in fake_email}
    assert set(emails) == {
        farm.owner_email.lower(),
        admin_email.lower(),
        consultant_email.lower(),
    }
    owner_email = emails[farm.owner_email.lower()]
    assert "scheduled for deletion" in owner_email["subject"].lower()
    assert (
        f"/restore-farm?farm={farm.farm_id}&token={token}"
        in owner_email["text_body"]
    )
    assert (
        f"/restore-farm?farm={farm.farm_id}&amp;token={token}"
        in owner_email["html_body"]
    )
    assert "paid subscription was canceled" not in owner_email["html_body"].lower()
    member_email = emails[admin_email.lower()]
    assert "access" in member_email["subject"].lower()
    assert token not in member_email["html_body"]
    assert "/restore-farm" not in member_email["html_body"]
    assert "scheduled the farm for deletion" in member_email["html_body"]

    with pytest.raises(https_fn.HttpsError) as inaccessible:
        GET_TEAM(
            _Req(farm.owner_uid, {"farmId": farm.farm_id}, email=farm.owner_email)
        )
    assert inaccessible.value.code == https_fn.FunctionsErrorCode.PERMISSION_DENIED


def test_farm_deletion_requires_owner_exact_name_and_non_manual_billing(fake_email):
    farm = _seed_farm(plan="starter")
    admin_uid, admin_email = _add_member(farm.farm_id, role="farmAdmin")

    with pytest.raises(https_fn.HttpsError) as non_owner:
        REQUEST_DELETION(
            _Req(
                admin_uid,
                {"farmId": farm.farm_id, "confirmation": "Test Farm"},
                email=admin_email,
            )
        )
    assert non_owner.value.code == https_fn.FunctionsErrorCode.PERMISSION_DENIED

    with pytest.raises(https_fn.HttpsError) as wrong_name:
        REQUEST_DELETION(
            _Req(
                farm.owner_uid,
                {"farmId": farm.farm_id, "confirmation": "test farm"},
                email=farm.owner_email,
            )
        )
    assert wrong_name.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION
    assert "deletionScheduledAt" not in DB.document(
        f"farms/{farm.farm_id}"
    ).get().to_dict()
    assert DB.document(
        f"farmMembers/{farm.farm_id}_{farm.owner_uid}"
    ).get().to_dict()["status"] == "active"
    assert fake_email == []

    DB.document(f"farms/{farm.farm_id}/billing/account").set(
        {"manualBilling": True}
    )
    with pytest.raises(https_fn.HttpsError) as manual:
        REQUEST_DELETION(
            _Req(
                farm.owner_uid,
                {"farmId": farm.farm_id, "confirmation": "Test Farm"},
                email=farm.owner_email,
            )
        )
    assert manual.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION
    assert "manual" in manual.value.message.lower()
    assert "deletionScheduledAt" not in DB.document(
        f"farms/{farm.farm_id}"
    ).get().to_dict()
    assert fake_email == []


def test_farm_deletion_aborts_when_billing_cannot_be_canceled(monkeypatch, fake_email):
    farm = _seed_farm(plan="starter")

    def fail_billing(db, farm_id):
        raise team_module.BillingCancellationError("Could not cancel active billing.")

    monkeypatch.setattr(team_module, "cancel_billing_for_farm", fail_billing)
    with pytest.raises(https_fn.HttpsError) as failed:
        REQUEST_DELETION(
            _Req(
                farm.owner_uid,
                {"farmId": farm.farm_id, "confirmation": "Test Farm"},
                email=farm.owner_email,
            )
        )
    assert failed.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION
    assert DB.document(
        f"farmMembers/{farm.farm_id}_{farm.owner_uid}"
    ).get().to_dict()["status"] == "active"
    assert "deletionScheduledAt" not in DB.document(
        f"farms/{farm.farm_id}"
    ).get().to_dict()
    assert fake_email == []


def test_farm_deletion_warns_owner_when_subscription_was_canceled(
    monkeypatch, fake_email
):
    farm = _seed_farm(plan="starter")
    monkeypatch.setattr(
        team_module,
        "cancel_billing_for_farm",
        lambda db, farm_id: {
            "customer": True,
            "subscriptionsCanceled": 1,
            "checkoutSessionsExpired": 2,
        },
    )
    result = REQUEST_DELETION(
        _Req(
            farm.owner_uid,
            {"farmId": farm.farm_id, "confirmation": "Test Farm"},
            email=farm.owner_email,
        )
    )
    assert result["subscriptionCanceled"] is True
    assert DB.document(f"farms/{farm.farm_id}").get().to_dict()[
        "deletionSubscriptionCanceled"
    ] is True
    assert len(fake_email) == 1
    owner_notice = fake_email[0]
    assert "paid subscription was canceled immediately" in owner_notice["html_body"].lower()
    assert "not refunded" in owner_notice["html_body"].lower()


def test_restore_farm_reactivates_only_members_active_at_deletion(fake_email):
    farm = _seed_farm(plan="professional")
    admin_uid, admin_email = _add_member(
        farm.farm_id, role="farmAdmin", display_name="Farm Admin"
    )
    consultant_uid, _ = _add_member(farm.farm_id, role="consultant")
    pre_revoked_uid, _ = _add_member(
        farm.farm_id, role="feeder", status="revoked", revoked=True
    )
    requested = REQUEST_DELETION(
        _Req(
            farm.owner_uid,
            {"farmId": farm.farm_id, "confirmation": "Test Farm"},
            email=farm.owner_email,
        )
    )
    token = _path_token(requested["restorePath"])

    preview = RESTORE_PREVIEW(
        _Req(None, {"farmId": farm.farm_id, "token": token})
    )
    assert preview["farmName"] == "Test Farm"
    assert preview["ownerEmail"] == farm.owner_email
    assert preview["ownerName"] == "Farm Owner"
    assert preview["subscriptionCanceled"] is False
    assert preview["scheduledDeletionAt"]

    with pytest.raises(https_fn.HttpsError) as wrong_user:
        RESTORE_FARM(
            _Req(
                admin_uid,
                {"farmId": farm.farm_id, "token": token},
                email=admin_email,
            )
        )
    assert wrong_user.value.code == https_fn.FunctionsErrorCode.PERMISSION_DENIED
    with pytest.raises(https_fn.HttpsError) as wrong_token:
        RESTORE_FARM(
            _Req(
                farm.owner_uid,
                {"farmId": farm.farm_id, "token": "x" * 32},
                email=farm.owner_email,
            )
        )
    assert wrong_token.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION

    restored = RESTORE_FARM(
        _Req(
            farm.owner_uid,
            {"farmId": farm.farm_id, "token": token},
            email=farm.owner_email,
        )
    )
    assert restored["farmId"] == farm.farm_id
    assert restored["restoredMembers"] == 3

    farm_data = DB.document(f"farms/{farm.farm_id}").get().to_dict()
    assert "deletionScheduledAt" not in farm_data
    assert "deletionRestoreToken" not in farm_data
    assert farm_data["deletionRestoredBy"] == farm.owner_uid
    for uid in (farm.owner_uid, admin_uid, consultant_uid):
        member = DB.document(f"farmMembers/{farm.farm_id}_{uid}").get().to_dict()
        assert member["status"] == "active"
        assert "revokedForFarmDeletion" not in member
        assert "revokedReason" not in member
        assert "revokedAt" not in member
    assert DB.document(
        f"farmMembers/{farm.farm_id}_{pre_revoked_uid}"
    ).get().to_dict()["status"] == "revoked"
    assert DB.document(f"users/{farm.owner_uid}").get().to_dict()[
        "farmId"
    ] == farm.farm_id
    assert "team.farm.deletion_restored" in _audit_actions(farm.farm_id)

    team = GET_TEAM(
        _Req(farm.owner_uid, {"farmId": farm.farm_id}, email=farm.owner_email)
    )
    assert team["callerRole"] == "owner"
    assert team["activeSeats"] == 3

    with pytest.raises(https_fn.HttpsError):
        RESTORE_PREVIEW(_Req(None, {"farmId": farm.farm_id, "token": token}))


def test_expired_farm_deletion_restore_link_is_rejected(fake_email):
    farm = _seed_farm(plan="starter")
    requested = REQUEST_DELETION(
        _Req(
            farm.owner_uid,
            {"farmId": farm.farm_id, "confirmation": "Test Farm"},
            email=farm.owner_email,
        )
    )
    token = _path_token(requested["restorePath"])
    DB.document(f"farms/{farm.farm_id}").update(
        {"deletionScheduledAt": datetime.now(timezone.utc) - timedelta(minutes=1)}
    )
    with pytest.raises(https_fn.HttpsError) as preview:
        RESTORE_PREVIEW(_Req(None, {"farmId": farm.farm_id, "token": token}))
    assert preview.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION
    with pytest.raises(https_fn.HttpsError) as restore:
        RESTORE_FARM(
            _Req(
                farm.owner_uid,
                {"farmId": farm.farm_id, "token": token},
                email=farm.owner_email,
            )
        )
    assert restore.value.code == https_fn.FunctionsErrorCode.FAILED_PRECONDITION
    assert DB.document(
        f"farmMembers/{farm.farm_id}_{farm.owner_uid}"
    ).get().to_dict()["status"] == "revoked"
