"""Trial email sequence: SMTP or Resend delivery and the six-hour scheduler."""
import datetime as dt
import hashlib
import json
import os
import smtplib
import ssl
import urllib.error
import urllib.request
from email.message import EmailMessage
from email.utils import formataddr, formatdate, parseaddr

from firebase_admin import firestore
from firebase_functions import options, scheduler_fn

from email_unsubscribe import make_unsubscribe_url
from trial_email_content import MILESTONES, milestone_by_key, render_trial_email

TRIAL_STATUSES = ("trial", "grace", "dormant")
COMMON_REQUIRED_ENV = (
    "EMAIL_PROVIDER",
    "EMAIL_FROM",
    "EMAIL_REPLY_TO",
    "EMAIL_UNSUBSCRIBE_SECRET",
    "EMAIL_UNSUBSCRIBE_URL",
    "APP_URL",
)
PROVIDER_REQUIRED_ENV = {
    "smtp": ("SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS"),
    "resend": ("RESEND_API_KEY",),
}
SKIPPED_MARKER = "skipped"


class EmailSendError(Exception):
    """Raised when an email transport rejects or cannot receive a message."""


def _as_utc(value):
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=dt.timezone.utc)
    return value.astimezone(dt.timezone.utc)


def _email_config():
    provider = os.environ.get("EMAIL_PROVIDER", "").strip().lower()
    missing = [
        name for name in COMMON_REQUIRED_ENV if not os.environ.get(name)
    ]
    if provider not in PROVIDER_REQUIRED_ENV:
        if "EMAIL_PROVIDER" not in missing:
            missing.append("EMAIL_PROVIDER")
        return None, missing
    missing += [
        name for name in PROVIDER_REQUIRED_ENV[provider]
        if not os.environ.get(name)
    ]
    if missing:
        return None, missing
    config = {
        "provider": provider,
        "from_email": os.environ["EMAIL_FROM"],
        "reply_to": os.environ["EMAIL_REPLY_TO"],
        "app_url": os.environ["APP_URL"],
        "unsubscribe_secret": os.environ["EMAIL_UNSUBSCRIBE_SECRET"],
        "unsubscribe_base": os.environ["EMAIL_UNSUBSCRIBE_URL"],
    }
    if provider == "smtp":
        config.update({
            "smtp_host": os.environ["SMTP_HOST"],
            "smtp_port": os.environ["SMTP_PORT"],
            "smtp_user": os.environ["SMTP_USER"],
            "smtp_password": os.environ["SMTP_PASS"],
        })
    elif provider == "resend":
        config["api_key"] = os.environ["RESEND_API_KEY"]
    return config, []


def _first_name(user):
    display_name = (user.get("displayName") or "").strip()
    if not display_name:
        return "there"
    first = display_name.split()[0]
    # Some providers fall back to an email address as the display name.
    return "there" if "@" in first else first


def plan_due_milestones(farm, user, now):
    """Return due, unsent, eligible milestone keys in send order.

    Timing is measured from trialStartedAt so the email sequence is independent
    of the trial-expiry state job. The welcome (day 1) is due at trial start;
    later milestones use their day offsets. The day-13 reminder is suppressed
    once the trial has actually ended. Marketing milestones (day 21+) require
    explicit consent; a converted farm or an opted-out user gets nothing.
    The caller sends only the newest due key and marks older due keys skipped.
    """
    if farm.get("planStatus") not in TRIAL_STATUSES:
        return []
    if farm.get("deletionScheduledAt"):
        return []
    if farm.get("convertedAt"):
        return []
    if user.get("trialEmailOptOutAt"):
        return []
    if not user.get("email"):
        return []
    started = _as_utc(farm.get("trialStartedAt"))
    if started is None:
        return []
    now = _as_utc(now)
    trial_ends = _as_utc(farm.get("trialEndsAt")) or (started + dt.timedelta(days=14))
    sent = farm.get("trialEmailSent") or {}
    due = []
    for milestone in MILESTONES:
        key = milestone["key"]
        if key in sent:
            continue
        if now < started + dt.timedelta(
            days=milestone.get("due_day", milestone["day"])
        ):
            break
        if key == "day13" and now >= trial_ends:
            continue
        if milestone["marketing"] and user.get("marketingConsent") is not True:
            continue
        due.append(key)
    return due


