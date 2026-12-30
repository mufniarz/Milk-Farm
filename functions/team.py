"""Team management: invitations, acceptance, roster, and active-farm selection.

Design decisions (see docs/ROLE_PERMISSIONS.md):
- Pending invitations live in ``invitations/{token}``. They do not create a
  ``farmMembers`` document and do not consume a seat. Active memberships are
  the only source of truth for seat usage.
- Seat limits are checked when an invitation is sent AND again inside the
  acceptance transaction. The second check is the authoritative one: five
  invitations may be outstanding on a three-seat farm, but only three can be
  accepted.
- Invitation links expire after seven days. Resend reuses the token and extends
  expiry. Cancelling marks the invitation revoked. Expired invitations are
  never accepted; sending a new invitation marks matching expired invitations
  as expired and issues a new token.
- All membership/profile/invitation writes run through these callables with
  the Admin SDK. Clients cannot read or write invitations, and cannot write
  memberships or the user's farmId.
- Attestation is per farm (collected when the farm is created), not per user.
  Accepting an invitation never creates a trial farm or asks for a second
  attestation.
- Owners can change roles/revoke any non-owner; farm admins can do so only for
  consultants and feeders. Self-actions and every owner role change/revoke are
  blocked. Ownership transfer is a separate two-step callable flow.
"""
import datetime as dt
import logging
import re
import secrets
from html import escape
from urllib.parse import quote

from firebase_admin import firestore
from firebase_functions import https_fn, options

from billing import (
    BillingCancellationError,
    SEAT_LIMITS,
    cancel_billing_for_farm,
    recompute_seat_hold,
    sync_billing_owner_contact,
)
from trial_email_content import APP_NAME, OPERATOR_FOOTER
from trial_emails import EmailSendError, _email_config, _send_email

logger = logging.getLogger(__name__)

INVITATION_TTL_DAYS = 7
INVITATION_EMAIL_DAILY_LIMIT = 10
FARM_DELETION_GRACE_DAYS = 30
TEAM_MANAGER_ROLES = ("owner", "farmAdmin")
INVITABLE_ROLES = ("farmAdmin", "consultant", "feeder")
ROLE_LABELS = {
    "owner": "Owner",
    "farmAdmin": "Farm admin",
    "consultant": "Consultant",
    "feeder": "Feeder",
}
ROLE_RANK = {"owner": 0, "farmAdmin": 1, "consultant": 2, "feeder": 3}
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{20,128}$")


def _error(code, message):
    return https_fn.HttpsError(code=code, message=message)


def _now():
    return dt.datetime.now(dt.timezone.utc)


def _utc(value):
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=dt.timezone.utc)
    return value.astimezone(dt.timezone.utc)


def _millis(value):
    value = _utc(value)
    if value is None:
        return None
    return int(value.timestamp() * 1000)


def _normal_email(value):
    return str(value or "").strip().lower()


def _auth_email(req):
    token = getattr(req.auth, "token", None) or {}
    if isinstance(token, dict):
        return _normal_email(token.get("email"))
    try:
        return _normal_email(token.get("email"))
    except AttributeError:
        return ""


def _member_ref(db, farm_id, uid):
    return db.collection("farmMembers").document(f"{farm_id}_{uid}")


def _member_data(snapshot):
    if not snapshot.exists:
        return {}
    return snapshot.to_dict() or {}


def _require_auth(req):
    if req.auth is None:
        raise _error(https_fn.FunctionsErrorCode.UNAUTHENTICATED, "Sign in required.")
    return req.auth.uid


def _farm_id_from(data, key="farmId"):
    farm_id = data.get(key)
    if not isinstance(farm_id, str) or not farm_id.strip():
        raise _error(
            https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            f"{key} is required.",
        )
    return farm_id.strip()


def _member_uid_from(data, key="memberUid"):
    """Read the target membership uid without allowing path traversal in doc ids."""
    value = data.get(key)
    if (
        not isinstance(value, str)
        or not value.strip()
        or "/" in value
        or len(value.strip()) > 128
    ):
        raise _error(
            https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            f"{key} is required.",
        )
    return value.strip()


def _invitation_id(data, key="invitationId"):
    value = data.get(key)
    if not isinstance(value, str) or not _TOKEN_RE.fullmatch(value.strip()):
        if not isinstance(value, str) or not value.strip():
            raise _error(
                https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                f"{key} is required.",
            )
        raise _error(
            https_fn.FunctionsErrorCode.NOT_FOUND,
            "This invitation could not be found.",
        )
    return value.strip()


def _transfer_id(data, key="transferId"):
    value = data.get(key)
    if not isinstance(value, str) or not value.strip():
        raise _error(
            https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            f"{key} is required.",
        )
    if not _TOKEN_RE.fullmatch(value.strip()):
        raise _error(
            https_fn.FunctionsErrorCode.NOT_FOUND,
            "This ownership transfer could not be found.",
        )
    return value.strip()


def _restore_token(data, key="token"):
    value = data.get(key)
    if not isinstance(value, str) or not value.strip():
        raise _error(
            https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            f"{key} is required.",
        )
    if not _TOKEN_RE.fullmatch(value.strip()):
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "This restore link is no longer valid.",
        )
    return value.strip()


def _validate_invite_role(actor_role, role):
    if not isinstance(role, str) or role not in INVITABLE_ROLES:
        if role == "owner":
            raise _error(
                https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                "The owner role cannot be invited.",
            )
        raise _error(
            https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            "role must be farmAdmin, consultant or feeder.",
        )
    if actor_role == "farmAdmin" and role not in ("consultant", "feeder"):
        raise _error(
            https_fn.FunctionsErrorCode.PERMISSION_DENIED,
            "Farm admins can only invite consultants and feeders.",
        )


def _can_manage_invitation(actor_role, invitation_role):
    if actor_role == "owner":
        return invitation_role in INVITABLE_ROLES
    if actor_role == "farmAdmin":
        return invitation_role in ("consultant", "feeder")
    return False


def _member_management(actor_role, actor_uid, target_uid, target_role):
    """Return (can_change_role, can_revoke, available_roles) for a target.

    Owners manage every non-owner membership. Farm admins manage only
    consultants and feeders. Nobody can manage themselves, and the owner role
    is changed only by the ownership-transfer flow.
    """
    if target_uid == actor_uid or target_role == "owner":
        return False, False, []
    if actor_role == "owner":
        return True, True, list(INVITABLE_ROLES)
    if actor_role == "farmAdmin" and target_role in ("consultant", "feeder"):
        return True, True, ["consultant", "feeder"]
    return False, False, []


def _consume_invitation_email_quota(transaction, team_state_ref, now):
    """Count one outbound invitation email against the farm's daily allowance.

    Covers both new invitations and resends. The counter is server-only and is
    incremented in the same transaction that creates/extends the invitation, so
    concurrent requests cannot exceed the cap.
    """
    snapshot = team_state_ref.get(transaction=transaction)
    state = snapshot.to_dict() if snapshot.exists else {}
    day = now.strftime("%Y-%m-%d")
    count = (
        int(state.get("invitationEmailCount") or 0)
        if state.get("invitationEmailDay") == day
        else 0
    )
    if count >= INVITATION_EMAIL_DAILY_LIMIT:
        raise _error(
            https_fn.FunctionsErrorCode.RESOURCE_EXHAUSTED,
            "Daily invitation email limit reached for this farm. Try again tomorrow.",
        )
    transaction.set(
        team_state_ref,
        {
            "invitationEmailDay": day,
            "invitationEmailCount": count + 1,
            "updatedAt": now,
        },
        merge=True,
    )


def _is_writeable(farm, now=None):
    """Mirror firestore.rules isWriteableState plus the team deletion gate."""
    now = now or _now()
    if farm.get("deletionScheduledAt"):
        return False
    if farm.get("plan") == "legacy":
        return True
    status = farm.get("planStatus")
    if status in ("active", "past_due"):
        return True
    if status == "trial":
        ends = _utc(farm.get("trialEndsAt"))
        return ends is not None and now < ends
    return False


def _seat_limit(plan):
    return SEAT_LIMITS.get(plan)


def _seats_full(plan, active_seats):
    limit = _seat_limit(plan)
    return limit is not None and active_seats >= limit


def _seat_error(plan):
    limit = _seat_limit(plan)
    return _error(
        https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
        f"This farm is at its {limit}-seat limit. Remove a member or upgrade the plan, then try again.",
    )


def _audit(transaction, db, farm_id, payload):
    audit_ref = (
        db.collection("farms").document(farm_id).collection("auditLog").document()
    )
    transaction.set(audit_ref, payload)


def _active_profiles(transaction, db, uids):
    profiles = {}
    # Firestore's Python transaction.get accepts one DocumentReference or one
    # Query (and returns a generator), so read single profiles via the
    # document's own get(transaction=...) method.
    for uid in uids:
        snap = db.collection("users").document(uid).get(transaction=transaction)
        if snap.exists:
            profiles[uid] = snap.to_dict() or {}
    return profiles


def _active_profile_names(db, uids):
    unique = list(dict.fromkeys(uid for uid in uids if uid))
    refs = [db.collection("users").document(uid) for uid in unique]
    if not refs:
        return {}
    return {
        snap.id: (snap.to_dict() or {})
        for snap in db.get_all(refs)
        if snap.exists
    }


def _role_label(role):
    return ROLE_LABELS.get(role, "Team member")


