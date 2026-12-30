"""Self-service email preference update (marketing consent only)."""
from firebase_admin import firestore
from firebase_functions import https_fn, options


def _error(code, message):
    return https_fn.HttpsError(code=code, message=message)


@https_fn.on_call(
    region="europe-west1",
    timeout_sec=30,
    memory=options.MemoryOption.MB_256,
)
def set_email_preferences(req: https_fn.CallableRequest):
    """Set the caller's marketing-consent preference and record its timestamp."""
    if req.auth is None:
        raise _error(https_fn.FunctionsErrorCode.UNAUTHENTICATED, "Sign in required.")
    data = req.data or {}
    marketing_consent = data.get("marketingConsent")
    if not isinstance(marketing_consent, bool):
        raise _error(
            https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            "marketingConsent must be a boolean.",
        )

    db = firestore.client()
    user_ref = db.collection("users").document(req.auth.uid)

    @firestore.transactional
    def apply(transaction):
        snapshot = user_ref.get(transaction=transaction)
        if not snapshot.exists:
            raise _error(https_fn.FunctionsErrorCode.NOT_FOUND, "User profile not found.")
        current = snapshot.to_dict() or {}
        if marketing_consent and current.get("trialEmailOptOutAt"):
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "This account is unsubscribed from RationProfit emails. Contact support to resubscribe.",
            )
        transaction.set(
            user_ref,
            {
                "marketingConsent": marketing_consent,
                "marketingConsentAt": firestore.SERVER_TIMESTAMP,
            },
            merge=True,
        )
        return {"marketingConsent": marketing_consent}

    return apply(db.transaction())
