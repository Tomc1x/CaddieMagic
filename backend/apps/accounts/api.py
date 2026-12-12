from django.contrib.auth import login as django_login
from django.contrib.auth import logout as django_logout
from django.http import HttpRequest
from django.middleware.csrf import get_token
from ninja import Router, Schema, Status
from ninja.errors import HttpError
from ninja.security import APIKeyCookie

from . import services
from .models import Household, Invitation, PasswordReset, User
from .services import ServiceError

router = Router(tags=["accounts"])


class CsrfCheck(APIKeyCookie):
    """Exige le jeton CSRF sur les routes publiques (connexion, inscription).

    Le client appelle d'abord `GET /auth/csrf` (pose le cookie), puis renvoie
    sa valeur dans l'en-tête `X-CSRFToken`.
    """

    param_name = "csrftoken"

    def authenticate(self, request: HttpRequest, key: str | None):
        return key


# ───────── Schémas ─────────
class SignupIn(Schema):
    name: str
    email: str
    password: str
    language: str = "en"
    invite_token: str | None = None


class LoginIn(Schema):
    email: str
    password: str


class UserOut(Schema):
    id: int
    email: str
    name: str
    role: str
    language: str
    household_id: int | None
    household_onboarded: bool | None = None


class ProfileIn(Schema):
    name: str | None = None
    language: str | None = None


class PasswordIn(Schema):
    current: str
    new: str


class HouseholdOut(Schema):
    id: int
    name: str
    people_count: int
    onboarded: bool


class InvitationInfo(Schema):
    email: str
    role: str
    household_name: str


class HouseholdIn(Schema):
    name: str
    people_count: int = 1


class MemberOut(Schema):
    id: int
    name: str
    email: str
    role: str
    is_you: bool = False


class RoleIn(Schema):
    role: str


class InviteIn(Schema):
    email: str
    role: str = "member"


class InviteOut(Schema):
    id: int
    email: str
    role: str
    expires_at: str
    accepted: bool


class InviteCreated(InviteOut):
    token: str  # affiché une seule fois ; l'admin transmet le lien d'inscription


class Detail(Schema):
    detail: str
    errors: list[str] = []


# ───────── Aides ─────────
def _fail(e: ServiceError):
    """Relance l'erreur métier : un gestionnaire (config/api.py) la renvoie en `{detail, errors}`."""
    raise e


def _user_out(u: User) -> UserOut:
    return UserOut(
        id=u.id,
        email=u.email,
        name=u.name,
        role=u.role,
        language=u.language,
        household_id=u.household_id,
        household_onboarded=u.household.onboarded if u.household_id else None,
    )


def _household(request) -> Household:
    h = request.user.household
    if h is None:
        raise HttpError(404, "No household.")
    return h


def _require_admin(request) -> Household:
    h = _household(request)
    if not request.user.is_household_admin:
        raise HttpError(403, "Admins only.")
    return h


def _invite_out(i: Invitation) -> dict:
    return {"id": i.id, "email": i.email, "role": i.role, "expires_at": i.expires_at.isoformat(), "accepted": i.accepted_at is not None}


# ───────── Authentification ─────────
@router.get("/auth/csrf", auth=None, response=Detail)
def csrf(request):
    """Pose le cookie CSRF (à appeler avant la première requête d'écriture)."""
    get_token(request)
    return {"detail": "ok"}


@router.get("/auth/status", auth=None)
def instance_status(request):
    """Permet à l'interface de savoir s'il faut afficher l'amorçage (aucun compte) ou la connexion."""
    from django.conf import settings

    return {
        "initialized": Household.objects.exists(),
        "open_signup": settings.ALLOW_OPEN_SIGNUP,
        "password_reset_email": settings.PASSWORD_RESET_EMAIL_ENABLED,
    }


@router.get("/auth/invitation", auth=None, response={200: InvitationInfo, 404: Detail})
def invitation_info(request, token: str):
    """Permet à la page d'inscription de pré-remplir l'e-mail d'une invitation valide."""
    inv = Invitation.find_valid(token)
    if inv is None:
        raise HttpError(404, "This invitation is invalid or has expired.")
    return {"email": inv.email, "role": inv.role, "household_name": inv.household.name}


@router.post("/auth/signup", auth=CsrfCheck(), response={201: UserOut, 403: Detail, 409: Detail, 422: Detail})
def signup(request, data: SignupIn):
    try:
        user = services.signup(
            name=data.name, email=data.email, password=data.password, language=data.language, invite_token=data.invite_token
        )
    except ServiceError as e:
        _fail(e)
    django_login(request, user, backend="django.contrib.auth.backends.ModelBackend")
    return Status(201, _user_out(user))


@router.post("/auth/login", auth=CsrfCheck(), response={200: UserOut, 401: Detail, 429: Detail})
def login(request, data: LoginIn):
    try:
        user = services.login(request=request, email=data.email, password=data.password)
    except ServiceError as e:
        _fail(e)
    django_login(request, user)
    return _user_out(user)


@router.post("/auth/logout", response=Detail)
def logout(request):
    django_logout(request)
    return {"detail": "ok"}


@router.get("/me", response=UserOut)
def me(request):
    return _user_out(request.user)


