# ruff: noqa: DJ012
import hashlib
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone


class Role(models.TextChoices):
    ADMIN = "admin", "Admin"
    MEMBER = "member", "Member"


class Household(models.Model):
    """Le foyer de l'instance. Une instance = un foyer : une seule ligne est autorisée."""

    name = models.CharField(max_length=120, default="My household")
    people_count = models.PositiveSmallIntegerField(default=1)
    onboarded = models.BooleanField(default=False)  # l'admin a terminé le parcours de premier lancement
    monthly_budget = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    habits = models.JSONField(default=dict, blank=True)  # repas à la maison, jours de courses, portions
    created_at = models.DateTimeField(auto_now_add=True)

    def save(self, *args, **kwargs):
        if self._state.adding and Household.objects.exists():
            raise ValidationError("This instance already has a household.")
        super().save(*args, **kwargs)

    @classmethod
    def get_solo(cls) -> "Household | None":
        return cls.objects.first()

    def __str__(self) -> str:
        return self.name


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, email: str, password: str | None = None, **extra):
        if not email:
            raise ValueError("An email address is required.")
        user = self.model(email=self.normalize_email(email).lower(), **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email: str, password: str | None = None, **extra):
        extra.setdefault("is_staff", True)
        extra.setdefault("is_superuser", True)
        extra.setdefault("role", Role.ADMIN)
        return self.create_user(email, password, **extra)


class User(AbstractBaseUser, PermissionsMixin):
    email = models.EmailField(unique=True)
    name = models.CharField(max_length=120, blank=True)
    household = models.ForeignKey(Household, null=True, blank=True, on_delete=models.SET_NULL, related_name="members")
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.MEMBER)
    language = models.CharField(max_length=2, choices=[("en", "English"), ("fr", "Français")], default="en")
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    date_joined = models.DateTimeField(default=timezone.now)

    objects = UserManager()
    USERNAME_FIELD = "email"
    REQUIRED_FIELDS: list[str] = []

    class Meta:
        ordering = ["date_joined"]

    @property
    def is_household_admin(self) -> bool:
        return self.role == Role.ADMIN

    def __str__(self) -> str:
        return self.email


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class Invitation(models.Model):
    """Invitation à rejoindre le foyer. Le jeton n'est jamais stocké en clair."""

    household = models.ForeignKey(Household, on_delete=models.CASCADE, related_name="invitations")
    email = models.EmailField()
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.MEMBER)
    token_hash = models.CharField(max_length=64, unique=True)
    invited_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    accepted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    @classmethod
    def issue(cls, *, household: Household, email: str, role: str, invited_by: "User") -> tuple["Invitation", str]:
        """Crée l'invitation et renvoie (invitation, jeton en clair). Le jeton n'est montré qu'une fois."""
        token = secrets.token_urlsafe(32)
        inv = cls.objects.create(
            household=household,
            email=email.lower(),
            role=role,
            token_hash=hash_token(token),
            invited_by=invited_by,
            expires_at=timezone.now() + timedelta(days=settings.INVITATION_TTL_DAYS),
        )
        return inv, token

    @classmethod
    def find_valid(cls, token: str) -> "Invitation | None":
        inv = cls.objects.filter(token_hash=hash_token(token), accepted_at__isnull=True, expires_at__gt=timezone.now()).first()
        return inv

    def __str__(self) -> str:
        return f"{self.email} → {self.household}"


class PasswordReset(models.Model):
    """Lien de réinitialisation de mot de passe, à usage unique. Le jeton n'est jamais stocké en clair."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="password_resets")
    token_hash = models.CharField(max_length=64, unique=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)

    @classmethod
    def issue(cls, *, user: User, ttl: timedelta, created_by: User | None = None) -> tuple["PasswordReset", str]:
        """Remplace les liens non utilisés de cet utilisateur et renvoie (lien, jeton en clair)."""
        cls.objects.filter(user=user, used_at__isnull=True).delete()
        token = secrets.token_urlsafe(32)
        obj = cls.objects.create(user=user, token_hash=hash_token(token), created_by=created_by, expires_at=timezone.now() + ttl)
        return obj, token

    @classmethod
    def find_valid(cls, token: str) -> "PasswordReset | None":
        return (
            cls.objects.select_related("user")
            .filter(token_hash=hash_token(token), used_at__isnull=True, expires_at__gt=timezone.now(), user__is_active=True)
            .first()
        )

    def __str__(self) -> str:
        return f"reset for {self.user}"