def _render_invitation_email(
    *, farm_name, inviter_name, role, email, accept_url, expires_at
):
    safe_farm = escape(farm_name)
    safe_inviter = escape(inviter_name)
    safe_role = escape(_role_label(role))
    safe_email = escape(email)
    safe_url = escape(accept_url, quote=True)
    expiry_text = expires_at.strftime("%B %d, %Y")
    subject = f"You're invited to join {farm_name} on {APP_NAME}"
    heading = f"You're invited to join {farm_name}"

    html_body = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{escape(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f5f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2933;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f2;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:8px;padding:32px;">
          <tr>
            <td>
              <div style="font-size:18px;font-weight:700;color:#14532d;margin-bottom:24px;">{APP_NAME}</div>
              <h1 style="font-size:24px;line-height:1.25;margin:0 0 20px;color:#102a2a;">{escape(heading)}</h1>
              <p style="margin:0 0 16px;font-size:16px;line-height:1.55;">Hi,</p>
              <p style="margin:0 0 16px;font-size:16px;line-height:1.55;">{safe_inviter} invited you to join <strong>{safe_farm}</strong> on {APP_NAME} with the role <strong>{safe_role}</strong>.</p>
              <p style="margin:0 0 22px;font-size:16px;line-height:1.55;">{APP_NAME} helps dairy farms formulate rations, track feed and see their margin.</p>
              <p style="margin:24px 0 0;">
                <a href="{safe_url}" style="display:inline-block;background:#146c5a;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:600;">Accept invitation</a>
              </p>
              <p style="margin:20px 0 0;font-size:14px;line-height:1.5;color:#52606d;">Or open this link in your browser:<br><a href="{safe_url}" style="color:#146c5a;word-break:break-all;">{safe_url}</a></p>
              <p style="margin:16px 0 0;font-size:14px;line-height:1.5;color:#52606d;">This invitation expires on {escape(expiry_text)}. To accept, sign in with {safe_email} or create a free account using that email address. No credit card is needed.</p>
              <p style="margin:20px 0 0;font-size:13px;line-height:1.5;color:#52606d;">This invitation was sent to {safe_email}. If you weren't expecting it, you can ignore this email. No account is created until you accept.</p>
              <p style="margin:28px 0 0;font-size:12px;line-height:1.5;color:#7b8794;">{escape(OPERATOR_FOOTER)}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
"""
    text_body = (
        f"{APP_NAME}\n\n"
        f"{heading}\n\n"
        "Hi,\n\n"
        f"{inviter_name} invited you to join {farm_name} on {APP_NAME} "
        f"with the role {_role_label(role)}.\n\n"
        f"{APP_NAME} helps dairy farms formulate rations, track feed and see their margin.\n\n"
        f"Accept invitation: {accept_url}\n\n"
        f"This invitation expires on {expiry_text}. To accept, sign in with "
        f"{email} or create a free account using that email address. No credit card is needed.\n\n"
        f"This invitation was sent to {email}. If you weren't expecting it, you can "
        "ignore this email. No account is created until you accept.\n\n"
        f"--\n{OPERATOR_FOOTER}\n"
    )
    return {"subject": subject, "html": html_body, "text": text_body}


def _send_invitation_email(
    config, *, token, email, farm_name, inviter_name, role, expires_at
):
    accept_url = (
        f"{config['app_url'].rstrip('/')}/accept-invite?token={quote(token, safe='')}"
    )
    rendered = _render_invitation_email(
        farm_name=farm_name,
        inviter_name=inviter_name or f"A team admin at {farm_name}",
        role=role,
        email=email,
        accept_url=accept_url,
        expires_at=expires_at,
    )
    return _send_email(
        config,
        to=email,
        subject=rendered["subject"],
        html_body=rendered["html"],
        text_body=rendered["text"],
        idempotency_key=(
            f"rationprofit-invite-{token}-{int(expires_at.timestamp())}"
        ),
        # Invitations are transactional and the recipient has no account/UID,
        # so there is deliberately no UID-based unsubscribe header.
        unsubscribe_url=None,
    )


def _render_ownership_transfer_email(
    *, farm_name, from_owner_name, target_name, email, confirm_url, expires_at
):
    safe_farm = escape(farm_name)
    safe_from = escape(from_owner_name)
    safe_target = escape(target_name or "there")
    safe_email = escape(email)
    safe_url = escape(confirm_url, quote=True)
    expiry_text = expires_at.strftime("%B %d, %Y")
    subject = f"Confirm ownership of {farm_name} on {APP_NAME}"
    heading = f"Confirm ownership of {farm_name}"

    html_body = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{escape(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f5f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2933;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f2;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:8px;padding:32px;">
          <tr>
            <td>
              <div style="font-size:18px;font-weight:700;color:#14532d;margin-bottom:24px;">{APP_NAME}</div>
              <h1 style="font-size:24px;line-height:1.25;margin:0 0 20px;color:#102a2a;">{escape(heading)}</h1>
              <p style="margin:0 0 16px;font-size:16px;line-height:1.55;">Hi {safe_target},</p>
              <p style="margin:0 0 16px;font-size:16px;line-height:1.55;">{safe_from} has asked to transfer ownership of <strong>{safe_farm}</strong> on {APP_NAME} to you.</p>
              <p style="margin:0 0 16px;font-size:16px;line-height:1.55;">If you confirm, you'll become the farm owner and {safe_from} will become a farm admin. Owner-only controls such as billing and inviting farm admins move to you. The farm's current plan, trial dates and billing arrangements carry over.</p>
              <p style="margin:0 0 22px;font-size:16px;line-height:1.55;">To confirm, open the link below and sign in with <strong>{safe_email}</strong>.</p>
              <p style="margin:24px 0 0;">
                <a href="{safe_url}" style="display:inline-block;background:#146c5a;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:600;">Review and confirm ownership</a>
              </p>
              <p style="margin:20px 0 0;font-size:14px;line-height:1.5;color:#52606d;">Or open this link in your browser:<br><a href="{safe_url}" style="color:#146c5a;word-break:break-all;">{safe_url}</a></p>
              <p style="margin:16px 0 0;font-size:14px;line-height:1.5;color:#52606d;">This link expires on {escape(expiry_text)}. If you weren't expecting this email, you can ignore it. Nothing changes unless you confirm.</p>
              <p style="margin:28px 0 0;font-size:12px;line-height:1.5;color:#7b8794;">{escape(OPERATOR_FOOTER)}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
"""
    text_body = (
        f"{APP_NAME}\n\n"
        f"{heading}\n\n"
        f"Hi {target_name or 'there'},\n\n"
        f"{from_owner_name} has asked to transfer ownership of {farm_name} on "
        f"{APP_NAME} to you.\n\n"
        "If you confirm, you'll become the farm owner and "
        f"{from_owner_name} will become a farm admin. Owner-only controls such "
        "as billing and inviting farm admins move to you. The farm's current "
        "plan, trial dates and billing arrangements carry over.\n\n"
        f"To confirm, open this link and sign in with {email}:\n"
        f"{confirm_url}\n\n"
        f"This link expires on {expiry_text}. If you weren't expecting this email, "
        "you can ignore it. Nothing changes unless you confirm.\n\n"
        f"--\n{OPERATOR_FOOTER}\n"
    )
    return {"subject": subject, "html": html_body, "text": text_body}


def _send_ownership_transfer_email(
    config, *, token, email, farm_name, from_owner_name, target_name, expires_at
):
    confirm_url = (
        f"{config['app_url'].rstrip('/')}/confirm-ownership?token={quote(token, safe='')}"
    )
    rendered = _render_ownership_transfer_email(
        farm_name=farm_name,
        from_owner_name=from_owner_name or "The current owner",
        target_name=target_name,
        email=email,
        confirm_url=confirm_url,
        expires_at=expires_at,
    )
    return _send_email(
        config,
        to=email,
        subject=rendered["subject"],
        html_body=rendered["html"],
        text_body=rendered["text"],
        idempotency_key=(
            f"rationprofit-ownership-{token}-{int(expires_at.timestamp())}"
        ),
        unsubscribe_url=None,
    )


def _render_farm_deletion_email(
    *,
    farm_name,
    recipient_name,
    is_owner,
    scheduled_at,
    restore_url=None,
    subscription_canceled=False,
):
    safe_farm = escape(farm_name)
    safe_name = escape(recipient_name or "there")
    expiry_text = scheduled_at.strftime("%B %d, %Y")
    if is_owner:
        subject = f"{farm_name} is scheduled for deletion"
        heading = "Your farm is scheduled for deletion"
        paragraphs = [
            f"This confirms that <strong>{safe_farm}</strong> was scheduled for deletion. All member access was revoked immediately, and pending invitations and ownership transfers were canceled.",
            f"The farm and its data will be permanently deleted on {escape(expiry_text)} unless you restore it before then.",
        ]
        if subscription_canceled:
            paragraphs.append(
                "An active paid subscription was canceled immediately. Charges already paid are not refunded. Restoring the farm does not reactivate that subscription; choose a plan again after restoring if you need write access."
            )
        button = (
            f'<p style="margin:24px 0 0;"><a href="{escape(restore_url or "", quote=True)}" '
            'style="display:inline-block;background:#146c5a;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:600;">Restore farm</a></p>'
        )
        paragraphs.append(
            "Restoring brings back the farm's data and the memberships that were active when it was deleted. After the deadline, deletion is permanent."
        )
        paragraphs.append(
            "If you didn't request this, contact support immediately."
        )
        text_extra = (
            f"Restore the farm before {expiry_text}: {restore_url}\n\n"
            if restore_url
            else ""
        )
    else:
        subject = f"Your access to {farm_name} has ended"
        heading = f"Your access to {farm_name} has ended"
        paragraphs = [
            f"The owner of <strong>{safe_farm}</strong> scheduled the farm for deletion. Your access was revoked immediately.",
            f"Unless the owner restores the farm, the farm and its data will be permanently deleted on {escape(expiry_text)}.",
            "If you weren't expecting this, contact the farm owner.",
        ]
        button = ""
        text_extra = ""

    html_body = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{escape(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f5f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2933;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f2;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:8px;padding:32px;">
          <tr>
            <td>
              <div style="font-size:18px;font-weight:700;color:#14532d;margin-bottom:24px;">{APP_NAME}</div>
              <h1 style="font-size:24px;line-height:1.25;margin:0 0 20px;color:#102a2a;">{escape(heading)}</h1>
              <p style="margin:0 0 16px;font-size:16px;line-height:1.55;">Hi {safe_name},</p>
              {"".join(f'<p style="margin:0 0 16px;font-size:16px;line-height:1.55;">{p}</p>' for p in paragraphs)}
              {button}
              <p style="margin:28px 0 0;font-size:12px;line-height:1.5;color:#7b8794;">{escape(OPERATOR_FOOTER)}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
"""
    plain_paragraphs = [
        "This confirms that {} was scheduled for deletion. All member access was revoked immediately, and pending invitations and ownership transfers were canceled.".format(farm_name)
        if is_owner
        else "The owner of {} scheduled the farm for deletion. Your access was revoked immediately.".format(farm_name)
    ]
    if is_owner:
        plain_paragraphs.append(
            f"The farm and its data will be permanently deleted on {expiry_text} unless you restore it before then."
        )
        if subscription_canceled:
            plain_paragraphs.append(
                "An active paid subscription was canceled immediately. Charges already paid are not refunded. Restoring the farm does not reactivate that subscription; choose a plan again after restoring if you need write access."
            )
        plain_paragraphs.append(text_extra.rstrip())
        plain_paragraphs.append(
            "Restoring brings back the farm's data and the memberships that were active when it was deleted. After the deadline, deletion is permanent."
        )
        plain_paragraphs.append("If you didn't request this, contact support immediately.")
    else:
        plain_paragraphs.append(
            f"Unless the owner restores the farm, the farm and its data will be permanently deleted on {expiry_text}."
        )
        plain_paragraphs.append("If you weren't expecting this, contact the farm owner.")
    text_body = (
        f"{APP_NAME}\n\n{heading}\n\nHi {recipient_name or 'there'},\n\n"
        + "\n\n".join(p for p in plain_paragraphs if p)
        + f"\n\n--\n{OPERATOR_FOOTER}\n"
    )
    return {"subject": subject, "html": html_body, "text": text_body}


def _send_farm_deletion_email(
    config,
    *,
    farm_id,
    recipient_uid,
    email,
    farm_name,
    recipient_name,
    is_owner,
    scheduled_at,
    restore_url=None,
    subscription_canceled=False,
):
    rendered = _render_farm_deletion_email(
        farm_name=farm_name,
        recipient_name=recipient_name,
        is_owner=is_owner,
        scheduled_at=scheduled_at,
        restore_url=restore_url,
        subscription_canceled=subscription_canceled,
    )
    return _send_email(
        config,
        to=email,
        subject=rendered["subject"],
        html_body=rendered["html"],
        text_body=rendered["text"],
        idempotency_key=(
            f"rationprofit-farm-deletion-{farm_id}-{recipient_uid}-"
            f"{int(scheduled_at.timestamp())}"
        ),
        unsubscribe_url=None,
    )


def _notify_farm_deletion(
    db,
    config,
    *,
    farm_id,
    farm_name,
    owner_uid,
    member_uids,
    scheduled_at,
    restore_token,
    subscription_canceled,
):
    profiles = _active_profile_names(db, list(member_uids) + [owner_uid])
    recipients = {}
    owner_email = _normal_email((profiles.get(owner_uid) or {}).get("email"))
    if owner_email:
        recipients[owner_email] = {"uid": owner_uid, "is_owner": True}
    for uid in member_uids:
        if uid == owner_uid:
            continue
        email = _normal_email((profiles.get(uid) or {}).get("email"))
        if not email or email in recipients:
            continue
        recipients[email] = {"uid": uid, "is_owner": False}
    restore_url = (
        f"{config['app_url'].rstrip('/')}/restore-farm"
        f"?farm={quote(farm_id, safe='')}&token={quote(restore_token, safe='')}"
    )
    sent = 0
    failed = 0
    owner_email_sent = False
    for email, recipient in recipients.items():
        profile = profiles.get(recipient["uid"]) or {}
        try:
            _send_farm_deletion_email(
                config,
                farm_id=farm_id,
                recipient_uid=recipient["uid"],
                email=email,
                farm_name=farm_name,
                recipient_name=profile.get("displayName") or "",
                is_owner=recipient["is_owner"],
                scheduled_at=scheduled_at,
                restore_url=restore_url if recipient["is_owner"] else None,
                subscription_canceled=subscription_canceled,
            )
            sent += 1
            if recipient["is_owner"]:
                owner_email_sent = True
        except EmailSendError:
            failed += 1
            logger.exception(
                "Farm-deletion notification to %s for farm %s failed",
                recipient["uid"],
                farm_id,
            )
    return {
        "sent": sent,
        "failed": failed,
        "ownerEmailSent": owner_email_sent,
        "restoreUrl": restore_url,
    }


def _cleanup_deleted_farm_profiles(db, farm_id, member_uids):
    """Best-effort move of each member's active farm off a deleted farm."""
    moved = 0
    cleared = 0
    failed = 0
    for uid in member_uids:
        try:
            user_ref = db.collection("users").document(uid)
            user_snap = user_ref.get()
            if (
                not user_snap.exists
                or (user_snap.to_dict() or {}).get("farmId") != farm_id
            ):
                continue
            next_farm_id = ""
            for membership in (
                db.collection("farmMembers").where("uid", "==", uid).stream()
            ):
                data = membership.to_dict() or {}
                if (
                    data.get("status") == "active"
                    and data.get("farmId") != farm_id
                ):
                    next_farm_id = str(data.get("farmId") or "")
                    break
            user_ref.update({"farmId": next_farm_id})
            if next_farm_id:
                moved += 1
            else:
                cleared += 1
        except Exception:
            failed += 1
            logger.exception(
                "Could not move active farm for %s after deleting %s", uid, farm_id
            )
    return {"moved": moved, "cleared": cleared, "failed": failed}


def _invitation_error(invitation, now):
    status = invitation.get("status")
    if status == "accepted":
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "This invitation has already been accepted.",
        )
    if status == "revoked":
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "This invitation has been canceled.",
        )
    expires = _utc(invitation.get("expiresAt"))
    if status == "expired" or expires is None or expires <= now:
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "This invitation has expired. Ask your farm admin for a new one.",
        )
    if status != "pending":
        raise _error(
            https_fn.FunctionsErrorCode.NOT_FOUND,
            "This invitation could not be found.",
        )
    return expires


def _ownership_transfer_error(transfer, now):
    status = transfer.get("status")
    if status == "accepted":
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "This ownership transfer has already been confirmed.",
        )
    if status == "revoked":
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "This ownership transfer has been canceled.",
        )
    expires = _utc(transfer.get("expiresAt"))
    if status == "expired" or expires is None or expires <= now:
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "This ownership transfer has expired. Ask the farm owner to start a new one.",
        )
    if status != "pending":
        raise _error(
            https_fn.FunctionsErrorCode.NOT_FOUND,
            "This ownership transfer could not be found.",
        )
    return expires


