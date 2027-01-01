"""Billing status + Stripe Checkout/Portal (test mode)."""
import logging
import os

import stripe
from firebase_admin import firestore
from firebase_functions import https_fn, scheduler_fn, options

logger = logging.getLogger(__name__)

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
    """Return the current plan/seat state for an operator role on a farm."""
    if req.auth is None:
        raise _error(https_fn.FunctionsErrorCode.UNAUTHENTICATED, "Sign in required.")
    uid = req.auth.uid
    data = req.data or {}
    farm_id = (data.get("farmId") or "").strip()
    if not farm_id:
        raise _error(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, "farmId is required.")

    db = firestore.client()
    member = db.collection("farmMembers").document(f"{farm_id}_{uid}").get()
    member_data = member.to_dict() or {}
    if not member.exists or member_data.get("status") != "active":
        raise _error(https_fn.FunctionsErrorCode.PERMISSION_DENIED, "No active membership on this farm.")
    if member_data.get("role") not in ("owner", "farmAdmin", "consultant"):
        raise _error(
            https_fn.FunctionsErrorCode.PERMISSION_DENIED,
            "Billing information is not available for your role.",
        )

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
    was_exceeded = bool(fd.get("seatLimitExceeded"))
    update = {"seatLimitExceeded": exceeded}
    grants_applied = False
    # A downgrade that exceeds the new seat limit keeps the prior (higher) grants
    # until seats fit. When the hold clears, apply the current plan's grants.
    if was_exceeded and not exceeded and plan in PLAN_GRANTS:
        update["featureGrants"] = PLAN_GRANTS[plan]
        grants_applied = True
    db.collection("farms").document(farm_id).update(update)
    return {
        "seatLimit": seat_limit,
        "activeSeats": active_seats,
        "seatLimitExceeded": exceeded,
        "grantsApplied": grants_applied,
    }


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


PRICE_ENV = {
    ("starter", "monthly"): "STRIPE_PRICE_STARTER_MONTHLY",
    ("starter", "annual"): "STRIPE_PRICE_STARTER_ANNUAL",
    ("professional", "monthly"): "STRIPE_PRICE_PROFESSIONAL_MONTHLY",
    ("professional", "annual"): "STRIPE_PRICE_PROFESSIONAL_ANNUAL",
}

LIVE_PRICE_ENV = {
    ("starter", "monthly"): "STRIPE_LIVE_PRICE_STARTER_MONTHLY",
    ("starter", "annual"): "STRIPE_LIVE_PRICE_STARTER_ANNUAL",
    ("professional", "monthly"): "STRIPE_LIVE_PRICE_PROFESSIONAL_MONTHLY",
    ("professional", "annual"): "STRIPE_LIVE_PRICE_PROFESSIONAL_ANNUAL",
}


def _stripe_is_live():
    return os.environ.get("STRIPE_MODE", "test").strip().lower() in ("live", "production")


def _active_price_env():
    return LIVE_PRICE_ENV if _stripe_is_live() else PRICE_ENV


def _app_url():
    return os.environ.get("APP_URL", "https://rationprofit.savvyworker.com").rstrip("/")


def _configure_stripe():
    key = os.environ.get("STRIPE_LIVE_SECRET_KEY" if _stripe_is_live() else "STRIPE_SECRET_KEY")
    if not key:
        raise _error(https_fn.FunctionsErrorCode.FAILED_PRECONDITION, "Billing is not configured.")
    stripe.api_key = key


def _price_id(plan, cycle):
    env_name = _active_price_env().get((plan, cycle))
    if not env_name:
        raise _error(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, "Unknown plan or billing cycle.")
    price_id = os.environ.get(env_name)
    if not price_id:
        raise _error(https_fn.FunctionsErrorCode.FAILED_PRECONDITION, "Billing is not configured.")
    return price_id