def _build_resend_payload(
    config, *, to, subject, html_body, text_body, unsubscribe_url=None
):
    payload = {
        "from": config["from_email"],
        "to": [to],
        "subject": subject,
        "html": html_body,
        "text": text_body,
    }
    # Marketing/trial-sequence sends always pass a URL. Transactional team
    # invitations do not carry a List-Unsubscribe header: the invitee has no
    # account or UID yet, so a UID-based unsubscribe link would be invalid.
    if unsubscribe_url:
        payload["headers"] = {
            "List-Unsubscribe": f"<{unsubscribe_url}>",
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        }
    if config.get("reply_to"):
        payload["reply_to"] = config["reply_to"]
    return payload


def _send_via_resend(
    config, *, to, subject, html_body, text_body, idempotency_key, unsubscribe_url=None
):
    payload = _build_resend_payload(
        config,
        to=to,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
        unsubscribe_url=unsubscribe_url,
    )
    request = urllib.request.Request(
        "https://api.resend.com/emails",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {config['api_key']}",
            "Content-Type": "application/json",
            "Idempotency-Key": idempotency_key,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            raw = response.read().decode("utf-8")
            data = json.loads(raw) if raw else {}
            return data.get("id") or ""
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:500]
        raise EmailSendError(f"Resend HTTP {exc.code}: {detail}") from exc
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
        raise EmailSendError(f"Resend request failed: {exc}") from exc


