/* ==========================================================================
   Gursha English — Multi-Page Vanilla JavaScript Controller
   Each HTML template sets <body data-page="..."> and this script hydrates
   only that page's controls while persisting shared state in localStorage.
   ========================================================================== */
(function (global) {
  'use strict';

  var Store = global.GurshaStore;
  if (!Store) return;

  var state = Store.loadState();

  // Page-local UI states
  var onboardingStep = 1;
  var selectedCourse = state.student.course;
  var selectedMode = state.student.mode;
  var selectedSlot = Store.EVALUATION_SLOTS[0];
  var historyFilter = 'all';
  var historySearch = '';
  var targetRescheduleId = 'ts-2';
  var activeReportId = 'ts-3';
  var absentRoster = ['Abel M.'];
  var activeTeacherId =
    (global.sessionStorage && global.sessionStorage.getItem('gursha_active_teacher')) ||
    (state.teachers[0] ? state.teachers[0].id : 'tch-1');
  var teacherRosterFilter = 'all';
  var teacherStudentSearch = '';
  var adminSearch = '';
  var approvalFilter = 'all';
  var lessonPlanFilter = 'all';
  var inboxFilter = 'all';
  var micOn = true;
  var camOn = true;
  var activeMeetInfo = null;
  var toastTimer = null;

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getInitials(name) {
    return String(name || 'GE')
      .trim()
      .split(/\s+/)
      .map(function (n) {
        return n[0] || '';
      })
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }

  function qs(selector, root) {
    return (root || document).querySelector(selector);
  }

  function qsa(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function persist() {
    Store.saveState(state);
  }

  function showToast(msg) {
    var banner = qs('#toast-banner');
    var label = qs('#toast-message');
    if (!banner || !label) return;
    label.textContent = msg;
    banner.hidden = false;
    if (toastTimer) global.clearTimeout(toastTimer);
    toastTimer = global.setTimeout(function () {
      banner.hidden = true;
    }, 3600);
  }

  function formatReadableTime(t24) {
    if (!t24 || t24.indexOf(':') === -1) return t24 || '4:00 PM EAT';
    var parts = t24.split(':');
    var h = parseInt(parts[0], 10);
    var m = parts[1];
    var suffix = h >= 12 ? 'PM' : 'AM';
    var h12 = h % 12;
    if (h12 === 0) h12 = 12;
    return h12 + ':' + m + ' ' + suffix + ' EAT';
  }

  function renderRescheduleCard(res, viewerRole) {
    var statusBadgeClass =
      res.status === 'Confirmed'
        ? 'badge-success'
        : res.status === 'Declined'
        ? 'badge-error'
        : 'badge-warning';

    var canRespond =
      (viewerRole === 'student' && res.status === 'Pending Student Response') ||
      (viewerRole === 'teacher' && res.status === 'Pending Teacher Response');

    var historyItems = (res.history || [])
      .map(function (h) {
        return (
          '<div class="reschedule-timeline__item">' +
          '<strong>' +
          escapeHtml(h.actor) +
          ' (' +
          escapeHtml(h.role) +
          ')</strong> · ' +
          escapeHtml(h.action) +
          ' <span style="color:var(--outline);">(' +
          escapeHtml(h.timestamp) +
          ')</span>' +
          (h.note ? '<div style="margin-top:2px;">"' + escapeHtml(h.note) + '"</div>' : '') +
          '</div>'
        );
      })
      .join('');

    return (
      '<article class="reschedule-card">' +
      '<div class="summary-row" style="align-items:flex-start;flex-wrap:wrap;gap:6px;">' +
      '<div class="stack-xs">' +
      '<strong style="font-size:13px;">' +
      escapeHtml(res.classTitle) +
      '</strong>' +
      '<span style="font-family:var(--font-mono);font-size:11px;color:var(--primary);">' +
      escapeHtml(res.originalDateTime) +
      ' &rarr; ' +
      escapeHtml(res.requestedDate) +
      ' • ' +
      escapeHtml(formatReadableTime(res.requestedTime)) +
      '</span>' +
      '</div>' +
      '<span class="badge ' +
      statusBadgeClass +
      '">' +
      escapeHtml(res.status) +
      '</span>' +
      '</div>' +
      '<div class="reschedule-timeline">' +
      historyItems +
      '</div>' +
      (canRespond
        ? '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
          '<button type="button" class="btn btn-primary btn-sm" data-res-action="confirm" data-res-id="' +
          escapeHtml(res.id) +
          '" data-res-actor-role="' +
          escapeHtml(viewerRole) +
          '">' +
          (viewerRole === 'teacher' ? 'Accept & Record' : 'Confirm New Time') +
          '</button>' +
          '<button type="button" class="btn btn-danger-outline btn-sm" data-res-action="decline" data-res-id="' +
          escapeHtml(res.id) +
          '" data-res-actor-role="' +
          escapeHtml(viewerRole) +
          '">Decline</button>' +
          '</div>'
        : '') +
      '</article>'
    );
  }

  // --------------------------------------------------------------------------
  // Live Google Meet Modal
  // --------------------------------------------------------------------------
  function openMeetModal(info) {
    activeMeetInfo = info;
    micOn = true;
    camOn = true;
    var modal = qs('#live-meet-modal');
    if (!modal) return;

    var initials = getInitials(info.teacherName || 'DT');
    qs('#meet-modal-title').textContent = info.title;
    qs('#meet-modal-time').textContent = 'Google Meet • ' + info.timeLabel;
    qs('#meet-modal-initials').textContent = initials;
    qs('#meet-modal-host-text').textContent =
      info.role === 'teacher'
        ? 'You are hosting this Google Meet room'
        : 'Teacher ' + info.teacherName + ' is in the room';
    qs('#meet-modal-code').textContent = info.meetCode;

    updateMeetControlButtons();
    modal.hidden = false;
  }

  function updateMeetControlButtons() {
    var micBtn = qs('#meet-toggle-mic');
    var camBtn = qs('#meet-toggle-cam');
    if (micBtn) {
      micBtn.textContent = micOn ? 'Mic on' : 'Mic muted';
      micBtn.classList.toggle('is-off', !micOn);
    }
    if (camBtn) {
      camBtn.textContent = camOn ? 'Camera on' : 'Camera off';
      camBtn.classList.toggle('is-off', !camOn);
    }
  }

  function closeMeetModal() {
    var modal = qs('#live-meet-modal');
    if (modal) modal.hidden = true;
    activeMeetInfo = null;
  }

  // --------------------------------------------------------------------------
  // Page 1: Login & Sign Up
  // --------------------------------------------------------------------------
  function initLoginPage() {
    qsa('[data-auth-tab]').forEach(function (tab) {
      tab.addEventListener('click', function () {
        var mode = tab.getAttribute('data-auth-tab');
        qsa('[data-auth-tab]').forEach(function (t) {
          var active = t.getAttribute('data-auth-tab') === mode;
          t.classList.toggle('is-active', active);
          t.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        var err = qs('#auth-error');
        if (err) err.hidden = true;
        qs('#form-login').hidden = mode !== 'login';
        qs('#form-signup').hidden = mode !== 'signup';
      });
    });

    var togglePassBtn = qs('#toggle-password-btn');
    if (togglePassBtn) {
      togglePassBtn.addEventListener('click', function () {
        var inp = qs('#login-password');
        if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
      });
    }

    var forgotBtn = qs('#forgot-password-btn');
    if (forgotBtn) {
      forgotBtn.addEventListener('click', function () {
        var note = qs('#forgot-note');
        if (note) note.hidden = !note.hidden;
        showToast('Password reset link sent to your Google email.');
      });
    }

    var loginForm = qs('#form-login');
    if (loginForm) {
      loginForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var idVal = (qs('#login-identifier').value || '').trim().toLowerCase();
        var errBox = qs('#auth-error');
        if (!idVal) {
          errBox.textContent = 'Enter your email, phone number, or choose a demo portal below.';
          errBox.hidden = false;
          return;
        }
        errBox.hidden = true;
        if (idVal.indexOf('dawit') !== -1 || idVal.indexOf('teacher') !== -1) {
          global.location.href = '/templates/teacher_classes.html';
        } else if (idVal.indexOf('mekdes') !== -1 || idVal.indexOf('admin') !== -1) {
          global.location.href = '/templates/admin_dashboard.html';
        } else {
          global.location.href = '/templates/student_home.html';
        }
      });
    }

    var signupForm = qs('#form-signup');
    if (signupForm) {
      signupForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var name = (qs('#signup-name').value || '').trim();
        var phone = (qs('#signup-phone').value || '').trim();
        var email = (qs('#signup-email').value || '').trim();
        var pass = qs('#signup-password').value || '';
        var errBox = qs('#auth-error');

        if (!name || !email) {
          errBox.textContent = 'Please enter your full name and Google email address.';
          errBox.hidden = false;
          return;
        }
        if (pass.length > 0 && pass.length < 8) {
          errBox.textContent = 'Password must be at least 8 characters.';
          errBox.hidden = false;
          return;
        }
        errBox.hidden = true;
        state.student.name = name;
        state.student.firstName = name.split(' ')[0] || 'Student';
        if (phone) state.student.phone = phone;
        state.student.email = email;
        state.student.teacherId = '';
        state.student.teacherName = 'Awaiting Admin Assignment';
        state.student.groupId = '';
        state.student.groupName = 'Pending placement';

        // Register student in studentsRegistry if not already present
        var exists = state.studentsRegistry.some(function (s) {
          return s.email.toLowerCase() === email.toLowerCase() || s.name.toLowerCase() === name.toLowerCase();
        });
        if (!exists) {
          state.studentsRegistry.unshift({
            id: 'stu-reg-' + Date.now(),
            name: name,
            initials: getInitials(name),
            email: email,
            phone: phone || '+251 911 00 00 00',
            course: state.student.course,
            mode: state.student.mode,
            level: 'Pending Evaluation',
            assignedTeacherId: '',
            assignedTeacherName: '',
            groupId: '',
            groupTitle: '',
            status: 'Awaiting Assignment',
          });
        }
        persist();
        global.location.href = '/templates/enrollment.html';
      });
    }
  }

  // --------------------------------------------------------------------------
  // Page 2: Student Enrollment & Course & Mode Selection
  // --------------------------------------------------------------------------
  function renderEnrollmentPage() {
    var nameInp = qs('#enroll-student-name');
    var phoneInp = qs('#enroll-student-phone');
    var emailInp = qs('#enroll-student-email');
    if (nameInp && !nameInp.dataset.hydrated) {
      nameInp.value = state.student.name;
      phoneInp.value = state.student.phone;
      emailInp.value = state.student.email;
      nameInp.dataset.hydrated = '1';
    }

    var studentLabel = qs('#onboarding-student-label');
    if (studentLabel) studentLabel.textContent = 'Student: ' + state.student.name;

    var stepLabel = qs('#onboarding-step-label');
    if (stepLabel) {
      var names = { 1: 'Course & Mode', 2: 'Student Details & Evaluation', 3: 'Confirm & Enroll' };
      stepLabel.textContent = 'Step ' + onboardingStep + ' of 3 • ' + names[onboardingStep];
    }

    [1, 2, 3].forEach(function (n) {
      var panel = qs('#onboarding-step-' + n);
      if (panel) panel.hidden = onboardingStep !== n;
    });

    var courseList = qs('#course-options-list');
    if (courseList) {
      courseList.innerHTML = Store.COURSE_OPTIONS.map(function (c) {
        var active = selectedCourse === c.id;
        return (
          '<button type="button" class="choice-card' +
          (active ? ' is-selected' : '') +
          '" data-pick-course="' +
          escapeHtml(c.id) +
          '">' +
          '<div class="stack-xs">' +
          '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
          '<span class="choice-card__title">' +
          escapeHtml(c.title) +
          '</span>' +
          (c.badge
            ? '<span style="font-size:12px;font-weight:600;color:var(--primary);">· ' +
              escapeHtml(c.badge) +
              '</span>'
            : '') +
          '</div>' +
          '<p class="choice-card__desc">' +
          escapeHtml(c.description) +
          '</p>' +
          '</div>' +
          (active
            ? '<svg class="icon" style="color:var(--primary);margin-top:2px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>'
            : '<svg class="icon" style="color:var(--outline-variant);margin-top:2px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/></svg>') +
          '</button>'
        );
      }).join('');
    }

    var modeList = qs('#mode-options-list');
    if (modeList) {
      modeList.innerHTML = Store.MODE_OPTIONS.map(function (m) {
        var active = selectedMode === m.id;
        return (
          '<button type="button" class="choice-card choice-card--col' +
          (active ? ' is-selected' : '') +
          '" data-pick-mode="' +
          escapeHtml(m.id) +
          '">' +
          '<div class="choice-card__top">' +
          '<span class="choice-card__title">' +
          escapeHtml(m.title) +
          '</span>' +
          '<span class="price-mono tabular-nums">' +
          escapeHtml(m.priceLabel) +
          '</span>' +
          '</div>' +
          '<p class="choice-card__desc">' +
          escapeHtml(m.description) +
          '</p>' +
          '</button>'
        );
      }).join('');
    }

    var evalList = qs('#eval-slots-list');
    if (evalList) {
      evalList.innerHTML = Store.EVALUATION_SLOTS.map(function (slot) {
        var active = selectedSlot === slot;
        return (
          '<button type="button" class="choice-card' +
          (active ? ' is-selected' : '') +
          '" data-pick-slot="' +
          escapeHtml(slot) +
          '">' +
          '<span style="font-family:var(--font-mono);font-size:12px;font-weight:500;">' +
          escapeHtml(slot) +
          '</span>' +
          '</button>'
        );
      }).join('');
    }

    var modeObj =
      Store.MODE_OPTIONS.filter(function (m) {
        return m.id === selectedMode;
      })[0] || Store.MODE_OPTIONS[0];
    var planText = selectedCourse + ' • ' + selectedMode;
    var priceText = modeObj.priceEtb.toLocaleString() + ' ETB';

    ['#desktop-summary-plan', '#mobile-summary-plan'].forEach(function (sel) {
      var el = qs(sel);
      if (el) el.textContent = planText;
    });
    ['#desktop-summary-price', '#mobile-summary-price'].forEach(function (sel) {
      var el = qs(sel);
      if (el) el.textContent = priceText;
    });

    if (qs('#confirm-course-val')) qs('#confirm-course-val').textContent = selectedCourse;
    if (qs('#confirm-mode-val')) qs('#confirm-mode-val').textContent = selectedMode;
    if (qs('#confirm-slot-val')) qs('#confirm-slot-val').textContent = selectedSlot;
    if (qs('#confirm-fee-val')) qs('#confirm-fee-val').textContent = priceText + ' / month';
    if (qs('#confirm-meet-email')) {
      var em = emailInp ? emailInp.value : state.student.email;
      qs('#confirm-meet-email').textContent =
        'Google Meet evaluation invite will be sent to ' + em + '.';
    }

    var ctaLabel =
      onboardingStep === 1
        ? 'Continue to enrollment details'
        : onboardingStep === 2
        ? 'Review enrollment'
        : 'Complete enrollment';
    qsa('.onboarding-cta-text').forEach(function (el) {
      el.textContent = ctaLabel;
    });
  }

  function initEnrollmentPage() {
    renderEnrollmentPage();

    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var pc = t.closest('[data-pick-course]');
      if (pc) {
        selectedCourse = pc.getAttribute('data-pick-course');
        renderEnrollmentPage();
        return;
      }
      var pm = t.closest('[data-pick-mode]');
      if (pm) {
        selectedMode = pm.getAttribute('data-pick-mode');
        renderEnrollmentPage();
        return;
      }
      var ps = t.closest('[data-pick-slot]');
      if (ps) {
        selectedSlot = ps.getAttribute('data-pick-slot');
        renderEnrollmentPage();
        return;
      }
      var nextBtn = t.closest('.onboarding-next-btn');
      if (nextBtn) {
        if (onboardingStep < 3) {
          if (onboardingStep === 2) {
            var nVal = (qs('#enroll-student-name').value || '').trim();
            var pVal = (qs('#enroll-student-phone').value || '').trim();
            var eVal = (qs('#enroll-student-email').value || '').trim();
            if (nVal) {
              state.student.name = nVal;
              state.student.firstName = nVal.split(' ')[0] || 'Student';
            }
            if (pVal) state.student.phone = pVal;
            if (eVal) state.student.email = eVal;
          }
          onboardingStep += 1;
          renderEnrollmentPage();
        } else {
          var modeObj =
            Store.MODE_OPTIONS.filter(function (m) {
              return m.id === selectedMode;
            })[0] || Store.MODE_OPTIONS[0];
          state.student.course = selectedCourse;
          state.student.mode = selectedMode;
          state.student.monthlyFeeEtb = modeObj.priceEtb;
          state.student.evaluationSlot = selectedSlot;
          state.student.goal = (qs('#onboarding-goal-input').value || '').trim();

          // Update or add student in Admin's studentsRegistry
          var found = false;
          state.studentsRegistry = state.studentsRegistry.map(function (reg) {
            if (reg.name.toLowerCase() === state.student.name.toLowerCase()) {
              found = true;
              return Object.assign({}, reg, {
                course: selectedCourse,
                mode: selectedMode,
                email: state.student.email,
                phone: state.student.phone,
              });
            }
            return reg;
          });
          if (!found) {
            state.studentsRegistry.unshift({
              id: 'stu-reg-' + Date.now(),
              name: state.student.name,
              initials: getInitials(state.student.name),
              email: state.student.email,
              phone: state.student.phone,
              course: selectedCourse,
              mode: selectedMode,
              level: 'Pending Evaluation',
              assignedTeacherId: '',
              assignedTeacherName: '',
              groupId: '',
              groupTitle: '',
              status: 'Awaiting Assignment',
            });
          }

          state.approvals.unshift({
            id: 'app-' + Date.now(),
            studentName: state.student.name,
            type: 'New signup',
            detail: 'Enrollment • ' + selectedCourse + ' (' + selectedMode + ')',
            requestedCourse: selectedCourse,
            requestedMode: selectedMode,
            submittedAt: 'Just now',
            status: 'pending',
          });
          persist();
          global.location.href = '/templates/student_home.html';
        }
      }
    });

    var backBtn = qs('#onboarding-back-btn');
    if (backBtn) {
      backBtn.addEventListener('click', function () {
        if (onboardingStep > 1) {
          onboardingStep -= 1;
          renderEnrollmentPage();
        } else {
          global.location.href = '/templates/login.html';
        }
      });
    }
  }

  // --------------------------------------------------------------------------
  // Page 3: Student Home
  // --------------------------------------------------------------------------
  function renderStudentHomePage() {
    var stu = state.student;
    var pct = Math.round((stu.dayCompleted / stu.totalDays) * 100);
    var remaining = Math.max(0, stu.totalDays - stu.dayCompleted);

    if (qs('#student-greeting')) qs('#student-greeting').textContent = 'Selam, ' + stu.firstName;
    if (qs('#student-subhead')) qs('#student-subhead').textContent = stu.course + ' • ' + stu.groupName;
    if (qs('#student-next-topic')) qs('#student-next-topic').textContent = stu.nextClassTopic;
    if (qs('#student-next-teacher')) {
      qs('#student-next-teacher').textContent = 'With Teacher ' + stu.teacherName + ' • Google Meet';
    }
    if (qs('#student-next-time')) qs('#student-next-time').textContent = stu.nextClassTime;
    if (qs('#student-next-countdown')) qs('#student-next-countdown').textContent = stu.nextClassCountdown;
    if (qs('#student-progress-days')) {
      qs('#student-progress-days').textContent = 'Day ' + stu.dayCompleted + ' of ' + stu.totalDays;
    }
    if (qs('#student-progress-pct')) qs('#student-progress-pct').textContent = pct + '%';
    if (qs('#student-progress-bar')) qs('#student-progress-bar').style.width = pct + '%';
    if (qs('#student-progress-sub')) {
      qs('#student-progress-sub').textContent =
        remaining + ' classes remaining this month • ' + stu.attendancePercent + '% attendance';
    }
    if (qs('#student-mode-val')) qs('#student-mode-val').textContent = stu.mode;
    if (qs('#student-mode-sub')) {
      qs('#student-mode-sub').textContent =
        stu.mode === 'Group Class' ? 'Max 6 students' : 'Dedicated teacher';
    }
    if (qs('#student-payment-badge')) qs('#student-payment-badge').textContent = stu.paymentStatus;
    if (qs('#student-fee-val')) qs('#student-fee-val').textContent = stu.monthlyFeeEtb.toLocaleString() + ' ETB / mo';

    var latestRemark = state.remarks[0];
    if (latestRemark) {
      if (qs('#student-remark-date')) qs('#student-remark-date').textContent = latestRemark.dateLabel;
      if (qs('#student-remark-text')) qs('#student-remark-text').textContent = latestRemark.note;
    }

    // Teacher's Lesson Plan matching student's group or personal record (preferring Verified)
    var candidatePlans = state.lessonPlans.filter(function (lp) {
      return (
        lp.targetId === stu.groupId ||
        lp.targetTitle.toLowerCase().indexOf(stu.name.toLowerCase()) !== -1
      );
    });
    var matchingPlan =
      candidatePlans.filter(function (lp) {
        return lp.verificationStatus === 'Verified';
      })[0] ||
      candidatePlans[0] ||
      state.lessonPlans[0];
    if (matchingPlan) {
      var lpStatusLabel =
        matchingPlan.verificationStatus === 'Verified'
          ? matchingPlan.scheduledDate + ' • Verified'
          : matchingPlan.scheduledDate + ' • ' + (matchingPlan.verificationStatus || 'Pending');
      if (qs('#student-lp-date')) qs('#student-lp-date').textContent = lpStatusLabel;
      if (qs('#student-lp-unit')) qs('#student-lp-unit').textContent = matchingPlan.unitTitle;
      if (qs('#student-lp-objectives')) {
        qs('#student-lp-objectives').textContent = 'Focus: ' + matchingPlan.objectives;
      }
      if (qs('#student-lp-homework')) {
        qs('#student-lp-homework').textContent = 'Prep / Homework: ' + matchingPlan.homework;
      }
    }

    // Two-way Reschedule Communication for student
    var resList = qs('#student-reschedules-list');
    if (resList) {
      var myRes = state.reschedules.filter(function (r) {
        return (
          r.studentName === stu.name ||
          (stu.groupId && r.groupId === stu.groupId)
        );
      });
      resList.innerHTML =
        myRes.length === 0
          ? '<p style="font-size:12px;color:var(--on-surface-variant);">No reschedule requests recorded.</p>'
          : myRes.map(function (r) { return renderRescheduleCard(r, 'student'); }).join('');
    }

    var unread = state.notifications.filter(function (n) {
      return !n.read;
    }).length;
    var badge = qs('#student-notif-badge');
    if (badge) {
      badge.textContent = String(unread);
      badge.hidden = unread === 0;
    }
    var nList = qs('#student-notif-list');
    if (nList) {
      nList.innerHTML = state.notifications
        .map(function (n) {
          return (
            '<div style="border-top:1px solid var(--outline-variant);padding-top:8px;">' +
            '<div class="summary-row" style="margin-bottom:2px;"><strong style="font-size:12px;">' +
            escapeHtml(n.title) +
            '</strong><span style="font-size:11px;color:var(--on-surface-variant);">' +
            escapeHtml(n.time) +
            '</span></div>' +
            '<p style="font-size:12px;color:var(--on-surface-variant);">' +
            escapeHtml(n.body) +
            '</p></div>'
          );
        })
        .join('');
    }

    var msgList = qs('#student-messages-list');
    if (msgList) {
      var threads = state.comments.filter(function (c) {
        return c.senderName === stu.name || c.senderRole === 'Student';
      });
      msgList.innerHTML = threads
        .slice(0, 3)
        .map(function (c) {
          return (
            '<article class="surface-card">' +
            '<div class="summary-row"><strong style="font-size:12px;">' +
            escapeHtml(c.senderName) +
            '</strong><span style="font-size:12px;color:var(--on-surface-variant);">' +
            escapeHtml(c.timestamp) +
            '</span></div>' +
            '<p>' +
            escapeHtml(c.text) +
            '</p>' +
            c.replies
              .map(function (r) {
                return (
                  '<div class="alert-box alert-box--info"><strong>' +
                  escapeHtml(r.author) +
                  ': </strong>' +
                  escapeHtml(r.text) +
                  '</div>'
                );
              })
              .join('') +
            '</article>'
          );
        })
        .join('');
    }
  }

  function initStudentHomePage() {
    renderStudentHomePage();

    var joinBtn = qs('#student-join-class-btn');
    if (joinBtn) {
      joinBtn.addEventListener('click', function () {
        openMeetModal({
          title: state.student.nextClassTopic,
          teacherName: state.student.teacherName,
          meetCode: state.student.meetUrl,
          timeLabel: state.student.nextClassTime,
          role: 'student',
        });
      });
    }

    var notifBtn = qs('#student-notif-btn');
    var pop = qs('#student-notif-popover');
    if (notifBtn && pop) {
      notifBtn.addEventListener('click', function () {
        pop.hidden = !pop.hidden;
        if (!pop.hidden) {
          state.notifications = state.notifications.map(function (n) {
            return Object.assign({}, n, { read: true });
          });
          persist();
          renderStudentHomePage();
        }
      });
    }
    var closeNotif = qs('#close-notif-btn');
    if (closeNotif && pop) {
      closeNotif.addEventListener('click', function () {
        pop.hidden = true;
      });
    }

    var msgForm = qs('#student-message-form');
    if (msgForm) {
      msgForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var inp = qs('#student-message-input');
        var text = (inp.value || '').trim();
        if (!text) return;
        state.comments.unshift({
          id: 'com-' + Date.now(),
          senderName: state.student.name,
          senderRole: 'Student',
          timestamp: 'Just now',
          text: text,
          replied: false,
          replies: [],
        });
        inp.value = '';
        persist();
        renderStudentHomePage();
        showToast('Message sent to Teacher ' + state.student.teacherName + ' & Admin');
      });
    }

    var resForm = qs('#student-reschedule-form');
    if (resForm) {
      resForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var d = qs('#stu-res-date').value;
        var t = qs('#stu-res-time').value;
        var reason = (qs('#stu-res-reason').value || '').trim();
        if (!reason) return;
        var stu = state.student;
        var newRec = {
          id: 'res-' + Date.now(),
          sessionId: 'ts-1',
          classTitle: stu.course + ' — ' + stu.groupName,
          targetKind: stu.mode === 'Private 1-to-1' ? 'student' : 'group',
          targetId: stu.groupId || 'grp-1',
          groupId: stu.groupId || 'grp-1',
          studentName: stu.name,
          teacherName: stu.teacherName,
          proposedBy: 'Student',
          originalDateTime: stu.nextClassTime,
          requestedDate: d,
          requestedTime: t,
          reason: reason,
          status: 'Pending Teacher Response',
          createdAt: 'Just now',
          history: [
            {
              actor: stu.name,
              role: 'Student',
              action: 'Requested move to ' + d + ' at ' + formatReadableTime(t),
              timestamp: 'Just now',
              note: reason,
            },
          ],
        };
        state.reschedules.unshift(newRec);
        state.comments.unshift({
          id: 'com-' + Date.now(),
          senderName: stu.name,
          senderRole: 'Student',
          timestamp: 'Just now',
          text: 'Reschedule request (' + d + ' at ' + formatReadableTime(t) + '): ' + reason,
          replied: false,
          replies: [],
        });
        qs('#stu-res-reason').value = '';
        persist();
        renderStudentHomePage();
        showToast('Reschedule request recorded & sent to Teacher ' + stu.teacherName);
      });
    }
  }

  // --------------------------------------------------------------------------
  // Page 4: History of Classes
  // --------------------------------------------------------------------------
  function renderClassHistoryPage() {
    var stu = state.student;
    if (qs('#history-student-sub')) {
      qs('#history-student-sub').textContent =
        stu.name + ' • ' + stu.course + ' (' + stu.groupName + ')';
    }

    var myRows = state.classHistory.filter(function (c) {
      return !c.studentName || c.studentName === stu.name || (stu.groupId && c.groupId === stu.groupId);
    });
    var completed = myRows.filter(function (c) {
      return c.status === 'Completed';
    });
    var presentCount = completed.filter(function (c) {
      return c.attendance === 'Present';
    }).length;
    var pct = completed.length > 0 ? Math.round((presentCount / completed.length) * 100) : 100;

    if (qs('#hist-stat-completed')) qs('#hist-stat-completed').textContent = completed.length + ' / 20';
    if (qs('#hist-stat-attendance')) qs('#hist-stat-attendance').textContent = pct + '%';
    if (qs('#hist-stat-upcoming')) {
      var upc = myRows.filter(function (c) {
        return c.status === 'Upcoming' || c.status === 'Next';
      }).length;
      qs('#hist-stat-upcoming').textContent = String(upc);
    }

    var q = historySearch.trim().toLowerCase();
    var items = myRows.filter(function (row) {
      var matchFilter =
        historyFilter === 'all' ||
        (historyFilter === 'completed' && row.status === 'Completed') ||
        (historyFilter === 'upcoming' && (row.status === 'Upcoming' || row.status === 'Next'));
      var matchSearch =
        !q ||
        row.topic.toLowerCase().indexOf(q) !== -1 ||
        row.teacherName.toLowerCase().indexOf(q) !== -1 ||
        row.dateLabel.toLowerCase().indexOf(q) !== -1;
      return matchFilter && matchSearch;
    });

    var tbody = qs('#class-history-tbody');
    if (tbody) {
      tbody.innerHTML =
        items.length === 0
          ? '<tr><td colspan="5" style="text-align:center;color:var(--on-surface-variant);padding:24px;">No classes match your filter.</td></tr>'
          : items
              .map(function (row) {
                var badgeClass =
                  row.attendance === 'Present'
                    ? 'badge-success'
                    : row.status === 'Next'
                    ? 'badge-primary'
                    : row.attendance === 'Absent'
                    ? 'badge-error'
                    : 'badge-neutral';
                return (
                  '<tr>' +
                  '<td style="font-family:var(--font-mono);font-size:12px;" class="tabular-nums">' +
                  '<strong style="display:block;color:var(--primary);">Day ' +
                  row.dayNumber +
                  '</strong>' +
                  '<span>' +
                  escapeHtml(row.dateLabel) +
                  '</span><span style="display:block;color:var(--on-surface-variant);">' +
                  escapeHtml(row.timeLabel) +
                  '</span></td>' +
                  '<td><strong style="display:block;font-size:13px;">' +
                  escapeHtml(row.topic) +
                  '</strong><span style="font-size:12px;color:var(--on-surface-variant);">' +
                  escapeHtml(row.course) +
                  ' · ' +
                  escapeHtml(row.groupOrMode) +
                  '</span></td>' +
                  '<td style="font-size:13px;">' +
                  escapeHtml(row.teacherName) +
                  '</td>' +
                  '<td><span class="badge ' +
                  badgeClass +
                  '">' +
                  escapeHtml(row.status === 'Next' ? 'Today • Next' : row.attendance) +
                  '</span></td>' +
                  '<td style="font-size:12px;color:var(--on-surface-variant);max-width:260px;">' +
                  escapeHtml(row.note) +
                  '</td>' +
                  '</tr>'
                );
              })
              .join('');
    }

    var mobileCards = qs('#class-history-mobile-cards');
    if (mobileCards) {
      mobileCards.innerHTML = items
        .map(function (row) {
          var badgeClass =
            row.attendance === 'Present'
              ? 'badge-success'
              : row.status === 'Next'
              ? 'badge-primary'
              : 'badge-neutral';
          return (
            '<article class="surface-card">' +
            '<div class="summary-row" style="align-items:flex-start;">' +
            '<div class="stack-xs">' +
            '<span style="font-family:var(--font-mono);font-size:12px;color:var(--primary);font-weight:600;">Day ' +
            row.dayNumber +
            ' · ' +
            escapeHtml(row.dateLabel) +
            '</span>' +
            '<strong class="headline-sm" style="font-size:15px;">' +
            escapeHtml(row.topic) +
            '</strong>' +
            '<span style="font-size:12px;color:var(--on-surface-variant);">' +
            escapeHtml(row.timeLabel) +
            ' · ' +
            escapeHtml(row.teacherName) +
            '</span>' +
            '</div>' +
            '<span class="badge ' +
            badgeClass +
            '">' +
            escapeHtml(row.status === 'Next' ? 'Today' : row.attendance) +
            '</span>' +
            '</div>' +
            '<p style="font-size:12px;color:var(--on-surface-variant);border-top:1px solid var(--outline-variant);padding-top:8px;">' +
            escapeHtml(row.note) +
            '</p>' +
            '</article>'
          );
        })
        .join('');
    }

    var resLog = qs('#history-reschedules-list');
    if (resLog) {
      resLog.innerHTML =
        state.reschedules.length === 0
          ? '<p class="body-muted">No reschedule events recorded yet.</p>'
          : state.reschedules
              .map(function (r) {
                return renderRescheduleCard(r, 'student');
              })
              .join('');
    }
  }

  function initClassHistoryPage() {
    renderClassHistoryPage();
    qsa('[data-history-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        historyFilter = btn.getAttribute('data-history-filter');
        qsa('[data-history-filter]').forEach(function (b) {
          b.classList.toggle('is-active', b.getAttribute('data-history-filter') === historyFilter);
        });
        renderClassHistoryPage();
      });
    });
    var search = qs('#class-history-search');
    if (search) {
      search.addEventListener('input', function (e) {
        historySearch = e.target.value || '';
        renderClassHistoryPage();
      });
    }
  }

  // --------------------------------------------------------------------------
  // Page 5: Teacher Today's Classes
  // --------------------------------------------------------------------------
  function renderTeacherClassesPage() {
    var countBadge = qs('#teacher-sessions-count');
    if (countBadge) countBadge.textContent = state.teacherSessions.length + ' sessions';

    var list = qs('#teacher-sessions-list');
    if (list) {
      list.innerHTML = state.teacherSessions
        .map(function (s) {
          var isReportCard =
            s.statusBadge === 'Report due' || s.statusBadge === 'Report submitted';
          var badgeClass =
            s.statusBadge === 'Report submitted' || s.statusTone === 'success'
              ? 'badge-success'
              : s.statusBadge === 'Report due'
              ? 'badge-warning'
              : s.statusTone === 'primary'
              ? 'badge-primary'
              : 'badge-neutral';

          var progressUrl =
            s.targetKind === 'student' && s.studentId
              ? '/templates/teacher_progress.html?kind=student&id=' + encodeURIComponent(s.studentId)
              : '/templates/teacher_progress.html?kind=group&id=' + encodeURIComponent(s.groupId || 'grp-1');

          if (isReportCard) {
            return (
              '<article class="surface-card surface-card--low" style="gap:10px;">' +
              '<div class="summary-row" style="align-items:center;flex-wrap:wrap;gap:8px;">' +
              '<div class="stack-xs">' +
              '<span style="font-family:var(--font-mono);font-size:12px;color:var(--on-surface-variant);" class="tabular-nums">' +
              escapeHtml(s.timeRange) +
              '</span>' +
              '<strong class="headline-sm" style="font-size:16px;">' +
              escapeHtml(s.title) +
              '</strong>' +
              '<span class="badge ' +
              badgeClass +
              '" style="align-self:flex-start;">' +
              escapeHtml(s.statusBadge) +
              '</span>' +
              '</div>' +
              '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
              '<a href="' +
              progressUrl +
              '" class="btn btn-soft btn-sm">History &amp; Lesson Plan</a>' +
              '<a href="/templates/teacher_reports.html" class="btn btn-secondary btn-sm">' +
              (s.statusBadge === 'Report submitted' ? 'View report' : 'Write report') +
              '</a>' +
              '</div></div></article>'
            );
          }

          return (
            '<article class="surface-card' +
            (s.isPrimaryHighlight ? ' surface-card--highlight' : '') +
            '">' +
            '<div class="summary-row" style="align-items:flex-start;">' +
            '<div class="stack-xs">' +
            '<span style="font-family:var(--font-mono);font-size:13px;font-weight:500;color:' +
            (s.isPrimaryHighlight ? 'var(--primary)' : 'var(--on-surface)') +
            ';" class="tabular-nums">' +
            escapeHtml(s.timeRange) +
            '</span>' +
            '<h2 class="headline-sm">' +
            escapeHtml(s.title) +
            '</h2>' +
            '<p style="font-size:12px;color:var(--on-surface-variant);">' +
            escapeHtml(s.subtitle) +
            '</p>' +
            (s.rescheduledTo
              ? '<p style="font-size:12px;color:var(--primary);font-weight:600;">Moved to ' +
                escapeHtml(s.rescheduledTo.date) +
                ' at ' +
                escapeHtml(formatReadableTime(s.rescheduledTo.time)) +
                '</p>'
              : '') +
            '</div>' +
            '<span class="badge ' +
            badgeClass +
            '">' +
            escapeHtml(s.statusBadge) +
            '</span>' +
            '</div>' +
            '<div class="teacher-actions-row">' +
            '<button type="button" class="btn btn-primary btn-sm" data-join-meet="' +
            escapeHtml(s.title) +
            '" data-join-teacher="' +
            escapeHtml(s.teacherName || 'Dawit Tadesse') +
            '" data-join-code="' +
            escapeHtml(s.meetCode) +
            '" data-join-time="' +
            escapeHtml(s.timeRange) +
            '" data-join-role="teacher">Join Meet</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" data-pick-reschedule="' +
            escapeHtml(s.id) +
            '">Reschedule</button>' +
            '</div>' +
            '<a href="' +
            progressUrl +
            '" class="field-link" style="align-self:flex-start;">Open History, Progress &amp; Lesson Plan &rarr;</a>' +
            '</article>'
          );
        })
        .join('');
    }

    var targetRes =
      state.teacherSessions.filter(function (s) {
        return s.id === targetRescheduleId;
      })[0] || state.teacherSessions[1];
    if (qs('#reschedule-target-label') && targetRes) {
      qs('#reschedule-target-label').textContent =
        targetRes.title + ' (' + targetRes.timeRange.split('–')[0].trim() + ')';
    }

    var resList = qs('#teacher-reschedules-list');
    if (resList) {
      resList.innerHTML =
        state.reschedules.length === 0
          ? '<p style="font-size:12px;color:var(--on-surface-variant);">No reschedules recorded yet.</p>'
          : state.reschedules
              .map(function (r) {
                return renderRescheduleCard(r, 'teacher');
              })
              .join('');
    }
  }

  function initTeacherClassesPage() {
    renderTeacherClassesPage();
    document.addEventListener('click', function (e) {
      var pick = e.target.closest && e.target.closest('[data-pick-reschedule]');
      if (pick) {
        targetRescheduleId = pick.getAttribute('data-pick-reschedule');
        renderTeacherClassesPage();
        var panel = qs('#reschedule-panel');
        if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });

    var form = qs('#teacher-reschedule-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var date = qs('#reschedule-date').value;
        var time = qs('#reschedule-time').value;
        var reason = (qs('#reschedule-reason').value || '').trim();
        if (!reason) return;
        var targetSess =
          state.teacherSessions.filter(function (s) {
            return s.id === targetRescheduleId;
          })[0] || state.teacherSessions[0];

        state.teacherSessions = state.teacherSessions.map(function (s) {
          return s.id === targetRescheduleId
            ? Object.assign({}, s, {
                statusBadge: 'Rescheduled',
                statusTone: 'primary',
                rescheduledTo: { date: date, time: time, reason: reason },
              })
            : s;
        });

        // Record in shared two-way reschedules log
        state.reschedules.unshift({
          id: 'res-' + Date.now(),
          sessionId: targetSess.id,
          classTitle: targetSess.title,
          targetKind: targetSess.targetKind || 'group',
          targetId: targetSess.studentId || targetSess.groupId,
          groupId: targetSess.groupId || 'grp-1',
          studentName: targetSess.roster && targetSess.roster[0] ? targetSess.roster[0] : 'Hana Girma',
          teacherName: targetSess.teacherName || 'Dawit Tadesse',
          proposedBy: 'Teacher',
          originalDateTime: targetSess.timeRange,
          requestedDate: date,
          requestedTime: time,
          reason: reason,
          status: 'Pending Student Response',
          createdAt: 'Just now',
          history: [
            {
              actor: targetSess.teacherName || 'Dawit Tadesse',
              role: 'Teacher',
              action: 'Proposed reschedule to ' + date + ' at ' + formatReadableTime(time),
              timestamp: 'Just now',
              note: reason,
            },
          ],
        });

        state.notifications.unshift({
          id: 'not-' + Date.now(),
          title: 'Reschedule proposed by Teacher',
          body: targetSess.title + ' proposed for ' + date + ' at ' + formatReadableTime(time) + ': ' + reason,
          time: 'Just now',
          read: false,
        });

        persist();
        renderTeacherClassesPage();
        showToast('Reschedule recorded & sent to Student Portal and Admin.');
      });
    }
  }

  // --------------------------------------------------------------------------
  // Page 6: Teacher Assigned Students & Groups Directory
  // --------------------------------------------------------------------------
  function renderTeacherStudentsPage() {
    var teacherSel = qs('#teacher-active-select');
    if (teacherSel) {
      teacherSel.innerHTML = state.teachers
        .map(function (tch) {
          return (
            '<option value="' +
            escapeHtml(tch.id) +
            '"' +
            (tch.id === activeTeacherId ? ' selected' : '') +
            '>' +
            escapeHtml(tch.name) +
            '</option>'
          );
        })
        .join('');
    }

    var activeTeacher =
      state.teachers.filter(function (t) {
        return t.id === activeTeacherId;
      })[0] || state.teachers[0];

    if (qs('#teacher-portal-name') && activeTeacher) {
      qs('#teacher-portal-name').textContent = 'Assigned Students & Groups • ' + activeTeacher.name;
    }

    var myGroups = state.groups.filter(function (g) {
      return g.teacherId === activeTeacherId && g.mode === 'Group Class';
    });
    var myStudents = state.assignedStudents.filter(function (s) {
      return !s.teacherId || s.teacherId === activeTeacherId;
    });
    var myPersonal = myStudents.filter(function (s) {
      return s.mode === 'Private 1-to-1';
    });
    var myPlans = state.lessonPlans.filter(function (lp) {
      return activeTeacher && lp.teacherName === activeTeacher.name;
    });

    if (qs('#ts-stat-students')) qs('#ts-stat-students').textContent = String(myStudents.length);
    if (qs('#ts-stat-groups')) qs('#ts-stat-groups').textContent = String(myGroups.length);
    if (qs('#ts-stat-personal')) qs('#ts-stat-personal').textContent = String(myPersonal.length);
    if (qs('#ts-stat-plans')) qs('#ts-stat-plans').textContent = String(myPlans.length);

    var q = teacherStudentSearch.trim().toLowerCase();

    var showGroups = teacherRosterFilter === 'all' || teacherRosterFilter === 'group';
    var showStudents = teacherRosterFilter === 'all' || teacherRosterFilter === 'personal' || teacherRosterFilter === 'group';

    var groupsSec = qs('#teacher-groups-section');
    if (groupsSec) groupsSec.hidden = !showGroups;

    var groupsCards = qs('#teacher-groups-cards');
    if (groupsCards) {
      var filteredGroups = myGroups.filter(function (g) {
        return !q || g.name.toLowerCase().indexOf(q) !== -1 || g.course.toLowerCase().indexOf(q) !== -1;
      });
      groupsCards.innerHTML =
        filteredGroups.length === 0
          ? '<div class="surface-card"><p class="body-muted">No group classes assigned to ' + escapeHtml(activeTeacher.name) + ' yet.</p></div>'
          : filteredGroups
              .map(function (g) {
                var dayDone = g.dayCompleted || 8;
                var total = g.totalDays || 20;
                var pct = Math.round((dayDone / total) * 100);
                return (
                  '<a href="/templates/teacher_progress.html?kind=group&id=' +
                  encodeURIComponent(g.id) +
                  '" class="roster-link-card">' +
                  '<div class="stack-sm">' +
                  '<div class="summary-row" style="align-items:flex-start;">' +
                  '<div class="stack-xs">' +
                  '<span class="badge badge-primary" style="align-self:flex-start;">Group Class &bull; ' +
                  g.enrolledCount +
                  '/' +
                  g.maxCount +
                  ' seats</span>' +
                  '<h3 class="headline-sm" style="font-size:17px;">' +
                  escapeHtml(g.name) +
                  '</h3>' +
                  '</div>' +
                  '<span class="price-mono" style="color:var(--primary);">' +
                  pct +
                  '%</span>' +
                  '</div>' +
                  '<p style="font-size:12px;color:var(--on-surface-variant);">' +
                  escapeHtml(g.scheduleTime) +
                  ' &bull; ' +
                  escapeHtml(g.dayProgress) +
                  '</p>' +
                  '<div class="progress-track"><div class="progress-fill" style="width:' +
                  pct +
                  '%;"></div></div>' +
                  '</div>' +
                  '<div class="roster-link-card__footer">' +
                  '<span>View Group History, Progress &amp; Lesson Plans</span>' +
                  '<span>&rarr;</span>' +
                  '</div>' +
                  '</a>'
                );
              })
              .join('');
    }

    var stuSec = qs('#teacher-students-section');
    if (stuSec) stuSec.hidden = !showStudents;

    var stuCards = qs('#teacher-students-cards');
    if (stuCards) {
      var filteredStudents = myStudents.filter(function (stu) {
        var matchMode =
          teacherRosterFilter === 'all' ||
          (teacherRosterFilter === 'personal' && stu.mode === 'Private 1-to-1') ||
          (teacherRosterFilter === 'group' && stu.mode === 'Group Class');
        var matchQ =
          !q ||
          stu.name.toLowerCase().indexOf(q) !== -1 ||
          stu.groupTitle.toLowerCase().indexOf(q) !== -1 ||
          stu.course.toLowerCase().indexOf(q) !== -1;
        return matchMode && matchQ;
      });

      stuCards.innerHTML =
        filteredStudents.length === 0
          ? '<div class="surface-card"><p class="body-muted">No students assigned to ' + escapeHtml(activeTeacher.name) + ' match this filter. Assign students in Admin &rarr; Groups &amp; Teachers.</p></div>'
          : filteredStudents
              .map(function (stu) {
                var attClass =
                  stu.todayStatus === 'Present'
                    ? 'badge-success'
                    : stu.todayStatus === 'Late'
                    ? 'badge-warning'
                    : 'badge-error';
                var pct = Math.round((stu.dayCompleted / stu.totalDays) * 100);
                return (
                  '<a href="/templates/teacher_progress.html?kind=student&id=' +
                  encodeURIComponent(stu.id) +
                  '" class="roster-link-card">' +
                  '<div class="stack-sm">' +
                  '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">' +
                  '<div style="display:flex;align-items:center;gap:12px;">' +
                  '<div class="avatar-circle">' +
                  escapeHtml(stu.initials) +
                  '</div>' +
                  '<div class="stack-xs">' +
                  '<strong style="font-size:16px;color:var(--on-surface);">' +
                  escapeHtml(stu.name) +
                  '</strong>' +
                  '<span style="font-size:12px;color:var(--on-surface-variant);">' +
                  escapeHtml(stu.groupTitle) +
                  ' &bull; ' +
                  escapeHtml(stu.level) +
                  '</span>' +
                  '</div>' +
                  '</div>' +
                  '<span class="badge ' +
                  attClass +
                  '">' +
                  escapeHtml(stu.todayStatus) +
                  '</span>' +
                  '</div>' +
                  '<div class="summary-row" style="font-size:12px;">' +
                  '<span style="color:var(--primary);font-weight:600;">Day ' +
                  stu.dayCompleted +
                  ' of ' +
                  stu.totalDays +
                  ' (' +
                  pct +
                  '%)</span>' +
                  '<span style="color:var(--on-surface-variant);">' +
                  stu.attendanceRate +
                  '% attendance &bull; ' +
                  escapeHtml(stu.mode) +
                  '</span>' +
                  '</div>' +
                  '<div class="progress-track"><div class="progress-fill" style="width:' +
                  pct +
                  '%;"></div></div>' +
                  '</div>' +
                  '<div class="roster-link-card__footer">' +
                  '<span>Open Student History, Lesson Plan &amp; Skills</span>' +
                  '<span>&rarr;</span>' +
                  '</div>' +
                  '</a>'
                );
              })
              .join('');
    }
  }

  function initTeacherStudentsPage() {
    renderTeacherStudentsPage();

    var teacherSel = qs('#teacher-active-select');
    if (teacherSel) {
      teacherSel.addEventListener('change', function (e) {
        activeTeacherId = e.target.value;
        if (global.sessionStorage) {
          global.sessionStorage.setItem('gursha_active_teacher', activeTeacherId);
        }
        renderTeacherStudentsPage();
      });
    }

    document.addEventListener('click', function (e) {
      var rf = e.target.closest && e.target.closest('[data-teacher-roster-filter]');
      if (rf) {
        teacherRosterFilter = rf.getAttribute('data-teacher-roster-filter');
        qsa('[data-teacher-roster-filter]').forEach(function (b) {
          b.classList.toggle('is-active', b.getAttribute('data-teacher-roster-filter') === teacherRosterFilter);
        });
        renderTeacherStudentsPage();
      }
    });

    var searchInp = qs('#teacher-student-search');
    if (searchInp) {
      searchInp.addEventListener('input', function (e) {
        teacherStudentSearch = e.target.value || '';
        renderTeacherStudentsPage();
      });
    }
  }

  // --------------------------------------------------------------------------
  // Page 6B: Teacher Progress & History Drill-Down (Group or Personal Student)
  // --------------------------------------------------------------------------
  function getProgressTarget() {
    var params = new URLSearchParams(global.location.search || '');
    var kind = params.get('kind') || 'group';
    var id = params.get('id') || '';

    if (kind === 'student') {
      var stu =
        state.assignedStudents.filter(function (s) {
          return s.id === id;
        })[0] || state.assignedStudents[0];
      return { kind: 'student', id: stu.id, student: stu, group: null };
    }

    var grp =
      state.groups.filter(function (g) {
        return g.id === id;
      })[0] || state.groups[0];
    return { kind: 'group', id: grp.id, group: grp, student: null };
  }

  function renderTeacherProgressPage() {
    var target = getProgressTarget();
    var isGroup = target.kind === 'group';
    var titleText = isGroup ? target.group.name : target.student.name;
    var teacherName = isGroup ? target.group.teacherName : target.student.teacherName || 'Dawit Tadesse';
    var dayDone = isGroup ? target.group.dayCompleted || 8 : target.student.dayCompleted;
    var totalDays = isGroup ? target.group.totalDays || 20 : target.student.totalDays;
    var attRate = isGroup ? target.group.attendanceRate || 95 : target.student.attendanceRate;
    var pct = Math.min(100, Math.round((dayDone / totalDays) * 100));

    if (qs('#tp-header-title')) qs('#tp-header-title').textContent = titleText;
    if (qs('#tp-header-sub')) {
      qs('#tp-header-sub').textContent =
        (isGroup ? 'Group Class' : target.student.mode) + ' • Instructor: ' + teacherName;
    }
    if (qs('#tp-avatar')) qs('#tp-avatar').textContent = isGroup ? 'GP' : target.student.initials;
    if (qs('#tp-title')) qs('#tp-title').textContent = titleText;
    if (qs('#tp-kind-badge')) qs('#tp-kind-badge').textContent = isGroup ? 'Group Class' : target.student.mode;
    if (qs('#tp-meta')) {
      qs('#tp-meta').textContent = isGroup
        ? 'Teacher: ' + teacherName + ' • ' + target.group.scheduleTime
        : target.student.groupTitle + ' • ' + target.student.level + ' • ' + target.student.phone;
    }
    if (qs('#tp-progress-label')) qs('#tp-progress-label').textContent = 'Day ' + dayDone + ' of ' + totalDays;
    if (qs('#tp-attendance-label')) qs('#tp-attendance-label').textContent = attRate + '% attendance';
    if (qs('#tp-progress-bar')) qs('#tp-progress-bar').style.width = pct + '%';

    // Group student chips
    var membersRow = qs('#tp-group-members-row');
    var membersChips = qs('#tp-group-members-chips');
    if (membersRow && membersChips) {
      if (isGroup) {
        var members = state.assignedStudents.filter(function (s) {
          return s.groupId === target.group.id;
        });
        membersRow.hidden = false;
        membersChips.innerHTML =
          members.length === 0
            ? '<span style="font-size:12px;color:var(--on-surface-variant);">No students placed in this group yet.</span>'
            : members
                .map(function (m) {
                  return (
                    '<a href="/templates/teacher_progress.html?kind=student&id=' +
                    encodeURIComponent(m.id) +
                    '" class="pill-link-chip">' +
                    '<span>' +
                    escapeHtml(m.name) +
                    '</span>' +
                    '<span style="color:var(--primary);font-size:11px;">Day ' +
                    m.dayCompleted +
                    ' &rarr;</span>' +
                    '</a>'
                  );
                })
                .join('');
      } else {
        membersRow.hidden = true;
      }
    }

    // Lesson plans for this group or personal student
    var plansList = qs('#progress-lesson-plans-list');
    var plans = state.lessonPlans.filter(function (lp) {
      if (isGroup) return lp.targetId === target.group.id;
      return lp.targetId === target.student.id || (target.student.groupId && lp.targetId === target.student.groupId);
    });
    if (qs('#lp-count-badge')) qs('#lp-count-badge').textContent = plans.length + ' saved';
    if (qs('#lp-target-caption')) {
      qs('#lp-target-caption').textContent = isGroup
        ? 'Lesson plans prepared for Group: ' + target.group.name
        : 'Personal & cohort lesson plans for ' + target.student.name;
    }
    if (plansList) {
      plansList.innerHTML =
        plans.length === 0
          ? '<p class="body-muted">No lesson plan created yet for ' + escapeHtml(titleText) + '. Use the form below to make one.</p>'
          : plans
              .map(function (lp) {
                var vStatus = lp.verificationStatus || 'Verified';
                var vClass =
                  vStatus === 'Verified'
                    ? 'badge-success'
                    : vStatus === 'Revision Requested'
                    ? 'badge-error'
                    : 'badge-warning';
                var creatorLabel =
                  (lp.createdByRole || 'Teacher') + ': ' + (lp.createdByName || lp.teacherName);
                return (
                  '<article class="lesson-plan-card">' +
                  '<div class="summary-row" style="flex-wrap:wrap;gap:6px;">' +
                  '<strong style="font-size:14px;color:var(--primary);">' +
                  escapeHtml(lp.unitTitle) +
                  '</strong>' +
                  '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                  '<span class="badge ' +
                  vClass +
                  '">' +
                  escapeHtml(vStatus) +
                  '</span>' +
                  '<span class="badge badge-neutral">' +
                  escapeHtml(lp.scheduledDate) +
                  '</span>' +
                  '</div>' +
                  '</div>' +
                  '<span style="font-size:11px;color:var(--on-surface-variant);">Created by <strong>' +
                  escapeHtml(creatorLabel) +
                  '</strong>' +
                  (lp.verifiedBy ? ' &bull; Verified by ' + escapeHtml(lp.verifiedBy) : '') +
                  '</span>' +
                  '<p style="font-size:12px;"><strong>Objectives:</strong> ' +
                  escapeHtml(lp.objectives) +
                  '</p>' +
                  '<p style="font-size:12px;color:var(--on-surface-variant);"><strong>Activities:</strong> ' +
                  escapeHtml(lp.activities) +
                  '</p>' +
                  '<p style="font-size:12px;color:var(--on-surface-variant);"><strong>Homework:</strong> ' +
                  escapeHtml(lp.homework) +
                  '</p>' +
                  (lp.revisionNote
                    ? '<div class="alert-box alert-box--error">Admin revision note: ' +
                      escapeHtml(lp.revisionNote) +
                      '</div>'
                    : '') +
                  '</article>'
                );
              })
              .join('');
    }

    // Class history for this group or student
    var histList = qs('#progress-history-list');
    var targetHistory = state.classHistory.filter(function (row) {
      if (isGroup) return row.groupId === target.group.id;
      return (
        row.studentName === target.student.name ||
        (target.student.groupId && row.groupId === target.student.groupId)
      );
    });
    if (qs('#tp-history-count')) qs('#tp-history-count').textContent = targetHistory.length + ' classes';
    if (histList) {
      histList.innerHTML =
        targetHistory.length === 0
          ? '<p class="body-muted">No class sessions logged yet for ' + escapeHtml(titleText) + '.</p>'
          : targetHistory
              .map(function (row) {
                var bCls =
                  row.attendance === 'Present'
                    ? 'badge-success'
                    : row.status === 'Next'
                    ? 'badge-primary'
                    : row.attendance === 'Absent'
                    ? 'badge-error'
                    : 'badge-neutral';
                return (
                  '<article class="surface-card surface-card--low" style="padding:12px;gap:6px;">' +
                  '<div class="summary-row">' +
                  '<strong style="font-size:13px;">Day ' +
                  row.dayNumber +
                  ' &bull; ' +
                  escapeHtml(row.topic) +
                  '</strong>' +
                  '<span class="badge ' +
                  bCls +
                  '">' +
                  escapeHtml(row.status === 'Next' ? 'Today' : row.attendance) +
                  '</span>' +
                  '</div>' +
                  '<span style="font-family:var(--font-mono);font-size:11px;color:var(--on-surface-variant);">' +
                  escapeHtml(row.dateLabel) +
                  ' &bull; ' +
                  escapeHtml(row.timeLabel) +
                  '</span>' +
                  '<p style="font-size:12px;color:var(--on-surface-variant);">' +
                  escapeHtml(row.note) +
                  '</p>' +
                  '</article>'
                );
              })
              .join('');
    }

    // Individual student skill controls
    var controlsCard = qs('#tp-student-controls-card');
    if (controlsCard) {
      controlsCard.hidden = isGroup;
      if (!isGroup && target.student) {
        var stu = target.student;
        qsa('[data-mark-attendance]').forEach(function (btn) {
          btn.classList.toggle('is-active', stu.todayStatus === btn.getAttribute('data-mark-attendance'));
        });
        if (qs('#teacher-student-remark-input')) qs('#teacher-student-remark-input').value = stu.latestRemark;
        if (qs('#teacher-student-hw-input')) qs('#teacher-student-hw-input').value = stu.homework;
        if (qs('#skill-speaking')) {
          qs('#skill-speaking').value = String(stu.skills.speaking);
          qs('#skill-speaking-val').textContent = stu.skills.speaking + '%';
        }
        if (qs('#skill-listening')) {
          qs('#skill-listening').value = String(stu.skills.listening);
          qs('#skill-listening-val').textContent = stu.skills.listening + '%';
        }
        if (qs('#skill-vocabulary')) {
          qs('#skill-vocabulary').value = String(stu.skills.vocabulary);
          qs('#skill-vocabulary-val').textContent = stu.skills.vocabulary + '%';
        }
      }
    }

    // Reschedules for this group or student
    var resList = qs('#progress-reschedules-list');
    if (resList) {
      var matchingRes = state.reschedules.filter(function (r) {
        if (isGroup) return r.groupId === target.group.id;
        return r.studentName === target.student.name || (target.student.groupId && r.groupId === target.student.groupId);
      });
      resList.innerHTML =
        matchingRes.length === 0
          ? '<p style="font-size:12px;color:var(--on-surface-variant);">No reschedule messages for this class.</p>'
          : matchingRes
              .map(function (r) {
                return renderRescheduleCard(r, 'teacher');
              })
              .join('');
    }
  }

  function initTeacherProgressPage() {
    renderTeacherProgressPage();

    document.addEventListener('click', function (e) {
      var attBtn = e.target.closest && e.target.closest('[data-mark-attendance]');
      if (attBtn) {
        var target = getProgressTarget();
        if (target.kind !== 'student' || !target.student) return;
        var newStatus = attBtn.getAttribute('data-mark-attendance');
        state.assignedStudents = state.assignedStudents.map(function (s) {
          return s.id === target.student.id ? Object.assign({}, s, { todayStatus: newStatus }) : s;
        });
        persist();
        renderTeacherProgressPage();
        showToast('Marked ' + newStatus + ' for ' + target.student.name + '.');
      }
    });

    ['speaking', 'listening', 'vocabulary'].forEach(function (key) {
      var slider = qs('#skill-' + key);
      if (slider) {
        slider.addEventListener('input', function (e) {
          qs('#skill-' + key + '-val').textContent = e.target.value + '%';
        });
      }
    });

    var feedbackForm = qs('#teacher-student-feedback-form');
    if (feedbackForm) {
      feedbackForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var target = getProgressTarget();
        if (target.kind !== 'student' || !target.student) return;
        var remark = (qs('#teacher-student-remark-input').value || '').trim();
        var hw = (qs('#teacher-student-hw-input').value || '').trim();
        var spk = Number(qs('#skill-speaking').value);
        var lst = Number(qs('#skill-listening').value);
        var voc = Number(qs('#skill-vocabulary').value);

        state.assignedStudents = state.assignedStudents.map(function (s) {
          if (s.id === target.student.id) {
            if (s.name === state.student.name && remark) {
              state.remarks.unshift({
                id: 'rem-' + Date.now(),
                dateLabel: 'Dec 13',
                teacherName: s.teacherName || 'Dawit Tadesse',
                lessonTitle: s.groupTitle,
                note: '"' + remark + '"',
              });
            }
            return Object.assign({}, s, {
              latestRemark: remark,
              homework: hw,
              skills: { speaking: spk, listening: lst, vocabulary: voc, grammar: s.skills.grammar },
            });
          }
          return s;
        });
        persist();
        renderTeacherProgressPage();
        showToast('Progress, remark & homework saved for ' + target.student.name + '.');
      });
    }

    var lpForm = qs('#lesson-plan-form');
    if (lpForm) {
      lpForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var target = getProgressTarget();
        var isGroup = target.kind === 'group';
        var unitTitle = (qs('#lp-unit-input').value || '').trim();
        var schedDate = (qs('#lp-date-input').value || '').trim();
        var obj = (qs('#lp-objectives-input').value || '').trim();
        var act = (qs('#lp-activities-input').value || '').trim();
        var hw = (qs('#lp-homework-input').value || '').trim();
        if (!unitTitle || !obj) return;

        var teacherCreator = isGroup
          ? target.group.teacherName
          : target.student.teacherName || 'Dawit Tadesse';
        state.lessonPlans.unshift({
          id: 'lp-' + Date.now(),
          targetKind: target.kind,
          targetId: target.id,
          targetTitle: isGroup ? target.group.name : target.student.name + ' (Personal 1-to-1)',
          teacherName: teacherCreator,
          createdByRole: 'Teacher',
          createdByName: teacherCreator,
          verificationStatus: 'Pending Admin Verification',
          verifiedBy: '',
          verifiedAt: '',
          revisionNote: '',
          dayNumber: isGroup ? (target.group.dayCompleted || 8) + 1 : target.student.dayCompleted + 1,
          unitTitle: unitTitle,
          objectives: obj,
          activities: act,
          homework: hw,
          scheduledDate: schedDate || 'Upcoming',
          updatedAt: 'Just now',
        });

        qs('#lp-unit-input').value = '';
        qs('#lp-objectives-input').value = '';
        qs('#lp-activities-input').value = '';
        qs('#lp-homework-input').value = '';
        persist();
        renderTeacherProgressPage();
        showToast('Lesson plan saved and sent to Admin for verification.');
      });
    }

    var logForm = qs('#log-class-form');
    if (logForm) {
      logForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var target = getProgressTarget();
        var isGroup = target.kind === 'group';
        var topic = (qs('#log-topic-input').value || '').trim();
        var att = qs('#log-attendance-select').value;
        var note = (qs('#log-note-input').value || '').trim();
        if (!topic || !note) return;

        var currentDay = isGroup ? target.group.dayCompleted || 8 : target.student.dayCompleted;
        var nextDay = Math.min(20, currentDay + 1);

        state.classHistory.unshift({
          id: 'hist-' + Date.now(),
          dayNumber: nextDay,
          dateLabel: 'Sun, Dec 13, 2026',
          timeLabel: isGroup ? target.group.scheduleTime : 'Custom 1-to-1 EAT',
          course: isGroup ? target.group.course : target.student.course,
          groupId: isGroup ? target.group.id : target.student.groupId,
          groupOrMode: isGroup ? target.group.name : target.student.mode,
          studentName: isGroup ? '' : target.student.name,
          topic: topic,
          teacherName: isGroup ? target.group.teacherName : target.student.teacherName || 'Dawit Tadesse',
          meetCode: isGroup ? target.group.meetCode : 'meet.google.com/gur-sha-40b',
          status: 'Completed',
          attendance: att,
          note: note,
        });

        if (isGroup) {
          state.groups = state.groups.map(function (g) {
            return g.id === target.group.id
              ? Object.assign({}, g, { dayCompleted: nextDay, dayProgress: 'Day ' + nextDay + ' of 20' })
              : g;
          });
          state.assignedStudents = state.assignedStudents.map(function (s) {
            return s.groupId === target.group.id ? Object.assign({}, s, { dayCompleted: nextDay }) : s;
          });
          if (state.student.groupId === target.group.id) {
            state.student.dayCompleted = nextDay;
          }
        } else {
          state.assignedStudents = state.assignedStudents.map(function (s) {
            return s.id === target.student.id ? Object.assign({}, s, { dayCompleted: nextDay }) : s;
          });
          if (state.student.name === target.student.name) {
            state.student.dayCompleted = nextDay;
          }
        }

        qs('#log-topic-input').value = '';
        qs('#log-note-input').value = '';
        persist();
        renderTeacherProgressPage();
        showToast('Class session recorded to history (Day ' + nextDay + ' of 20).');
      });
    }

    var resForm = qs('#progress-reschedule-form');
    if (resForm) {
      resForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var target = getProgressTarget();
        var isGroup = target.kind === 'group';
        var d = qs('#tp-res-date').value;
        var t = qs('#tp-res-time').value;
        var reason = (qs('#tp-res-reason').value || '').trim();
        if (!reason) return;
        var teacherName = isGroup ? target.group.teacherName : target.student.teacherName || 'Dawit Tadesse';
        var title = isGroup ? target.group.name : target.student.groupTitle;

        state.reschedules.unshift({
          id: 'res-' + Date.now(),
          sessionId: isGroup ? 'ts-1' : 'ts-2',
          classTitle: title,
          targetKind: target.kind,
          targetId: target.id,
          groupId: isGroup ? target.group.id : target.student.groupId,
          studentName: isGroup ? 'Hana Girma' : target.student.name,
          teacherName: teacherName,
          proposedBy: 'Teacher',
          originalDateTime: isGroup ? target.group.scheduleTime : 'Scheduled slot',
          requestedDate: d,
          requestedTime: t,
          reason: reason,
          status: 'Pending Student Response',
          createdAt: 'Just now',
          history: [
            {
              actor: teacherName,
              role: 'Teacher',
              action: 'Proposed reschedule to ' + d + ' at ' + formatReadableTime(t),
              timestamp: 'Just now',
              note: reason,
            },
          ],
        });

        state.notifications.unshift({
          id: 'not-' + Date.now(),
          title: 'Reschedule update from Teacher ' + teacherName,
          body: title + ' proposed for ' + d + ' at ' + formatReadableTime(t) + ': ' + reason,
          time: 'Just now',
          read: false,
        });

        qs('#tp-res-reason').value = '';
        persist();
        renderTeacherProgressPage();
        showToast('Reschedule recorded & sent to Student Portal.');
      });
    }
  }

  // --------------------------------------------------------------------------
  // Page 7: Teacher Reports
  // --------------------------------------------------------------------------
  function renderTeacherReportsPage() {
    var selList = qs('#teacher-report-selector-list');
    var active =
      state.teacherSessions.filter(function (s) {
        return s.id === activeReportId;
      })[0] || state.teacherSessions[2];

    if (selList) {
      selList.innerHTML = state.teacherSessions
        .map(function (s) {
          var selected = s.id === active.id;
          return (
            '<button type="button" class="choice-card' +
            (selected ? ' is-selected' : '') +
            '" data-select-report-session="' +
            escapeHtml(s.id) +
            '">' +
            '<div class="stack-xs">' +
            '<span style="font-family:var(--font-mono);font-size:12px;color:var(--on-surface-variant);">' +
            escapeHtml(s.timeRange) +
            '</span>' +
            '<strong class="choice-card__title">' +
            escapeHtml(s.title) +
            '</strong></div>' +
            '<span class="badge badge-neutral">' +
            escapeHtml(s.statusBadge) +
            '</span></button>'
          );
        })
        .join('');
    }
    if (qs('#report-form-title') && active) {
      qs('#report-form-title').textContent = 'Submit report: ' + active.title;
    }
    var rosterEl = qs('#teacher-report-roster');
    if (rosterEl && active) {
      rosterEl.innerHTML = active.roster
        .map(function (name) {
          var isAbs = absentRoster.indexOf(name) !== -1;
          return (
            '<button type="button" class="roster-pill-btn' +
            (isAbs ? ' is-absent' : '') +
            '" data-toggle-absent="' +
            escapeHtml(name) +
            '">' +
            '<strong style="display:block;">' +
            escapeHtml(name) +
            '</strong><span style="font-size:11px;">' +
            (isAbs ? 'Absent' : 'Present') +
            '</span></button>'
          );
        })
        .join('');
    }
  }

  function initTeacherReportsPage() {
    renderTeacherReportsPage();
    document.addEventListener('click', function (e) {
      var sr = e.target.closest && e.target.closest('[data-select-report-session]');
      if (sr) {
        activeReportId = sr.getAttribute('data-select-report-session');
        renderTeacherReportsPage();
        return;
      }
      var ta = e.target.closest && e.target.closest('[data-toggle-absent]');
      if (ta) {
        var name = ta.getAttribute('data-toggle-absent');
        var i = absentRoster.indexOf(name);
        if (i === -1) absentRoster.push(name);
        else absentRoster.splice(i, 1);
        renderTeacherReportsPage();
      }
    });

    var form = qs('#teacher-report-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var note = (qs('#teacher-report-note').value || '').trim();
        if (!note) return;
        var targetSession = state.teacherSessions.filter(function (s) {
          return s.id === activeReportId;
        })[0];
        state.teacherSessions = state.teacherSessions.map(function (s) {
          return s.id === activeReportId
            ? Object.assign({}, s, { statusBadge: 'Report submitted', statusTone: 'success' })
            : s;
        });
        state.adminSessions = state.adminSessions.map(function (row) {
          if (targetSession && row.classTitle === targetSession.title) {
            return Object.assign({}, row, {
              reportStatus: 'Submitted',
              attendanceNote:
                absentRoster.length > 0
                  ? absentRoster.length + ' absent (' + absentRoster.join(', ') + ')'
                  : 'All on time',
            });
          }
          return row;
        });
        state.remarks.unshift({
          id: 'rem-' + Date.now(),
          dateLabel: 'Dec 13',
          teacherName: 'Dawit Tadesse',
          lessonTitle: targetSession ? targetSession.title : 'Live Session',
          note: '"' + note + '"',
        });
        persist();
        renderTeacherReportsPage();
        showToast('Class report submitted and synced to Admin & Student Home.');
      });
    }
  }

  // --------------------------------------------------------------------------
  // Page 8: Teacher Comments & Earnings
  // --------------------------------------------------------------------------
  function renderTeacherCommentsPage() {
    var list = qs('#teacher-comments-list');
    if (list) {
      list.innerHTML = state.comments
        .map(function (msg) {
          return (
            '<article class="surface-card">' +
            '<div class="summary-row"><strong style="font-size:12px;">' +
            escapeHtml(msg.senderName) +
            ' (' +
            escapeHtml(msg.senderRole) +
            ')</strong><span style="font-size:12px;color:var(--on-surface-variant);">' +
            escapeHtml(msg.timestamp) +
            '</span></div>' +
            '<p>' +
            escapeHtml(msg.text) +
            '</p>' +
            msg.replies
              .map(function (r) {
                return (
                  '<div class="alert-box alert-box--info"><strong>' +
                  escapeHtml(r.author) +
                  ' · ' +
                  escapeHtml(r.timestamp) +
                  ': </strong>' +
                  escapeHtml(r.text) +
                  '</div>'
                );
              })
              .join('') +
            '<form data-reply-form="' +
            escapeHtml(msg.id) +
            '" data-reply-author="Dawit Tadesse" data-reply-role="Teacher" style="display:flex;gap:8px;">' +
            '<input type="text" placeholder="Reply as Teacher Dawit..." class="input-control" style="padding:8px 12px;font-size:12px;" />' +
            '<button type="submit" class="btn btn-primary btn-sm">Reply</button></form></article>'
          );
        })
        .join('');
    }
    var payList = qs('#teacher-payouts-list');
    if (payList) {
      payList.innerHTML = state.payments
        .filter(function (p) {
          return p.role === 'Teacher payout';
        })
        .map(function (pay) {
          return (
            '<article class="surface-card" style="flex-direction:row;align-items:center;justify-content:space-between;">' +
            '<div class="stack-xs"><strong>' +
            escapeHtml(pay.description) +
            '</strong><span style="font-family:var(--font-mono);font-size:12px;color:var(--on-surface-variant);">Ref: ' +
            escapeHtml(pay.reference) +
            '</span></div>' +
            '<div style="text-align:right;"><strong class="price-mono tabular-nums" style="display:block;">' +
            pay.amountEtb.toLocaleString() +
            ' ETB</strong><span class="badge ' +
            (pay.status === 'Paid' ? 'badge-success' : 'badge-warning') +
            '">' +
            escapeHtml(pay.status) +
            '</span></div></article>'
          );
        })
        .join('');
    }
  }

  // --------------------------------------------------------------------------
  // Admin Shared Sidebar Badges + Individual Admin Pages
  // --------------------------------------------------------------------------
  function syncAdminSidebarBadges() {
    var pendingApprovals = state.approvals.filter(function (a) {
      return a.status === 'pending';
    }).length;
    var pendingLessonPlans = state.lessonPlans.filter(function (lp) {
      return lp.verificationStatus === 'Pending Admin Verification';
    }).length;
    var pendingPayments = state.payments.filter(function (p) {
      return p.status === 'Pending';
    }).length;
    var unanswered = state.comments.filter(function (c) {
      return !c.replied;
    }).length;

    var setB = function (id, count) {
      var el = qs(id);
      if (!el) return;
      el.textContent = String(count);
      el.hidden = count === 0;
    };
    setB('#admin-badge-approvals', pendingApprovals);
    setB('#admin-badge-lesson-plans', pendingLessonPlans);
    setB('#admin-badge-payments', pendingPayments);
    setB('#admin-badge-inbox', unanswered);
  }

  function assignStudentToTeacher(studentName, teacherId, mode, groupChoice, scheduleTime) {
    var teacher =
      state.teachers.filter(function (t) {
        return t.id === teacherId;
      })[0] || state.teachers[0];
    var regStu =
      state.studentsRegistry.filter(function (s) {
        return s.name === studentName;
      })[0] || {
        id: 'stu-reg-' + Date.now(),
        name: studentName,
        initials: getInitials(studentName),
        email: '',
        phone: '+251 911 00 00 00',
        course: 'General English',
        mode: mode,
        level: 'Intermediate (B1)',
      };

    var groupId = groupChoice;
    var groupTitle = '';
    if (mode === 'Private 1-to-1' || groupChoice === '__new_personal__') {
      groupId = 'grp-' + Date.now();
      groupTitle = 'Private 1-to-1 — ' + studentName;
      state.groups.unshift({
        id: groupId,
        name: groupTitle,
        course: regStu.course || 'General English',
        mode: 'Private 1-to-1',
        teacherId: teacher.id,
        teacherName: teacher.name,
        scheduleTime: scheduleTime || '6:00 PM EAT (Custom)',
        enrolledCount: 1,
        maxCount: 1,
        dayProgress: 'Day 1 of 20',
        dayCompleted: 1,
        totalDays: 20,
        attendanceRate: 100,
        meetCode: teacher.meetUrl,
      });
      state.teacherSessions.push({
        id: 'ts-' + Date.now(),
        groupId: groupId,
        targetKind: 'student',
        studentId: 'as-' + Date.now(),
        teacherId: teacher.id,
        teacherName: teacher.name,
        timeRange: scheduleTime || '6:00 PM EAT',
        title: groupTitle,
        subtitle: (regStu.course || 'General English') + ' • Day 1 of 20',
        statusBadge: 'Assigned',
        statusTone: 'primary',
        meetCode: teacher.meetUrl,
        roster: [studentName],
      });
    } else {
      var targetGrp =
        state.groups.filter(function (g) {
          return g.id === groupChoice;
        })[0] || state.groups[0];
      groupId = targetGrp.id;
      groupTitle = targetGrp.name;
      state.groups = state.groups.map(function (g) {
        return g.id === groupId
          ? Object.assign({}, g, {
              teacherId: teacher.id,
              teacherName: teacher.name,
              enrolledCount: Math.min(g.maxCount, g.enrolledCount + 1),
            })
          : g;
      });
    }

    // Update studentsRegistry
    state.studentsRegistry = state.studentsRegistry.map(function (r) {
      if (r.name === studentName) {
        return Object.assign({}, r, {
          mode: mode,
          assignedTeacherId: teacher.id,
          assignedTeacherName: teacher.name,
          groupId: groupId,
          groupTitle: groupTitle,
          status: 'Assigned',
        });
      }
      return r;
    });

    // Add or update assignedStudents for Teacher Portal
    var existingAs = state.assignedStudents.some(function (a) {
      return a.name === studentName;
    });
    if (existingAs) {
      state.assignedStudents = state.assignedStudents.map(function (a) {
        if (a.name === studentName) {
          return Object.assign({}, a, {
            teacherId: teacher.id,
            teacherName: teacher.name,
            groupId: groupId,
            groupTitle: groupTitle,
            mode: mode,
          });
        }
        return a;
      });
    } else {
      state.assignedStudents.unshift({
        id: 'as-' + Date.now(),
        name: regStu.name,
        initials: regStu.initials || getInitials(regStu.name),
        email: regStu.email || '',
        phone: regStu.phone || '+251 911 00 00 00',
        teacherId: teacher.id,
        teacherName: teacher.name,
        groupId: groupId,
        sessionId: 'ts-1',
        groupTitle: groupTitle,
        course: regStu.course || 'General English',
        mode: mode,
        level: regStu.level || 'Intermediate (B1)',
        dayCompleted: 1,
        totalDays: 20,
        attendanceRate: 100,
        todayStatus: 'Present',
        skills: { speaking: 72, listening: 76, vocabulary: 74, grammar: 70 },
        latestRemark: 'Newly assigned to Teacher ' + teacher.name + '. Ready for Day 1.',
        homework: 'Complete introductory speaking warm-up.',
      });
    }

    if (state.student.name === studentName) {
      state.student.teacherId = teacher.id;
      state.student.teacherName = teacher.name;
      state.student.groupId = groupId;
      state.student.groupName = groupTitle;
      state.student.mode = mode;
      state.student.meetUrl = teacher.meetUrl;
    }

    return { teacher: teacher, groupTitle: groupTitle };
  }

  function renderAdminDashboardPage() {
    syncAdminSidebarBadges();
    var pendingApprovals = state.approvals.filter(function (a) {
      return a.status === 'pending';
    });
    var missing = state.adminSessions.filter(function (s) {
      return s.reportStatus === 'Missing';
    });
    var unanswered = state.comments.filter(function (c) {
      return !c.replied;
    });

    if (qs('#kpi-approvals-count')) qs('#kpi-approvals-count').textContent = String(pendingApprovals.length);
    if (qs('#kpi-missing-count')) qs('#kpi-missing-count').textContent = String(missing.length);
    if (qs('#kpi-comments-count')) qs('#kpi-comments-count').textContent = String(unanswered.length);

    var q = adminSearch.trim().toLowerCase();
    var tbody = qs('#admin-sessions-tbody');
    if (tbody) {
      var rows = state.adminSessions.filter(function (r) {
        return (
          !q ||
          r.classTitle.toLowerCase().indexOf(q) !== -1 ||
          r.teacherName.toLowerCase().indexOf(q) !== -1
        );
      });
      tbody.innerHTML = rows
        .map(function (r) {
          var repClass =
            r.reportStatus === 'Live now'
              ? 'badge-primary'
              : r.reportStatus === 'Submitted'
              ? 'badge-success'
              : 'badge-error';
          return (
            '<tr class="is-clickable" data-join-meet="' +
            escapeHtml(r.classTitle) +
            '" data-join-teacher="' +
            escapeHtml(r.teacherName) +
            '" data-join-code="' +
            escapeHtml(r.meetCode) +
            '" data-join-time="' +
            escapeHtml(r.time + ' EAT') +
            '" data-join-role="admin">' +
            '<td style="font-family:var(--font-mono);font-size:12px;" class="tabular-nums">' +
            escapeHtml(r.time) +
            '</td><td><strong style="display:block;font-size:13px;">' +
            escapeHtml(r.classTitle) +
            '</strong><span style="font-size:12px;color:var(--on-surface-variant);">Teacher: ' +
            escapeHtml(r.teacherName) +
            '</span></td><td><span style="display:block;font-size:12px;">' +
            escapeHtml(r.joinedSummary) +
            '</span><span style="font-size:12px;color:var(--on-surface-variant);">' +
            escapeHtml(r.attendanceNote) +
            '</span></td><td><span class="badge ' +
            repClass +
            '">' +
            escapeHtml(r.reportStatus) +
            '</span></td></tr>'
          );
        })
        .join('');
    }

    var previewApp = qs('#admin-preview-approvals');
    if (previewApp) {
      previewApp.innerHTML = pendingApprovals
        .slice(0, 2)
        .map(function (app) {
          return (
            '<li class="summary-row" style="border-top:1px solid var(--outline-variant);padding-top:8px;">' +
            '<div class="stack-xs"><strong style="font-size:13px;">' +
            escapeHtml(app.studentName) +
            '</strong><span style="font-size:12px;color:var(--on-surface-variant);">' +
            escapeHtml(app.detail) +
            '</span></div><a href="/templates/admin_approvals.html" class="btn btn-primary btn-sm">Review</a></li>'
          );
        })
        .join('');
    }

    var prevCom = qs('#admin-preview-comment');
    if (prevCom && unanswered[0]) {
      prevCom.innerHTML =
        '<div class="surface-card surface-card--low" style="padding:12px;"><div class="summary-row"><strong style="font-size:12px;">' +
        escapeHtml(unanswered[0].senderName) +
        '</strong><span style="font-size:12px;color:var(--on-surface-variant);">' +
        escapeHtml(unanswered[0].timestamp) +
        '</span></div><p style="font-size:12px;color:var(--on-surface-variant);">"' +
        escapeHtml(unanswered[0].text) +
        '"</p></div>';
    }

    var resPrev = qs('#admin-reschedules-preview');
    if (resPrev) {
      resPrev.innerHTML =
        state.reschedules.length === 0
          ? '<p style="font-size:12px;color:var(--on-surface-variant);">No reschedule logs yet.</p>'
          : state.reschedules
              .slice(0, 3)
              .map(function (r) {
                return (
                  '<div class="surface-card surface-card--low" style="padding:10px;gap:4px;">' +
                  '<div class="summary-row"><strong style="font-size:12px;">' +
                  escapeHtml(r.classTitle) +
                  '</strong><span class="badge ' +
                  (r.status === 'Confirmed' ? 'badge-success' : 'badge-warning') +
                  '">' +
                  escapeHtml(r.status) +
                  '</span></div>' +
                  '<span style="font-size:11px;color:var(--on-surface-variant);">' +
                  escapeHtml(r.proposedBy) +
                  ' &bull; ' +
                  escapeHtml(r.requestedDate) +
                  ' ' +
                  escapeHtml(formatReadableTime(r.requestedTime)) +
                  '</span></div>'
                );
              })
              .join('');
    }
  }

  function renderAdminApprovalsPage() {
    syncAdminSidebarBadges();
    var q = adminSearch.trim().toLowerCase();
    var list = qs('#admin-approvals-list');
    if (!list) return;
    var items = state.approvals.filter(function (a) {
      var mQ =
        !q ||
        a.studentName.toLowerCase().indexOf(q) !== -1 ||
        a.detail.toLowerCase().indexOf(q) !== -1;
      var mTab = approvalFilter === 'all' || a.status === approvalFilter;
      return mQ && mTab;
    });

    var teacherOpts = state.teachers
      .map(function (t) {
        return '<option value="' + escapeHtml(t.id) + '">Assign: ' + escapeHtml(t.name) + '</option>';
      })
      .join('');

    list.innerHTML = items
      .map(function (a) {
        return (
          '<article class="surface-card" style="flex-direction:row;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">' +
          '<div class="stack-xs"><div><strong class="headline-sm" style="font-size:16px;">' +
          escapeHtml(a.studentName) +
          '</strong> <span style="font-size:12px;color:var(--on-surface-variant);">· ' +
          escapeHtml(a.submittedAt) +
          '</span></div><p style="font-size:13px;color:var(--on-surface-variant);">' +
          escapeHtml(a.detail) +
          ' · Course: ' +
          escapeHtml(a.requestedCourse) +
          ' (' +
          escapeHtml(a.requestedMode) +
          ')</p></div>' +
          (a.status === 'pending'
            ? '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
              '<select class="input-control" style="padding:6px 10px;font-size:12px;width:auto;" data-approval-teacher="' +
              escapeHtml(a.id) +
              '">' +
              teacherOpts +
              '</select>' +
              '<button type="button" class="btn btn-primary btn-sm" data-approve-id="' +
              escapeHtml(a.id) +
              '">Approve &amp; Assign</button><button type="button" class="btn btn-danger-outline btn-sm" data-decline-id="' +
              escapeHtml(a.id) +
              '">Decline</button></div>'
            : '<span class="badge ' +
              (a.status === 'approved' ? 'badge-success' : 'badge-error') +
              '" style="text-transform:capitalize;">' +
              escapeHtml(a.status) +
              '</span>') +
          '</article>'
        );
      })
      .join('');
  }

  function renderAdminLessonPlansPage() {
    syncAdminSidebarBadges();
    var targetSel = qs('#admin-lp-target');
    if (targetSel && !targetSel.dataset.hydrated) {
      var groupOpts = state.groups
        .map(function (g) {
          return (
            '<option value="group|' +
            escapeHtml(g.id) +
            '">Group: ' +
            escapeHtml(g.name) +
            ' (Teacher: ' +
            escapeHtml(g.teacherName) +
            ')</option>'
          );
        })
        .join('');
      var stuOpts = state.assignedStudents
        .map(function (s) {
          return (
            '<option value="student|' +
            escapeHtml(s.id) +
            '">Personal: ' +
            escapeHtml(s.name) +
            ' (Teacher: ' +
            escapeHtml(s.teacherName || 'Dawit Tadesse') +
            ')</option>'
          );
        })
        .join('');
      targetSel.innerHTML = groupOpts + stuOpts;
      targetSel.dataset.hydrated = '1';
    }

    var q = adminSearch.trim().toLowerCase();
    var list = qs('#admin-lesson-plans-list');
    if (!list) return;

    var items = state.lessonPlans.filter(function (lp) {
      var vStatus = lp.verificationStatus || 'Verified';
      var mTab = lessonPlanFilter === 'all' || vStatus === lessonPlanFilter;
      var mQ =
        !q ||
        lp.unitTitle.toLowerCase().indexOf(q) !== -1 ||
        lp.targetTitle.toLowerCase().indexOf(q) !== -1 ||
        (lp.createdByName || lp.teacherName).toLowerCase().indexOf(q) !== -1;
      return mTab && mQ;
    });

    list.innerHTML =
      items.length === 0
        ? '<div class="surface-card"><p class="body-muted">No lesson plans match this filter.</p></div>'
        : items
            .map(function (lp) {
              var vStatus = lp.verificationStatus || 'Verified';
              var vClass =
                vStatus === 'Verified'
                  ? 'badge-success'
                  : vStatus === 'Revision Requested'
                  ? 'badge-error'
                  : 'badge-warning';
              var creatorRole = lp.createdByRole || 'Teacher';
              var creatorName = lp.createdByName || lp.teacherName;

              return (
                '<article class="lesson-plan-card">' +
                '<div class="summary-row" style="flex-wrap:wrap;gap:8px;">' +
                '<div class="stack-xs">' +
                '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
                '<strong style="font-size:15px;color:var(--primary);">' +
                escapeHtml(lp.unitTitle) +
                '</strong>' +
                '<span class="badge ' +
                vClass +
                '">' +
                escapeHtml(vStatus) +
                '</span>' +
                '</div>' +
                '<span style="font-size:12px;color:var(--on-surface-variant);">' +
                escapeHtml(lp.targetTitle) +
                ' &bull; ' +
                escapeHtml(lp.scheduledDate) +
                ' &bull; Created by <strong>' +
                escapeHtml(creatorRole + ': ' + creatorName) +
                '</strong>' +
                (lp.verifiedBy ? ' &bull; Verified by ' + escapeHtml(lp.verifiedBy) : '') +
                '</span>' +
                '</div>' +
                '</div>' +
                '<p style="font-size:12px;"><strong>Objectives:</strong> ' +
                escapeHtml(lp.objectives) +
                '</p>' +
                '<p style="font-size:12px;color:var(--on-surface-variant);"><strong>Activities:</strong> ' +
                escapeHtml(lp.activities) +
                '</p>' +
                '<p style="font-size:12px;color:var(--on-surface-variant);"><strong>Homework:</strong> ' +
                escapeHtml(lp.homework) +
                '</p>' +
                (vStatus === 'Pending Admin Verification'
                  ? '<div style="display:flex;gap:8px;flex-wrap:wrap;padding-top:4px;">' +
                    '<button type="button" class="btn btn-primary btn-sm" data-verify-lp="' +
                    escapeHtml(lp.id) +
                    '">Verify Lesson Plan</button>' +
                    '<button type="button" class="btn btn-danger-outline btn-sm" data-revise-lp="' +
                    escapeHtml(lp.id) +
                    '">Request Revision</button>' +
                    '</div>'
                  : '') +
                '</article>'
              );
            })
            .join('');
  }

  function initAdminLessonPlansPage() {
    renderAdminLessonPlansPage();

    var form = qs('#admin-lesson-plan-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var rawTarget = (qs('#admin-lp-target').value || '').split('|');
        var kind = rawTarget[0] || 'group';
        var tid = rawTarget[1] || 'grp-1';
        var unit = (qs('#admin-lp-unit').value || '').trim();
        var schedDate = (qs('#admin-lp-date').value || '').trim();
        var obj = (qs('#admin-lp-objectives').value || '').trim();
        var act = (qs('#admin-lp-activities').value || '').trim();
        var hw = (qs('#admin-lp-homework').value || '').trim();
        if (!unit || !obj) return;

        var targetTitle = '';
        var teacherName = 'Dawit Tadesse';
        var dayNum = 9;
        if (kind === 'group') {
          var g =
            state.groups.filter(function (x) {
              return x.id === tid;
            })[0] || state.groups[0];
          targetTitle = g.name;
          teacherName = g.teacherName;
          dayNum = (g.dayCompleted || 8) + 1;
        } else {
          var s =
            state.assignedStudents.filter(function (x) {
              return x.id === tid;
            })[0] || state.assignedStudents[0];
          targetTitle = s.name + ' (Personal 1-to-1)';
          teacherName = s.teacherName || 'Dawit Tadesse';
          dayNum = s.dayCompleted + 1;
        }

        state.lessonPlans.unshift({
          id: 'lp-' + Date.now(),
          targetKind: kind,
          targetId: tid,
          targetTitle: targetTitle,
          teacherName: teacherName,
          createdByRole: 'Admin',
          createdByName: 'Mekdes Alemu',
          verificationStatus: 'Verified',
          verifiedBy: 'Mekdes Alemu',
          verifiedAt: 'Just now',
          revisionNote: '',
          dayNumber: dayNum,
          unitTitle: unit,
          objectives: obj,
          activities: act,
          homework: hw,
          scheduledDate: schedDate || 'Upcoming',
          updatedAt: 'Just now',
        });

        qs('#admin-lp-unit').value = '';
        qs('#admin-lp-objectives').value = '';
        qs('#admin-lp-activities').value = '';
        qs('#admin-lp-homework').value = '';
        persist();
        renderAdminLessonPlansPage();
        showToast('Verified Admin lesson plan published for ' + targetTitle + '.');
      });
    }
  }

  function renderAdminPaymentsPage() {
    syncAdminSidebarBadges();
    var q = adminSearch.trim().toLowerCase();
    var tbody = qs('#admin-payments-tbody');
    if (!tbody) return;
    var items = state.payments.filter(function (p) {
      return (
        !q ||
        p.partyName.toLowerCase().indexOf(q) !== -1 ||
        p.reference.toLowerCase().indexOf(q) !== -1
      );
    });
    tbody.innerHTML = items
      .map(function (p) {
        return (
          '<tr><td><strong>' +
          escapeHtml(p.partyName) +
          '</strong></td><td><span style="display:block;font-size:12px;font-weight:600;color:var(--primary);">' +
          escapeHtml(p.role) +
          '</span><span style="font-size:12px;color:var(--on-surface-variant);">' +
          escapeHtml(p.description) +
          '</span></td><td style="font-family:var(--font-mono);font-size:12px;color:var(--on-surface-variant);">' +
          escapeHtml(p.reference) +
          '</td><td style="text-align:right;font-family:var(--font-mono);font-weight:700;" class="tabular-nums">' +
          p.amountEtb.toLocaleString() +
          ' ETB</td><td>' +
          (p.status === 'Pending'
            ? '<button type="button" class="btn btn-primary btn-sm" data-verify-payment="' +
              escapeHtml(p.id) +
              '">' +
              (p.role === 'Teacher payout' ? 'Release payout' : 'Verify payment') +
              '</button>'
            : '<span class="badge badge-success">' + escapeHtml(p.status) + '</span>') +
          '</td></tr>'
        );
      })
      .join('');
  }

  function renderAdminGroupsPage() {
    syncAdminSidebarBadges();
    var q = adminSearch.trim().toLowerCase();

    // Populate Assign Student dropdowns
    var stuSel = qs('#assign-student-select');
    if (stuSel) {
      var sortedStu = state.studentsRegistry.slice().sort(function (a, b) {
        if (a.status === 'Awaiting Assignment' && b.status !== 'Awaiting Assignment') return -1;
        if (a.status !== 'Awaiting Assignment' && b.status === 'Awaiting Assignment') return 1;
        return a.name.localeCompare(b.name);
      });
      stuSel.innerHTML = sortedStu
        .map(function (s) {
          return (
            '<option value="' +
            escapeHtml(s.name) +
            '">' +
            escapeHtml(s.name) +
            ' (' +
            escapeHtml(s.course) +
            ' • ' +
            escapeHtml(s.status) +
            ')</option>'
          );
        })
        .join('');
    }

    var tchSel = qs('#assign-teacher-select');
    if (tchSel) {
      tchSel.innerHTML = state.teachers
        .map(function (t) {
          return (
            '<option value="' +
            escapeHtml(t.id) +
            '">' +
            escapeHtml(t.name) +
            ' (' +
            escapeHtml(t.specialty) +
            ')</option>'
          );
        })
        .join('');
    }

    var grpSel = qs('#assign-group-select');
    if (grpSel) {
      grpSel.innerHTML =
        state.groups
          .map(function (g) {
            return (
              '<option value="' +
              escapeHtml(g.id) +
              '">' +
              escapeHtml(g.name) +
              ' (' +
              escapeHtml(g.teacherName) +
              ')</option>'
            );
          })
          .join('') + '<option value="__new_personal__">+ Create New Personal 1-to-1 Room</option>';
    }

    // Teachers Directory
    if (qs('#admin-teachers-count')) qs('#admin-teachers-count').textContent = state.teachers.length + ' teachers';
    var tchList = qs('#admin-teachers-list');
    if (tchList) {
      var filteredTch = state.teachers.filter(function (t) {
        return !q || t.name.toLowerCase().indexOf(q) !== -1 || t.specialty.toLowerCase().indexOf(q) !== -1;
      });
      tchList.innerHTML = filteredTch
        .map(function (t) {
          var assignedCount = state.assignedStudents.filter(function (s) {
            return s.teacherId === t.id;
          }).length;
          return (
            '<article class="surface-card">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">' +
            '<div style="display:flex;align-items:center;gap:12px;">' +
            '<div class="avatar-circle">' +
            escapeHtml(t.initials) +
            '</div>' +
            '<div class="stack-xs">' +
            '<strong class="headline-sm" style="font-size:16px;">' +
            escapeHtml(t.name) +
            '</strong>' +
            '<span style="font-size:12px;color:var(--on-surface-variant);">' +
            escapeHtml(t.specialty) +
            '</span>' +
            '</div>' +
            '</div>' +
            '<span class="badge badge-success">' +
            assignedCount +
            ' students</span>' +
            '</div>' +
            '<div style="border-top:1px solid var(--outline-variant);padding-top:10px;font-size:12px;color:var(--on-surface-variant);" class="stack-xs">' +
            '<span>Meet: <span style="font-family:var(--font-mono);color:var(--primary);">' +
            escapeHtml(t.meetUrl) +
            '</span></span>' +
            '<span>Phone: ' +
            escapeHtml(t.phone) +
            ' &bull; Rate: ' +
            t.ratePerSessionEtb +
            ' ETB / class</span>' +
            '</div>' +
            '</article>'
          );
        })
        .join('');
    }

    // Signed-up students registry table
    if (qs('#admin-registry-count')) {
      qs('#admin-registry-count').textContent = state.studentsRegistry.length + ' students';
    }
    var regBody = qs('#admin-students-registry-tbody');
    if (regBody) {
      var filteredStu = state.studentsRegistry.filter(function (s) {
        return (
          !q ||
          s.name.toLowerCase().indexOf(q) !== -1 ||
          s.assignedTeacherName.toLowerCase().indexOf(q) !== -1 ||
          s.course.toLowerCase().indexOf(q) !== -1
        );
      });
      regBody.innerHTML = filteredStu
        .map(function (s) {
          var isAssigned = s.status === 'Assigned';
          return (
            '<tr>' +
            '<td><strong>' +
            escapeHtml(s.name) +
            '</strong><span style="display:block;font-size:11px;color:var(--on-surface-variant);">' +
            escapeHtml(s.email) +
            '</span></td>' +
            '<td><span style="display:block;font-size:12px;font-weight:600;">' +
            escapeHtml(s.course) +
            '</span><span style="font-size:11px;color:var(--on-surface-variant);">' +
            escapeHtml(s.mode) +
            '</span></td>' +
            '<td style="font-size:13px;">' +
            (s.assignedTeacherName
              ? '<strong>' + escapeHtml(s.assignedTeacherName) + '</strong>'
              : '<span style="color:var(--warning);font-weight:600;">Unassigned</span>') +
            '</td>' +
            '<td style="font-size:12px;color:var(--on-surface-variant);">' +
            escapeHtml(s.groupTitle || 'Select above to assign') +
            '</td>' +
            '<td><span class="badge ' +
            (isAssigned ? 'badge-success' : 'badge-warning') +
            '">' +
            escapeHtml(s.status) +
            '</span></td>' +
            '</tr>'
          );
        })
        .join('');
    }

    var list = qs('#admin-groups-list');
    if (list) {
      list.innerHTML = state.groups
        .filter(function (g) {
          return (
            !q ||
            g.name.toLowerCase().indexOf(q) !== -1 ||
            g.teacherName.toLowerCase().indexOf(q) !== -1
          );
        })
        .map(function (g) {
          return (
            '<article class="surface-card"><div class="summary-row" style="align-items:flex-start;"><div class="stack-xs"><h3 class="headline-sm" style="font-size:16px;">' +
            escapeHtml(g.name) +
            '</h3><span style="font-size:12px;color:var(--on-surface-variant);">' +
            escapeHtml(g.course) +
            ' · ' +
            escapeHtml(g.mode) +
            '</span></div><span class="badge badge-primary tabular-nums">' +
            g.enrolledCount +
            '/' +
            g.maxCount +
            ' seats</span></div><div style="border-top:1px solid var(--outline-variant);padding-top:10px;font-size:12px;color:var(--on-surface-variant);" class="stack-xs"><span>Teacher: <strong style="color:var(--on-surface);">' +
            escapeHtml(g.teacherName) +
            '</strong></span><span>Schedule: ' +
            escapeHtml(g.scheduleTime) +
            '</span><span>Progress: ' +
            escapeHtml(g.dayProgress) +
            '</span></div></article>'
          );
        })
        .join('');
    }
  }

  function initAdminGroupsPage() {
    renderAdminGroupsPage();

    var addTeacherForm = qs('#admin-add-teacher-form');
    if (addTeacherForm) {
      addTeacherForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var name = (qs('#new-teacher-name').value || '').trim();
        var spec = (qs('#new-teacher-specialty').value || '').trim();
        var email = (qs('#new-teacher-email').value || '').trim();
        var phone = (qs('#new-teacher-phone').value || '').trim();
        var meet = (qs('#new-teacher-meet').value || '').trim();
        var rate = Number(qs('#new-teacher-rate').value || 700);
        if (!name || !email) return;

        state.teachers.unshift({
          id: 'tch-' + Date.now(),
          name: name,
          initials: getInitials(name),
          email: email,
          phone: phone,
          specialty: spec || 'General English',
          meetUrl: meet || 'meet.google.com/gur-new-room',
          ratePerSessionEtb: rate,
          status: 'Active',
        });
        addTeacherForm.reset();
        qs('#new-teacher-rate').value = '700';
        persist();
        renderAdminGroupsPage();
        showToast('Teacher ' + name + ' added and ready for student assignment.');
      });
    }

    var assignForm = qs('#admin-assign-student-form');
    if (assignForm) {
      assignForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var studentName = qs('#assign-student-select').value;
        var teacherId = qs('#assign-teacher-select').value;
        var mode = qs('#assign-mode-select').value;
        var groupChoice = qs('#assign-group-select').value;
        var sched = (qs('#assign-schedule-input').value || '').trim();
        if (!studentName || !teacherId) return;

        var result = assignStudentToTeacher(studentName, teacherId, mode, groupChoice, sched);
        persist();
        renderAdminGroupsPage();
        showToast('Assigned ' + studentName + ' to Teacher ' + result.teacher.name + ' (' + result.groupTitle + ').');
      });
    }
  }

  function renderAdminInboxPage() {
    syncAdminSidebarBadges();
    var q = adminSearch.trim().toLowerCase();
    var list = qs('#admin-inbox-list');
    if (!list) return;
    var items = state.comments.filter(function (c) {
      var mQ =
        !q ||
        c.senderName.toLowerCase().indexOf(q) !== -1 ||
        c.text.toLowerCase().indexOf(q) !== -1;
      var mTab = inboxFilter === 'all' || !c.replied;
      return mQ && mTab;
    });
    list.innerHTML = items
      .map(function (m) {
        return (
          '<article class="surface-card"><div class="summary-row"><strong style="font-size:12px;">' +
          escapeHtml(m.senderName) +
          ' (' +
          escapeHtml(m.senderRole) +
          ')</strong><div style="display:flex;align-items:center;gap:8px;"><span class="badge ' +
          (m.replied ? 'badge-success' : 'badge-error') +
          '">' +
          (m.replied ? 'Answered' : 'Needs reply') +
          '</span><span style="font-size:12px;color:var(--on-surface-variant);">' +
          escapeHtml(m.timestamp) +
          '</span></div></div><p>' +
          escapeHtml(m.text) +
          '</p>' +
          m.replies
            .map(function (r) {
              return (
                '<div class="alert-box alert-box--info"><strong>' +
                escapeHtml(r.author) +
                ' (' +
                escapeHtml(r.role) +
                ') · ' +
                escapeHtml(r.timestamp) +
                ': </strong>' +
                escapeHtml(r.text) +
                '</div>'
              );
            })
            .join('') +
          '<form data-reply-form="' +
          escapeHtml(m.id) +
          '" data-reply-author="Mekdes Alemu" data-reply-role="Admin" style="display:flex;gap:8px;"><input type="text" placeholder="Reply to ' +
          escapeHtml(m.senderName) +
          '..." class="input-control" style="padding:8px 12px;font-size:12px;" /><button type="submit" class="btn btn-primary btn-sm">Send reply</button></form></article>'
        );
      })
      .join('');
  }

  // --------------------------------------------------------------------------
  // Shared Global Listeners (Modal, Reschedule Confirm/Decline, Replies, Reset)
  // --------------------------------------------------------------------------
  function bindSharedListeners(pageId) {
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;

      var joinBtn = t.closest('[data-join-meet]');
      if (joinBtn) {
        openMeetModal({
          title: joinBtn.getAttribute('data-join-meet'),
          teacherName: joinBtn.getAttribute('data-join-teacher') || 'Dawit Tadesse',
          meetCode: joinBtn.getAttribute('data-join-code') || 'meet.google.com/gur-sha-40b',
          timeLabel: joinBtn.getAttribute('data-join-time') || '4:00 PM EAT',
          role: joinBtn.getAttribute('data-join-role') || 'student',
        });
        return;
      }

      // Two-way Reschedule Confirm / Decline
      var resActionBtn = t.closest('[data-res-action]');
      if (resActionBtn) {
        var resId = resActionBtn.getAttribute('data-res-id');
        var action = resActionBtn.getAttribute('data-res-action');
        var actorRole = resActionBtn.getAttribute('data-res-actor-role') || 'student';
        var newStatus = action === 'confirm' ? 'Confirmed' : 'Declined';

        state.reschedules = state.reschedules.map(function (r) {
          if (r.id !== resId) return r;
          var actorName = actorRole === 'teacher' ? r.teacherName : r.studentName;
          var entry = {
            actor: actorName,
            role: actorRole === 'teacher' ? 'Teacher' : 'Student',
            action:
              action === 'confirm'
                ? 'Confirmed reschedule to ' + r.requestedDate + ' at ' + formatReadableTime(r.requestedTime)
                : 'Declined proposed reschedule',
            timestamp: 'Just now',
            note: '',
          };
          if (action === 'confirm') {
            state.teacherSessions = state.teacherSessions.map(function (s) {
              return s.id === r.sessionId
                ? Object.assign({}, s, {
                    statusBadge: 'Rescheduled',
                    statusTone: 'success',
                    rescheduledTo: { date: r.requestedDate, time: r.requestedTime, reason: r.reason },
                  })
                : s;
            });
            if (r.studentName === state.student.name || r.groupId === state.student.groupId) {
              state.student.nextClassTime = formatReadableTime(r.requestedTime);
              state.student.nextClassCountdown = 'Rescheduled • ' + r.requestedDate;
            }
          }
          return Object.assign({}, r, {
            status: newStatus,
            history: (r.history || []).concat([entry]),
          });
        });

        state.notifications.unshift({
          id: 'not-' + Date.now(),
          title: 'Reschedule ' + newStatus.toLowerCase(),
          body: 'Schedule update recorded in Gursha English reschedule log.',
          time: 'Just now',
          read: false,
        });

        persist();
        if (pageId === 'student-home') renderStudentHomePage();
        if (pageId === 'class-history') renderClassHistoryPage();
        if (pageId === 'teacher-classes') renderTeacherClassesPage();
        if (pageId === 'teacher-progress') renderTeacherProgressPage();
        showToast('Reschedule ' + newStatus.toLowerCase() + ' & recorded.');
        return;
      }

      var appBtn = t.closest('[data-approve-id]');
      if (appBtn) {
        var aid = appBtn.getAttribute('data-approve-id');
        var teacherSelect = qs('[data-approval-teacher="' + aid + '"]');
        var chosenTeacherId = teacherSelect ? teacherSelect.value : state.teachers[0].id;
        var approvedStudentName = '';
        var approvedMode = 'Group Class';

        state.approvals = state.approvals.map(function (a) {
          if (a.id === aid) {
            approvedStudentName = a.studentName;
            approvedMode = a.requestedMode || 'Group Class';
            if (a.studentName === state.student.name) {
              state.student.mode = a.requestedMode;
              state.student.course = a.requestedCourse;
              state.student.monthlyFeeEtb =
                a.requestedMode === 'Private 1-to-1' ? 4800 : 2400;
            }
            return Object.assign({}, a, { status: 'approved' });
          }
          return a;
        });

        if (approvedStudentName && chosenTeacherId) {
          var targetGroupId =
            approvedMode === 'Private 1-to-1'
              ? '__new_personal__'
              : (state.groups.filter(function (g) {
                  return g.teacherId === chosenTeacherId && g.mode === 'Group Class';
                })[0] || state.groups[0]).id;
          assignStudentToTeacher(approvedStudentName, chosenTeacherId, approvedMode, targetGroupId, '4:00 PM EAT');
        }

        persist();
        renderAdminApprovalsPage();
        showToast('Approved & assigned ' + approvedStudentName + ' to teacher.');
        return;
      }

      var decBtn = t.closest('[data-decline-id]');
      if (decBtn) {
        var did = decBtn.getAttribute('data-decline-id');
        state.approvals = state.approvals.map(function (a) {
          return a.id === did ? Object.assign({}, a, { status: 'declined' }) : a;
        });
        persist();
        renderAdminApprovalsPage();
        showToast('Request declined.');
        return;
      }

      var payBtn = t.closest('[data-verify-payment]');
      if (payBtn) {
        var pid = payBtn.getAttribute('data-verify-payment');
        state.payments = state.payments.map(function (p) {
          return p.id === pid
            ? Object.assign({}, p, { status: p.role === 'Teacher payout' ? 'Paid' : 'Verified' })
            : p;
        });
        persist();
        renderAdminPaymentsPage();
        showToast('Payment record updated.');
        return;
      }

      var af = t.closest('[data-approval-filter]');
      if (af) {
        approvalFilter = af.getAttribute('data-approval-filter');
        qsa('[data-approval-filter]').forEach(function (b) {
          b.classList.toggle('is-active', b.getAttribute('data-approval-filter') === approvalFilter);
        });
        renderAdminApprovalsPage();
        return;
      }

      var inf = t.closest('[data-inbox-filter]');
      if (inf) {
        inboxFilter = inf.getAttribute('data-inbox-filter');
        qsa('[data-inbox-filter]').forEach(function (b) {
          b.classList.toggle('is-active', b.getAttribute('data-inbox-filter') === inboxFilter);
        });
        renderAdminInboxPage();
        return;
      }

      var lpf = t.closest('[data-lp-filter]');
      if (lpf) {
        lessonPlanFilter = lpf.getAttribute('data-lp-filter');
        qsa('[data-lp-filter]').forEach(function (b) {
          b.classList.toggle('is-active', b.getAttribute('data-lp-filter') === lessonPlanFilter);
        });
        renderAdminLessonPlansPage();
        return;
      }

      var verLp = t.closest('[data-verify-lp]');
      if (verLp) {
        var lpId = verLp.getAttribute('data-verify-lp');
        state.lessonPlans = state.lessonPlans.map(function (lp) {
          return lp.id === lpId
            ? Object.assign({}, lp, {
                verificationStatus: 'Verified',
                verifiedBy: 'Mekdes Alemu',
                verifiedAt: 'Just now',
                revisionNote: '',
              })
            : lp;
        });
        persist();
        renderAdminLessonPlansPage();
        showToast('Lesson plan verified and approved for class delivery.');
        return;
      }

      var revLp = t.closest('[data-revise-lp]');
      if (revLp) {
        var rLpId = revLp.getAttribute('data-revise-lp');
        state.lessonPlans = state.lessonPlans.map(function (lp) {
          return lp.id === rLpId
            ? Object.assign({}, lp, {
                verificationStatus: 'Revision Requested',
                verifiedBy: '',
                verifiedAt: '',
                revisionNote: 'Please add timed speaking drill steps and clear page references.',
              })
            : lp;
        });
        persist();
        renderAdminLessonPlansPage();
        showToast('Revision requested from teacher.');
      }
    });

    document.addEventListener('submit', function (e) {
      var form = e.target;
      if (!form || !form.getAttribute) return;
      var commentId = form.getAttribute('data-reply-form');
      if (!commentId) return;
      e.preventDefault();
      var input = qs('input', form);
      var text = (input && input.value ? input.value : '').trim();
      if (!text) return;
      var author = form.getAttribute('data-reply-author') || 'Mekdes Alemu';
      var role = form.getAttribute('data-reply-role') || 'Admin';
      state.comments = state.comments.map(function (c) {
        if (c.id === commentId) {
          return Object.assign({}, c, {
            replied: true,
            replies: c.replies.concat([
              { id: 'rep-' + Date.now(), author: author, role: role, timestamp: 'Just now', text: text },
            ]),
          });
        }
        return c;
      });
      persist();
      if (pageId === 'teacher-comments') renderTeacherCommentsPage();
      if (pageId === 'admin-inbox') renderAdminInboxPage();
      showToast('Reply sent.');
    });

    var adminSearchInp = qs('#admin-search-input');
    if (adminSearchInp) {
      adminSearchInp.addEventListener('input', function (e) {
        adminSearch = e.target.value || '';
        if (pageId === 'admin-dashboard') renderAdminDashboardPage();
        if (pageId === 'admin-approvals') renderAdminApprovalsPage();
        if (pageId === 'admin-lesson-plans') renderAdminLessonPlansPage();
        if (pageId === 'admin-payments') renderAdminPaymentsPage();
        if (pageId === 'admin-groups') renderAdminGroupsPage();
        if (pageId === 'admin-inbox') renderAdminInboxPage();
      });
    }

    var resetBtn = qs('#reset-demo-btn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        state = Store.createInitialState();
        persist();
        global.location.reload();
      });
    }

    if (qs('#close-meet-modal-btn')) qs('#close-meet-modal-btn').addEventListener('click', closeMeetModal);
    if (qs('#meet-leave-btn')) qs('#meet-leave-btn').addEventListener('click', closeMeetModal);
    if (qs('#meet-confirm-join-btn')) {
      qs('#meet-confirm-join-btn').addEventListener('click', function () {
        showToast('Attendance recorded for today’s live session.');
        closeMeetModal();
      });
    }
    if (qs('#meet-toggle-mic')) {
      qs('#meet-toggle-mic').addEventListener('click', function () {
        micOn = !micOn;
        updateMeetControlButtons();
      });
    }
    if (qs('#meet-toggle-cam')) {
      qs('#meet-toggle-cam').addEventListener('click', function () {
        camOn = !camOn;
        updateMeetControlButtons();
      });
    }
    if (qs('#meet-copy-link-btn')) {
      qs('#meet-copy-link-btn').addEventListener('click', function () {
        if (activeMeetInfo && global.navigator && global.navigator.clipboard) {
          global.navigator.clipboard.writeText('https://' + activeMeetInfo.meetCode).catch(function () {});
        }
        showToast('Google Meet link copied');
      });
    }
    if (qs('#toast-dismiss-btn')) {
      qs('#toast-dismiss-btn').addEventListener('click', function () {
        var b = qs('#toast-banner');
        if (b) b.hidden = true;
      });
    }
  }

  // Boot per-page initializer
  document.addEventListener('DOMContentLoaded', function () {
    var pageId = document.body.getAttribute('data-page') || 'login';
    bindSharedListeners(pageId);

    if (pageId === 'login') initLoginPage();
    else if (pageId === 'enrollment') initEnrollmentPage();
    else if (pageId === 'student-home') initStudentHomePage();
    else if (pageId === 'class-history') initClassHistoryPage();
    else if (pageId === 'teacher-classes') initTeacherClassesPage();
    else if (pageId === 'teacher-students') initTeacherStudentsPage();
    else if (pageId === 'teacher-progress') initTeacherProgressPage();
    else if (pageId === 'teacher-reports') initTeacherReportsPage();
    else if (pageId === 'teacher-comments') renderTeacherCommentsPage();
    else if (pageId === 'admin-dashboard') renderAdminDashboardPage();
    else if (pageId === 'admin-approvals') renderAdminApprovalsPage();
    else if (pageId === 'admin-lesson-plans') initAdminLessonPlansPage();
    else if (pageId === 'admin-payments') renderAdminPaymentsPage();
    else if (pageId === 'admin-groups') initAdminGroupsPage();
    else if (pageId === 'admin-inbox') renderAdminInboxPage();
  });
})(window);
