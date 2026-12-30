#!/usr/bin/env python3
"""Operator script: provision a manually-provisioned test farm (e.g. the EUR beta tester).

No public signup, no trial timer: creates the Auth user if missing, a legacy
farm with the requested currency (default EUR), owner membership, user profile,
and the standard sample feeds/recipe/group. Idempotent: if the farm exists it is
left unchanged.

Usage:
    python3 scripts/provision_test_farm.py --email tester@example.com --name "Mario Rossi" \
        --farm-name "Azienda Rossi" --currency EUR --language it
"""
import argparse
import datetime
import os
import sys

import firebase_admin
from firebase_admin import auth, credentials, firestore


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--email", required=True)
    ap.add_argument("--name", default="Test User")
    ap.add_argument("--farm-name", default="Test Farm")
    ap.add_argument("--currency", choices=["EUR", "USD"], default="EUR")
    ap.add_argument("--language", choices=["it", "en"], default="it")
    ap.add_argument("--password", default=None, help="optional password for the new Auth user")
    ap.add_argument("--no-sample", action="store_true", help="skip seeding sample feeds/recipe/group")
    ap.add_argument("--project", default="nicola-milk-farm")
    args = ap.parse_args()

    cred = credentials.Certificate(
        os.path.join(os.path.dirname(__file__), "..", "firebase-service-account.json")
    )
    if not firebase_admin._apps:
        firebase_admin.initialize_app(cred, {"projectId": args.project})
    db = firestore.client()

    try:
        user = auth.get_user_by_email(args.email)
    except auth.UserNotFoundError:
        user = auth.create_user(
            email=args.email,
            display_name=args.name,
            email_verified=True,
            password=args.password,
        )
    uid = user.uid
    farm_id = f"farm-{uid}"
    farm_ref = db.collection("farms").document(farm_id)
    if farm_ref.get().exists:
        print(f"farm {farm_id} already exists; leaving it unchanged")
        return

    # Lazy import so the script works from the repo root.
    sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "functions"))
    from sample_seed import CURRENT_SEED_VERSION, seed_sample_data

    batch = db.batch()
    batch.set(farm_ref, {
        "name": args.farm_name,
        "ownerUid": uid,
        "currency": args.currency,
        "plan": "legacy",
        "planStatus": "active",
        "featureGrants": {"all": True},
        "seatLimitExceeded": False,
        "sampleSeedVersion": CURRENT_SEED_VERSION,
        "createdAt": firestore.SERVER_TIMESTAMP,
        "onboarding": {"dismissedAt": firestore.SERVER_TIMESTAMP},
    })
    batch.set(db.collection("farmMembers").document(f"{farm_id}_{uid}"), {
        "farmId": farm_id,
        "uid": uid,
        "role": "owner",
        "status": "active",
        "createdAt": firestore.SERVER_TIMESTAMP,
    })
    batch.set(db.collection("users").document(uid), {
        "uid": uid,
        "displayName": args.name,
        "email": args.email,
        "farmId": farm_id,
        "language": args.language,
        "marketingConsent": False,
        "createdAt": firestore.SERVER_TIMESTAMP,
    }, merge=True)
    if not args.no_sample:
        seed_sample_data(batch, farm_id, db, args.language)
    batch.commit()
    print(f"provisioned {args.farm_name} ({farm_id}) for {args.email}: currency={args.currency}, language={args.language}")


if __name__ == "__main__":
    main()
