"""Models for the English school. Set AUTH_USER_MODEL = "school.User"."""
from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Lower
from django.utils import timezone


class Role(models.TextChoices):
    STUDENT = "student"
    TEACHER = "teacher"
    ADMIN = "admin"


class Mode(models.TextChoices):
    PRIVATE = "private"
    GROUP = "group"


class Timestamped(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


def person(related_name, role=None, **kwargs):
    """Foreign key to a user, optionally limited to one role in forms."""
    if role:
        kwargs["limit_choices_to"] = {"role": role}
    return models.ForeignKey("school.User", models.PROTECT,
                             related_name=related_name, **kwargs)


def money(**kwargs):
    return models.DecimalField(max_digits=10, decimal_places=2, **kwargs)


def check(name, condition):
    return models.CheckConstraint(condition=condition, name=name)


def unique(name, *fields, **kwargs):
    return models.UniqueConstraint(fields=fields, name=name, **kwargs)


# People -------------------------------------------------------------------
class UserManager(BaseUserManager):
    def create_user(self, email, password=None, **extra):
        if not email:
            raise ValueError("Email is required")
        user = self.model(email=self.normalize_email(email).lower(), **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra):
        extra["role"] = Role.ADMIN
        return self.create_user(email, password, **extra)


class User(AbstractBaseUser, Timestamped):
    last_login = None
    password = models.CharField(max_length=128, db_column="password_digest")
    full_name = models.TextField()
    email = models.EmailField(unique=True)
    phone = models.TextField(null=True, blank=True)
    role = models.CharField(max_length=10, choices=Role.choices)
    telegram_chat_id = models.TextField(null=True, blank=True, unique=True)
    time_zone = models.TextField(default="Africa/Addis_Ababa")
    is_active = models.BooleanField(default=True, db_column="active")

    objects = UserManager()
    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["full_name"]

    class Meta:
        db_table = "users"
        constraints = [
            models.UniqueConstraint(Lower("email"), name="users_email_unique"),
            check("users_role", Q(role__in=Role.values)),
        ]

    # Django admin access: school admins only
    @property
    def is_staff(self):
        return self.role == Role.ADMIN

    def has_perm(self, perm, obj=None):
        return self.is_active and self.is_staff

    def has_module_perms(self, app_label):
        return self.is_active and self.is_staff

    def __str__(self):
        return self.full_name


class TeacherProfile(Timestamped):
    user = models.OneToOneField(User, models.CASCADE, related_name="teacher_profile",
                                limit_choices_to={"role": Role.TEACHER})
    rate_per_lesson = money()
    payout_account = models.TextField(null=True, blank=True)

    class Meta:
        db_table = "teacher_profiles"
        constraints = [check("teacher_rate_positive", Q(rate_per_lesson__gte=0))]


# Courses and enrollment ---------------------------------------------------
class Course(Timestamped):
    title = models.TextField()
    level = models.TextField()
    private_monthly_price = money()
    group_monthly_price = money()

    class Meta:
        db_table = "courses"
        constraints = [check("course_prices_positive",
                             Q(private_monthly_price__gte=0, group_monthly_price__gte=0))]

    def __str__(self):
        return f"{self.title} ({self.level})"


class ClassGroup(Timestamped):
    course = models.ForeignKey(Course, models.PROTECT, related_name="class_groups")
    teacher = person("classes_taught", Role.TEACHER)
    name = models.TextField()
    mode = models.CharField(max_length=10, choices=Mode.choices)
    capacity = models.PositiveIntegerField()
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)

    class Meta:
        db_table = "class_groups"
        constraints = [
            check("class_mode", Q(mode__in=Mode.values)),
            check("class_capacity_positive", Q(capacity__gt=0)),
            check("private_has_one_seat", ~Q(mode=Mode.PRIVATE) | Q(capacity=1)),
            check("class_dates", Q(end_date__isnull=True) | Q(end_date__gte=F("start_date"))),
        ]

    def __str__(self):
        return self.name


class Evaluation(Timestamped):
    student = person("evaluations", Role.STUDENT)
    evaluator = person("evaluations_given")
    score = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    level = models.TextField(null=True, blank=True)
    notes = models.TextField(null=True, blank=True)
    evaluated_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "evaluations"
        constraints = [check("evaluation_score", Q(score__gte=0))]


class Enrollment(Timestamped):
    class Status(models.TextChoices):
        ACTIVE = "active"
        COMPLETED = "completed"
        CANCELLED = "cancelled"

    class_group = models.ForeignKey(ClassGroup, models.PROTECT, related_name="enrollments")
    student = person("enrollments", Role.STUDENT)
    starts_on = models.DateField()
    ends_on = models.DateField()
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)

    class Meta:
        db_table = "enrollments"
        constraints = [
            unique("one_enrollment_per_start", "class_group", "student", "starts_on"),
            check("enrollment_status", Q(status__in=["active", "completed", "cancelled"])),
            check("enrollment_dates", Q(ends_on__gte=F("starts_on"))),
        ]

    def current_day(self, on=None):
        """Return (class days reached, total class days) for this month."""
        lessons = self.class_group.lessons.exclude(status=Lesson.Status.CANCELLED).filter(
            starts_at__date__range=(self.starts_on, self.ends_on))
        reached = lessons.filter(starts_at__date__lte=on or timezone.localdate())
        return reached.count(), lessons.count()


