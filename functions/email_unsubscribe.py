"""Signed unsubscribe links and the public unsubscribe endpoint."""
import hashlib
import hmac
import html
import os
import urllib.parse

from firebase_admin import firestore
from firebase_functions import https_fn, options

SUPPORT_EMAIL = "marcin.ufniarz@savvyworker.com"


def _secret(value=None):
    if value is not None:
        return value
    return os.environ.get("EMAIL_UNSUBSCRIBE_SECRET", "")


def make_unsubscribe_token(uid, secret=None):
    key = _secret(secret)
    if not key or not uid:
        return ""
    message = f"email-unsubscribe:{uid}".encode()
    return hmac.new(key.encode(), message, hashlib.sha256).hexdigest()


def verify_unsubscribe_token(uid, token, secret=None):
    expected = make_unsubscribe_token(uid, secret)
    return bool(expected) and hmac.compare_digest(expected, token or "")


def make_unsubscribe_url(uid, base=None, secret=None):
    root = (base if base is not None else os.environ.get("EMAIL_UNSUBSCRIBE_URL", "")).strip()
    token = make_unsubscribe_token(uid, secret)
    if not root or not token:
        return ""
    joiner = "&" if "?" in root else "?"
    return f"{root}{joiner}uid={urllib.parse.quote(str(uid), safe='')}&token={token}"


def _page(title, body_html):
    return (
        "<!doctype html>\n"
        "<html lang=\"en\">\n"
        "<head>\n"
        "  <meta charset=\"utf-8\">\n"
        "  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n"
        f"  <title>{html.escape(title)}</title>\n"
        "</head>\n"
        "<body style=\"margin:0;padding:32px 16px;background:#f4f5f2;"
        "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;"
        "color:#1f2933;\">\n"
        "  <div style=\"max-width:520px;margin:0 auto;background:#ffffff;padding:32px;"
        "border-radius:8px;\">\n"
        "    <div style=\"font-size:18px;font-weight:700;color:#14532d;margin-bottom:20px;\">"
        "RationProfit</div>\n"
        f"{body_html}\n"
        "  </div>\n"
        "</body>\n"
        "</html>\n"
    )


def apply_unsubscribe(db, uid):
    """Opt a user out of all trial/onboarding/product emails. Returns False if absent."""
    ref = db.collection("users").document(uid)
    if not ref.get().exists:
        return False
    ref.set({
        "marketingConsent": False,
        "marketingConsentAt": firestore.SERVER_TIMESTAMP,
        "trialEmailOptOutAt": firestore.SERVER_TIMESTAMP,
    }, merge=True)
    return True


def handle_unsubscribe(db, uid, token, method="GET", action_url=""):
    """Handle GET (confirmation only) and POST (apply opt-out)."""
    uid = (uid or "").strip()
    token = (token or "").strip()
    if not uid or not token or not verify_unsubscribe_token(uid, token):
        body = (
            '<h1 style="font-size:22px;margin:0 0 16px;">This link is not valid</h1>'
            '<p style="font-size:16px;line-height:1.55;margin:0 0 16px;">'
            "The unsubscribe link is invalid or has been changed.</p>"
            '<p style="font-size:14px;line-height:1.5;color:#52606d;margin:0;">'
            f'If you are still receiving emails you do not want, write to '
            f'<a href="mailto:{SUPPORT_EMAIL}">{SUPPORT_EMAIL}</a>.</p>'
        )
        return _page("Invalid unsubscribe link", body), 400

    if method.upper() == "POST":
        apply_unsubscribe(db, uid)
        body = (
            '<h1 style="font-size:22px;margin:0 0 16px;">You are unsubscribed</h1>'
            '<p style="font-size:16px;line-height:1.55;margin:0 0 16px;">'
            "You will not receive more trial, onboarding or product update emails "
            "from RationProfit. Account and billing messages may still be sent when "
            "they are required.</p>"
            '<p style="font-size:14px;line-height:1.5;color:#52606d;margin:0;">'
            "You can close this tab.</p>"
        )
        return _page("Unsubscribed", body), 200

    action = (action_url or os.environ.get("EMAIL_UNSUBSCRIBE_URL", "")).strip()
    body = (
        '<h1 style="font-size:22px;margin:0 0 16px;">Unsubscribe from RationProfit emails?</h1>'
        '<p style="font-size:16px;line-height:1.55;margin:0 0 16px;">'
        "This will stop trial, onboarding and product update emails to the address "
        "we contacted. Account and billing messages may still be sent when they are "
        "required.</p>"
        f'<form method="post" action="{html.escape(action, quote=True)}" style="margin:0 0 16px;">'
        '<button type="submit" style="background:#146c5a;color:#ffffff;border:0;'
        'border-radius:6px;padding:12px 20px;font-size:16px;font-weight:600;cursor:pointer;">'
        "Unsubscribe</button></form>"
        '<p style="font-size:14px;line-height:1.5;color:#52606d;margin:0;">'
        "If you did not request this, close this page.</p>"
    )
    return _page("Unsubscribe from RationProfit emails", body), 200


@https_fn.on_request(
    region="europe-west1",
    timeout_sec=30,
    memory=options.MemoryOption.MB_256,
)
def email_unsubscribe(req):
    """Public endpoint for email unsubscribe links and one-click POST requests."""
    uid = req.args.get("uid", "")
    token = req.args.get("token", "")
    return handle_unsubscribe(
        firestore.client(), uid, token, method=req.method, action_url=req.url
    )