@https_fn.on_call(
    region="europe-west1",
    timeout_sec=30,
    memory=options.MemoryOption.MB_256,
)
def get_invitation(req: https_fn.CallableRequest):
    """Public invitation preview for the /accept-invite page.

    The 256-bit token is the bearer credential. It exposes only the farm name,
    invited email, role, inviter display name and whether acceptance is
    currently possible; it never exposes the token or farm data.
    """
    data = req.data or {}
    token = data.get("token")
    if not isinstance(token, str) or not _TOKEN_RE.fullmatch(token.strip()):
        raise _error(
            https_fn.FunctionsErrorCode.NOT_FOUND,
            "This invitation could not be found.",
        )
    token = token.strip()
    db = firestore.client()
    invitation_snap = db.collection("invitations").document(token).get()
    if not invitation_snap.exists:
        raise _error(
            https_fn.FunctionsErrorCode.NOT_FOUND,
            "This invitation could not be found.",
        )
    invitation = invitation_snap.to_dict() or {}
    now = _now()
    expires = _invitation_error(invitation, now)
    farm_id = invitation.get("farmId")
    farm_snap = db.collection("farms").document(str(farm_id or "")).get()
    if not farm_snap.exists:
        raise _error(
            https_fn.FunctionsErrorCode.NOT_FOUND,
            "This invitation could not be found.",
        )
    farm = farm_snap.to_dict() or {}
    inviter_snap = (
        db.collection("users").document(str(invitation.get("invitedBy") or "")).get()
    )
    inviter = inviter_snap.to_dict() if inviter_snap.exists else {}
    active_seats = sum(
        1
        for member in db.collection("farmMembers").where("farmId", "==", farm_id).stream()
        if (member.to_dict() or {}).get("status") == "active"
    )
    if not _is_writeable(farm, now):
        blocked_reason = "read_only"
    elif _seats_full(farm.get("plan"), active_seats):
        blocked_reason = "seat_limit"
    else:
        blocked_reason = None
    return {
        "farmName": str(farm.get("name") or ""),
        "role": invitation.get("role"),
        "roleLabel": _role_label(invitation.get("role")),
        "email": invitation.get("email"),
        "expiresAt": _millis(expires),
        "inviterName": (inviter or {}).get("displayName") or "",
        "acceptAvailable": blocked_reason is None,
        "blockedReason": blocked_reason,
    }


@https_fn.on_call(
    region="europe-west1",
    timeout_sec=60,
    memory=options.MemoryOption.MB_256,
)
def send_invitation(req: https_fn.CallableRequest):
    """Create an invitation and email its acceptance link."""
    uid = _require_auth(req)
    data = req.data or {}
    farm_id = _farm_id_from(data)
    email = _normal_email(data.get("email"))
    if len(email) > 254 or not _EMAIL_RE.fullmatch(email):
        raise _error(
            https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            "Enter a valid email address.",
        )
    role = data.get("role")
    config, missing = _email_config()
    if config is None:
        logger.error("Invitation email is not configured; missing env vars: %s", missing)
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "Invitation email is not configured. Contact support.",
        )

    db = firestore.client()
    actor_ref = db.collection("users").document(uid)
    actor_member_ref = _member_ref(db, farm_id, uid)
    farm_ref = db.collection("farms").document(farm_id)
    members_query = db.collection("farmMembers").where("farmId", "==", farm_id)
    invitations_query = db.collection("invitations").where("farmId", "==", farm_id)
    team_state_ref = (
        db.collection("farms")
        .document(farm_id)
        .collection("teamState")
        .document("main")
    )
    token = secrets.token_urlsafe(32)
    now = _now()
    expires_at = now + dt.timedelta(days=INVITATION_TTL_DAYS)

    @firestore.transactional
    def apply(transaction):
        actor_member = actor_member_ref.get(transaction=transaction)
        actor_member_data = _member_data(actor_member)
        if (
            not actor_member.exists
            or actor_member_data.get("status") != "active"
            or actor_member_data.get("role") not in TEAM_MANAGER_ROLES
        ):
            raise _error(
                https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                "Only the farm owner or a farm admin can manage the team.",
            )
        actor_role = actor_member_data.get("role")
        _validate_invite_role(actor_role, role)

        farm_snap = farm_ref.get(transaction=transaction)
        if not farm_snap.exists:
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "Farm not found.",
            )
        farm = farm_snap.to_dict() or {}
        if not _is_writeable(farm, now):
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "This farm is read-only. Upgrade the plan to invite team members.",
            )

        member_snaps = transaction.get(members_query)
        active_members = [
            snap.to_dict() or {}
            for snap in member_snaps
            if (snap.to_dict() or {}).get("status") == "active"
        ]
        if _seats_full(farm.get("plan"), len(active_members)):
            raise _seat_error(farm.get("plan"))

        profile_uids = [
            uid,
            farm.get("ownerUid"),
            *(member.get("uid") for member in active_members),
        ]
        profile_uids = list(dict.fromkeys(item for item in profile_uids if item))
        profiles = _active_profiles(transaction, db, profile_uids)
        for profile in profiles.values():
            if _normal_email(profile.get("email")) == email:
                raise _error(
                    https_fn.FunctionsErrorCode.ALREADY_EXISTS,
                    "That email already belongs to a member of this farm.",
                )

        invite_snaps = transaction.get(invitations_query)
        expired_refs = []
        for snap in invite_snaps:
            invitation = snap.to_dict() or {}
            if _normal_email(invitation.get("email")) != email:
                continue
            if invitation.get("status") != "pending":
                continue
            expires = _utc(invitation.get("expiresAt"))
            if expires is not None and expires > now:
                raise _error(
                    https_fn.FunctionsErrorCode.ALREADY_EXISTS,
                    "An invitation is already pending for that email. Resend it from the team list instead.",
                )
            expired_refs.append(snap.reference)

        _consume_invitation_email_quota(transaction, team_state_ref, now)
        actor_profile = profiles.get(uid, {})
        inviter_name = (
            actor_profile.get("displayName")
            or (getattr(req.auth, "token", None) or {}).get("name")
            or ""
        )
        farm_name = str(farm.get("name") or "")
        invitation_ref = db.collection("invitations").document(token)
        transaction.set(
            invitation_ref,
            {
                "farmId": farm_id,
                "email": email,
                "role": role,
                "invitedBy": uid,
                "status": "pending",
                "createdAt": now,
                "updatedAt": now,
                "lastSentAt": now,
                "expiresAt": expires_at,
                "resendCount": 0,
            },
        )
        for expired_ref in expired_refs:
            transaction.update(
                expired_ref,
                {"status": "expired", "updatedAt": now, "expiredAt": now},
            )
        _audit(
            transaction,
            db,
            farm_id,
            {
                "action": "team.invitation.sent",
                "farmId": farm_id,
                "invitationId": token,
                "targetEmail": email,
                "role": role,
                "actorUid": uid,
                "actorEmail": _auth_email(req),
                "at": now,
            },
        )
        return {"farmName": farm_name, "inviterName": inviter_name}

    outcome = apply(db.transaction())
    email_sent = True
    warning = None
    try:
        _send_invitation_email(
            config,
            token=token,
            email=email,
            farm_name=outcome["farmName"],
            inviter_name=outcome["inviterName"],
            role=role,
            expires_at=expires_at,
        )
    except EmailSendError:
        email_sent = False
        warning = (
            "The invitation was created, but the email could not be sent. "
            "Use Resend in the team list to try again."
        )
        logger.exception("Invitation %s was created but the email failed", token)
    return {
        "invitationId": token,
        "email": email,
        "role": role,
        "expiresAt": _millis(expires_at),
        "emailSent": email_sent,
        "warning": warning,
    }