def _get_or_create_customer(db, uid, farm_id):
    db = db or firestore.client()
    account_ref = db.collection("farms").document(farm_id).collection("billing").document("account")
    account = account_ref.get()
    data = account.to_dict() if account.exists else {}
    if data.get("stripeCustomerId"):
        return data["stripeCustomerId"], account_ref
    email = None
    try:
        email = db.collection("users").document(uid).get().to_dict().get("email")
    except Exception:
        email = None
    customer = stripe.Customer.create(
        email=email or None,
        metadata={"farmId": farm_id, "app": "rationprofit"},
    )
    account_ref.set({"stripeCustomerId": customer.id}, merge=True)
    return customer.id, account_ref


def sync_billing_owner_contact(db, farm_id, new_owner_uid):
    """Best-effort sync of the Stripe customer email after an ownership transfer.

    The farm's plan/subscription/payment method stay with the farm. The new
    owner needs to receive Stripe's receipts and billing notices, so move the
    customer email to their account email. This runs after the Firestore
    transfer commits; a Stripe/config failure is reported to the caller and
    logged rather than rolling back the ownership change.
    """
    account_ref = (
        db.collection("farms").document(farm_id).collection("billing").document("account")
    )
    account_snap = account_ref.get()
    account = account_snap.to_dict() if account_snap.exists else {}
    customer_id = account.get("stripeCustomerId")
    if not customer_id:
        return {"needed": False, "updated": False, "reason": "no_customer"}
    user_snap = db.collection("users").document(new_owner_uid).get()
    email = (
        ((user_snap.to_dict() or {}).get("email") or "").strip()
        if user_snap.exists
        else ""
    )
    if not email:
        return {"needed": True, "updated": False, "reason": "missing_email"}
    try:
        _configure_stripe()
        stripe.Customer.modify(customer_id, email=email)
    except Exception:
        logger.exception(
            "Could not update Stripe customer %s for farm %s after transfer",
            customer_id,
            farm_id,
        )
        return {"needed": True, "updated": False, "reason": "stripe_error"}
    return {"needed": True, "updated": True, "reason": None}


class BillingCancellationError(Exception):
    """Raised when deletion cannot safely stop the farm's billing."""


def cancel_billing_for_farm(db, farm_id):
    """Cancel subscriptions and expire open Checkout sessions before deletion.

    Farm deletion must not leave a subscription charging for a farm that no
    longer exists. This cancels every non-terminal Stripe subscription for the
    farm's customer and expires open Checkout sessions. Manual-billing farms are
    blocked because their agreements are closed by support. Any Stripe/config
    failure is raised so deletion aborts and can be retried.
    """
    account_ref = (
        db.collection("farms").document(farm_id).collection("billing").document("account")
    )
    account_snap = account_ref.get()
    account = account_snap.to_dict() if account_snap.exists else {}
    if account.get("manualBilling"):
        raise BillingCancellationError(
            "This farm is billed manually. Contact support to close the agreement before deleting the farm."
        )
    customer_id = account.get("stripeCustomerId")
    if not customer_id:
        return {
            "customer": False,
            "subscriptionsCanceled": 0,
            "checkoutSessionsExpired": 0,
        }
    try:
        _configure_stripe()
        customer = stripe.Customer.retrieve(customer_id)
        customer = (
            customer.to_dict() if hasattr(customer, "to_dict") else customer
        )
    except Exception as exc:
        raise BillingCancellationError(
            "Billing is not configured or the billing account could not be verified. Contact support before deleting the farm."
        ) from exc
    metadata = (customer or {}).get("metadata") or {}
    if metadata.get("app") != "rationprofit" or metadata.get("farmId") != farm_id:
        raise BillingCancellationError(
            "The farm's billing account could not be verified. Contact support before deleting the farm."
        )

    subscriptions_canceled = 0
    checkout_sessions_expired = 0
    try:
        for subscription in stripe.Subscription.list(
            customer=customer_id, status="all", limit=100
        ).auto_paging_iter():
            obj = (
                subscription.to_dict()
                if hasattr(subscription, "to_dict")
                else subscription
            )
            if obj.get("status") in ("canceled", "incomplete_expired"):
                continue
            stripe.Subscription.cancel(obj["id"])
            subscriptions_canceled += 1
        for session in stripe.checkout.Session.list(
            customer=customer_id, status="open", limit=100
        ).auto_paging_iter():
            obj = session.to_dict() if hasattr(session, "to_dict") else session
            stripe.checkout.Session.expire(obj["id"])
            checkout_sessions_expired += 1
    except Exception as exc:
        logger.exception(
            "Could not cancel billing for farm %s before deletion", farm_id
        )
        raise BillingCancellationError(
            "Could not cancel this farm's active billing. Try deleting again, or contact support."
        ) from exc
    return {
        "customer": True,
        "subscriptionsCanceled": subscriptions_canceled,
        "checkoutSessionsExpired": checkout_sessions_expired,
    }


