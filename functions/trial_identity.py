"""Trial-abuse identity checks: 90-day cooldown per normalized email hash."""
import hashlib
import unicodedata
from datetime import datetime, timedelta, timezone

COOLDOWN_DAYS = 90
IDENTITY_COLLECTION = "trialIdentityUses"


def normalize_email(email: str) -> str:
    """Canonical form used for the hash: trimmed, NFKC-normalized, case-folded."""
    return unicodedata.normalize("NFKC", (email or "").strip()).casefold()


def email_hash(email: str) -> str:
    """Deterministic SHA-256 of the normalized email; only this hash is stored."""
    return hashlib.sha256(normalize_email(email).encode("utf-8")).hexdigest()


def _identity_ref(db, email: str):
    return db.collection(IDENTITY_COLLECTION).document(email_hash(email))


def check_email_cooldown(db, email: str, now=None) -> bool:
    """Return True when this email is inside the 90-day trial cooldown."""
    if not normalize_email(email):
        return False
    snapshot = _identity_ref(db, email).get()
    if not snapshot.exists:
        return False
    data = snapshot.to_dict() or {}
    last_trial = data.get("lastTrialAt") or data.get("firstTrialAt")
    if not last_trial:
        return False
    now = now or datetime.now(timezone.utc)
    return now - last_trial < timedelta(days=COOLDOWN_DAYS)


def record_trial_identity(batch, db, email: str, timestamp) -> None:
    """Include the email-hash cooldown record in the new-trial batch."""
    if not normalize_email(email):
        return
    batch.set(_identity_ref(db, email), {"lastTrialAt": timestamp}, merge=True)
