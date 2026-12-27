"""Trial-abuse identity checks. Phase 1A ships a no-op hook; Phase 1B fills it."""


def check_email_cooldown(email: str) -> bool:
    """Return True when this email is inside the 90-day trial cooldown.

    Phase 1A: no hash collection yet — allow. Phase 1B implements
    trialIdentityUses/{emailHash} with a 90-day window; callers stay unchanged.
    """
    return False
