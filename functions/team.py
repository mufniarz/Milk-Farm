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
"""
import datetime as dt
import logging
import re
import secrets
from html import escape
from urllib.parse import quote

from firebase_admin import firestore
from firebase_functions import https_fn, options

from billing import SEAT_LIMITS
from trial_email_content import APP_NAME, OPERATOR_FOOTER
from trial_emails import EmailSendError, _email_config, _send_email

logger = logging.getLogger(__name__)

INVITATION_TTL_DAYS = 7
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


def _is_writeable(farm, now=None):
    """Mirror firestore.rules isWriteableState for server-side gates."""
    now = now or _now()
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
        members_view.append(
            {
                "uid": member_uid,
                "displayName": profile.get("displayName") or "",
                "email": profile.get("email") or "",
                "role": member.get("role"),
                "joinedAt": _millis(member.get("joinedAt") or member.get("createdAt")),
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

    return apply(db.transaction())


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
