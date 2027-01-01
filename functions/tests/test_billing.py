"""Phase 2A get_billing_status tests against the Firestore emulator."""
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

from billing import get_billing_status, create_checkout_session

DB = firestore.client()


def _unwrap(fn):
    while hasattr(fn, "__wrapped__"):
        fn = fn.__wrapped__
    return fn


GET = _unwrap(get_billing_status)
CHECKOUT = _unwrap(create_checkout_session)


def _req(uid, farm_id):
    auth = None if uid is None else SimpleNamespace(uid=uid, token={})
    return SimpleNamespace(auth=auth, data={"farmId": farm_id})


def test_billing_status_returns_plan_and_seats():
    uid = f"u-{uuid.uuid4().hex}"
    farm_id = f"f-{uuid.uuid4().hex}"
    DB.document(f"farms/{farm_id}").set({
        "name": farm_id, "ownerUid": uid, "plan": "starter", "planStatus": "active",
        "featureGrants": {"feeds": True},
    })
    DB.document(f"farmMembers/{farm_id}_{uid}").set(
        {"farmId": farm_id, "uid": uid, "role": "owner", "status": "active"}
    )
    result = GET(_req(uid, farm_id))
    assert result["plan"] == "starter"
    assert result["planStatus"] == "active"
    assert result["seatLimit"] == 3
    assert result["activeSeats"] == 1
    assert result["manualBilling"] is False


def test_billing_status_denies_nonmember():
    uid = f"u-{uuid.uuid4().hex}"
    farm_id = f"f-{uuid.uuid4().hex}"
    DB.document(f"farms/{farm_id}").set({"name": farm_id, "ownerUid": "someoneelse"})
    with pytest.raises(https_fn.HttpsError):
        GET(_req(uid, farm_id))


def test_billing_status_denies_feeder_and_allows_consultant():
    farm_id = f"f-{uuid.uuid4().hex}"
    owner = f"owner-{uuid.uuid4().hex}"
    feeder = f"feeder-{uuid.uuid4().hex}"
    consultant = f"consultant-{uuid.uuid4().hex}"
    DB.document(f"farms/{farm_id}").set({
        "name": farm_id, "ownerUid": owner, "plan": "starter", "planStatus": "active",
        "featureGrants": {"feeds": True},
    })
    for uid, role in ((owner, "owner"), (feeder, "feeder"), (consultant, "consultant")):
        DB.document(f"farmMembers/{farm_id}_{uid}").set(
            {"farmId": farm_id, "uid": uid, "role": role, "status": "active"}
        )
    with pytest.raises(https_fn.HttpsError) as denied:
        GET(_req(feeder, farm_id))
    assert denied.value.code == https_fn.FunctionsErrorCode.PERMISSION_DENIED
    result = GET(_req(consultant, farm_id))
    assert result["plan"] == "starter"
    assert result["activeSeats"] == 3


def test_recompute_seat_hold_sets_flag():
    from billing import recompute_seat_hold
    uid = f"u-{uuid.uuid4().hex}"
    farm_id = f"f-{uuid.uuid4().hex}"
    DB.document(f"farms/{farm_id}").set({"name": farm_id, "ownerUid": uid, "plan": "starter", "planStatus": "active"})
    for i in range(4):
        DB.document(f"farmMembers/{farm_id}_m{i}").set(
            {"farmId": farm_id, "uid": f"m{i}", "role": "feeder", "status": "active"}
        )
    result = recompute_seat_hold(DB, farm_id)
    assert result["seatLimit"] == 3
    assert result["activeSeats"] == 4
    assert result["seatLimitExceeded"] is True
    assert DB.document(f"farms/{farm_id}").get().to_dict()["seatLimitExceeded"] is True