@https_fn.on_call(region="europe-west1", timeout_sec=30, memory=options.MemoryOption.MB_256)
def create_checkout_session(req: https_fn.CallableRequest):
    """Create a Stripe Checkout subscription session for the owner."""
    if req.auth is None:
        raise _error(https_fn.FunctionsErrorCode.UNAUTHENTICATED, "Sign in required.")
    uid = req.auth.uid
    data = req.data or {}
    farm_id = (data.get("farmId") or "").strip()
    plan = (data.get("plan") or "starter").strip()
    cycle = (data.get("cycle") or "monthly").strip()
    if not farm_id:
        raise _error(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, "farmId is required.")
    db = _require_owner(uid, farm_id)
    flags = db.document("system/featureFlags").get()
    if (flags.to_dict() or {}).get("phase2Billing") is not True:
        return {"available": False, "url": None}
    # Checkout is only for acquiring/restarting a subscription from a trial,
    # grace or dormant state. Active/past_due paid accounts use the Customer
    # Portal for payment updates; a new Checkout would create a second
    # subscription for an already-paying farm.
    farm_doc = db.collection("farms").document(farm_id).get()
    if not farm_doc.exists:
        raise _error(https_fn.FunctionsErrorCode.NOT_FOUND, "Farm not found.")
    farm_data = farm_doc.to_dict() or {}
    farm_status = farm_data.get("planStatus")
    if farm_status not in ("trial", "grace", "dormant"):
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "Checkout is only available for trial, grace or dormant accounts.",
        )
    # Use the currency the farm is priced in (USD or EUR) rather than letting
    # Stripe convert the USD list price to whatever currency it infers from the
    # buyer's location. Legacy farms without a currency default to USD.
    farm_currency = (farm_data.get("currency") or "USD").upper()
    if farm_currency not in ("USD", "EUR"):
        farm_currency = "USD"
    _configure_stripe()
    price_id = _price_id(plan, cycle)
    try:
        customer_id, account_ref = _get_or_create_customer(db, uid, farm_id)
        session = stripe.checkout.Session.create(
            mode="subscription",
            customer=customer_id,
            currency=farm_currency.lower(),
            line_items=[{"price": price_id, "quantity": 1}],
            success_url=f"{_app_url()}/dashboard?checkout=success",
            cancel_url=f"{_app_url()}/dashboard?checkout=cancel",
            client_reference_id=farm_id,
            metadata={"farmId": farm_id, "plan": plan, "cycle": cycle, "app": "rationprofit"},
            subscription_data={"metadata": {"farmId": farm_id, "plan": plan, "cycle": cycle, "app": "rationprofit"}},
            allow_promotion_codes=True,
            automatic_tax={"enabled": True},
            customer_update={"address": "auto", "name": "auto"},
            adaptive_pricing={"enabled": False},
            saved_payment_method_options={"payment_method_save": "enabled"},
        )
    except stripe.StripeError:
        raise _error(https_fn.FunctionsErrorCode.INTERNAL, "Could not create checkout session.")
    account_ref.set({"checkoutSessionId": session.id, "checkoutPlan": plan, "checkoutCycle": cycle}, merge=True)
    # Funnel signal: a Checkout session was created, regardless of whether it
    # later completes. Analytics must not block the customer from checking out.
    try:
        db.collection("analyticsEvents").add({
            "uid": uid,
            "farmId": farm_id,
            "type": "checkout_started",
            "ts": firestore.SERVER_TIMESTAMP,
            "data": {"plan": plan, "cycle": cycle, "checkoutSessionId": session.id},
            "source": "server",
        })
    except Exception:
        logger.exception("Could not record checkout_started for farm %s", farm_id)
    return {"available": True, "url": session.url, "sessionId": session.id}


