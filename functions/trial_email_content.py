"""Copy and rendering for the trial email sequence.

The copy lives in one place so it can be reviewed and changed. The copy was
approved by the operator on 30 Dec 2026; the operator confirmed the current
Harwood Heights address should remain in the footer. The scheduler decides which
rows are due and which require marketingConsent.
"""
from html import escape

APP_NAME = "RationProfit"
OPERATOR_FOOTER = (
    "Savvy Worker Inc. · 7445 West Argyle Street, Harwood Heights, IL 60706, USA"
)

# key/day/marketing: the scheduler uses day to date each row from trialStartedAt.
# Days 21+ are marketing emails and require users/{uid}.marketingConsent === true.
MILESTONES = (
    {
        "key": "day1",
        "day": 1,
        "due_day": 0,
        "marketing": False,
        "subject": "Welcome to RationProfit — your 14-day trial is ready",
        "preheader": "Import your feeds, review your targets, save your first recipe.",
        "heading": "Welcome to RationProfit",
        "paragraphs": (
            "Your 14-day trial is active. RationProfit brings your feed analysis, "
            "nutrient targets and ration costs together for the group you are feeding.",
            "Your farm already has sample feeds, a sample recipe and a group so you "
            "can look around. To get to your first real ration, the fastest path is:",
        ),
        "bullets": (
            "Import your feeds — CSV or manual entry.",
            "Review your targets.",
            "Save your first recipe.",
        ),
        "cta_label": "Open your farm",
        "cta_path": "/dashboard",
    },
    {
        "key": "day3",
        "day": 3,
        "marketing": False,
        "subject": "Bring your own feed analysis into RationProfit",
        "preheader": "Import a CSV or enter feeds by hand — the ration starts with your feeds.",
        "heading": "Start with your feeds",
        "paragraphs": (
            "The sample feeds are there to show how RationProfit works. Import your "
            "own feed analysis and the ration starts to mean something for your herd.",
            "You can import a CSV or add feeds by hand: composition, moisture and price "
            "per kilo. If you only do one thing in the trial, get your main forages and "
            "concentrates into the feed library.",
        ),
        "bullets": (),
        "cta_label": "Import feeds",
        "cta_path": "/feeds",
    },
    {
        "key": "day7",
        "day": 7,
        "marketing": False,
        "subject": "Your targets, your ration, your numbers",
        "preheader": "Save a recipe built on your own feeds and see cost per head and margin.",
        "heading": "From feed analysis to a recipe",
        "paragraphs": (
            "Once your feeds and targets are in, save a recipe that uses your own feed "
            "data. That is the point where the trial stops being a demo.",
            "You will see nutrient checks against each target, cost per head, "
            "cost per kilo and the margin on the group.",
            "Questions or feedback? Email marcin.ufniarz@savvyworker.com.",
        ),
        "bullets": (),
        "cta_label": "Save your first recipe",
        "cta_path": "/recipes/new",
    },
    {
        "key": "day13",
        "day": 13,
        "marketing": False,
        "subject": "Your RationProfit trial ends tomorrow",
        "preheader": "Pick a plan to keep editing your farm.",
        "heading": "Your trial ends tomorrow",
        "paragraphs": (
            "Your 14-day trial ends tomorrow. After that, your farm becomes read-only "
            "and you can still sign in to view your data.",
            "To keep importing feeds, saving recipes and tracking margin, choose a plan "
            "in the billing panel on your dashboard:",
        ),
        "bullets": (
            "Starter — feeds, recipes, formulation, targets, groups, inventory, loading "
            "and IOFC; 3 seats.",
            "Professional — everything in Starter plus scenarios, accuracy and exports; "
            "10 seats.",
        ),
        "cta_label": "Choose a plan",
        "cta_path": "/dashboard",
    },
    {
        "key": "day14",
        "day": 14,
        "marketing": False,
        "subject": "Your trial has ended — your data is still here",
        "preheader": "Your farm is read-only for now. Upgrade any time to start editing again.",
        "heading": "Your trial has ended",
        "paragraphs": (
            "Your RationProfit trial ended today. Your feeds, recipes, targets and groups "
            "are still in your farm, and you can sign in to view them.",
            "Your account is read-only for the next 30 days. Choose Starter or "
            "Professional in the billing panel when you want to start editing again.",
        ),
        "bullets": (),
        "cta_label": "View your farm",
        "cta_path": "/dashboard",
    },
    {
        "key": "day21",
        "day": 21,
        "marketing": True,
        "subject": "Still thinking about RationProfit?",
        "preheader": "Your farm data is still there — pick up where you left off.",
        "heading": "Still there when you are ready",
        "paragraphs": (
            "You tried RationProfit for two weeks. If the timing was not right, no "
            "problem — your farm data is still in your account.",
            "If you want to compare a ration against your target ranges or see the margin "
            "per group, you can upgrade from the dashboard whenever it suits you.",
        ),
        "bullets": (),
        "cta_label": "Return to your farm",
        "cta_path": "/dashboard",
    },
    {
        "key": "day44",
        "day": 44,
        "marketing": True,
        "subject": "Your RationProfit data is still here",
        "preheader": "Your read-only period is over; your farm data is preserved.",
        "heading": "A month later, your data is still here",
        "paragraphs": (
            "Your 30-day read-only period has ended, but the feeds, recipes, targets and "
            "groups you set up are still in your farm.",
            "If you would like to work on your ration again, sign in and choose a plan "
            "from the billing panel.",
        ),
        "bullets": (),
        "cta_label": "Sign in to RationProfit",
        "cta_path": "/dashboard",
    },
    {
        "key": "day90",
        "day": 90,
        "marketing": True,
        "subject": "Is your ration telling you what it costs?",
        "preheader": "Cost per head, cost per kilo and income over feed cost by group.",
        "heading": "A ration sheet tells you what is in it. RationProfit tells you what it costs.",
        "paragraphs": (
            "Cost per head, cost per kilo and income over feed cost by group are all in "
            "the same place as your feed analysis and targets.",
            "Your trial data is still in your account if you want to see it again.",
        ),
        "bullets": (),
        "cta_label": "Open your farm",
        "cta_path": "/dashboard",
    },
    {
        "key": "day180",
        "day": 180,
        "marketing": True,
        "subject": "Six months on — your farm data is still here",
        "preheader": "Pick up where you left off whenever you are ready.",
        "heading": "Still here when you need it",
        "paragraphs": (
            "It has been about six months since you started your RationProfit trial. "
            "Your feeds, recipes and targets are still saved.",
            "If you want to pick things up again, sign in and choose a plan from the "
            "billing panel.",
        ),
        "bullets": (),
        "cta_label": "Sign in to RationProfit",
        "cta_path": "/dashboard",
    },
    {
        "key": "day365",
        "day": 365,
        "marketing": True,
        "subject": "A year on — your RationProfit data is still here",
        "preheader": "Your farm data is preserved. Sign in whenever you want to return.",
        "heading": "A year later",
        "paragraphs": (
            "It has been a year since you started your RationProfit trial. Your data "
            "is still in your account.",
            "If you are ready to review your ration and the margin again, sign in to "
            "your farm and choose a plan.",
        ),
        "bullets": (),
        "cta_label": "Return to your farm",
        "cta_path": "/dashboard",
    },
)