class EnrollmentRequest(Timestamped):
    class Type(models.TextChoices):
        SIGNUP = "signup"
        CHANGE = "change"

    class Status(models.TextChoices):
        PENDING = "pending"
        APPROVED = "approved"
        REJECTED = "rejected"

    student = person("enrollment_requests", Role.STUDENT)
    enrollment = models.ForeignKey(Enrollment, models.PROTECT, null=True, blank=True,
                                   related_name="requests")
    course = models.ForeignKey(Course, models.PROTECT, related_name="requests")
    request_type = models.CharField(max_length=10, choices=Type.choices)
    requested_mode = models.CharField(max_length=10, choices=Mode.choices)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    reviewed_by = person("requests_reviewed", Role.ADMIN, null=True, blank=True,
                         db_column="reviewed_by")
    reviewed_at = models.DateTimeField(null=True, blank=True)
    reason = models.TextField(null=True, blank=True)

    class Meta:
        db_table = "enrollment_requests"
        constraints = [
            check("request_type_valid", Q(request_type__in=["signup", "change"])),
            check("request_mode_valid", Q(requested_mode__in=Mode.values)),
            check("request_status_valid",
                  Q(status__in=["pending", "approved", "rejected"])),
            check("change_needs_enrollment",
                  ~Q(request_type="change") | Q(enrollment__isnull=False)),
            check("review_recorded", Q(status="pending") |
                  Q(reviewed_by__isnull=False, reviewed_at__isnull=False)),
            unique("one_pending_request", "student", "course",
                   condition=Q(status="pending")),
        ]


