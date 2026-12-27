#!/usr/bin/env python3
"""Operator script: set a farm to the Enterprise plan (contact-sales/manual).

Enterprise bypasses Stripe entirely. Sets plan/status/grants, flags manual
billing with contract dates, and emits the conversion events with source manual.

Usage:
    python3 scripts/set_enterprise_plan.py --farm farm-<uid> [--start YYYY-MM-DD] [--end YYYY-MM-DD]
"""
import argparse
import datetime
import os
import sys

import firebase_admin
from firebase_admin import credentials, firestore


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--farm", required=True)
    ap.add_argument("--start", help="contract start (YYYY-MM-DD)", default=None)
    ap.add_argument("--end", help="contract end (YYYY-MM-DD)", default=None)
    ap.add_argument("--project", default="nicola-milk-farm")
    ap.add_argument("--dry-run", action="store_true")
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
    uid = data.get("ownerUid", "")
    already_enterprise = data.get("plan") == "enterprise" and data.get("planStatus") == "active"

    if args.dry_run:
        print(f"[dry-run] would set {args.farm} -> enterprise (already_enterprise={already_enterprise})")
        return

    start = datetime.datetime.fromisoformat(args.start) if args.start else None
    end = datetime.datetime.fromisoformat(args.end) if args.end else None

    farm_ref.update({
        "plan": "enterprise",
        "planStatus": "active",
        "featureGrants": {"all": True},
        "convertedAt": firestore.SERVER_TIMESTAMP,
    })
    billing = {"manualBilling": True}
    if start:
        billing["contractStartAt"] = start
    if end:
        billing["contractEndAt"] = end
    db.collection("farms").document(args.farm).collection("billing").document("account").set(
        billing, merge=True
    )
    if not already_enterprise:
        for event_type in ("trial_converted", "subscription_active"):
            db.collection("analyticsEvents").add({
                "uid": uid,
                "farmId": args.farm,
                "type": event_type,
                "ts": firestore.SERVER_TIMESTAMP,
                "data": {"plan": "enterprise", "source": "manual"},
                "source": "manual",
            })
    print(f"set {args.farm} -> enterprise (manual billing)")


if __name__ == "__main__":
    main()