def milestone_by_key(key):
    for milestone in MILESTONES:
        if milestone["key"] == key:
            return milestone
    raise KeyError(key)


def _reason(milestone):
    if milestone["marketing"]:
        return "You're receiving this because you opted in to RationProfit product updates."
    return "You're receiving this because you started a RationProfit trial."


def render_trial_email(milestone, *, first_name, app_url, unsubscribe_url):
    """Return the subject plus HTML and plain-text bodies for one milestone."""
    safe_first = escape((first_name or "there").strip() or "there")
    safe_app = escape(app_url.rstrip("/"), quote=True)
    safe_path = escape(milestone["cta_path"], quote=True)
    cta_url = f"{safe_app}{safe_path}"
    safe_unsubscribe = escape(unsubscribe_url, quote=True)
    reason = _reason(milestone)

    paragraphs_html = "".join(
        f'<p style="margin:0 0 16px;font-size:16px;line-height:1.55;">{escape(p)}</p>'
        for p in milestone["paragraphs"]
    )
    bullets_html = ""
    if milestone["bullets"]:
        items = "".join(
            f'<li style="margin:0 0 6px;">{escape(item)}</li>'
            for item in milestone["bullets"]
        )
        bullets_html = (
            '<ul style="margin:0 0 18px;padding-left:22px;font-size:16px;'
            f'line-height:1.5;">{items}</ul>'
        )

    html_body = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{escape(milestone["subject"])}</title>
</head>
<body style="margin:0;padding:0;background:#f4f5f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2933;">
  <span style="display:none;max-height:0;overflow:hidden;">{escape(milestone["preheader"])}</span>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f2;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:8px;padding:32px;">
          <tr>
            <td>
              <div style="font-size:18px;font-weight:700;color:#14532d;margin-bottom:24px;">{APP_NAME}</div>
              <h1 style="font-size:24px;line-height:1.25;margin:0 0 20px;color:#102a2a;">{escape(milestone["heading"])}</h1>
              <p style="margin:0 0 16px;font-size:16px;line-height:1.55;">Hi {safe_first},</p>
              {paragraphs_html}
              {bullets_html}
              <p style="margin:24px 0 0;">
                <a href="{cta_url}" style="display:inline-block;background:#146c5a;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:600;">{escape(milestone["cta_label"])}</a>
              </p>
              <p style="margin:28px 0 0;font-size:14px;line-height:1.5;color:#52606d;">{escape(reason)} <a href="{safe_unsubscribe}" style="color:#52606d;text-decoration:underline;">Unsubscribe</a>.</p>
              <p style="margin:10px 0 0;font-size:12px;line-height:1.5;color:#7b8794;">{escape(OPERATOR_FOOTER)}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
"""

    bullets_text = ""
    if milestone["bullets"]:
        bullets_text = "\n" + "\n".join(f"- {item}" for item in milestone["bullets"]) + "\n"
    text_body = (
        f"{APP_NAME}\n\n"
        f"{milestone['heading']}\n\n"
        f"Hi {first_name or 'there'},\n\n"
        + "\n\n".join(milestone["paragraphs"])
        + bullets_text
        + f"\n\n{milestone['cta_label']}: {app_url.rstrip('/')}{milestone['cta_path']}\n\n"
        + f"--\n{reason}\nUnsubscribe: {unsubscribe_url}\n{OPERATOR_FOOTER}\n"
    )

    return {
        "subject": milestone["subject"],
        "html": html_body,
        "text": text_body,
    }
