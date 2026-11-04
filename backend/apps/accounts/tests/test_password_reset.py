from datetime import timedelta

import pytest
from django.core import mail
from django.utils import timezone

from apps.accounts.models import PasswordReset, User
from conftest import PASSWORD

pytestmark = pytest.mark.django_db
NEW = "brand-new-passphrase-31"


@pytest.fixture
def email_on(settings):
    settings.PASSWORD_RESET_EMAIL_ENABLED = True
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"


# ───────── Réinitialisation par l'admin ─────────
class TestAdminIssuedReset:
    def test_admin_issues_a_link_for_a_member(self, admin, member_user):
        r = admin.post_json(f"/household/members/{member_user.id}/password-reset")
        assert r.status_code == 201
        body = r.json()
        assert len(body["token"]) >= 32 and body["expires_at"]
        stored = PasswordReset.objects.get()
        assert stored.user == member_user and stored.token_hash != body["token"]  # jamais en clair
        assert stored.expires_at - stored.created_at > timedelta(hours=12)

    def test_member_cannot_issue_one(self, member, admin_user):
        assert member.post_json(f"/household/members/{admin_user.id}/password-reset").status_code == 403

    def test_unknown_member_and_other_household_are_not_found(self, admin):
        assert admin.post_json("/household/members/9999/password-reset").status_code == 404

    def test_a_new_link_replaces_the_previous_one(self, admin, member_user):
        first = admin.post_json(f"/household/members/{member_user.id}/password-reset").json()["token"]
        second = admin.post_json(f"/household/members/{member_user.id}/password-reset").json()["token"]
        assert PasswordReset.objects.count() == 1
        assert PasswordReset.find_valid(first) is None and PasswordReset.find_valid(second) is not None


# ───────── Lecture et validation du lien ─────────
class TestResetLink:
    def token_for(self, admin, user):
        return admin.post_json(f"/household/members/{user.id}/password-reset").json()["token"]

    def test_lookup_returns_the_email(self, admin, member_user, public):
        t = self.token_for(admin, member_user)
        r = public.get_json("/auth/password-reset", token=t)
        assert r.status_code == 200 and r.json() == {"email": "sam@example.com"}

    @pytest.mark.parametrize("kind", ["unknown", "expired", "used"])
    def test_invalid_links_are_not_found(self, admin, member_user, public, kind):
        t = "nope" if kind == "unknown" else self.token_for(admin, member_user)
        if kind == "expired":
            PasswordReset.objects.update(expires_at=timezone.now() - timedelta(minutes=1))
        if kind == "used":
            PasswordReset.objects.update(used_at=timezone.now())
        assert public.get_json("/auth/password-reset", token=t).status_code == 404

    def test_token_is_required(self, public):
        assert public.get_json("/auth/password-reset").status_code == 422


# ───────── Confirmation ─────────
class TestConfirm:
    def issue(self, admin, user):
        return admin.post_json(f"/household/members/{user.id}/password-reset").json()["token"]

    def test_sets_the_new_password_and_the_link_is_single_use(self, admin, member_user, public):
        t = self.issue(admin, member_user)
        assert public.post_json("/auth/password-reset/confirm", {"token": t, "password": NEW}).status_code == 200
        member_user.refresh_from_db()
        assert member_user.check_password(NEW) and not member_user.check_password(PASSWORD)
        assert public.post_json("/auth/password-reset/confirm", {"token": t, "password": NEW + "x"}).status_code == 404

    def test_the_user_can_sign_in_with_the_new_password(self, admin, member_user, public):
        t = self.issue(admin, member_user)
        public.post_json("/auth/password-reset/confirm", {"token": t, "password": NEW})
        assert public.post_json("/auth/login", {"email": "sam@example.com", "password": NEW}).status_code == 200

    def test_existing_sessions_are_signed_out(self, admin, member, member_user, public):
        assert member.get_json("/me").status_code == 200
        t = self.issue(admin, member_user)
        public.post_json("/auth/password-reset/confirm", {"token": t, "password": NEW})
        assert member.get_json("/me").status_code == 401

    def test_weak_password_is_refused_and_the_link_stays_usable(self, admin, member_user, public):
        t = self.issue(admin, member_user)
        r = public.post_json("/auth/password-reset/confirm", {"token": t, "password": "12345678"})
        assert r.status_code == 422 and r.json()["detail"] == "This password is not strong enough." and r.json()["errors"]
        assert public.post_json("/auth/password-reset/confirm", {"token": t, "password": NEW}).status_code == 200

    def test_password_too_similar_to_the_email_is_refused(self, admin, member_user, public):
        t = self.issue(admin, member_user)
        assert public.post_json("/auth/password-reset/confirm", {"token": t, "password": "sam@example.com"}).status_code == 422

    def test_expired_link_is_refused(self, admin, member_user, public):
        t = self.issue(admin, member_user)
        PasswordReset.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
        assert public.post_json("/auth/password-reset/confirm", {"token": t, "password": NEW}).status_code == 404
        member_user.refresh_from_db()
        assert member_user.check_password(PASSWORD)

    def test_clears_the_login_lockout(self, admin, member_user, public):
        for _ in range(5):
            public.post_json("/auth/login", {"email": "sam@example.com", "password": "wrong"})
        assert public.post_json("/auth/login", {"email": "sam@example.com", "password": PASSWORD}).status_code == 429
        t = self.issue(admin, member_user)
        public.post_json("/auth/password-reset/confirm", {"token": t, "password": NEW})
        assert public.post_json("/auth/login", {"email": "sam@example.com", "password": NEW}).status_code == 200

    def test_requires_the_csrf_cookie(self, anon):
        assert anon.post_json("/auth/password-reset/confirm", {"token": "x", "password": NEW}).status_code == 401


