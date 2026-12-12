from django.contrib.auth import login as django_login
from django.contrib.auth import logout as django_logout
from django.http import HttpRequest
from django.middleware.csrf import get_token
from ninja import Router, Schema, Status
from ninja.errors import HttpError
from ninja.security import APIKeyCookie, django_auth

from . import services
from .models import Household, Invitation, JoinRequest, JoinStatus, PasswordReset, User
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
    join_code: str | None = None  # visible des admins seulement


class HouseholdCreateIn(Schema):
    name: str = ""
    people_count: int = 1


class JoinIn(Schema):
    code: str


class MyJoinRequest(Schema):
    id: int
    household_name: str
    status: str
    created_at: str


class JoinRequestOut(Schema):
    id: int
    name: str
    email: str
    created_at: str


class JoinDecision(Schema):
    accept: bool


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
    emailed: bool = False  # le lien est aussi parti par e-mail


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
    return request.household  # garanti par l'authentification par foyer (apps.core.tenancy)


def _require_admin(request) -> Household:
    h = _household(request)
    if not request.user.is_household_admin:
        raise HttpError(403, "Admins only.")
    return h


def _household_out(h: Household, user: User) -> HouseholdOut:
    return HouseholdOut(
        id=h.id, name=h.name, people_count=h.people_count, onboarded=h.onboarded,
        join_code=h.join_code if user.is_household_admin else None,
    )  # fmt: skip


def _base_url(request) -> str:
    return request.build_absolute_uri("/")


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
        "initialized": User.objects.exists(),  # en multi-foyer, des comptes peuvent exister avant tout foyer
        "open_signup": settings.ALLOW_OPEN_SIGNUP or settings.MULTI_HOUSEHOLD,
        "multi_household": settings.MULTI_HOUSEHOLD,
        "can_create_household": services.can_create_household(),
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


@router.post("/auth/logout", auth=django_auth, response=Detail)
def logout(request):
    django_logout(request)
    return {"detail": "ok"}


@router.get("/me", auth=django_auth, response=UserOut)
def me(request):
    return _user_out(request.user)


@router.patch("/me", auth=django_auth, response=UserOut)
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


@router.post("/me/password", auth=django_auth, response=Detail)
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


# ───────── Sans foyer : créer le sien ou demander à en rejoindre un ─────────
@router.post("/households", auth=django_auth, response={201: HouseholdOut, 403: Detail, 409: Detail})
def create_household(request, data: HouseholdCreateIn):
    h = services.create_household(user=request.user, name=data.name, people_count=data.people_count)
    return Status(201, _household_out(h, request.user))


@router.post("/households/join", auth=django_auth, response={201: MyJoinRequest, 404: Detail, 409: Detail})
def join_household(request, data: JoinIn):
    req = services.request_join(user=request.user, code=data.code, base_url=_base_url(request))
    return Status(201, _my_request(req))


def _my_request(req: JoinRequest) -> MyJoinRequest:
    return MyJoinRequest(id=req.id, household_name=req.household.name, status=req.status, created_at=req.created_at.isoformat())


@router.get("/households/join", auth=django_auth, response={200: MyJoinRequest, 404: Detail})
def my_join_request(request):
    req = services.pending_request(request.user)
    if req is None:
        raise HttpError(404, "No pending request.")
    return _my_request(req)


@router.delete("/households/join", auth=django_auth, response={204: None})
def cancel_join_request(request):
    services.cancel_join(user=request.user)
    return Status(204, None)


# ───────── Foyer ─────────
@router.get("/household", response=HouseholdOut)
def get_household(request):
    return _household_out(_household(request), request.user)


@router.post("/household/join-code", response=HouseholdOut)
def new_join_code(request):
    """Nouveau code : l'ancien ne permet plus de demander à rejoindre."""
    h = services.regenerate_code(_require_admin(request))
    return _household_out(h, request.user)


@router.get("/household/join-requests", response=list[JoinRequestOut])
def join_requests(request):
    h = _require_admin(request)
    rows = h.join_requests.select_related("user").filter(status=JoinStatus.PENDING)
    return [JoinRequestOut(id=r.id, name=r.user.name, email=r.user.email, created_at=r.created_at.isoformat()) for r in rows]


@router.post("/household/join-requests/{request_id}", response={200: Detail, 404: Detail, 409: Detail})
def decide_join_request(request, request_id: int, data: JoinDecision):
    h = _require_admin(request)
    services.decide_join(household=h, actor=request.user, request_id=request_id, accept=data.accept, base_url=_base_url(request))
    return {"detail": "ok"}


@router.put("/household", response=HouseholdOut)
def update_household(request, data: HouseholdIn):
    h = _require_admin(request)
    if not data.name.strip():
        raise HttpError(422, "A name is required.")
    h.name, h.people_count = data.name.strip(), max(1, data.people_count)
    h.save(update_fields=["name", "people_count"])
    return _household_out(h, request.user)


@router.post("/household/onboarded", response=HouseholdOut)
def complete_onboarding(request):
    h = _require_admin(request)
    h.onboarded = True
    h.save(update_fields=["onboarded"])
    return _household_out(h, request.user)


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
        inv, token, sent = services.invite(household=h, actor=request.user, email=data.email, role=data.role, base_url=_base_url(request))
    except ServiceError as e:
        _fail(e)
    return Status(201, {**_invite_out(inv), "token": token, "emailed": sent})


@router.delete("/household/invitations/{invitation_id}", response={204: None})
def revoke_invitation(request, invitation_id: int):
    h = _require_admin(request)
    deleted, _ = h.invitations.filter(id=invitation_id).delete()
    if not deleted:
        raise HttpError(404, "Invitation not found.")
    return Status(204, None)
