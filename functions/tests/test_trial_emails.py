"""Trial email sequence, rendering, Resend request and unsubscribe tests."""
import json
import os
import urllib.parse
import uuid
from datetime import datetime, timedelta, timezone

import pytest

if not os.environ.get("FIRESTORE_EMULATOR_HOST"):
    pytest.skip("Firestore emulator required", allow_module_level=True)

import firebase_admin
from firebase_admin import firestore
from google.auth.credentials import AnonymousCredentials

if not firebase_admin._apps:
    firebase_admin.initialize_app(AnonymousCredentials(), {"projectId": "demo-milk-farm"})

import trial_emails
from email_unsubscribe import (
    apply_unsubscribe,
    handle_unsubscribe,
    make_unsubscribe_url,
)
from trial_email_content import MILESTONES, milestone_by_key, render_trial_email
from trial_emails import (
    EmailSendError,
    _build_resend_payload,
    _email_config,
    _process_farm,
    _run_trial_email_job,
    _send_via_resend,
    plan_due_milestones,
)

DB = firestore.client()

CONFIG = {
    "api_key": "re_test_key",
    "from_email": "RationProfit <hello@example.test>",
    "reply_to": None,
    "app_url": "https://app.example.test",
    "unsubscribe_secret": "test-unsubscribe-secret",
    "unsubscribe_base": "https://unsubscribe.example.test/email_unsubscribe",
}


def _due_farm(start, *, status="trial", converted=False, sent=None, trial_ends=None):
    farm = {
        "planStatus": status,
        "trialStartedAt": start,
        "trialEndsAt": trial_ends or (start + timedelta(days=14)),
    }
    if converted:
        farm["convertedAt"] = start
    if sent:
        farm["trialEmailSent"] = sent
    return farm


def _user(**overrides):
    user = {"email": "owner@example.test", "displayName": "Sam Owner", "marketingConsent": False}
    user.update(overrides)
    return user


def test_milestone_schedule_covers_the_ten_planned_days():
    assert [(m["key"], m["day"]) for m in MILESTONES] == [
        ("day1", 1), ("day3", 3), ("day7", 7), ("day13", 13), ("day14", 14),
        ("day21", 21), ("day44", 44), ("day90", 90), ("day180", 180), ("day365", 365),
    ]
    assert [m["marketing"] for m in MILESTONES] == [
        False, False, False, False, False, True, True, True, True, True,
    ]


def test_due_milestones_use_trial_start_and_skip_already_sent():
    now = datetime(2027, 1, 20, 12, 0, tzinfo=timezone.utc)
    start = now - timedelta(days=3, hours=2)
    farm = _due_farm(start)
    assert plan_due_milestones(farm, _user(), now) == ["day1", "day3"]
    farm["trialEmailSent"] = {"day1": now - timedelta(days=2)}
    assert plan_due_milestones(farm, _user(), now) == ["day3"]
    farm["trialEmailSent"] = {"day1": "skipped"}
    assert plan_due_milestones(farm, _user(), now) == ["day3"]


def test_day13_is_suppressed_after_trial_ends_but_day14_is_due():
    now = datetime(2027, 1, 20, 12, 0, tzinfo=timezone.utc)
    start = now - timedelta(days=14, hours=1)
    due = plan_due_milestones(_due_farm(start), _user(), now)
    assert due == ["day1", "day3", "day7", "day14"]
    assert "day13" not in due


def test_day13_is_due_while_the_trial_is_still_running():
    now = datetime(2027, 1, 20, 12, 0, tzinfo=timezone.utc)
    start = now - timedelta(days=13, hours=1)
    due = plan_due_milestones(_due_farm(start), _user(), now)
    assert "day13" in due
    assert "day14" not in due


def test_marketing_milestones_require_explicit_consent():
    now = datetime(2027, 1, 20, 12, 0, tzinfo=timezone.utc)
    start = now - timedelta(days=50)
    expected_without = ["day1", "day3", "day7", "day14"]
    assert plan_due_milestones(_due_farm(start), _user(marketingConsent=False), now) == expected_without
    assert plan_due_milestones(_due_farm(start), _user(marketingConsent=None), now) == expected_without
    assert plan_due_milestones(
        _due_farm(start), _user(marketingConsent=True), now
    ) == ["day1", "day3", "day7", "day14", "day21", "day44"]