@https_fn.on_call(region="europe-west1", timeout_sec=30, memory=options.MemoryOption.MB_256)
def create_portal_session(req: https_fn.CallableRequest):
    """Create a Stripe Customer Portal session for the owner."""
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
    _configure_stripe()
    account_ref = db.collection("farms").document(farm_id).collection("billing").document("account")
    account = account_ref.get()
    data_acc = account.to_dict() if account.exists else {}
    if not data_acc.get("stripeCustomerId"):
        raise _error(https_fn.FunctionsErrorCode.FAILED_PRECONDITION, "No billing account yet.")
    portal_config = os.environ.get("STRIPE_PORTAL_CONFIG_ID")
    try:
        session = stripe.billing_portal.Session.create(
            customer=data_acc["stripeCustomerId"],
            return_url=f"{_app_url()}/dashboard",
            **({"configuration": portal_config} if portal_config else {}),
        )
    except stripe.StripeError:
        raise _error(https_fn.FunctionsErrorCode.INTERNAL, "Could not create portal session.")
    return {"available": True, "url": session.url}


# ─── Stripe webhook: subscription lifecycle → farm plan ──────────────
import datetime as _dt

PLAN_GRANTS = {
    "starter": {
        "all": False, "feeds": True, "recipes": True, "formulation": True,
        "targets": True, "groups": True, "inventory": True, "loading": True,
        "iofc": True, "scenarios": False, "accuracy": False, "exports": False,
        "team": True,
    },
    "professional": {"all": True},
    "enterprise": {"all": True},
}

STATUS_TO_PLAN_STATUS = {
    "active": "active",
    "trialing": "active",
    "past_due": "past_due",
    "unpaid": "past_due",
    "canceled": "grace",
    "incomplete": "past_due",
    "incomplete_expired": "grace",
    "paused": "past_due",
}


def _plan_from_price(price_id):
    for (plan, _cycle), env_name in {**PRICE_ENV, **LIVE_PRICE_ENV}.items():
        if os.environ.get(env_name) == price_id:
            return plan
    return None


def _apply_plan_change(db, farm_id, plan, status):
    """Set plan/grants. On a downgrade that exceeds the seat limit, keep prior
    grants and set seatLimitExceeded so the UI/invites can hold."""
    farm_ref = db.collection("farms").document(farm_id)
    farm = farm_ref.get()
    if not farm.exists:
        return
    fd = farm.to_dict() or {}
    seat_limit = SEAT_LIMITS.get(plan)
    active_seats = sum(
        1 for m in db.collection("farmMembers").where("farmId", "==", farm_id).stream()
        if (m.to_dict() or {}).get("status") == "active"
    )
    over = seat_limit is not None and active_seats > seat_limit
    update = {
        "plan": plan,
        "planStatus": status,
        "seatLimitExceeded": over,
        "seatLimit": seat_limit,
    }
    if not over:
        update["featureGrants"] = PLAN_GRANTS.get(plan, {"all": True})
    elif fd.get("featureGrants") is None:
        update["featureGrants"] = PLAN_GRANTS.get(plan, {"all": True})
    if status == "active":
        update["convertedAt"] = firestore.SERVER_TIMESTAMP
    farm_ref.update(update)


