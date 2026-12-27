#!/usr/bin/env python3
"""Operator script: compute the trial-conversion gate report.

A cohort is "trial_started within [--start, --end]". For each trial farm the
report counts: total, first value reached, expired, converted.

Usage:
    python3 scripts/compute_gate_report.py --start 2026-12-01 --end 2026-12-31 [--format json|md]
"""
import argparse
import datetime
import json
import os
import sys

import firebase_admin
from firebase_admin import credentials, firestore

CONVERSION_TYPES = {"trial_converted", "subscription_active"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--start", required=True, help="cohort start (YYYY-MM-DD)")
    ap.add_argument("--end", required=True, help="cohort end (YYYY-MM-DD, inclusive)")
    ap.add_argument("--project", default="nicola-milk-farm")
    ap.add_argument("--format", choices=["json", "md"], default="json")
    args = ap.parse_args()

    start = datetime.datetime.fromisoformat(args.start).replace(tzinfo=datetime.timezone.utc)
    end = (datetime.datetime.fromisoformat(args.end) + datetime.timedelta(days=1)).replace(
        tzinfo=datetime.timezone.utc
    )

    cred = credentials.Certificate(
        os.path.join(os.path.dirname(__file__), "..", "firebase-service-account.json")
    )
    if not firebase_admin._apps:
        firebase_admin.initialize_app(cred, {"projectId": args.project})
    db = firestore.client()

    # Single-equality query (type) avoids a composite index; filter ts in Python.
    trials = {}
    for doc in db.collection("analyticsEvents").where("type", "==", "trial_started").stream():
        d = doc.to_dict() or {}
        ts = d.get("ts")
        if not ts:
            continue
        if hasattr(ts, "timestamp"):
            ts_dt = datetime.datetime.fromtimestamp(ts.timestamp(), tz=datetime.timezone.utc)
        else:
            continue
        if start <= ts_dt < end:
            trials[d.get("farmId")] = {"startedAt": ts_dt.isoformat()}

    report = {
        "cohort": {"start": args.start, "end": args.end},
        "total": len(trials),
        "metrics": {
            "serverReliable": ["trial_started", "trial_expired", "trial_converted", "subscription_active"],
            "clientReported": ["feed_created", "feed_imported", "targets_viewed", "recipe_saved", "group_created"],
            "firstValueSourceOfTruth": "farms/{farmId}.firstOwnRecipeSavedAt",
        },
        "firstValue": 0,
        "expired": 0,
        "converted": 0,
        "farms": [],
    }
    for farm_id in trials:
        row = {"farmId": farm_id, "firstValue": False, "expired": False, "converted": False}
        farm = db.collection("farms").document(farm_id).get()
        if farm.exists and (farm.to_dict() or {}).get("firstOwnRecipeSavedAt"):
            row["firstValue"] = True
        for doc in db.collection("analyticsEvents").where("farmId", "==", farm_id).stream():
            t = (doc.to_dict() or {}).get("type")
            if t == "first_own_recipe_saved":
                row["firstValue"] = True
            elif t == "trial_expired":
                row["expired"] = True
            elif t in CONVERSION_TYPES:
                row["converted"] = True
        report["firstValue"] += int(row["firstValue"])
        report["expired"] += int(row["expired"])
        report["converted"] += int(row["converted"])
        report["farms"].append(row)

    if args.format == "md":
        print(f"# Gate report {args.start}..{args.end}")
        print(f"- total: {report['total']}")
        print(f"- first value: {report['firstValue']}")
        print(f"- expired: {report['expired']}")
        print(f"- converted: {report['converted']}")
        print(f"- conversion rate: {report['converted'] / report['total'] * 100:.1f}%" if report["total"] else "- conversion rate: n/a")
        print(f"- first value source of truth: farms/{{farmId}}.firstOwnRecipeSavedAt")
        print("- server-reliable: trial_started, trial_expired, trial_converted, subscription_active")
    else:
        print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