def test_seat_hold_clears_and_syncs_grants_when_seats_fit():
    from billing import recompute_seat_hold, PLAN_GRANTS
    uid = f"u-{uuid.uuid4().hex}"
    farm_id = f"f-{uuid.uuid4().hex}"
    # Starter farm downgraded from Professional with 4 seats (limit 3): hold on,
    # prior (all:true) grants kept.
    DB.document(f"farms/{farm_id}").set({
        "name": farm_id, "ownerUid": uid, "plan": "starter", "planStatus": "active",
        "featureGrants": {"all": True}, "seatLimitExceeded": True,
    })
    for i in range(4):
        DB.document(f"farmMembers/{farm_id}_m{i}").set(
            {"farmId": farm_id, "uid": f"m{i}", "role": "feeder", "status": "active"}
        )
    r = recompute_seat_hold(DB, farm_id)
    assert r["seatLimitExceeded"] is True
    assert r["grantsApplied"] is False
    assert DB.document(f"farms/{farm_id}").get().to_dict()["featureGrants"] == {"all": True}
    # Remove one member -> 3 seats fit -> hold clears and Starter grants apply.
    DB.document(f"farmMembers/{farm_id}_m3").delete()
    r = recompute_seat_hold(DB, farm_id)
    assert r["seatLimitExceeded"] is False
    assert r["grantsApplied"] is True
    grant = DB.document(f"farms/{farm_id}").get().to_dict()["featureGrants"]
    assert grant == PLAN_GRANTS["starter"]
    assert grant["scenarios"] is False and grant["feeds"] is True


def test_checkout_rejected_for_active_paid_farm():
    uid = f"u-{uuid.uuid4().hex}"
    farm_id = f"f-{uuid.uuid4().hex}"
    DB.document("system/featureFlags").set({"phase2Billing": True}, merge=True)
    DB.document(f"farms/{farm_id}").set({"name": farm_id, "ownerUid": uid, "plan": "starter", "planStatus": "active"})
    DB.document(f"farmMembers/{farm_id}_{uid}").set({"farmId": farm_id, "uid": uid, "role": "owner", "status": "active"})
    with pytest.raises(https_fn.HttpsError):
        CHECKOUT(_req(uid, farm_id))


def test_cancelled_subscription_enters_grace_with_grace_window():
    from billing import _handle_stripe_event
    uid = f"u-{uuid.uuid4().hex}"
    farm_id = f"f-{uuid.uuid4().hex}"
    DB.document(f"farms/{farm_id}").set({
        "name": farm_id, "ownerUid": uid, "plan": "professional", "planStatus": "active",
        "featureGrants": {"all": True},
    })
    event = {
        "id": f"evt_cancel_{uuid.uuid4().hex}", "type": "customer.subscription.deleted",
        "data": {"object": {
            "id": f"sub_{uuid.uuid4().hex}", "customer": "cus_test", "status": "canceled",
            "metadata": {"farmId": farm_id, "plan": "professional"},
            "items": {"data": [{"price": {"id": "price_test"}}]},
        }},
    }
    outcome = _handle_stripe_event(DB, event)
    assert "canceled" in outcome
    farm = DB.document(f"farms/{farm_id}").get().to_dict()
    assert farm["planStatus"] == "grace"
    assert farm.get("cancelledAt") and farm.get("graceEndsAt")


