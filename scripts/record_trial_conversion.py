#!/usr/bin/env python3
"""Operator script: convert a trial farm to a paid plan before Stripe is live.

Sets plan/planStatus/featureGrants, flags manual billing, and emits the same
`trial_converted` / `subscription_active` events Stripe will emit later so the
gate report reads one funnel (source `manual` vs `stripe`).

Usage:
    python3 scripts/record_trial_conversion.py --farm farm-<uid> [--plan starter]
"""
import argparse
import os
import sys

import firebase_admin
from firebase_admin import credentials, firestore

PLANS = {
    "starter": {
        "features": ["feeds", "recipes", "formulation", "targets", "iofc"],
    },
    "professional": {
        "features": ["feeds", "recipes", "formulation", "targets", "iofc", "scenarios", "accuracy", "exports"],
    },
    "enterprise": {
        "all": True,
    },
}


def grants_for(plan):
    if plan == "enterprise":
        return {"all": True}
    return {"all": False, **{f: True for f in PLANS[plan]["features"]}}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--farm", required=True)
    ap.add_argument("--plan", choices=sorted(PLANS), default="starter")
    ap.add_argument("--project", default="nicola-milk-farm")
    args = ap.parse_args()

    cred = credentials.Certificate(
        os.path.join(os.path.dirname(__file__), "..", "firebase-service-account.json")
    )
    if not firebase_admin._apps:
        firebase_admin.initialize_app(cred, {"projectId": args.project})
    db = firestore.client()

    farm_ref = db.collection("farms").document(args.farm)
    farm = farm_ref.get()
    if not farm.exists:
        print(f"farm {args.farm} not found", file=sys.stderr)
        sys.exit(1)
    data = farm.to_dict() or {}
    if data.get("planStatus") == "active" and data.get("plan") == args.plan:
        print(f"{args.farm} already on {args.plan}; nothing to do")
        return

    uid = data.get("ownerUid", "")
    farm_ref.update({
        "plan": args.plan,
        "planStatus": "active",
        "featureGrants": grants_for(args.plan),
        "convertedAt": firestore.SERVER_TIMESTAMP,
    })
    db.collection("farms").document(args.farm).collection("billing").document("account").set(
        {"manualBilling": True}, merge=True
    )
    for event_type in ("trial_converted", "subscription_active"):
        db.collection("analyticsEvents").add({
            "uid": uid,
            "farmId": args.farm,
            "type": event_type,
            "ts": firestore.SERVER_TIMESTAMP,
            "data": {"plan": args.plan, "source": "manual"},
            "source": "manual",
        })
    print(f"converted {args.farm} -> {args.plan} (manual billing)")


if __name__ == "__main__":
    main()
