#!/usr/bin/env python3
"""Operator script: compute the trial-conversion gate report.

A cohort is "trial_started within [--start, --end]". For each trial farm the
report counts: total, first value reached, checkout started, expired, converted.

Production (the default project) obtains short-lived read-only credentials by
impersonating gate-report-reader@rationprofit-prod.iam.gserviceaccount.com
through the operator's Firebase CLI login. No service-account key is used.
Staging uses the existing local staging key. Use `--exclude-farm` for operator
test trials that must not enter the launch-gate counts.

Usage:
    functions/venv/bin/python scripts/compute_gate_report.py \
        --start 2027-01-01 --end 2027-01-31 --format md \
        [--exclude-farm FARM_ID ...]

Staging:
    functions/venv/bin/python scripts/compute_gate_report.py \
        --project nicola-milk-farm --start 2026-12-01 --end 2026-12-31
"""
import argparse
import datetime
import json
import os
import sys
from pathlib import Path

from google.auth.exceptions import GoogleAuthError
from google.auth.impersonated_credentials import Credentials as ImpersonatedCredentials
from google.auth.transport.requests import Request
from google.cloud import firestore
from google.oauth2 import service_account
from google.oauth2.credentials import Credentials as UserCredentials

CONVERSION_TYPES = {"trial_converted", "subscription_active"}
PRODUCTION_PROJECT = "rationprofit-prod"
STAGING_PROJECT = "nicola-milk-farm"
GATE_REPORT_ACCOUNT = f"gate-report-reader@{PRODUCTION_PROJECT}.iam.gserviceaccount.com"
REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_FIREBASE_TOKEN_FILE = (
    REPO_ROOT / ".firebase-config" / "configstore" / "firebase-tools.json"
)
# Public installed-app OAuth client constants shipped in the open-source
# firebase-tools CLI. They let this operator script refresh the Firebase CLI
# login; no user secret is embedded here.
FIREBASE_CLIENT_ID = os.environ.get(
    "FIREBASE_CLIENT_ID",
    "563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com",
)
FIREBASE_CLIENT_SECRET = os.environ.get("FIREBASE_CLIENT_SECRET", "j9iVZfS8kkCEFUPaAeJV0sAi")


def _firebase_token_file():
    override = os.environ.get("FIREBASE_TOKEN_FILE")
    candidates = (
        [Path(override).expanduser()]
        if override
        else [DEFAULT_FIREBASE_TOKEN_FILE, Path.home() / ".config/configstore/firebase-tools.json"]
    )
    for candidate in candidates:
        if candidate.exists():
            return candidate
    raise SystemExit(
        "No Firebase CLI login found. Run `npx firebase login` (or set "
        "FIREBASE_TOKEN_FILE to a firebase-tools.json containing tokens)."
    )


def _service_account_key(path, project):
    try:
        info = json.loads(path.read_text())
    except (OSError, json.JSONDecodeError) as exc:
        raise SystemExit(f"Could not read credentials file {path}: {exc}") from exc
    if info.get("project_id") != project:
        raise SystemExit(
            f"Credentials file {path} belongs to project {info.get('project_id')!r}, "
            f"not {project!r}. Use the key for the project you are reporting on."
        )
    return service_account.Credentials.from_service_account_file(str(path))