def test_conversion_opt_out_missing_email_and_non_trial_status_stop_the_sequence():
    now = datetime(2027, 1, 20, 12, 0, tzinfo=timezone.utc)
    start = now - timedelta(days=2)
    assert plan_due_milestones(_due_farm(start, converted=True), _user(), now) == []
    assert plan_due_milestones(
        _due_farm(start), _user(trialEmailOptOutAt=now), now
    ) == []
    assert plan_due_milestones(_due_farm(start), _user(email=""), now) == []
    assert plan_due_milestones(_due_farm(start, status="active"), _user(), now) == []


def test_missing_trial_start_means_nothing_is_due():
    now = datetime(2027, 1, 20, 12, 0, tzinfo=timezone.utc)
    assert plan_due_milestones({"planStatus": "trial"}, _user(), now) == []


def test_render_escapes_personal_data_and_builds_plain_and_html_links():
    milestone = milestone_by_key("day1")
    rendered = render_trial_email(
        milestone,
        first_name='<script>alert("x")</script>',
        app_url="https://app.example.test/",
        unsubscribe_url="https://unsubscribe.example.test/u?uid=u1&token=abc",
    )
    assert "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;" in rendered["html"]
    assert "<script>" not in rendered["html"]
    assert 'href="https://app.example.test/dashboard"' in rendered["html"]
    assert "https://app.example.test/dashboard" in rendered["text"]
    assert "Unsubscribe" in rendered["html"]
    assert "Unsubscribe: https://unsubscribe.example.test/u?uid=u1&token=abc" in rendered["text"]
    assert "Savvy Worker Inc. · 7445 West Argyle Street" in rendered["html"]
    assert rendered["subject"] == milestone["subject"]


def test_resend_payload_has_list_unsubscribe_headers():
    payload = _build_resend_payload(
        CONFIG,
        to="owner@example.test",
        subject="Subject",
        html_body="<p>Hi</p>",
        text_body="Hi",
        unsubscribe_url="https://unsubscribe.example.test/u?uid=u1&token=abc",
    )
    assert payload["from"] == CONFIG["from_email"]
    assert payload["to"] == ["owner@example.test"]
    assert payload["headers"] == {
        "List-Unsubscribe": "<https://unsubscribe.example.test/u?uid=u1&token=abc>",
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    }
    assert "reply_to" not in payload


def test_resend_payload_includes_configured_reply_to():
    payload = _build_resend_payload(
        {**CONFIG, "reply_to": "reply@example.test"},
        to="owner@example.test",
        subject="Subject",
        html_body="<p>Hi</p>",
        text_body="Hi",
        unsubscribe_url="https://unsubscribe.example.test/u?uid=u1&token=abc",
    )
    assert payload["reply_to"] == "reply@example.test"


class _FakeResponse:
    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self):
        return b'{"id":"email_123"}'


def test_resend_request_uses_idempotency_key(monkeypatch):
    captured = {}

    def fake_urlopen(request, timeout):
        captured["url"] = request.full_url
        captured["headers"] = {k.lower(): v for k, v in request.header_items()}
        captured["payload"] = json.loads(request.data.decode())
        captured["timeout"] = timeout
        return _FakeResponse()

    monkeypatch.setattr(trial_emails.urllib.request, "urlopen", fake_urlopen)
    message_id = _send_via_resend(
        CONFIG,
        to="owner@example.test",
        subject="Subject",
        html_body="<p>Hi</p>",
        text_body="Hi",
        idempotency_key="key-123",
        unsubscribe_url="https://unsubscribe.example.test/u?uid=u1&token=abc",
    )
    assert message_id == "email_123"
    assert captured["url"] == "https://api.resend.com/emails"
    assert captured["headers"]["idempotency-key"] == "key-123"
    assert captured["headers"]["authorization"] == "Bearer re_test_key"
    assert captured["payload"]["headers"]["List-Unsubscribe-Post"] == "List-Unsubscribe=One-Click"