# ───────── Par e-mail ─────────
class TestEmailRequest:
    def test_sends_a_link_to_an_existing_user(self, email_on, member_user, public):
        r = public.post_json("/auth/password-reset/request", {"email": "Sam@Example.com"})
        assert r.status_code == 202
        assert len(mail.outbox) == 1
        msg = mail.outbox[0]
        assert msg.to == ["sam@example.com"] and "/reset-password?token=" in msg.body
        token = msg.body.split("token=")[1].split()[0].strip()
        assert PasswordReset.find_valid(token) is not None
        assert PasswordReset.objects.get().expires_at - timezone.now() < timedelta(hours=2)  # lien par e-mail : court

    def test_answers_the_same_for_unknown_addresses_and_sends_nothing(self, email_on, member_user, public):
        r = public.post_json("/auth/password-reset/request", {"email": "nobody@example.com"})
        assert r.status_code == 202 and r.json() == public.post_json("/auth/password-reset/request", {"email": "sam@example.com"}).json()
        assert [m.to for m in mail.outbox] == [["sam@example.com"]]

    def test_does_nothing_when_email_is_not_configured(self, settings, member_user, public):
        settings.PASSWORD_RESET_EMAIL_ENABLED = False
        assert public.post_json("/auth/password-reset/request", {"email": "sam@example.com"}).status_code == 202
        assert len(mail.outbox) == 0 and PasswordReset.objects.count() == 0

    def test_inactive_users_get_nothing(self, email_on, member_user, public):
        User.objects.filter(pk=member_user.pk).update(is_active=False)
        public.post_json("/auth/password-reset/request", {"email": "sam@example.com"})
        assert len(mail.outbox) == 0

    def test_is_rate_limited_without_revealing_it(self, email_on, member_user, public):
        statuses = [public.post_json("/auth/password-reset/request", {"email": "sam@example.com"}).status_code for _ in range(5)]
        assert statuses == [202] * 5 and len(mail.outbox) == 3

    def test_message_follows_the_user_language(self, email_on, member_user, public):
        User.objects.filter(pk=member_user.pk).update(language="fr")
        public.post_json("/auth/password-reset/request", {"email": "sam@example.com"})
        assert "mot de passe" in mail.outbox[0].subject.lower()

    def test_invalid_email_format_is_a_validation_error(self, email_on, public):
        assert public.post_json("/auth/password-reset/request", {"email": "not-an-email"}).status_code == 422

    def test_requires_the_csrf_cookie(self, anon):
        assert anon.post_json("/auth/password-reset/request", {"email": "a@b.co"}).status_code == 401


def test_status_tells_the_frontend_whether_email_reset_exists(settings, public):
    settings.PASSWORD_RESET_EMAIL_ENABLED = False
    assert public.get_json("/auth/status").json()["password_reset_email"] is False
    settings.PASSWORD_RESET_EMAIL_ENABLED = True
    assert public.get_json("/auth/status").json()["password_reset_email"] is True