def load_credentials(project, credentials_path):
    if credentials_path:
        path = Path(credentials_path).expanduser()
        return _service_account_key(path, project), f"service-account key {path}"

    if project == PRODUCTION_PROJECT:
        token_file = _firebase_token_file()
        try:
            tokens = (json.loads(token_file.read_text()) or {}).get("tokens") or {}
        except (OSError, json.JSONDecodeError) as exc:
            raise SystemExit(f"Could not read Firebase CLI login {token_file}: {exc}") from exc
        if not tokens.get("refresh_token"):
            raise SystemExit(
                f"Firebase CLI login {token_file} has no refresh token; run `npx firebase login`."
            )
        source = UserCredentials(
            token=tokens.get("access_token"),
            refresh_token=tokens["refresh_token"],
            client_id=FIREBASE_CLIENT_ID,
            client_secret=FIREBASE_CLIENT_SECRET,
            token_uri="https://oauth2.googleapis.com/token",
            scopes=["https://www.googleapis.com/auth/cloud-platform"],
        )
        try:
            source.refresh(Request())
        except GoogleAuthError as exc:
            raise SystemExit(
                f"Could not refresh the Firebase CLI login in {token_file}; "
                "run `npx firebase login` again."
            ) from exc
        return (
            ImpersonatedCredentials(
                source_credentials=source,
                target_principal=GATE_REPORT_ACCOUNT,
                target_scopes=["https://www.googleapis.com/auth/cloud-platform"],
                lifetime=600,
            ),
            f"impersonated read-only {GATE_REPORT_ACCOUNT}",
        )

    if project == STAGING_PROJECT:
        path = REPO_ROOT / "firebase-service-account.json"
        if not path.exists():
            raise SystemExit(
                f"No default credentials for {project}; pass --credentials PATH."
            )
        return _service_account_key(path, project), f"service-account key {path}"

    raise SystemExit(
        f"No default credentials for project {project!r}; pass --credentials PATH."
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--start", required=True, help="cohort start (YYYY-MM-DD)")
    ap.add_argument("--end", required=True, help="cohort end (YYYY-MM-DD, inclusive)")
    ap.add_argument("--project", default=PRODUCTION_PROJECT)
    ap.add_argument(
        "--credentials",
        default=None,
        help="path to a service-account JSON key; defaults to the project's operator credential",
    )
    ap.add_argument(
        "--exclude-farm",
        action="append",
        default=[],
        metavar="FARM_ID",
        help="farm ID to exclude from the cohort and counts (repeatable; use for operator test trials)",
    )
    ap.add_argument("--format", choices=["json", "md"], default="json")
    args = ap.parse_args()

    start = datetime.datetime.fromisoformat(args.start).replace(tzinfo=datetime.timezone.utc)
    end = (datetime.datetime.fromisoformat(args.end) + datetime.timedelta(days=1)).replace(
        tzinfo=datetime.timezone.utc
    )

    cred, credential_source = load_credentials(args.project, args.credentials)
    print(f"Using {credential_source} for project {args.project}", file=sys.stderr)
    db = firestore.Client(project=args.project, credentials=cred)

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

    excluded = sorted({farm_id for farm_id in args.exclude_farm if farm_id})
    for farm_id in excluded:
        trials.pop(farm_id, None)

    report = {
        "project": args.project,
        "cohort": {"start": args.start, "end": args.end},
        "excludedFarms": excluded,
        "total": len(trials),
        "metrics": {
            "serverReliable": ["trial_started", "trial_expired", "trial_converted", "subscription_active", "checkout_started"],
            "clientReported": ["feed_created", "feed_imported", "targets_viewed", "recipe_saved", "group_created"],
            "firstValueSourceOfTruth": "farms/{farmId}.firstOwnRecipeSavedAt",
        },
        "firstValue": 0,
        "checkoutStarted": 0,
        "expired": 0,
        "converted": 0,
        "farms": [],
    }
    for farm_id in trials:
        row = {"farmId": farm_id, "firstValue": False, "checkoutStarted": False, "expired": False, "converted": False}
        farm = db.collection("farms").document(farm_id).get()
        if farm.exists and (farm.to_dict() or {}).get("firstOwnRecipeSavedAt"):
            row["firstValue"] = True
        for doc in db.collection("analyticsEvents").where("farmId", "==", farm_id).stream():
            t = (doc.to_dict() or {}).get("type")
            if t == "first_own_recipe_saved":
                row["firstValue"] = True
            elif t == "checkout_started":
                row["checkoutStarted"] = True
            elif t == "trial_expired":
                row["expired"] = True
            elif t in CONVERSION_TYPES:
                row["converted"] = True
        report["firstValue"] += int(row["firstValue"])
        report["checkoutStarted"] += int(row["checkoutStarted"])
        report["expired"] += int(row["expired"])
        report["converted"] += int(row["converted"])
        report["farms"].append(row)

    if args.format == "md":
        print(f"# Gate report {args.start}..{args.end}")
        print(f"- project: {report['project']}")
        print(f"- excluded farms: {', '.join(excluded) if excluded else 'none'}")
        print(f"- total: {report['total']}")
        print(f"- first value: {report['firstValue']}")
        print(f"- checkout started: {report['checkoutStarted']}")
        print(f"- expired: {report['expired']}")
        print(f"- converted: {report['converted']}")
        print(f"- conversion rate: {report['converted'] / report['total'] * 100:.1f}%" if report["total"] else "- conversion rate: n/a")
        print(f"- first value source of truth: farms/{{farmId}}.firstOwnRecipeSavedAt")
        print("- server-reliable: trial_started, trial_expired, trial_converted, subscription_active, checkout_started")
    else:
        print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