@pytest.mark.parametrize("farm_currency,expected", [
    ("EUR", "eur"),
    ("USD", "usd"),
    (None, "usd"),
    ("GBP", "usd"),
])
def test_checkout_session_uses_farm_currency_and_disables_adaptive_pricing(
    monkeypatch, farm_currency, expected
):
    import billing as billing_mod

    uid = f"u-{uuid.uuid4().hex}"
    farm_id = f"f-{uuid.uuid4().hex}"
    DB.document("system/featureFlags").set({"phase2Billing": True}, merge=True)
    farm = {
        "name": farm_id, "ownerUid": uid,
        "plan": "trial", "planStatus": "trial",
    }
    if farm_currency is not None:
        farm["currency"] = farm_currency
    DB.document(f"farms/{farm_id}").set(farm)
    DB.document(f"farmMembers/{farm_id}_{uid}").set(
        {"farmId": farm_id, "uid": uid, "role": "owner", "status": "active"}
    )
    DB.document(f"farms/{farm_id}/billing/account").set(
        {"stripeCustomerId": "cus_test"}
    )

    captured = {}

    class SessionStub:
        id = "cs_test_checkout"
        url = "https://checkout.stripe.com/test"

    def fake_create(**kwargs):
        captured.update(kwargs)
        return SessionStub()

    monkeypatch.setattr(billing_mod, "_configure_stripe", lambda: None)
    monkeypatch.setattr(billing_mod, "_price_id", lambda plan, cycle: "price_test")
    monkeypatch.setattr(
        billing_mod.stripe.checkout.Session, "create", fake_create
    )

    result = CHECKOUT(_req(uid, farm_id))

    assert result == {
        "available": True,
        "url": "https://checkout.stripe.com/test",
        "sessionId": "cs_test_checkout",
    }
    assert captured["customer"] == "cus_test"
    assert captured["currency"] == expected
    assert captured["adaptive_pricing"] == {"enabled": False}
    assert captured["saved_payment_method_options"] == {
        "payment_method_save": "enabled"
    }
    account = DB.document(f"farms/{farm_id}/billing/account").get().to_dict()
    assert account["checkoutSessionId"] == "cs_test_checkout"
    events = [
        doc.to_dict()
        for doc in DB.collection("analyticsEvents").where("farmId", "==", farm_id).stream()
    ]
    checkout_events = [event for event in events if event.get("type") == "checkout_started"]
    assert len(checkout_events) == 1
    assert checkout_events[0]["source"] == "server"
    assert checkout_events[0]["uid"] == uid
    assert checkout_events[0]["data"] == {
        "plan": "starter",
        "cycle": "monthly",
        "checkoutSessionId": "cs_test_checkout",
    }


def test_sync_billing_owner_contact_updates_stripe_customer_email(monkeypatch):
    import billing as billing_mod
    from billing import sync_billing_owner_contact

    uid = f"u-{uuid.uuid4().hex}"
    farm_id = f"f-{uuid.uuid4().hex}"
    DB.document(f"users/{uid}").set({"email": "newowner@example.test"})
    DB.document(f"farms/{farm_id}").set({"name": farm_id, "ownerUid": uid})
    DB.document(f"farms/{farm_id}/billing/account").set(
        {"stripeCustomerId": "cus_transfer_test"}
    )
    calls = {}

    class FakeCustomer:
        @staticmethod
        def modify(customer_id, **kwargs):
            calls["customer_id"] = customer_id
            calls.update(kwargs)
            return {}

    monkeypatch.setattr(billing_mod, "_configure_stripe", lambda: None)
    monkeypatch.setattr(
        billing_mod, "stripe", SimpleNamespace(Customer=FakeCustomer)
    )
    result = sync_billing_owner_contact(DB, farm_id, uid)

    assert result == {"needed": True, "updated": True, "reason": None}
    assert calls == {
        "customer_id": "cus_transfer_test",
        "email": "newowner@example.test",
    }


def test_sync_billing_owner_contact_is_noop_without_a_stripe_customer():
    from billing import sync_billing_owner_contact

    uid = f"u-{uuid.uuid4().hex}"
    farm_id = f"f-{uuid.uuid4().hex}"
    DB.document(f"users/{uid}").set({"email": "newowner@example.test"})
    DB.document(f"farms/{farm_id}").set({"name": farm_id, "ownerUid": uid})
    result = sync_billing_owner_contact(DB, farm_id, uid)
    assert result == {"needed": False, "updated": False, "reason": "no_customer"}