# Money --------------------------------------------------------------------
class Payment(Timestamped):
    class Status(models.TextChoices):
        PENDING = "pending"
        VERIFIED = "verified"
        REJECTED = "rejected"

    enrollment = models.ForeignKey(Enrollment, models.PROTECT, related_name="payments")
    verified_by = person("payments_verified", Role.ADMIN, null=True, blank=True,
                         db_column="verified_by")
    amount = money()
    method = models.TextField()
    reference = models.TextField(null=True, blank=True, unique=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    paid_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "payments"
        constraints = [
            check("payment_amount_positive", Q(amount__gt=0)),
            check("payment_status", Q(status__in=["pending", "verified", "rejected"])),
            check("verified_payment_complete", ~Q(status="verified") |
                  Q(verified_by__isnull=False, paid_at__isnull=False)),
        ]


class TeacherPayout(Timestamped):
    class Status(models.TextChoices):
        PENDING = "pending"
        PAID = "paid"

    teacher = person("payouts", Role.TEACHER)
    paid_by = person("payouts_made", Role.ADMIN, null=True, blank=True, db_column="paid_by")
    period_start = models.DateField()
    period_end = models.DateField()
    total_amount = money()
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    paid_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "teacher_payouts"
        constraints = [
            unique("one_payout_per_period", "teacher", "period_start", "period_end"),
            check("payout_total", Q(total_amount__gte=0)),
            check("payout_period", Q(period_end__gte=F("period_start"))),
            check("payout_status", Q(status__in=["pending", "paid"])),
            check("paid_payout_complete", ~Q(status="paid") |
                  Q(paid_by__isnull=False, paid_at__isnull=False)),
        ]


# Lessons and tracking -----------------------------------------------------
class Lesson(Timestamped):
    class Status(models.TextChoices):
        SCHEDULED = "scheduled"
        COMPLETED = "completed"
        CANCELLED = "cancelled"

    class_group = models.ForeignKey(ClassGroup, models.PROTECT, related_name="lessons")
    payout = models.ForeignKey(TeacherPayout, models.PROTECT, null=True, blank=True,
                               related_name="lessons")
    starts_at = models.DateTimeField()
    duration_minutes = models.PositiveIntegerField()
    meet_url = models.URLField(null=True, blank=True)
    teacher_fee = money(default=0)
    status = models.CharField(max_length=10, choices=Status.choices,
                              default=Status.SCHEDULED)

    class Meta:
        db_table = "lessons"
        constraints = [
            unique("one_lesson_per_time", "class_group", "starts_at"),
            check("lesson_duration", Q(duration_minutes__gt=0)),
            check("lesson_fee", Q(teacher_fee__gte=0)),
            check("lesson_status", Q(status__in=["scheduled", "completed", "cancelled"])),
            check("only_completed_paid", Q(payout__isnull=True) | Q(status="completed")),
        ]
        indexes = [models.Index(fields=["starts_at"], condition=Q(status="scheduled"),
                                name="lessons_upcoming")]


class SessionLog(Timestamped):
    class Source(models.TextChoices):
        APP = "app"
        MEET_API = "meet_api"

    lesson = models.ForeignKey(Lesson, models.PROTECT, related_name="session_logs")
    user = person("session_logs")
    joined_at = models.DateTimeField(default=timezone.now)
    left_at = models.DateTimeField(null=True, blank=True)
    source = models.CharField(max_length=10, choices=Source.choices, default=Source.APP)

    class Meta:
        db_table = "session_logs"
        constraints = [
            check("session_source", Q(source__in=["app", "meet_api"])),
            check("left_after_join",
                  Q(left_at__isnull=True) | Q(left_at__gte=F("joined_at"))),
        ]


class Attendance(Timestamped):
    class Status(models.TextChoices):
        PRESENT = "present"
        LATE = "late"
        ABSENT = "absent"
        EXCUSED = "excused"

    lesson = models.ForeignKey(Lesson, models.PROTECT, related_name="attendance")
    student = person("attendance", Role.STUDENT)
    status = models.CharField(max_length=10, choices=Status.choices)

    class Meta:
        db_table = "attendance"
        constraints = [
            unique("one_attendance", "lesson", "student"),
            check("attendance_status",
                  Q(status__in=["present", "late", "absent", "excused"])),
        ]


class LessonReport(Timestamped):
    lesson = models.OneToOneField(Lesson, models.PROTECT, related_name="report")
    topic_covered = models.TextField()
    homework = models.TextField(null=True, blank=True)
    notes = models.TextField(null=True, blank=True)

    class Meta:
        db_table = "lesson_reports"


class Reschedule(Timestamped):
    lesson = models.ForeignKey(Lesson, models.PROTECT, related_name="reschedules")
    requested_by = person("reschedules_requested", db_column="requested_by")
    old_starts_at = models.DateTimeField()
    new_starts_at = models.DateTimeField()
    reason = models.TextField(null=True, blank=True)

    class Meta:
        db_table = "reschedules"
        constraints = [check("new_time_differs", ~Q(new_starts_at=F("old_starts_at")))]


class Reminder(Timestamped):
    class Channel(models.TextChoices):
        TELEGRAM = "telegram"
        EMAIL = "email"
        SMS = "sms"

    class Status(models.TextChoices):
        PENDING = "pending"
        SENT = "sent"
        FAILED = "failed"

    lesson = models.ForeignKey(Lesson, models.PROTECT, related_name="reminders")
    user = person("reminders")
    lesson_starts_at = models.DateTimeField()
    channel = models.CharField(max_length=10, choices=Channel.choices,
                               default=Channel.TELEGRAM)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "reminders"
        constraints = [
            unique("one_reminder", "lesson", "user", "lesson_starts_at"),
            check("reminder_channel", Q(channel__in=["telegram", "email", "sms"])),
            check("reminder_status", Q(status__in=["pending", "sent", "failed"])),
        ]


# Progress -----------------------------------------------------------------
class Assessment(Timestamped):
    class_group = models.ForeignKey(ClassGroup, models.PROTECT, related_name="assessments")
    title = models.TextField()
    held_on = models.DateField()
    max_score = models.DecimalField(max_digits=6, decimal_places=2)

    class Meta:
        db_table = "assessments"
        constraints = [check("max_score_positive", Q(max_score__gt=0))]


class Score(Timestamped):
    assessment = models.ForeignKey(Assessment, models.PROTECT, related_name="scores")
    student = person("scores", Role.STUDENT)
    score = models.DecimalField(max_digits=6, decimal_places=2)
    remark = models.TextField(null=True, blank=True)

    class Meta:
        db_table = "scores"
        constraints = [
            unique("one_score", "assessment", "student"),
            check("score_positive", Q(score__gte=0)),
        ]

    def clean(self):
        if self.assessment_id and self.score is not None \
                and self.score > self.assessment.max_score:
            raise ValidationError({"score": "Score is higher than the maximum."})


# Comments -----------------------------------------------------------------
class Comment(Timestamped):
    class Recipient(models.TextChoices):
        TEACHER = "teacher"
        MANAGEMENT = "management"

    class Status(models.TextChoices):
        OPEN = "open"
        ANSWERED = "answered"
        CLOSED = "closed"

    author = person("comments_written")
    recipient_type = models.CharField(max_length=10, choices=Recipient.choices)
    teacher = person("comments_received", Role.TEACHER, null=True, blank=True)
    lesson = models.ForeignKey(Lesson, models.PROTECT, null=True, blank=True,
                               related_name="comments")
    body = models.TextField()
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OPEN)
    reply = models.TextField(null=True, blank=True)
    replied_by = person("comment_replies", null=True, blank=True, db_column="replied_by")
    replied_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "comments"
        constraints = [
            check("comment_recipient", Q(recipient_type__in=["teacher", "management"])),
            check("comment_status", Q(status__in=["open", "answered", "closed"])),
            check("teacher_comment_has_teacher",
                  Q(recipient_type="teacher", teacher__isnull=False) |
                  Q(recipient_type="management", teacher__isnull=True)),
            check("comment_not_blank", ~Q(body__regex=r"^\s*$")),
        ]