@https_fn.on_call(
    region="europe-west1",
    timeout_sec=60,
    memory=options.MemoryOption.MB_256,
)
def resend_invitation(req: https_fn.CallableRequest):
    """Resend a pending invitation with the same token and a fresh 7-day expiry."""
    uid = _require_auth(req)
    data = req.data or {}
    invitation_id = _invitation_id(data)
    config, missing = _email_config()
    if config is None:
        logger.error("Invitation email is not configured; missing env vars: %s", missing)
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "Invitation email is not configured. Contact support.",
        )
    db = firestore.client()
    invitation_ref = db.collection("invitations").document(invitation_id)
    now = _now()
    expires_at = now + dt.timedelta(days=INVITATION_TTL_DAYS)

    @firestore.transactional
    def apply(transaction):
        invitation_snap = invitation_ref.get(transaction=transaction)
        if not invitation_snap.exists:
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "This invitation could not be found.",
            )
        invitation = invitation_snap.to_dict() or {}
        if invitation.get("status") == "accepted":
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "This invitation has already been accepted.",
            )
        if invitation.get("status") == "revoked":
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "This invitation has been canceled.",
            )
        _invitation_error(invitation, now)
        farm_id = str(invitation.get("farmId") or "")
        team_state_ref = (
            db.collection("farms")
            .document(farm_id)
            .collection("teamState")
            .document("main")
        )
        actor_member = _member_ref(db, farm_id, uid).get(transaction=transaction)
        actor_member_data = _member_data(actor_member)
        if (
            not actor_member.exists
            or actor_member_data.get("status") != "active"
            or actor_member_data.get("role") not in TEAM_MANAGER_ROLES
        ):
            raise _error(
                https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                "Only the farm owner or a farm admin can manage the team.",
            )
        if not _can_manage_invitation(
            actor_member_data.get("role"), invitation.get("role")
        ):
            raise _error(
                https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                "You do not have permission to manage this invitation.",
            )

        farm_ref = db.collection("farms").document(farm_id)
        farm_snap = farm_ref.get(transaction=transaction)
        if not farm_snap.exists:
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "Farm not found.",
            )
        farm = farm_snap.to_dict() or {}
        if not _is_writeable(farm, now):
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "This farm is read-only. Upgrade the plan to invite team members.",
            )
        member_snaps = transaction.get(
            db.collection("farmMembers").where("farmId", "==", farm_id)
        )
        active_seats = sum(
            1
            for snap in member_snaps
            if (snap.to_dict() or {}).get("status") == "active"
        )
        if _seats_full(farm.get("plan"), active_seats):
            raise _seat_error(farm.get("plan"))
        actor_profile = (
            db.collection("users").document(uid).get(transaction=transaction)
        )
        inviter_profile = (
            db.collection("users")
            .document(str(invitation.get("invitedBy") or ""))
            .get(transaction=transaction)
        )
        inviter_name = (
            (actor_profile.to_dict() or {}).get("displayName")
            if actor_profile.exists
            else ""
        ) or (
            (inviter_profile.to_dict() or {}).get("displayName")
            if inviter_profile.exists
            else ""
        )
        _consume_invitation_email_quota(transaction, team_state_ref, now)
        transaction.update(
            invitation_ref,
            {
                "expiresAt": expires_at,
                "updatedAt": now,
                "lastSentAt": now,
                "status": "pending",
                "resendCount": int(invitation.get("resendCount") or 0) + 1,
            },
        )
        _audit(
            transaction,
            db,
            farm_id,
            {
                "action": "team.invitation.resent",
                "farmId": farm_id,
                "invitationId": invitation_id,
                "targetEmail": invitation.get("email"),
                "role": invitation.get("role"),
                "actorUid": uid,
                "actorEmail": _auth_email(req),
                "at": now,
            },
        )
        return {
            "farmId": farm_id,
            "farmName": str(farm.get("name") or ""),
            "inviterName": inviter_name or "",
            "email": invitation.get("email"),
            "role": invitation.get("role"),
        }

    outcome = apply(db.transaction())
    email_sent = True
    warning = None
    try:
        _send_invitation_email(
            config,
            token=invitation_id,
            email=str(outcome["email"] or ""),
            farm_name=outcome["farmName"],
            inviter_name=outcome["inviterName"],
            role=outcome["role"],
            expires_at=expires_at,
        )
    except EmailSendError:
        email_sent = False
        warning = (
            "The invitation was updated, but the email could not be sent. "
            "Try Resend again later."
        )
        logger.exception("Invitation %s was extended but the email failed", invitation_id)
    return {
        "invitationId": invitation_id,
        "email": outcome["email"],
        "role": outcome["role"],
        "expiresAt": _millis(expires_at),
        "emailSent": email_sent,
        "warning": warning,
    }


@https_fn.on_call(
    region="europe-west1",
    timeout_sec=30,
    memory=options.MemoryOption.MB_256,
)
def revoke_invitation(req: https_fn.CallableRequest):
    """Cancel a pending invitation without deleting its audit record."""
    uid = _require_auth(req)
    data = req.data or {}
    invitation_id = _invitation_id(data)
    db = firestore.client()
    invitation_ref = db.collection("invitations").document(invitation_id)
    now = _now()

    @firestore.transactional
    def apply(transaction):
        invitation_snap = invitation_ref.get(transaction=transaction)
        if not invitation_snap.exists:
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "This invitation could not be found.",
            )
        invitation = invitation_snap.to_dict() or {}
        if invitation.get("status") == "accepted":
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "This invitation has already been accepted.",
            )
        if invitation.get("status") == "revoked":
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "This invitation has already been canceled.",
            )
        if invitation.get("status") not in ("pending", "expired"):
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "This invitation can no longer be canceled.",
            )
        farm_id = str(invitation.get("farmId") or "")
        actor_member = _member_ref(db, farm_id, uid).get(transaction=transaction)
        actor_member_data = _member_data(actor_member)
        if (
            not actor_member.exists
            or actor_member_data.get("status") != "active"
            or actor_member_data.get("role") not in TEAM_MANAGER_ROLES
        ):
            raise _error(
                https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                "Only the farm owner or a farm admin can manage the team.",
            )
        if not _can_manage_invitation(
            actor_member_data.get("role"), invitation.get("role")
        ):
            raise _error(
                https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                "You do not have permission to manage this invitation.",
            )
        transaction.update(
            invitation_ref,
            {
                "status": "revoked",
                "revokedBy": uid,
                "revokedAt": now,
                "updatedAt": now,
            },
        )
        _audit(
            transaction,
            db,
            farm_id,
            {
                "action": "team.invitation.revoked",
                "farmId": farm_id,
                "invitationId": invitation_id,
                "targetEmail": invitation.get("email"),
                "role": invitation.get("role"),
                "actorUid": uid,
                "actorEmail": _auth_email(req),
                "at": now,
            },
        )
        return {"ok": True}

    return apply(db.transaction())


@https_fn.on_call(
    region="europe-west1",
    timeout_sec=30,
    memory=options.MemoryOption.MB_256,
)
def update_member_role(req: https_fn.CallableRequest):
    """Change a non-owner member's role. Owner promotions use ownership transfer."""
    actor_uid = _require_auth(req)
    data = req.data or {}
    farm_id = _farm_id_from(data)
    member_uid = _member_uid_from(data)
    role = data.get("role")
    if role == "owner":
        raise _error(
            https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            "Ownership transfer is required to make someone the owner.",
        )
    if role not in INVITABLE_ROLES:
        raise _error(
            https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            "role must be farmAdmin, consultant or feeder.",
        )

    db = firestore.client()
    actor_ref = _member_ref(db, farm_id, actor_uid)
    target_ref = _member_ref(db, farm_id, member_uid)
    profile_ref = db.collection("users").document(member_uid)
    now = _now()

    @firestore.transactional
    def apply(transaction):
        actor_snap = actor_ref.get(transaction=transaction)
        actor_data = _member_data(actor_snap)
        if (
            not actor_snap.exists
            or actor_data.get("status") != "active"
            or actor_data.get("role") not in TEAM_MANAGER_ROLES
        ):
            raise _error(
                https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                "Only the farm owner or a farm admin can manage the team.",
            )
        actor_role = actor_data.get("role")
        if member_uid == actor_uid:
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "You cannot change your own role.",
            )
        target_snap = target_ref.get(transaction=transaction)
        target = _member_data(target_snap)
        if not target_snap.exists or target.get("status") != "active":
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "This person is no longer an active member.",
            )
        target_role = target.get("role")
        can_change_role, _, available_roles = _member_management(
            actor_role, actor_uid, member_uid, target_role
        )
        if not can_change_role or role not in available_roles:
            if target_role == "owner":
                raise _error(
                    https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                    "The farm owner's role cannot be changed here. Use ownership transfer.",
                )
            if actor_role == "farmAdmin":
                raise _error(
                    https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                    "Farm admins can only change consultants and feeders.",
                )
            raise _error(
                https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                "You do not have permission to change this role.",
            )
        if target_role == role:
            return {
                "uid": member_uid,
                "role": role,
                "roleLabel": _role_label(role),
                "email": "",
                "unchanged": True,
            }

        profile_snap = profile_ref.get(transaction=transaction)
        target_email = (
            (profile_snap.to_dict() or {}).get("email")
            if profile_snap.exists
            else ""
        )
        transaction.update(
            target_ref,
            {
                "role": role,
                "updatedAt": now,
                "roleChangedAt": now,
                "roleChangedBy": actor_uid,
            },
        )
        _audit(
            transaction,
            db,
            farm_id,
            {
                "action": "team.member.role_changed",
                "farmId": farm_id,
                "targetUid": member_uid,
                "targetEmail": target_email or "",
                "before": target_role,
                "after": role,
                "actorUid": actor_uid,
                "actorEmail": _auth_email(req),
                "at": now,
            },
        )
        return {
            "uid": member_uid,
            "role": role,
            "roleLabel": _role_label(role),
            "email": target_email or "",
            "unchanged": False,
        }

    return apply(db.transaction())