def test_cancel_billing_for_farm_cancels_subscriptions_and_open_checkout(monkeypatch):
    import billing as billing_mod
    from billing import cancel_billing_for_farm

    farm_id = f"f-{uuid.uuid4().hex}"
    DB.document(f"farms/{farm_id}").set({"name": farm_id, "ownerUid": "owner"})
    DB.document(f"farms/{farm_id}/billing/account").set(
        {"stripeCustomerId": "cus_delete_test"}
    )
    calls = []

    class ListStub:
        def __init__(self, items):
            self.items = items

        def auto_paging_iter(self):
            return iter(self.items)

    class SubscriptionStub:
        def __init__(self, subscription_id, status):
            self.data = {"id": subscription_id, "status": status}

        def to_dict(self):
            return self.data

    def fake_customer_retrieve(customer_id):
        calls.append(("customer.retrieve", customer_id))
        return {
            "metadata": {
                "app": "rationprofit",
                "farmId": farm_id,
            }
        }

    class SessionStub:
        def __init__(self, session_id):
            self.data = {"id": session_id}

        def to_dict(self):
            return self.data

    def fake_subscription_list(**kwargs):
        calls.append(("subscription.list", kwargs))
        return ListStub(
            [
                SubscriptionStub("sub_active", "active"),
                SubscriptionStub("sub_canceled", "canceled"),
            ]
        )

    def fake_subscription_cancel(subscription_id):
        calls.append(("subscription.cancel", subscription_id))
        return {}

    def fake_session_list(**kwargs):
        calls.append(("checkout.list", kwargs))
        return ListStub([SessionStub("cs_open")])

    def fake_session_expire(session_id):
        calls.append(("checkout.expire", session_id))
        return {}

    monkeypatch.setattr(billing_mod, "_configure_stripe", lambda: None)
    monkeypatch.setattr(
        billing_mod,
        "stripe",
        SimpleNamespace(
            Customer=SimpleNamespace(retrieve=fake_customer_retrieve),
            Subscription=SimpleNamespace(
                list=fake_subscription_list,
                cancel=fake_subscription_cancel,
            ),
            checkout=SimpleNamespace(
                Session=SimpleNamespace(
                    list=fake_session_list,
                    expire=fake_session_expire,
                )
            ),
        ),
    )
    result = cancel_billing_for_farm(DB, farm_id)
    assert result == {
        "customer": True,
        "subscriptionsCanceled": 1,
        "checkoutSessionsExpired": 1,
    }
    assert calls == [
        ("customer.retrieve", "cus_delete_test"),
        ("subscription.list", {"customer": "cus_delete_test", "status": "all", "limit": 100}),
        ("subscription.cancel", "sub_active"),
        ("checkout.list", {"customer": "cus_delete_test", "status": "open", "limit": 100}),
        ("checkout.expire", "cs_open"),
    ]


def test_cancel_billing_for_farm_blocks_manual_billing_and_handles_no_customer():
    from billing import BillingCancellationError, cancel_billing_for_farm

    manual_farm = f"f-{uuid.uuid4().hex}"
    DB.document(f"farms/{manual_farm}").set({"name": manual_farm, "ownerUid": "owner"})
    DB.document(f"farms/{manual_farm}/billing/account").set(
        {"manualBilling": True}
    )
    with pytest.raises(BillingCancellationError):
        cancel_billing_for_farm(DB, manual_farm)

    no_customer_farm = f"f-{uuid.uuid4().hex}"
    DB.document(f"farms/{no_customer_farm}").set(
        {"name": no_customer_farm, "ownerUid": "owner"}
    )
    assert cancel_billing_for_farm(DB, no_customer_farm) == {
        "customer": False,
        "subscriptionsCanceled": 0,
        "checkoutSessionsExpired": 0,
    }


def test_cancel_billing_for_farm_refuses_a_customer_for_another_farm(monkeypatch):
    import billing as billing_mod
    from billing import BillingCancellationError, cancel_billing_for_farm

    farm_id = f"f-{uuid.uuid4().hex}"
    DB.document(f"farms/{farm_id}").set({"name": farm_id, "ownerUid": "owner"})
    DB.document(f"farms/{farm_id}/billing/account").set(
        {"stripeCustomerId": "cus_other_farm"}
    )
    monkeypatch.setattr(billing_mod, "_configure_stripe", lambda: None)
    monkeypatch.setattr(
        billing_mod,
        "stripe",
        SimpleNamespace(
            Customer=SimpleNamespace(
                retrieve=lambda customer_id: {
                    "metadata": {
                        "app": "rationprofit",
                        "farmId": "some-other-farm",
                    }
                }
            )
        ),
    )
    with pytest.raises(BillingCancellationError):
        cancel_billing_for_farm(DB, farm_id)