@router.patch("/me", response=UserOut)
def update_me(request, data: ProfileIn):
    u: User = request.user
    if data.name is not None:
        u.name = data.name.strip()
    if data.language is not None:
        if data.language not in {"en", "fr"}:
            raise HttpError(422, "Unsupported language.")
        u.language = data.language
    u.save(update_fields=["name", "language"])
    return _user_out(u)


@router.post("/me/password", response=Detail)
def change_password(request, data: PasswordIn):
    u: User = request.user
    if not u.check_password(data.current):
        raise HttpError(403, "Current password is incorrect.")
    try:
        services._check_password(data.new, u)
    except ServiceError as e:
        _fail(e)
    u.set_password(data.new)
    u.save(update_fields=["password"])
    django_login(request, u)  # garde la session active après le changement
    return {"detail": "ok"}


# ───────── Foyer ─────────
@router.get("/household", response=HouseholdOut)
def get_household(request):
    return _household(request)


@router.put("/household", response=HouseholdOut)
def update_household(request, data: HouseholdIn):
    h = _require_admin(request)
    if not data.name.strip():
        raise HttpError(422, "A name is required.")
    h.name, h.people_count = data.name.strip(), max(1, data.people_count)
    h.save(update_fields=["name", "people_count"])
    return h


@router.post("/household/onboarded", response=HouseholdOut)
def complete_onboarding(request):
    h = _require_admin(request)
    h.onboarded = True
    h.save(update_fields=["onboarded"])
    return h


class ResetIssued(Schema):
    token: str  # affiché une seule fois ; l'admin transmet le lien
    expires_at: str


class ResetRequestIn(Schema):
    email: str


class ResetConfirmIn(Schema):
    token: str
    password: str


class ResetInfo(Schema):
    email: str


@router.post("/household/members/{member_id}/password-reset", response={201: ResetIssued})
def issue_password_reset(request, member_id: int):
    h = _require_admin(request)
    target = h.members.filter(id=member_id).first()
    if target is None:
        raise HttpError(404, "Member not found.")
    reset, token = services.issue_reset_for_member(household=h, actor=request.user, target=target)
    return Status(201, {"token": token, "expires_at": reset.expires_at.isoformat()})


@router.get("/auth/password-reset", auth=None, response={200: ResetInfo, 404: Detail})
def password_reset_info(request, token: str):
    """Permet à la page de réinitialisation de vérifier le lien avant d'afficher le formulaire."""
    reset = PasswordReset.find_valid(token)
    if reset is None:
        raise HttpError(404, "This reset link is invalid or has expired.")
    return {"email": reset.user.email}


@router.post("/auth/password-reset/request", auth=CsrfCheck(), response={202: Detail, 422: Detail})
def password_reset_request(request, data: ResetRequestIn):
    """Réponse identique que l'adresse existe ou non (pas d'énumération des comptes)."""
    services.request_reset_by_email(email=data.email, base_url=request.build_absolute_uri("/"))
    return Status(202, {"detail": "ok"})


@router.post("/auth/password-reset/confirm", auth=CsrfCheck(), response={200: Detail, 404: Detail, 422: Detail})
def password_reset_confirm(request, data: ResetConfirmIn):
    services.confirm_reset(token=data.token, password=data.password)
    return {"detail": "ok"}


@router.get("/household/members", response=list[MemberOut])
def members(request):
    h = _household(request)
    return [MemberOut(id=m.id, name=m.name, email=m.email, role=m.role, is_you=m.id == request.user.id) for m in h.members.all()]


@router.patch("/household/members/{member_id}", response=MemberOut)
def set_member_role(request, member_id: int, data: RoleIn):
    h = _require_admin(request)
    target = h.members.filter(id=member_id).first()
    if target is None:
        raise HttpError(404, "Member not found.")
    try:
        target = services.change_role(household=h, target=target, role=data.role)
    except ServiceError as e:
        _fail(e)
    return MemberOut(id=target.id, name=target.name, email=target.email, role=target.role, is_you=target.id == request.user.id)


@router.delete("/household/members/{member_id}", response={204: None})
def delete_member(request, member_id: int):
    h = _require_admin(request)
    target = h.members.filter(id=member_id).first()
    if target is None:
        raise HttpError(404, "Member not found.")
    try:
        services.remove_member(household=h, actor=request.user, target=target)
    except ServiceError as e:
        _fail(e)
    return Status(204, None)


@router.get("/household/invitations", response=list[InviteOut])
def list_invitations(request):
    h = _require_admin(request)
    return [_invite_out(i) for i in h.invitations.filter(accepted_at__isnull=True)]


@router.post("/household/invitations", response={201: InviteCreated})
def create_invitation(request, data: InviteIn):
    h = _require_admin(request)
    try:
        inv, token = services.invite(household=h, actor=request.user, email=data.email, role=data.role)
    except ServiceError as e:
        _fail(e)
    return Status(201, {**_invite_out(inv), "token": token})


@router.delete("/household/invitations/{invitation_id}", response={204: None})
def revoke_invitation(request, invitation_id: int):
    h = _require_admin(request)
    deleted, _ = h.invitations.filter(id=invitation_id).delete()
    if not deleted:
        raise HttpError(404, "Invitation not found.")
    return Status(204, None)