@https_fn.on_call(
    region="europe-west1",
    timeout_sec=30,
    memory=options.MemoryOption.MB_256,
)
def revoke_member(req: https_fn.CallableRequest):
    """Revoke an active member, preserving the membership document for audit."""
    actor_uid = _require_auth(req)
    data = req.data or {}
    farm_id = _farm_id_from(data)
    member_uid = _member_uid_from(data)
    db = firestore.client()
    actor_ref = _member_ref(db, farm_id, actor_uid)
    target_ref = _member_ref(db, farm_id, member_uid)
    profile_ref = db.collection("users").document(member_uid)
    team_state_ref = (
        db.collection("farms")
        .document(farm_id)
        .collection("teamState")
        .document("main")
    )
    now = _now()

    @firestore.transactional
    def apply(transaction):
        actor_snap = actor_ref.get(transaction=transaction)
        actor_data = _member_data(actor_snap)
        if (
            not actor_snap.exists
            or actor_data.get("status") != "active"
            or actor_data.get("role") not in TEAM_MANAGER_ROLES
        ):
            raise _error(
                https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                "Only the farm owner or a farm admin can manage the team.",
            )
        actor_role = actor_data.get("role")
        if member_uid == actor_uid:
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "You cannot remove yourself from the farm.",
            )
        target_snap = target_ref.get(transaction=transaction)
        target = _member_data(target_snap)
        if not target_snap.exists or target.get("status") != "active":
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "This person is no longer an active member.",
            )
        target_role = target.get("role")
        if target_role == "owner":
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "The farm owner cannot be removed.",
            )
        _, can_revoke, _ = _member_management(
            actor_role, actor_uid, member_uid, target_role
        )
        if not can_revoke:
            if actor_role == "farmAdmin":
                raise _error(
                    https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                    "Farm admins can only remove consultants and feeders.",
                )
            raise _error(
                https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                "You do not have permission to remove this member.",
            )

        transfer_snaps = transaction.get(
            db.collection("ownershipTransfers").where("farmId", "==", farm_id)
        )
        for transfer_snap in transfer_snaps:
            transfer = transfer_snap.to_dict() or {}
            if (
                transfer.get("status") == "pending"
                and transfer.get("toUid") == member_uid
                and (_utc(transfer.get("expiresAt")) or now) > now
            ):
                raise _error(
                    https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                    "Cancel the pending ownership transfer before removing this member.",
                )

        team_state = team_state_ref.get(transaction=transaction)
        profile_snap = profile_ref.get(transaction=transaction)
        target_memberships = transaction.get(
            db.collection("farmMembers").where("uid", "==", member_uid)
        )
        next_active_farm_id = ""
        for member_snap in target_memberships:
            member_data = member_snap.to_dict() or {}
            if (
                member_data.get("status") == "active"
                and member_data.get("farmId") != farm_id
            ):
                next_active_farm_id = str(member_data.get("farmId") or "")
                break
        target_email = (
            (profile_snap.to_dict() or {}).get("email")
            if profile_snap.exists
            else ""
        )
        transaction.update(
            target_ref,
            {
                "status": "revoked",
                "revokedAt": now,
                "revokedBy": actor_uid,
                "updatedAt": now,
            },
        )
        if (
            profile_snap.exists
            and (profile_snap.to_dict() or {}).get("farmId") == farm_id
        ):
            transaction.update(profile_ref, {"farmId": next_active_farm_id})
        transaction.set(
            team_state_ref,
            {
                "teamRevision": int(
                    (team_state.to_dict() or {}).get("teamRevision") or 0
                ) + 1,
                "updatedAt": now,
            },
            merge=True,
        )
        _audit(
            transaction,
            db,
            farm_id,
            {
                "action": "team.member.revoked",
                "farmId": farm_id,
                "targetUid": member_uid,
                "targetEmail": target_email or "",
                "role": target_role,
                "actorUid": actor_uid,
                "actorEmail": _auth_email(req),
                "at": now,
            },
        )
        return {
            "uid": member_uid,
            "role": target_role,
            "roleLabel": _role_label(target_role),
            "email": target_email or "",
        }

    result = apply(db.transaction(max_attempts=10))
    seat_hold = None
    try:
        # Removing a member can clear a downgrade seat hold immediately instead
        # of waiting for the nightly refresh.
        seat_hold = recompute_seat_hold(db, farm_id)
    except Exception:
        logger.exception(
            "Seat hold recompute after revoking %s from %s failed",
            member_uid,
            farm_id,
        )
    result.update(
        {
            "ok": True,
            "seatLimitExceeded": (
                seat_hold.get("seatLimitExceeded") if seat_hold else None
            ),
            "grantsApplied": bool(seat_hold and seat_hold.get("grantsApplied")),
        }
    )
    return result


@https_fn.on_call(
    region="europe-west1",
    timeout_sec=30,
    memory=options.MemoryOption.MB_256,
)
def get_team(req: https_fn.CallableRequest):
    """Return active members, pending invitations and seat state for a manager."""
    uid = _require_auth(req)
    data = req.data or {}
    farm_id = _farm_id_from(data)
    db = firestore.client()
    actor_member = _member_ref(db, farm_id, uid).get()
    actor_member_data = _member_data(actor_member)
    if (
        not actor_member.exists
        or actor_member_data.get("status") != "active"
        or actor_member_data.get("role") not in TEAM_MANAGER_ROLES
    ):
        raise _error(
            https_fn.FunctionsErrorCode.PERMISSION_DENIED,
            "Only the farm owner or a farm admin can manage the team.",
        )
    actor_role = actor_member_data.get("role")
    farm_snap = db.collection("farms").document(farm_id).get()
    if not farm_snap.exists:
        raise _error(
            https_fn.FunctionsErrorCode.NOT_FOUND,
            "Farm not found.",
        )
    farm = farm_snap.to_dict() or {}
    now = _now()
    member_snaps = db.collection("farmMembers").where("farmId", "==", farm_id).stream()
    members = []
    for snap in member_snaps:
        member = snap.to_dict() or {}
        if member.get("status") == "active":
            members.append(member)
    active_seats = len(members)

    invitation_snaps = db.collection("invitations").where("farmId", "==", farm_id).stream()
    pending_invitations = []
    invited_by_uids = []
    for snap in invitation_snaps:
        invitation = snap.to_dict() or {}
        if invitation.get("status") != "pending":
            continue
        expires = _utc(invitation.get("expiresAt"))
        if expires is None or expires <= now:
            continue
        pending_invitations.append((snap.id, invitation))
        invited_by_uids.append(invitation.get("invitedBy"))

    profiles = _active_profile_names(
        db,
        [member.get("uid") for member in members] + invited_by_uids,
    )
    members_view = []
    for member in members:
        member_uid = member.get("uid")
        profile = profiles.get(member_uid, {})
        can_change_role, can_revoke, available_roles = _member_management(
            actor_role, uid, member_uid, member.get("role")
        )
        members_view.append(
            {
                "uid": member_uid,
                "displayName": profile.get("displayName") or "",
                "email": profile.get("email") or "",
                "role": member.get("role"),
                "joinedAt": _millis(member.get("joinedAt") or member.get("createdAt")),
                "canChangeRole": can_change_role,
                "canRevoke": can_revoke,
                "availableRoles": available_roles,
            }
        )
    members_view.sort(
        key=lambda item: (
            ROLE_RANK.get(item.get("role"), 99),
            item.get("joinedAt") or 0,
            item.get("email") or "",
        )
    )
    invitations_view = []
    for invitation_id, invitation in pending_invitations:
        inviter_profile = profiles.get(invitation.get("invitedBy"), {})
        invitations_view.append(
            {
                "id": invitation_id,
                "email": invitation.get("email") or "",
                "role": invitation.get("role"),
                "createdAt": _millis(invitation.get("createdAt")),
                "expiresAt": _millis(invitation.get("expiresAt")),
                "invitedByName": inviter_profile.get("displayName") or "",
                "canManage": _can_manage_invitation(actor_role, invitation.get("role")),
            }
        )
    invitations_view.sort(
        key=lambda item: item.get("createdAt") or 0,
        reverse=True,
    )

    pending_transfer_view = None
    if actor_role == "owner":
        for snap in (
            db.collection("ownershipTransfers")
            .where("farmId", "==", farm_id)
            .stream()
        ):
            transfer = snap.to_dict() or {}
            if transfer.get("status") != "pending":
                continue
            expires = _utc(transfer.get("expiresAt"))
            if expires is None or expires <= now:
                continue
            target_profile = profiles.get(transfer.get("toUid"), {})
            pending_transfer_view = {
                "id": snap.id,
                "toUid": transfer.get("toUid") or "",
                "toEmail": transfer.get("toEmail") or "",
                "toName": target_profile.get("displayName") or "",
                "createdAt": _millis(transfer.get("createdAt")),
                "expiresAt": _millis(transfer.get("expiresAt")),
            }
            break

    limit = _seat_limit(farm.get("plan"))
    if not _is_writeable(farm, now):
        blocked_reason = "read_only"
    elif limit is not None and active_seats >= limit:
        blocked_reason = "seat_limit"
    else:
        blocked_reason = None
    return {
        "farmId": farm_id,
        "farmName": str(farm.get("name") or ""),
        "plan": farm.get("plan"),
        "planStatus": farm.get("planStatus"),
        "activeSeats": active_seats,
        "seatLimit": limit,
        "seatLimitExceeded": limit is not None and active_seats > limit,
        "writeable": _is_writeable(farm, now),
        "canInvite": blocked_reason is None,
        "inviteBlockedReason": blocked_reason,
        "invitableRoles": (
            list(INVITABLE_ROLES)
            if actor_role == "owner"
            else ["consultant", "feeder"]
        ),
        "callerRole": actor_role,
        "members": members_view,
        "invitations": invitations_view,
        "pendingOwnershipTransfer": pending_transfer_view,
    }


@https_fn.on_call(
    region="europe-west1",
    timeout_sec=60,
    memory=options.MemoryOption.MB_256,
)
def accept_invitation(req: https_fn.CallableRequest):
    """Accept an invitation: re-check seat state, activate membership, switch farm."""
    uid = _require_auth(req)
    data = req.data or {}
    token = _invitation_id(data, "token")
    email = _auth_email(req)
    if not email:
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "Your account has no email address. Use an email-based account to accept this invitation.",
        )
    display_name = data.get("displayName")
    if display_name is not None:
        if not isinstance(display_name, str):
            raise _error(
                https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                "displayName must be a string.",
            )
        display_name = display_name.strip()
        if len(display_name) > 100:
            raise _error(
                https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                "Display name must be 100 characters or fewer.",
            )
    language = data.get("language")
    if language not in ("en", "it"):
        language = "en"
    token_name = (getattr(req.auth, "token", None) or {}).get("name") or ""
    fallback_name = (display_name or token_name or email.split("@", 1)[0] or "Team member")[:100]

    db = firestore.client()
    invitation_ref = db.collection("invitations").document(token)
    now = _now()

    @firestore.transactional
    def apply(transaction):
        invitation_snap = invitation_ref.get(transaction=transaction)
        if not invitation_snap.exists:
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "This invitation could not be found.",
            )
        invitation = invitation_snap.to_dict() or {}
        _invitation_error(invitation, now)
        invited_email = _normal_email(invitation.get("email"))
        if email != invited_email:
            raise _error(
                https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                f"This invitation is for {invited_email}. Sign in with that account to accept it.",
            )
        farm_id = str(invitation.get("farmId") or "")
        if not farm_id:
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "This invitation could not be found.",
            )
        farm_snap = db.collection("farms").document(farm_id).get(transaction=transaction)
        if not farm_snap.exists:
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "Farm not found.",
            )
        farm = farm_snap.to_dict() or {}
        if not _is_writeable(farm, now):
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "This farm is read-only. The invitation can be accepted after the farm upgrades.",
            )
        team_state_ref = (
            db.collection("farms")
            .document(farm_id)
            .collection("teamState")
            .document("main")
        )
        team_state = team_state_ref.get(transaction=transaction)
        member_ref = _member_ref(db, farm_id, uid)
        member_snap = member_ref.get(transaction=transaction)
        if (
            member_snap.exists
            and (member_snap.to_dict() or {}).get("status") == "active"
        ):
            raise _error(
                https_fn.FunctionsErrorCode.ALREADY_EXISTS,
                "You are already a member of this farm.",
            )
        user_ref = db.collection("users").document(uid)
        user_snap = user_ref.get(transaction=transaction)
        members_query = db.collection("farmMembers").where("farmId", "==", farm_id)
        member_snaps = transaction.get(members_query)
        active_seats = sum(
            1
            for snap in member_snaps
            if (snap.to_dict() or {}).get("status") == "active"
        )
        if _seats_full(farm.get("plan"), active_seats):
            raise _seat_error(farm.get("plan"))

        role = invitation.get("role")
        if role not in INVITABLE_ROLES:
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "This invitation has an invalid role.",
            )
        membership = {
            "farmId": farm_id,
            "uid": uid,
            "role": role,
            "status": "active",
            "invitedBy": invitation.get("invitedBy"),
            "updatedAt": now,
            "joinedAt": now,
            "acceptedInvitationId": token,
        }
        if member_snap.exists:
            current_member = member_snap.to_dict() or {}
            if current_member.get("status") != "revoked":
                raise _error(
                    https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                    "This membership cannot be reactivated.",
                )
            # Re-inviting a revoked member reuses the existing document and
            # preserves its original createdAt for the audit trail.
            membership["revokedAt"] = firestore.DELETE_FIELD
            membership["revokedBy"] = firestore.DELETE_FIELD
            transaction.update(member_ref, membership)
        else:
            membership["createdAt"] = now
            transaction.set(member_ref, membership)

        if user_snap.exists:
            current_user = user_snap.to_dict() or {}
            updates = {"farmId": farm_id}
            if not current_user.get("email"):
                updates["email"] = email
            if not current_user.get("displayName"):
                updates["displayName"] = fallback_name
            transaction.update(user_ref, updates)
        else:
            transaction.set(
                user_ref,
                {
                    "email": email,
                    "displayName": fallback_name,
                    "farmId": farm_id,
                    "language": language,
                    "marketingConsent": False,
                    "createdAt": now,
                },
            )
        transaction.update(
            invitation_ref,
            {
                "status": "accepted",
                "acceptedBy": uid,
                "acceptedAt": now,
                "updatedAt": now,
            },
        )
        transaction.set(
            team_state_ref,
            {
                "teamRevision": int(
                    (team_state.to_dict() or {}).get("teamRevision") or 0
                ) + 1,
                "updatedAt": now,
            },
            merge=True,
        )
        _audit(
            transaction,
            db,
            farm_id,
            {
                "action": "team.invitation.accepted",
                "farmId": farm_id,
                "invitationId": token,
                "targetEmail": invited_email,
                "role": role,
                "actorUid": uid,
                "actorEmail": email,
                "invitedBy": invitation.get("invitedBy"),
                "at": now,
            },
        )
        return {
            "farmId": farm_id,
            "farmName": str(farm.get("name") or ""),
            "role": role,
            "roleLabel": _role_label(role),
            "email": invited_email,
        }

    return apply(db.transaction(max_attempts=10))