def test_email_config_is_disabled_until_all_required_env_is_set(monkeypatch):
    for name in trial_emails.REQUIRED_ENV:
        monkeypatch.delenv(name, raising=False)
    config, missing = _email_config()
    assert config is None
    assert missing == list(trial_emails.REQUIRED_ENV)

    for name in trial_emails.REQUIRED_ENV:
        monkeypatch.setenv(name, "test-value")
    config, missing = _email_config()
    assert missing == []
    assert config["app_url"] == "test-value"
    assert config["reply_to"] == "test-value"


def test_process_farm_sends_once_marks_the_map_and_does_not_repeat():
    now = datetime.now(timezone.utc)
    uid = f"u-{uuid.uuid4().hex}"
    farm_id = f"f-{uuid.uuid4().hex}"
    start = now - timedelta(days=2)
    DB.document(f"users/{uid}").set(_user())
    DB.document(f"farms/{farm_id}").set({
        "ownerUid": uid,
        **_due_farm(start),
    })
    calls = []

    def fake_send(config, **kwargs):
        calls.append(kwargs)
        return "email_123"

    snapshot = DB.document(f"farms/{farm_id}").get()
    result = _process_farm(DB, snapshot, now, CONFIG, fake_send)

    assert result["sent"] == ["day1"]
    assert result["error"] is None
    assert len(calls) == 1
    assert calls[0]["to"] == "owner@example.test"
    assert "Welcome to RationProfit" in calls[0]["subject"]
    assert calls[0]["idempotency_key"] == (
        f"rationprofit-trial-{farm_id}-{int(start.timestamp())}-day1"
    )
    assert f"uid={uid}" in calls[0]["unsubscribe_url"]
    assert "token=" in calls[0]["unsubscribe_url"]
    farm = DB.document(f"farms/{farm_id}").get().to_dict()
    assert "day1" in farm["trialEmailSent"]

    again = _process_farm(
        DB, DB.document(f"farms/{farm_id}").get(), now, CONFIG, fake_send
    )
    assert again["sent"] == []
    assert len(calls) == 1

    later = start + timedelta(days=3, hours=1)
    third = _process_farm(
        DB, DB.document(f"farms/{farm_id}").get(), later, CONFIG, fake_send
    )
    assert third["sent"] == ["day3"]
    assert len(calls) == 2
    assert "day3" in DB.document(f"farms/{farm_id}").get().to_dict()["trialEmailSent"]


def test_catch_up_sends_only_the_newest_due_milestone_and_marks_older_ones_skipped():
    now = datetime.now(timezone.utc)
    uid = f"u-{uuid.uuid4().hex}"
    farm_id = f"f-{uuid.uuid4().hex}"
    start = now - timedelta(days=8)
    DB.document(f"users/{uid}").set(_user())
    DB.document(f"farms/{farm_id}").set({"ownerUid": uid, **_due_farm(start)})
    calls = []

    def fake_send(config, **kwargs):
        calls.append(kwargs)
        return "email_123"

    result = _process_farm(
        DB, DB.document(f"farms/{farm_id}").get(), now, CONFIG, fake_send
    )
    assert result["sent"] == ["day7"]
    assert result["skipped"] == ["day1", "day3"]
    assert len(calls) == 1
    assert calls[0]["subject"] == milestone_by_key("day7")["subject"]
    farm = DB.document(f"farms/{farm_id}").get().to_dict()
    assert farm["trialEmailSent"]["day1"] == "skipped"
    assert farm["trialEmailSent"]["day3"] == "skipped"
    assert "day7" in farm["trialEmailSent"]
    assert farm["trialEmailSent"]["day7"] != "skipped"

    again = _process_farm(
        DB, DB.document(f"farms/{farm_id}").get(), now, CONFIG, fake_send
    )
    assert again["sent"] == []
    assert len(calls) == 1