def _build_smtp_message(
    config, *, to, subject, html_body, text_body, idempotency_key, unsubscribe_url=None
):
    from_name, from_addr = parseaddr(config["from_email"])
    from_addr = from_addr or config.get("smtp_user") or ""
    domain = (
        from_addr.rsplit("@", 1)[-1]
        if "@" in from_addr
        else "rationprofit.savvyworker.com"
    )
    local_part = hashlib.sha256(
        idempotency_key.encode("utf-8")
    ).hexdigest()[:32]
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = formataddr((from_name or "RationProfit", from_addr))
    message["To"] = to
    message["Reply-To"] = config["reply_to"]
    message["Date"] = formatdate(localtime=True)
    message["Message-ID"] = f"<{local_part}@{domain}>"
    # See _build_resend_payload: invitation emails omit these headers because
    # the recipient may not have an account and cannot have a UID-based token.
    if unsubscribe_url:
        message["List-Unsubscribe"] = f"<{unsubscribe_url}>"
        message["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"
    message.set_content(text_body)
    message.add_alternative(html_body, subtype="html")
    return message


def _send_via_smtp(
    config, *, to, subject, html_body, text_body, idempotency_key, unsubscribe_url=None
):
    """Send through SMTP without provider-side idempotency.

    The scheduler sends first and marks trialEmailSent after SMTP accepts the
    message. A Firestore failure after SMTP acceptance can therefore produce one
    duplicate on retry. Acceptable at launch volume; the Resend path retains its
    Idempotency-Key.
    """
    message = _build_smtp_message(
        config,
        to=to,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
        idempotency_key=idempotency_key,
        unsubscribe_url=unsubscribe_url,
    )
    context = ssl.create_default_context()
    try:
        port = int(config["smtp_port"])
        if port == 465:
            smtp = smtplib.SMTP_SSL(
                config["smtp_host"], port, timeout=30, context=context
            )
        else:
            smtp = smtplib.SMTP(config["smtp_host"], port, timeout=30)
        with smtp:
            smtp.ehlo()
            if port != 465:
                smtp.starttls(context=context)
                smtp.ehlo()
            smtp.login(config["smtp_user"], config["smtp_password"])
            smtp.send_message(message)
    except smtplib.SMTPAuthenticationError as exc:
        raise EmailSendError("SMTP authentication failed.") from exc
    except (smtplib.SMTPException, OSError, TimeoutError, ValueError) as exc:
        raise EmailSendError(f"SMTP send failed: {exc}") from exc
    return message["Message-ID"] or ""


def _send_email(config, **kwargs):
    provider = config.get("provider")
    if provider == "smtp":
        return _send_via_smtp(config, **kwargs)
    if provider == "resend":
        return _send_via_resend(config, **kwargs)
    raise EmailSendError(f"Unsupported email provider: {provider}")


def _process_farm(db, farm_snapshot, now, config, send_email):
    """Send the newest due milestone; mark older due milestones as skipped.

    Sending every due key after an outage would batch the welcome, feed-import
    and first-recipe emails together. Skipped keys are stored as the string
    "skipped" in trialEmailSent so they count as handled and never re-due.
    """
    farm_id = farm_snapshot.id
    farm = farm_snapshot.to_dict() or {}
    owner_uid = farm.get("ownerUid") or ""
    if not owner_uid:
        return {"farmId": farm_id, "sent": [], "skipped": [], "error": None}
    user_doc = db.collection("users").document(owner_uid).get()
    if not user_doc.exists:
        return {"farmId": farm_id, "sent": [], "skipped": [], "error": None}
    user = user_doc.to_dict() or {}
    due = plan_due_milestones(farm, user, now)
    if not due:
        return {"farmId": farm_id, "sent": [], "skipped": [], "error": None}

    email = user.get("email") or ""
    started = _as_utc(farm.get("trialStartedAt"))
    unsubscribe_url = make_unsubscribe_url(
        owner_uid,
        base=config["unsubscribe_base"],
        secret=config["unsubscribe_secret"],
    )
    if not unsubscribe_url:
        return {
            "farmId": farm_id,
            "sent": [],
            "skipped": [],
            "error": "unsubscribe_url_unavailable",
        }

    older = due[:-1]
    key = due[-1]
    if older:
        farm_snapshot.reference.update(
            {f"trialEmailSent.{old_key}": SKIPPED_MARKER for old_key in older}
        )

    milestone = milestone_by_key(key)
    rendered = render_trial_email(
        milestone,
        first_name=_first_name(user),
        app_url=config["app_url"],
        unsubscribe_url=unsubscribe_url,
    )
    idempotency_key = (
        f"rationprofit-trial-{farm_id}-{int(started.timestamp())}-{key}"
    )
    try:
        send_email(
            config,
            to=email,
            subject=rendered["subject"],
            html_body=rendered["html"],
            text_body=rendered["text"],
            idempotency_key=idempotency_key,
            unsubscribe_url=unsubscribe_url,
        )
    except EmailSendError as exc:
        return {
            "farmId": farm_id,
            "sent": [],
            "skipped": older,
            "error": str(exc),
        }
    farm_snapshot.reference.update(
        {f"trialEmailSent.{key}": firestore.SERVER_TIMESTAMP}
    )
    return {
        "farmId": farm_id,
        "sent": [key],
        "skipped": older,
        "error": None,
    }


def _run_trial_email_job(db, now, config, send_email=_send_email):
    """Process trial/grace/dormant farms once. Returns a summary for logs/tests."""
    sent_total = 0
    farms_seen = 0
    errors = []
    farms = (
        db.collection("farms")
        .where("planStatus", "in", list(TRIAL_STATUSES))
        .stream()
    )
    for farm_snapshot in farms:
        farms_seen += 1
        try:
            result = _process_farm(db, farm_snapshot, now, config, send_email)
        except Exception as exc:  # keep one bad farm from stopping the batch
            errors.append({"farmId": farm_snapshot.id, "error": str(exc)})
            continue
        sent_total += len(result["sent"])
        if result.get("error"):
            errors.append({"farmId": result["farmId"], "error": result["error"]})
    return {
        "sent": sent_total,
        "farmsProcessed": farms_seen,
        "errors": errors,
    }


@scheduler_fn.on_schedule(
    schedule="every 6 hours",
    timezone=scheduler_fn.Timezone("Etc/UTC"),
    region="europe-west1",
    memory=options.MemoryOption.MB_256,
    timeout_sec=120,
)
def trial_email_job(event):
    config, missing = _email_config()
    if missing:
        message = (
            "Trial email job skipped: email is not configured "
            f"(missing {', '.join(missing)})."
        )
        print(message)
        return {
            "sent": 0,
            "farmsProcessed": 0,
            "errors": [],
            "skipped": "email_not_configured",
            "missing": missing,
        }
    summary = _run_trial_email_job(
        firestore.client(), dt.datetime.now(dt.timezone.utc), config
    )
    print(
        f"Trial email job ({config['provider']}): sent {summary['sent']} across "
        f"{summary['farmsProcessed']} farms; {len(summary['errors'])} errors."
    )
    for error in summary["errors"]:
        print(
            f"Trial email job error ({error['farmId']}): {error['error']}"
        )
    return summary