@https_fn.on_call(
    region="europe-west1",
    timeout_sec=30,
    memory=options.MemoryOption.MB_256,
)
def set_active_farm(req: https_fn.CallableRequest):
    """Persist the caller's selected farm after validating active membership."""
    uid = _require_auth(req)
    data = req.data or {}
    farm_id = _farm_id_from(data)
    db = firestore.client()
    member_ref = _member_ref(db, farm_id, uid)
    user_ref = db.collection("users").document(uid)

    @firestore.transactional
    def apply(transaction):
        member_snap = member_ref.get(transaction=transaction)
        if not member_snap.exists or (
            (member_snap.to_dict() or {}).get("status") != "active"
        ):
            raise _error(
                https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                "No active membership on this farm.",
            )
        user_snap = user_ref.get(transaction=transaction)
        if not user_snap.exists:
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "User profile not found.",
            )
        transaction.update(user_ref, {"farmId": farm_id})
        return {"farmId": farm_id}

    return apply(db.transaction())


# ── Ownership transfer ───────────────────────────────────────────────────────
# Two-step and owner-initiated: the current owner creates a single pending
# transfer, the target confirms with the emailed token. Confirming promotes the
# target and demotes the old owner to farmAdmin in one transaction. The farm's
# plan/billing carry over; the Stripe customer email is moved to the new owner
# after the Firestore commit on a best-effort basis.


@https_fn.on_call(
    region="europe-west1",
    timeout_sec=30,
    memory=options.MemoryOption.MB_256,
)
def get_ownership_transfer(req: https_fn.CallableRequest):
    """Public preview of a pending ownership transfer for /confirm-ownership."""
    data = req.data or {}
    token = _transfer_id(data, "token")
    db = firestore.client()
    transfer_snap = (
        db.collection("ownershipTransfers").document(token).get()
    )
    if not transfer_snap.exists:
        raise _error(
            https_fn.FunctionsErrorCode.NOT_FOUND,
            "This ownership transfer could not be found.",
        )
    transfer = transfer_snap.to_dict() or {}
    now = _now()
    expires = _ownership_transfer_error(transfer, now)
    farm_id = str(transfer.get("farmId") or "")
    farm_snap = db.collection("farms").document(farm_id).get()
    if not farm_snap.exists:
        raise _error(
            https_fn.FunctionsErrorCode.NOT_FOUND,
            "This ownership transfer could not be found.",
        )
    farm = farm_snap.to_dict() or {}
    from_uid = str(transfer.get("fromUid") or "")
    to_uid = str(transfer.get("toUid") or "")
    from_member = _member_data(_member_ref(db, farm_id, from_uid).get())
    to_member = _member_data(_member_ref(db, farm_id, to_uid).get())
    if (
        farm.get("ownerUid") != from_uid
        or from_member.get("status") != "active"
        or from_member.get("role") != "owner"
        or to_member.get("status") != "active"
        or to_member.get("role") == "owner"
    ):
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "This ownership transfer is no longer valid. Ask the farm owner to start a new one.",
        )
    profiles = _active_profile_names(db, [from_uid, to_uid])
    return {
        "farmName": str(farm.get("name") or ""),
        "fromOwnerName": (profiles.get(from_uid) or {}).get("displayName") or "",
        "toName": (profiles.get(to_uid) or {}).get("displayName") or "",
        "toEmail": transfer.get("toEmail") or "",
        "expiresAt": _millis(expires),
    }


@https_fn.on_call(
    region="europe-west1",
    timeout_sec=60,
    memory=options.MemoryOption.MB_256,
)
def initiate_ownership_transfer(req: https_fn.CallableRequest):
    """Owner starts a single pending transfer to an active non-owner member."""
    actor_uid = _require_auth(req)
    data = req.data or {}
    farm_id = _farm_id_from(data)
    to_uid = _member_uid_from(data, "toUid")
    config, missing = _email_config()
    if config is None:
        logger.error(
            "Ownership email is not configured; missing env vars: %s", missing
        )
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "Ownership transfer email is not configured. Contact support.",
        )
    db = firestore.client()
    farm_ref = db.collection("farms").document(farm_id)
    owner_ref = _member_ref(db, farm_id, actor_uid)
    target_ref = _member_ref(db, farm_id, to_uid)
    owner_profile_ref = db.collection("users").document(actor_uid)
    target_profile_ref = db.collection("users").document(to_uid)
    transfers_query = db.collection("ownershipTransfers").where(
        "farmId", "==", farm_id
    )
    token = secrets.token_urlsafe(32)
    transfer_ref = db.collection("ownershipTransfers").document(token)
    team_state_ref = (
        db.collection("farms")
        .document(farm_id)
        .collection("teamState")
        .document("main")
    )
    now = _now()
    expires_at = now + dt.timedelta(days=INVITATION_TTL_DAYS)

    @firestore.transactional
    def apply(transaction):
        owner_member = _member_data(owner_ref.get(transaction=transaction))
        if (
            owner_member.get("status") != "active"
            or owner_member.get("role") != "owner"
        ):
            raise _error(
                https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                "Only the current farm owner can transfer ownership.",
            )
        farm_snap = farm_ref.get(transaction=transaction)
        if not farm_snap.exists:
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "Farm not found.",
            )
        farm = farm_snap.to_dict() or {}
        if farm.get("ownerUid") != actor_uid:
            raise _error(
                https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                "Only the current farm owner can transfer ownership.",
            )
        if to_uid == actor_uid:
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "You already own this farm.",
            )
        target_member = _member_data(target_ref.get(transaction=transaction))
        if target_member.get("status") != "active":
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "This person is no longer an active member.",
            )
        if target_member.get("role") == "owner":
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "That member already owns this farm.",
            )
        target_profile_snap = target_profile_ref.get(transaction=transaction)
        target_profile = (
            target_profile_snap.to_dict() if target_profile_snap.exists else {}
        )
        to_email = _normal_email(target_profile.get("email"))
        if not to_email:
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "That member has no email address.",
            )
        owner_profile_snap = owner_profile_ref.get(transaction=transaction)
        owner_profile = (
            owner_profile_snap.to_dict() if owner_profile_snap.exists else {}
        )

        transfer_snaps = transaction.get(transfers_query)
        expired_refs = []
        for snap in transfer_snaps:
            transfer = snap.to_dict() or {}
            if transfer.get("status") != "pending":
                continue
            expires = _utc(transfer.get("expiresAt"))
            if expires is not None and expires > now:
                raise _error(
                    https_fn.FunctionsErrorCode.ALREADY_EXISTS,
                    "An ownership transfer is already pending. Cancel it before starting another.",
                )
            expired_refs.append(snap.reference)

        team_state = team_state_ref.get(transaction=transaction)
        transaction.set(
            transfer_ref,
            {
                "farmId": farm_id,
                "fromUid": actor_uid,
                "toUid": to_uid,
                "toEmail": to_email,
                "status": "pending",
                "createdAt": now,
                "updatedAt": now,
                "lastSentAt": now,
                "expiresAt": expires_at,
                "resendCount": 0,
            },
        )
        for expired_ref in expired_refs:
            transaction.update(
                expired_ref,
                {"status": "expired", "updatedAt": now, "expiredAt": now},
            )
        transaction.set(
            team_state_ref,
            {
                "teamRevision": int(
                    (team_state.to_dict() or {}).get("teamRevision") or 0
                ) + 1,
                "updatedAt": now,
            },
            merge=True,
        )
        _audit(
            transaction,
            db,
            farm_id,
            {
                "action": "team.ownership_transfer.requested",
                "farmId": farm_id,
                "transferId": token,
                "fromUid": actor_uid,
                "toUid": to_uid,
                "toEmail": to_email,
                "actorUid": actor_uid,
                "actorEmail": _auth_email(req),
                "at": now,
            },
        )
        return {
            "farmName": str(farm.get("name") or ""),
            "fromOwnerName": owner_profile.get("displayName") or "",
            "toName": target_profile.get("displayName") or "",
            "toEmail": to_email,
        }

    outcome = apply(db.transaction(max_attempts=10))
    email_sent = True
    warning = None
    try:
        _send_ownership_transfer_email(
            config,
            token=token,
            email=outcome["toEmail"],
            farm_name=outcome["farmName"],
            from_owner_name=outcome["fromOwnerName"],
            target_name=outcome["toName"],
            expires_at=expires_at,
        )
    except EmailSendError:
        email_sent = False
        warning = (
            "The transfer request was created, but the email could not be sent. "
            "Use Resend in the ownership section to try again."
        )
        logger.exception(
            "Ownership transfer %s was created but the email failed", token
        )
    return {
        "transferId": token,
        "toEmail": outcome["toEmail"],
        "expiresAt": _millis(expires_at),
        "emailSent": email_sent,
        "warning": warning,
    }