def _handle_stripe_event(db, event):
    event_type = event["type"]
    obj = event["data"]["object"]

    if event_type == "checkout.session.completed":
        meta = obj.get("metadata") or {}
        farm_id = meta.get("farmId") or obj.get("client_reference_id")
        if not farm_id:
            return "ignored:no-farm"
        account_ref = db.collection("farms").document(farm_id).collection("billing").document("account")
        account_ref.set({
            "stripeCustomerId": obj.get("customer"),
            "stripeSubscriptionId": obj.get("subscription"),
            "checkoutSessionId": obj.get("id"),
        }, merge=True)
        plan = meta.get("plan")
        if not plan and obj.get("subscription"):
            sub = stripe.Subscription.retrieve(obj["subscription"])
            sub = sub.to_dict() if hasattr(sub, "to_dict") else sub
            price_id = sub["items"]["data"][0]["price"]["id"]
            plan = _plan_from_price(price_id)
        if not plan:
            return "ignored:no-plan"
        _apply_plan_change(db, farm_id, plan, "active")
        for event_name in ("trial_converted", "subscription_active"):
            db.collection("analyticsEvents").add({
                "uid": (db.collection("farms").document(farm_id).get().to_dict() or {}).get("ownerUid", ""),
                "farmId": farm_id, "type": event_name,
                "ts": firestore.SERVER_TIMESTAMP,
                "data": {"plan": plan, "source": "stripe"},
                "source": "stripe",
            })
        return "activated"

    if event_type in ("customer.subscription.updated", "customer.subscription.deleted"):
        meta = obj.get("metadata") or {}
        farm_id = meta.get("farmId")
        account_ref = None
        if not farm_id:
            # Fall back: find the farm by stored Stripe subscription id.
            subs = db.collection_group("billing").where("stripeSubscriptionId", "==", obj.get("id")).limit(1).stream()
            for d in subs:
                farm_id = d.reference.parent.parent.id
                break
        if not farm_id:
            return "ignored:no-farm"
        account_ref = db.collection("farms").document(farm_id).collection("billing").document("account")
        price_id = None
        try:
            price_id = obj["items"]["data"][0]["price"]["id"]
        except (KeyError, IndexError, TypeError):
            price_id = None
        plan = meta.get("plan") or (_plan_from_price(price_id) if price_id else None)
        status = "grace" if event_type == "customer.subscription.deleted" else STATUS_TO_PLAN_STATUS.get(obj.get("status"), "active")
        account_update = {
            "stripeCustomerId": obj.get("customer"),
            "stripeSubscriptionId": obj.get("id"),
            "subscriptionStatus": obj.get("status") or "canceled",
        }
        if price_id:
            account_update["stripePriceId"] = price_id
        account_ref.set(account_update, merge=True)
        if plan:
            _apply_plan_change(db, farm_id, plan, status)
        if status == "grace":
            now = _dt.datetime.now(_dt.timezone.utc)
            db.collection("farms").document(farm_id).update({
                "planStatus": "grace",
                "cancelledAt": firestore.SERVER_TIMESTAMP,
                "graceEndsAt": now + _dt.timedelta(days=30),
            })
        elif status == "past_due":
            db.collection("farms").document(farm_id).update({"planStatus": "past_due"})
        return "subscription-" + (obj.get("status") or event_type)

    return "ignored:" + event_type


@https_fn.on_request(region="europe-west1", timeout_sec=60, memory=options.MemoryOption.MB_256)
def stripe_webhook(req):
    """Stripe webhook endpoint. Verifies signature and processes idempotently."""
    secret = os.environ.get("STRIPE_LIVE_WEBHOOK_SECRET" if _stripe_is_live() else "STRIPE_WEBHOOK_SECRET")
    if not secret:
        return ("webhook not configured", 500)
    payload = req.get_data(as_text=True)
    sig = req.headers.get("Stripe-Signature", "")
    try:
        event = stripe.Webhook.construct_event(payload, sig, secret)
    except Exception:
        return ("invalid signature", 400)
    event = event.to_dict()

    db = firestore.client()
    event_id = event["id"]
    ref = db.collection("stripeEvents").document(event_id)
    if ref.get().exists:
        return ("duplicate", 200)
    try:
        outcome = _handle_stripe_event(db, event)
    except Exception:
        return ("handler error", 500)
    ref.set({
        "type": event["type"],
        "processedAt": firestore.SERVER_TIMESTAMP,
        "outcome": outcome,
        "livemode": bool(event.get("livemode")),
    })
    return ("ok", 200)