def test_failed_latest_send_is_not_marked_and_earlier_due_are_skipped():
    now = datetime.now(timezone.utc)
    uid = f"u-{uuid.uuid4().hex}"
    farm_id = f"f-{uuid.uuid4().hex}"
    start = now - timedelta(days=4)
    DB.document(f"users/{uid}").set(_user())
    DB.document(f"farms/{farm_id}").set({"ownerUid": uid, **_due_farm(start)})

    def failing_send(config, **kwargs):
        raise EmailSendError("Resend unavailable")

    result = _process_farm(
        DB, DB.document(f"farms/{farm_id}").get(), now, CONFIG, failing_send
    )
    assert result["sent"] == []
    assert result["skipped"] == ["day1"]
    assert result["error"] == "Resend unavailable"
    farm = DB.document(f"farms/{farm_id}").get().to_dict()
    assert farm["trialEmailSent"]["day1"] == "skipped"
    assert "day3" not in farm["trialEmailSent"]


def test_run_job_processes_due_trial_and_skips_active_farm():
    now = datetime.now(timezone.utc)
    email = f"run-{uuid.uuid4().hex}@example.test"
    trial_uid = f"u-{uuid.uuid4().hex}"
    active_uid = f"u-{uuid.uuid4().hex}"
    trial_farm = f"f-{uuid.uuid4().hex}"
    active_farm = f"f-{uuid.uuid4().hex}"
    start = now - timedelta(days=2)
    DB.document(f"users/{trial_uid}").set(_user(email=email))
    DB.document(f"farms/{trial_farm}").set({"ownerUid": trial_uid, **_due_farm(start)})
    DB.document(f"users/{active_uid}").set(_user(email=f"active-{uuid.uuid4().hex}@example.test"))
    DB.document(f"farms/{active_farm}").set({
        "ownerUid": active_uid,
        **_due_farm(start, status="active", converted=True),
    })
    calls = []

    def fake_send(config, **kwargs):
        calls.append(kwargs)
        return "email_123"

    summary = _run_trial_email_job(DB, now, CONFIG, fake_send)
    assert summary["sent"] >= 1
    assert any(call["to"] == email for call in calls)
    assert not any(call["to"].startswith("active-") for call in calls)
    assert "day1" in DB.document(f"farms/{trial_farm}").get().to_dict()["trialEmailSent"]
    assert "trialEmailSent" not in DB.document(f"farms/{active_farm}").get().to_dict()


def test_unsubscribe_get_does_not_change_state_and_post_opts_out(monkeypatch):
    secret = "test-unsubscribe-secret"
    monkeypatch.setenv("EMAIL_UNSUBSCRIBE_SECRET", secret)
    uid = f"u-{uuid.uuid4().hex}"
    DB.document(f"users/{uid}").set(_user(marketingConsent=True))
    url = make_unsubscribe_url(uid, base=CONFIG["unsubscribe_base"], secret=secret)
    token = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)["token"][0]

    page, status = handle_unsubscribe(DB, uid, token, method="GET", action_url=url)
    assert status == 200
    assert "Unsubscribe from RationProfit emails?" in page
    user = DB.document(f"users/{uid}").get().to_dict()
    assert user["marketingConsent"] is True
    assert "trialEmailOptOutAt" not in user

    page, status = handle_unsubscribe(DB, uid, token, method="POST", action_url=url)
    assert status == 200
    assert "You are unsubscribed" in page
    user = DB.document(f"users/{uid}").get().to_dict()
    assert user["marketingConsent"] is False
    assert user.get("trialEmailOptOutAt")

    bad_page, bad_status = handle_unsubscribe(DB, uid, "not-a-valid-token", method="GET", action_url=url)
    assert bad_status == 400
    assert "This link is not valid" in bad_page


def test_apply_unsubscribe_does_not_create_unknown_users():
    uid = f"u-{uuid.uuid4().hex}"
    assert apply_unsubscribe(DB, uid) is False
    assert not DB.document(f"users/{uid}").get().exists