@https_fn.on_call(
    region="europe-west1",
    timeout_sec=60,
    memory=options.MemoryOption.MB_256,
)
def resend_ownership_transfer(req: https_fn.CallableRequest):
    """Extend a pending transfer and send the same token again."""
    actor_uid = _require_auth(req)
    data = req.data or {}
    transfer_id = _transfer_id(data)
    config, missing = _email_config()
    if config is None:
        logger.error(
            "Ownership email is not configured; missing env vars: %s", missing
        )
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "Ownership transfer email is not configured. Contact support.",
        )
    db = firestore.client()
    transfer_ref = db.collection("ownershipTransfers").document(transfer_id)
    now = _now()
    expires_at = now + dt.timedelta(days=INVITATION_TTL_DAYS)

    @firestore.transactional
    def apply(transaction):
        transfer_snap = transfer_ref.get(transaction=transaction)
        if not transfer_snap.exists:
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "This ownership transfer could not be found.",
            )
        transfer = transfer_snap.to_dict() or {}
        _ownership_transfer_error(transfer, now)
        farm_id = str(transfer.get("farmId") or "")
        owner_member = _member_data(
            _member_ref(db, farm_id, actor_uid).get(transaction=transaction)
        )
        farm_snap = (
            db.collection("farms").document(farm_id).get(transaction=transaction)
        )
        farm = farm_snap.to_dict() if farm_snap.exists else {}
        if (
            owner_member.get("status") != "active"
            or owner_member.get("role") != "owner"
            or transfer.get("fromUid") != actor_uid
            or farm.get("ownerUid") != actor_uid
        ):
            raise _error(
                https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                "Only the current farm owner can manage this transfer.",
            )
        owner_profile_snap = (
            db.collection("users").document(actor_uid).get(transaction=transaction)
        )
        target_profile_snap = (
            db.collection("users")
            .document(str(transfer.get("toUid") or ""))
            .get(transaction=transaction)
        )
        owner_profile = (
            owner_profile_snap.to_dict() if owner_profile_snap.exists else {}
        )
        target_profile = (
            target_profile_snap.to_dict() if target_profile_snap.exists else {}
        )
        transaction.update(
            transfer_ref,
            {
                "status": "pending",
                "expiresAt": expires_at,
                "updatedAt": now,
                "lastSentAt": now,
                "resendCount": int(transfer.get("resendCount") or 0) + 1,
            },
        )
        _audit(
            transaction,
            db,
            farm_id,
            {
                "action": "team.ownership_transfer.resent",
                "farmId": farm_id,
                "transferId": transfer_id,
                "fromUid": actor_uid,
                "toUid": transfer.get("toUid"),
                "toEmail": transfer.get("toEmail"),
                "actorUid": actor_uid,
                "actorEmail": _auth_email(req),
                "at": now,
            },
        )
        return {
            "farmName": str(farm.get("name") or ""),
            "fromOwnerName": owner_profile.get("displayName") or "",
            "toName": target_profile.get("displayName") or "",
            "toEmail": transfer.get("toEmail") or "",
        }

    outcome = apply(db.transaction())
    email_sent = True
    warning = None
    try:
        _send_ownership_transfer_email(
            config,
            token=transfer_id,
            email=outcome["toEmail"],
            farm_name=outcome["farmName"],
            from_owner_name=outcome["fromOwnerName"],
            target_name=outcome["toName"],
            expires_at=expires_at,
        )
    except EmailSendError:
        email_sent = False
        warning = (
            "The transfer request was extended, but the email could not be sent. "
            "Try Resend again later."
        )
        logger.exception(
            "Ownership transfer %s was extended but the email failed", transfer_id
        )
    return {
        "transferId": transfer_id,
        "toEmail": outcome["toEmail"],
        "expiresAt": _millis(expires_at),
        "emailSent": email_sent,
        "warning": warning,
    }


@https_fn.on_call(
    region="europe-west1",
    timeout_sec=30,
    memory=options.MemoryOption.MB_256,
)
def cancel_ownership_transfer(req: https_fn.CallableRequest):
    """Cancel a pending transfer before the target confirms it."""
    actor_uid = _require_auth(req)
    data = req.data or {}
    transfer_id = _transfer_id(data)
    db = firestore.client()
    transfer_ref = db.collection("ownershipTransfers").document(transfer_id)
    now = _now()

    @firestore.transactional
    def apply(transaction):
        transfer_snap = transfer_ref.get(transaction=transaction)
        if not transfer_snap.exists:
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "This ownership transfer could not be found.",
            )
        transfer = transfer_snap.to_dict() or {}
        if transfer.get("status") == "accepted":
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "This ownership transfer has already been confirmed.",
            )
        if transfer.get("status") == "revoked":
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "This ownership transfer has already been canceled.",
            )
        if transfer.get("status") not in ("pending", "expired"):
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "This ownership transfer can no longer be canceled.",
            )
        farm_id = str(transfer.get("farmId") or "")
        owner_member = _member_data(
            _member_ref(db, farm_id, actor_uid).get(transaction=transaction)
        )
        farm_snap = (
            db.collection("farms").document(farm_id).get(transaction=transaction)
        )
        farm = farm_snap.to_dict() if farm_snap.exists else {}
        if (
            owner_member.get("status") != "active"
            or owner_member.get("role") != "owner"
            or transfer.get("fromUid") != actor_uid
            or farm.get("ownerUid") != actor_uid
        ):
            raise _error(
                https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                "Only the current farm owner can manage this transfer.",
            )
        transaction.update(
            transfer_ref,
            {
                "status": "revoked",
                "revokedBy": actor_uid,
                "revokedAt": now,
                "updatedAt": now,
            },
        )
        _audit(
            transaction,
            db,
            farm_id,
            {
                "action": "team.ownership_transfer.canceled",
                "farmId": farm_id,
                "transferId": transfer_id,
                "fromUid": transfer.get("fromUid"),
                "toUid": transfer.get("toUid"),
                "toEmail": transfer.get("toEmail"),
                "actorUid": actor_uid,
                "actorEmail": _auth_email(req),
                "at": now,
            },
        )
        return {"ok": True}

    return apply(db.transaction())


@https_fn.on_call(
    region="europe-west1",
    timeout_sec=60,
    memory=options.MemoryOption.MB_256,
)
def confirm_ownership_transfer(req: https_fn.CallableRequest):
    """Target confirms; owner admin roles swap and the farm ownerUid changes."""
    actor_uid = _require_auth(req)
    data = req.data or {}
    transfer_id = _transfer_id(data, "token")
    auth_email = _auth_email(req)
    if not auth_email:
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "Your account has no email address. Use an email-based account to confirm this transfer.",
        )
    db = firestore.client()
    transfer_ref = db.collection("ownershipTransfers").document(transfer_id)
    now = _now()

    @firestore.transactional
    def apply(transaction):
        transfer_snap = transfer_ref.get(transaction=transaction)
        if not transfer_snap.exists:
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "This ownership transfer could not be found.",
            )
        transfer = transfer_snap.to_dict() or {}
        _ownership_transfer_error(transfer, now)
        if (
            actor_uid != transfer.get("toUid")
            or auth_email != _normal_email(transfer.get("toEmail"))
        ):
            raise _error(
                https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                f"This ownership transfer is for {transfer.get('toEmail')}. Sign in with that account to confirm it.",
            )
        farm_id = str(transfer.get("farmId") or "")
        from_uid = str(transfer.get("fromUid") or "")
        farm_snap = (
            db.collection("farms").document(farm_id).get(transaction=transaction)
        )
        if not farm_snap.exists:
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "Farm not found.",
            )
        farm = farm_snap.to_dict() or {}
        if farm.get("ownerUid") != from_uid:
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "This ownership transfer is no longer valid.",
            )
        from_ref = _member_ref(db, farm_id, from_uid)
        to_ref = _member_ref(db, farm_id, actor_uid)
        from_member = _member_data(from_ref.get(transaction=transaction))
        to_member = _member_data(to_ref.get(transaction=transaction))
        if (
            from_member.get("status") != "active"
            or from_member.get("role") != "owner"
        ):
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "This ownership transfer is no longer valid.",
            )
        if (
            to_member.get("status") != "active"
            or to_member.get("role") not in INVITABLE_ROLES
        ):
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "You must be an active non-owner member to accept ownership.",
            )
        user_ref = db.collection("users").document(actor_uid)
        user_snap = user_ref.get(transaction=transaction)
        if not user_snap.exists:
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "User profile not found.",
            )
        member_snaps = transaction.get(
            db.collection("farmMembers").where("farmId", "==", farm_id)
        )
        active_owners = [
            (snap.to_dict() or {}).get("uid")
            for snap in member_snaps
            if (snap.to_dict() or {}).get("status") == "active"
            and (snap.to_dict() or {}).get("role") == "owner"
        ]
        if active_owners != [from_uid]:
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "This ownership transfer is no longer valid.",
            )

        transaction.update(
            from_ref,
            {
                "role": "farmAdmin",
                "updatedAt": now,
                "roleChangedAt": now,
                "roleChangedBy": actor_uid,
            },
        )
        transaction.update(
            to_ref,
            {
                "role": "owner",
                "updatedAt": now,
                "roleChangedAt": now,
                "roleChangedBy": actor_uid,
            },
        )
        transaction.update(
            db.collection("farms").document(farm_id),
            {"ownerUid": actor_uid, "ownershipTransferredAt": now},
        )
        transaction.update(user_ref, {"farmId": farm_id})
        transaction.update(
            transfer_ref,
            {
                "status": "accepted",
                "confirmedBy": actor_uid,
                "confirmedAt": now,
                "updatedAt": now,
            },
        )
        _audit(
            transaction,
            db,
            farm_id,
            {
                "action": "team.ownership_transferred",
                "farmId": farm_id,
                "transferId": transfer_id,
                "fromUid": from_uid,
                "toUid": actor_uid,
                "toEmail": transfer.get("toEmail"),
                "actorUid": actor_uid,
                "actorEmail": auth_email,
                "at": now,
            },
        )
        return {
            "farmId": farm_id,
            "farmName": str(farm.get("name") or ""),
            "previousOwnerUid": from_uid,
            "newOwnerUid": actor_uid,
        }

    outcome = apply(db.transaction(max_attempts=10))
    billing_contact_synced = None
    warning = None
    try:
        sync = sync_billing_owner_contact(db, outcome["farmId"], actor_uid) or {}
        if sync.get("needed"):
            billing_contact_synced = bool(sync.get("updated"))
            if not billing_contact_synced:
                logger.error(
                    "OPERATOR_ALERT ownership_transfer_billing_sync_failed "
                    "farm=%s transfer=%s new_owner=%s reason=%s",
                    outcome["farmId"],
                    transfer_id,
                    actor_uid,
                    sync.get("reason") or "unknown",
                )
                warning = (
                    "Ownership was transferred, but the billing contact email could not be updated. "
                    "Contact support to finish the billing handoff."
                )
    except Exception:
        billing_contact_synced = False
        warning = (
            "Ownership was transferred, but the billing contact email could not be updated. "
            "Contact support to finish the billing handoff."
        )
        logger.exception(
            "OPERATOR_ALERT ownership_transfer_billing_sync_failed "
            "farm=%s transfer=%s new_owner=%s reason=exception",
            outcome["farmId"],
            transfer_id,
            actor_uid,
        )
    outcome["billingContactSynced"] = billing_contact_synced
    outcome["warning"] = warning
    return outcome


# ── Owner-initiated farm deletion ────────────────────────────────────────────
# Deleting revokes all access immediately, cancels active Stripe billing and
# starts a 30-day restore window. The owner receives a one-purpose restore link;
# active members receive a service notice. After the window, a scheduled job
# permanently removes the farm document and subcollections, farm memberships,
# invitations and ownership-transfer records.


@https_fn.on_call(
    region="europe-west1",
    timeout_sec=120,
    memory=options.MemoryOption.MB_256,
)
def request_farm_deletion(req: https_fn.CallableRequest):
    """Owner deletes a farm into a 30-day restorable scheduled state."""
    actor_uid = _require_auth(req)
    data = req.data or {}
    farm_id = _farm_id_from(data)
    confirmation = data.get("confirmation")
    if not isinstance(confirmation, str) or not confirmation.strip():
        raise _error(
            https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            "Type the farm name to confirm deletion.",
        )
    db = firestore.client()
    actor_member = _member_data(_member_ref(db, farm_id, actor_uid).get())
    if (
        actor_member.get("status") != "active"
        or actor_member.get("role") != "owner"
    ):
        raise _error(
            https_fn.FunctionsErrorCode.PERMISSION_DENIED,
            "Only the farm owner can delete the farm.",
        )
    farm_ref = db.collection("farms").document(farm_id)
    farm_snap = farm_ref.get()
    if not farm_snap.exists:
        raise _error(
            https_fn.FunctionsErrorCode.NOT_FOUND,
            "Farm not found.",
        )
    farm = farm_snap.to_dict() or {}
    farm_name = str(farm.get("name") or "")
    if confirmation.strip() != farm_name:
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "Type the farm name exactly to confirm deletion.",
        )
    if farm.get("ownerUid") != actor_uid:
        raise _error(
            https_fn.FunctionsErrorCode.PERMISSION_DENIED,
            "Only the farm owner can delete the farm.",
        )
    if farm.get("deletionScheduledAt"):
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "This farm is already scheduled for deletion.",
        )
    config, missing = _email_config()
    if config is None:
        logger.error(
            "Farm-deletion email is not configured; missing env vars: %s", missing
        )
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "Deletion notification email is not configured. Contact support.",
        )
    try:
        billing_result = cancel_billing_for_farm(db, farm_id)
    except BillingCancellationError as exc:
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            str(exc),
        )

    token = secrets.token_urlsafe(32)
    now = _now()
    scheduled_at = now + dt.timedelta(days=FARM_DELETION_GRACE_DAYS)
    subscriptions_canceled = int(billing_result.get("subscriptionsCanceled") or 0)
    team_state_ref = (
        db.collection("farms")
        .document(farm_id)
        .collection("teamState")
        .document("main")
    )
    members_query = db.collection("farmMembers").where("farmId", "==", farm_id)
    invitations_query = db.collection("invitations").where("farmId", "==", farm_id)
    transfers_query = db.collection("ownershipTransfers").where(
        "farmId", "==", farm_id
    )

    @firestore.transactional
    def apply(transaction):
        owner_member = _member_data(
            _member_ref(db, farm_id, actor_uid).get(transaction=transaction)
        )
        if (
            owner_member.get("status") != "active"
            or owner_member.get("role") != "owner"
        ):
            raise _error(
                https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                "Only the farm owner can delete the farm.",
            )
        current_farm_snap = farm_ref.get(transaction=transaction)
        if not current_farm_snap.exists:
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "Farm not found.",
            )
        current_farm = current_farm_snap.to_dict() or {}
        if (
            current_farm.get("ownerUid") != actor_uid
            or current_farm.get("deletionScheduledAt")
        ):
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "The farm changed before deletion could start. Refresh and try again.",
            )
        team_state = team_state_ref.get(transaction=transaction)
        member_snaps = list(transaction.get(members_query))
        active_memberships = [
            (snap, snap.to_dict() or {})
            for snap in member_snaps
            if (snap.to_dict() or {}).get("status") == "active"
        ]
        if not any(
            (data.get("uid") == actor_uid) for _, data in active_memberships
        ):
            raise _error(
                https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                "Only the farm owner can delete the farm.",
            )
        invitation_snaps = [
            snap
            for snap in transaction.get(invitations_query)
            if (snap.to_dict() or {}).get("status") == "pending"
        ]
        transfer_snaps = [
            snap
            for snap in transaction.get(transfers_query)
            if (snap.to_dict() or {}).get("status") == "pending"
        ]
        active_member_uids = [
            str(data.get("uid") or "") for _, data in active_memberships
        ]

        transaction.update(
            farm_ref,
            {
                "deletionScheduledAt": scheduled_at,
                "deletionRequestedAt": now,
                "deletionRequestedBy": actor_uid,
                "deletionRestoreToken": token,
                "deletionSubscriptionCanceled": subscriptions_canceled > 0,
            },
        )
        for snap, _ in active_memberships:
            transaction.update(
                snap.reference,
                {
                    "status": "revoked",
                    "updatedAt": now,
                    "revokedAt": now,
                    "revokedBy": actor_uid,
                    "revokedReason": "farm_deletion",
                    "revokedForFarmDeletion": True,
                },
            )
        for snap in invitation_snaps:
            transaction.update(
                snap.reference,
                {
                    "status": "revoked",
                    "updatedAt": now,
                    "revokedAt": now,
                    "revokedBy": actor_uid,
                    "revokedReason": "farm_deletion",
                },
            )
        for snap in transfer_snaps:
            transaction.update(
                snap.reference,
                {
                    "status": "revoked",
                    "updatedAt": now,
                    "revokedAt": now,
                    "revokedBy": actor_uid,
                    "revokedReason": "farm_deletion",
                },
            )
        transaction.set(
            team_state_ref,
            {
                "teamRevision": int(
                    (team_state.to_dict() or {}).get("teamRevision") or 0
                ) + 1,
                "updatedAt": now,
            },
            merge=True,
        )
        _audit(
            transaction,
            db,
            farm_id,
            {
                "action": "team.farm.deletion_requested",
                "farmId": farm_id,
                "ownerUid": actor_uid,
                "deletionScheduledAt": scheduled_at,
                "activeMemberCount": len(active_memberships),
                "subscriptionCanceled": subscriptions_canceled > 0,
                "at": now,
            },
        )
        return {
            "farmName": str(current_farm.get("name") or farm_name),
            "activeMemberUids": active_member_uids,
        }

    outcome = apply(db.transaction())
    try:
        cleanup = _cleanup_deleted_farm_profiles(
            db, farm_id, outcome["activeMemberUids"]
        )
    except Exception:
        cleanup = {"failed": len(outcome["activeMemberUids"])}
        logger.exception("Profile cleanup after farm deletion failed for %s", farm_id)
    try:
        notifications = _notify_farm_deletion(
            db,
            config,
            farm_id=farm_id,
            farm_name=outcome["farmName"],
            owner_uid=actor_uid,
            member_uids=outcome["activeMemberUids"],
            scheduled_at=scheduled_at,
            restore_token=token,
            subscription_canceled=subscriptions_canceled > 0,
        )
    except Exception:
        notifications = {
            "sent": 0,
            "failed": len(outcome["activeMemberUids"]),
            "ownerEmailSent": False,
        }
        logger.exception(
            "Farm-deletion notifications could not be sent for %s", farm_id
        )
    return {
        "farmId": farm_id,
        "farmName": outcome["farmName"],
        "scheduledDeletionAt": _millis(scheduled_at),
        "restorePath": (
            f"/restore-farm?farm={quote(farm_id, safe='')}"
            f"&token={quote(token, safe='')}"
        ),
        "subscriptionCanceled": subscriptions_canceled > 0,
        "notificationsSent": notifications["sent"],
        "notificationsFailed": notifications["failed"],
        "ownerEmailSent": notifications["ownerEmailSent"],
        "profileCleanupFailed": cleanup["failed"],
    }


@https_fn.on_call(
    region="europe-west1",
    timeout_sec=30,
    memory=options.MemoryOption.MB_256,
)
def get_farm_restore(req: https_fn.CallableRequest):
    """Public preview for the owner's /restore-farm link."""
    data = req.data or {}
    farm_id = _farm_id_from(data)
    token = _restore_token(data)
    db = firestore.client()
    farm_snap = db.collection("farms").document(farm_id).get()
    if not farm_snap.exists:
        raise _error(
            https_fn.FunctionsErrorCode.NOT_FOUND,
            "This restore link is no longer valid.",
        )
    farm = farm_snap.to_dict() or {}
    stored = str(farm.get("deletionRestoreToken") or "")
    scheduled = _utc(farm.get("deletionScheduledAt"))
    now = _now()
    if (
        not stored
        or not stored == token
        or scheduled is None
        or farm.get("deletionPurgeStartedAt")
    ):
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "This restore link is no longer valid.",
        )
    if now >= scheduled:
        raise _error(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            "This restore window has closed.",
        )
    owner_uid = str(farm.get("ownerUid") or "")
    owner_profile = (
        db.collection("users").document(owner_uid).get().to_dict()
        if owner_uid
        else {}
    ) or {}
    return {
        "farmName": str(farm.get("name") or ""),
        "ownerEmail": _normal_email(owner_profile.get("email")),
        "ownerName": owner_profile.get("displayName") or "",
        "scheduledDeletionAt": _millis(scheduled),
        "subscriptionCanceled": bool(farm.get("deletionSubscriptionCanceled")),
    }


@https_fn.on_call(
    region="europe-west1",
    timeout_sec=60,
    memory=options.MemoryOption.MB_256,
)
def restore_farm(req: https_fn.CallableRequest):
    """Owner restores a scheduled-deletion farm and its active memberships."""
    actor_uid = _require_auth(req)
    data = req.data or {}
    farm_id = _farm_id_from(data)
    token = _restore_token(data)
    db = firestore.client()
    farm_ref = db.collection("farms").document(farm_id)
    team_state_ref = (
        db.collection("farms")
        .document(farm_id)
        .collection("teamState")
        .document("main")
    )
    user_ref = db.collection("users").document(actor_uid)
    now = _now()

    @firestore.transactional
    def apply(transaction):
        farm_snap = farm_ref.get(transaction=transaction)
        if not farm_snap.exists:
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "This restore link is no longer valid.",
            )
        farm = farm_snap.to_dict() or {}
        if str(farm.get("ownerUid") or "") != actor_uid:
            raise _error(
                https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                "Only the farm owner can restore it.",
            )
        stored = str(farm.get("deletionRestoreToken") or "")
        scheduled = _utc(farm.get("deletionScheduledAt"))
        if (
            not stored
            or not stored == token
            or scheduled is None
            or farm.get("deletionPurgeStartedAt")
        ):
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "This restore link is no longer valid.",
            )
        if now >= scheduled:
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "This restore window has closed.",
            )
        user_snap = user_ref.get(transaction=transaction)
        if not user_snap.exists:
            raise _error(
                https_fn.FunctionsErrorCode.NOT_FOUND,
                "User profile not found.",
            )
        team_state = team_state_ref.get(transaction=transaction)
        member_snaps = list(
            transaction.get(
                db.collection("farmMembers").where("farmId", "==", farm_id)
            )
        )
        flagged = [
            snap
            for snap in member_snaps
            if (snap.to_dict() or {}).get("revokedForFarmDeletion") is True
        ]
        if not any(
            (snap.to_dict() or {}).get("uid") == actor_uid for snap in flagged
        ):
            raise _error(
                https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                "The farm's memberships could not be restored. Contact support.",
            )

        transaction.update(
            farm_ref,
            {
                "deletionScheduledAt": firestore.DELETE_FIELD,
                "deletionRequestedAt": firestore.DELETE_FIELD,
                "deletionRequestedBy": firestore.DELETE_FIELD,
                "deletionRestoreToken": firestore.DELETE_FIELD,
                "deletionSubscriptionCanceled": firestore.DELETE_FIELD,
                "deletionRestoredAt": now,
                "deletionRestoredBy": actor_uid,
            },
        )
        for snap in flagged:
            transaction.update(
                snap.reference,
                {
                    "status": "active",
                    "updatedAt": now,
                    "restoredAt": now,
                    "revokedAt": firestore.DELETE_FIELD,
                    "revokedBy": firestore.DELETE_FIELD,
                    "revokedReason": firestore.DELETE_FIELD,
                    "revokedForFarmDeletion": firestore.DELETE_FIELD,
                },
            )
        transaction.update(user_ref, {"farmId": farm_id})
        transaction.set(
            team_state_ref,
            {
                "teamRevision": int(
                    (team_state.to_dict() or {}).get("teamRevision") or 0
                ) + 1,
                "updatedAt": now,
            },
            merge=True,
        )
        _audit(
            transaction,
            db,
            farm_id,
            {
                "action": "team.farm.deletion_restored",
                "farmId": farm_id,
                "ownerUid": actor_uid,
                "restoredMemberCount": len(flagged),
                "at": now,
            },
        )
        return {
            "farmId": farm_id,
            "farmName": str(farm.get("name") or ""),
            "restoredMembers": len(flagged),
        }

    outcome = apply(db.transaction(max_attempts=10))
    try:
        recompute_seat_hold(db, farm_id)
    except Exception:
        logger.exception(
            "Seat hold recompute after restoring farm %s failed", farm_id
        )
    return outcome
