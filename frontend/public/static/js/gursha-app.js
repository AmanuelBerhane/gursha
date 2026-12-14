/* ==========================================================================
   Gursha English — Django Backend Integration Controller (Vanilla JS)
   ========================================================================== */
(function (global) {
  'use strict';

  var toastTimer = null;

  function qs(sel, root) {
    return (root || document).querySelector(sel);
  }
  function qsa(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getCookie(name) {
    var cookies = document.cookie ? document.cookie.split(';') : [];
    for (var i = 0; i < cookies.length; i++) {
      var c = cookies[i].trim();
      if (c.indexOf(name + '=') === 0) {
        return decodeURIComponent(c.substring(name.length + 1));
      }
    }
    return '';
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
    }, 3800);
  }

  async function apiFetch(url, options) {
    var opts = Object.assign({ credentials: 'same-origin' }, options || {});
    var headers = Object.assign({}, opts.headers || {});
    if (opts.method && opts.method.toUpperCase() !== 'GET') {
      headers['X-CSRFToken'] = getCookie('csrftoken');
    }
    if (opts.body && !(opts.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(opts.body);
    }
    opts.headers = headers;

    var res = await fetch(url, opts);
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) {
      throw new Error(data.error || 'Request failed (' + res.status + ')');
    }
    return data;
  }

  function bindGlobalControls() {
    var dismiss = qs('#toast-dismiss-btn');
    if (dismiss) {
      dismiss.addEventListener('click', function () {
        var b = qs('#toast-banner');
        if (b) b.hidden = true;
      });
    }
    qsa('.logout-btn').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        try {
          var data = await apiFetch('/api/auth/logout/', { method: 'POST' });
          global.location.href = data.redirect || '/login/';
        } catch (err) {
          showToast(err.message);
        }
      });
    });
  }

  function initNotifications(btnSel, badgeSel, popSel, listSel, closeSel) {
    var btn = qs(btnSel);
    var badge = qs(badgeSel);
    var pop = qs(popSel);
    var list = qs(listSel);
    var closeBtn = qs(closeSel);
    if (!btn || !pop || !list) return;

    async function loadNotifs() {
      try {
        var data = await apiFetch('/api/notifications/');
        if (badge) {
          badge.textContent = String(data.unread_count || 0);
          badge.hidden = !data.unread_count;
        }
        if (!data.notifications || !data.notifications.length) {
          list.innerHTML = '<p class="body-muted" style="font-size:12px;">No notifications yet.</p>';
        } else {
          list.innerHTML = data.notifications.map(function (n) {
            return (
              '<div class="surface-card surface-card--low" style="padding:10px;' +
              (n.is_read ? '' : 'border-left:3px solid var(--primary);') + '">' +
              '<div class="summary-row"><strong style="font-size:12px;">' + escapeHtml(n.title) + '</strong>' +
              '<span style="font-size:10px;color:var(--on-surface-variant);">' + escapeHtml(n.created_at) + '</span></div>' +
              '<p style="font-size:12px;margin-top:4px;">' + escapeHtml(n.body) + '</p></div>'
            );
          }).join('');
        }
      } catch (e) {
        // Ignore transient poll errors
      }
    }

    btn.addEventListener('click', async function () {
      pop.hidden = !pop.hidden;
      if (!pop.hidden) {
        await loadNotifs();
        await apiFetch('/api/notifications/read/', { method: 'POST' }).catch(function () {});
        if (badge) badge.hidden = true;
      }
    });
    if (closeBtn) {
      closeBtn.addEventListener('click', function () { pop.hidden = true; });
    }
    loadNotifs();
    global.setInterval(loadNotifs, 30000);
  }

  // ------------------------------------------------------------------------
  // Page: Login & Student Signup
  // ------------------------------------------------------------------------
  function initLoginPage() {
    var tabs = qsa('[data-auth-tab]');
    var loginForm = qs('#form-login');
    var signupForm = qs('#form-signup');
    var errBox = qs('#auth-error');

    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        var mode = tab.getAttribute('data-auth-tab');
        tabs.forEach(function (t) {
          var active = t === tab;
          t.classList.toggle('is-active', active);
          t.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        if (loginForm) loginForm.hidden = mode !== 'login';
        if (signupForm) signupForm.hidden = mode !== 'signup';
        if (errBox) errBox.hidden = true;
      });
    });

    var togglePw = qs('#toggle-password-btn');
    var pwInput = qs('#login-password');
    if (togglePw && pwInput) {
      togglePw.addEventListener('click', function () {
        pwInput.type = pwInput.type === 'password' ? 'text' : 'password';
      });
    }

    var forgotBtn = qs('#forgot-password-btn');
    var forgotNote = qs('#forgot-note');
    if (forgotBtn && forgotNote) {
      forgotBtn.addEventListener('click', function () {
        forgotNote.hidden = !forgotNote.hidden;
      });
    }

    if (loginForm) {
      loginForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        if (errBox) errBox.hidden = true;
        try {
          var data = await apiFetch('/api/auth/login/', {
            method: 'POST',
            body: {
              identifier: qs('#login-identifier').value.trim(),
              password: qs('#login-password').value,
            },
          });
          global.location.href = data.redirect || '/';
        } catch (err) {
          if (errBox) {
            errBox.textContent = err.message;
            errBox.hidden = false;
          }
        }
      });
    }

    if (signupForm) {
      signupForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        if (errBox) errBox.hidden = true;
        try {
          var data = await apiFetch('/api/auth/signup/', {
            method: 'POST',
            body: {
              full_name: qs('#signup-name').value.trim(),
              phone: qs('#signup-phone').value.trim(),
              email: qs('#signup-email').value.trim(),
              password: qs('#signup-password').value,
            },
          });
          global.location.href = data.redirect || '/enrollment/';
        } catch (err) {
          if (errBox) {
            errBox.textContent = err.message;
            errBox.hidden = false;
          }
        }
      });
    }
  }

  // ------------------------------------------------------------------------
  // Page: Change Temporary Password
  // ------------------------------------------------------------------------
  function initChangePasswordPage() {
    var form = qs('#change-password-form');
    var errBox = qs('#cp-error');
    if (!form) return;
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (errBox) errBox.hidden = true;
      try {
        var data = await apiFetch('/api/auth/change-password/', {
          method: 'POST',
          body: {
            current_password: qs('#cp-current').value,
            new_password: qs('#cp-new').value,
            confirm_password: qs('#cp-confirm').value,
          },
        });
        showToast('Password updated!');
        global.location.href = data.redirect || '/';
      } catch (err) {
        if (errBox) {
          errBox.textContent = err.message;
          errBox.hidden = false;
        }
      }
    });
  }

  // ------------------------------------------------------------------------
  // Page: Enrollment (Learning Mode ONLY + Pre-Payment Screenshot)
  // ------------------------------------------------------------------------
  function initEnrollmentPage() {
    apiFetch('/api/auth/me/').then(function (data) {
      var lbl = qs('#onboarding-student-label');
      if (lbl && data.user) lbl.textContent = 'Student: ' + data.user.full_name;
    }).catch(function () {});

    var groupPrice = '2400';
    var privatePrice = '4800';

    apiFetch('/api/pricing/').then(function (p) {
      groupPrice = p.group_monthly_price || '2400';
      privatePrice = p.private_monthly_price || '4800';
      if (qs('#enroll-group-price')) qs('#enroll-group-price').textContent = groupPrice + ' ETB / mo';
      if (qs('#enroll-private-price')) qs('#enroll-private-price').textContent = privatePrice + ' ETB / mo';
      syncModeUI();
    }).catch(function () {});

    var radios = qsa('input[name="mode"]');
    var cards = qsa('[data-mode-card]');
    var planLbl = qs('#desktop-summary-plan');
    var priceLbl = qs('#desktop-summary-price');

    function syncModeUI() {
      var checked = qs('input[name="mode"]:checked');
      var mode = checked ? checked.value : 'group';
      cards.forEach(function (c) {
        c.classList.toggle('is-selected', c.getAttribute('data-mode-card') === mode);
      });
      if (planLbl) planLbl.textContent = mode === 'private' ? 'Private 1-to-1' : 'Group Class';
      if (priceLbl) priceLbl.textContent = (mode === 'private' ? privatePrice : groupPrice) + ' ETB';
    }
    radios.forEach(function (r) { r.addEventListener('change', syncModeUI); });
    syncModeUI();

    var form = qs('#enrollment-payment-form');
    var errBox = qs('#enroll-error');
    if (form) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        if (errBox) errBox.hidden = true;
        var fd = new FormData(form);
        try {
          var data = await apiFetch('/api/student/enroll/', {
            method: 'POST',
            body: fd,
          });
          showToast('Enrollment & pre-payment submitted!');
          global.location.href = data.redirect || '/student/';
        } catch (err) {
          if (errBox) {
            errBox.textContent = err.message;
            errBox.hidden = false;
          }
        }
      });
    }
  }

  // ------------------------------------------------------------------------
  // Page: Student Home
  // ------------------------------------------------------------------------
  function initStudentHomePage() {
    initNotifications('#student-notif-btn', '#student-notif-badge', '#student-notif-popover', '#student-notif-list', '#close-notif-btn');

    var activeLesson = null;

    async function loadDashboard() {
      try {
        var data = await apiFetch('/api/student/dashboard/');
        var u = data.user;
        var first = (u.full_name || 'Student').split(' ')[0];
        if (qs('#student-greeting')) qs('#student-greeting').textContent = 'Selam, ' + first;

        var banner = qs('#student-pending-banner');
        if (!data.enrollment) {
          if (qs('#student-subhead')) qs('#student-subhead').textContent = 'Pending Admin Placement';
          if (banner) {
            var payNote = data.payment ? ('Pre-payment (' + data.payment.status + ')') : 'Pre-payment pending';
            banner.textContent = 'Your enrollment request is awaiting Admin review (' + payNote + '). Once verified and assigned, your recurring schedule and Google Meet link will appear here.';
            banner.hidden = false;
          }
        } else {
          if (banner) banner.hidden = true;
          var enr = data.enrollment;
          if (qs('#student-subhead')) qs('#student-subhead').textContent = enr.course + ' • ' + enr.group_name;
          if (qs('#student-mode-val')) qs('#student-mode-val').textContent = enr.mode === 'private' ? 'Private 1-to-1' : 'Group Class';
          if (qs('#student-mode-sub')) qs('#student-mode-sub').textContent = enr.recurrence_days.toUpperCase() + ' • ' + enr.recurrence_time;
          if (qs('#student-progress-days')) qs('#student-progress-days').textContent = 'Day ' + enr.days_reached + ' of ' + enr.total_days;
          var pct = Math.min(100, Math.round((enr.days_reached / (enr.total_days || 20)) * 100));
          if (qs('#student-progress-pct')) qs('#student-progress-pct').textContent = pct + '%';
          if (qs('#student-progress-bar')) qs('#student-progress-bar').style.width = pct + '%';
          if (qs('#student-progress-sub')) qs('#student-progress-sub').textContent = (enr.total_days - enr.days_reached) + ' classes remaining • ' + enr.attendance_pct + '% attendance';
        }

        if (data.payment) {
          var badge = qs('#student-payment-badge');
          if (badge) {
            badge.textContent = data.payment.method + ' • ' + data.payment.status.toUpperCase();
            badge.className = 'badge ' + (data.payment.status === 'verified' ? 'badge-success' : data.payment.status === 'rejected' ? 'badge-error' : 'badge-warning');
          }
          if (qs('#student-fee-val')) qs('#student-fee-val').textContent = data.payment.amount + ' ETB / mo';
        }

        activeLesson = data.next_lesson;
        if (activeLesson) {
          if (qs('#student-next-countdown')) qs('#student-next-countdown').textContent = 'Next class • ' + activeLesson.countdown;
          if (qs('#student-next-time')) qs('#student-next-time').textContent = activeLesson.time_only;
          if (qs('#student-next-topic')) qs('#student-next-topic').textContent = activeLesson.group_name;
          if (qs('#student-next-teacher')) {
            qs('#student-next-teacher').textContent = 'With Teacher ' + activeLesson.teacher_name +
              (activeLesson.meet_url ? (' • ' + activeLesson.meet_url) : ' • Waiting for teacher Meet link');
          }
        } else {
          if (qs('#student-next-countdown')) qs('#student-next-countdown').textContent = 'No upcoming class';
          if (qs('#student-next-time')) qs('#student-next-time').textContent = '—';
          if (qs('#student-next-topic')) qs('#student-next-topic').textContent = 'Awaiting schedule assignment';
          if (qs('#student-next-teacher')) qs('#student-next-teacher').textContent = 'Admin will assign your teacher and recurring schedule soon.';
        }

        // Lesson plan card
        if (data.lesson_plans && data.lesson_plans.length) {
          var lp = data.lesson_plans[0];
          if (qs('#student-lp-date')) qs('#student-lp-date').textContent = lp.scheduled_date || 'Approved';
          if (qs('#student-lp-unit')) qs('#student-lp-unit').textContent = lp.title;
          if (qs('#student-lp-objectives')) qs('#student-lp-objectives').textContent = lp.objectives;
          if (qs('#student-lp-homework')) qs('#student-lp-homework').textContent = lp.homework ? ('Homework: ' + lp.homework) : '';
        }

        // Reschedules
        var resList = qs('#student-reschedules-list');
        if (resList) {
          resList.innerHTML = data.reschedules.length ? data.reschedules.map(function (r) {
            return '<div class="surface-card surface-card--low" style="padding:10px;"><strong style="font-size:12px;">' +
              escapeHtml(r.old_time) + ' → ' + escapeHtml(r.new_time) + '</strong><span style="font-size:12px;color:var(--on-surface-variant);">' +
              escapeHtml(r.reason) + ' (' + escapeHtml(r.by) + ')</span></div>';
          }).join('') : '<p class="body-muted" style="font-size:12px;">No schedule changes requested.</p>';
        }

        // Messages
        var msgList = qs('#student-messages-list');
        if (msgList) {
          msgList.innerHTML = data.comments.map(function (c) {
            return '<div class="surface-card surface-card--low" style="padding:10px;"><div class="summary-row"><strong style="font-size:12px;">To ' +
              escapeHtml(c.recipient) + '</strong><span class="badge badge-neutral">' + escapeHtml(c.status) + '</span></div>' +
              '<p style="font-size:12px;margin-top:4px;">' + escapeHtml(c.body) + '</p>' +
              (c.reply ? '<p style="font-size:12px;color:var(--primary);margin-top:4px;">Reply: ' + escapeHtml(c.reply) + '</p>' : '') + '</div>';
          }).join('');
        }
      } catch (err) {
        showToast(err.message);
      }
    }

    var joinBtn = qs('#student-join-class-btn');
    if (joinBtn) {
      joinBtn.addEventListener('click', async function () {
        if (!activeLesson) {
          showToast('No scheduled class assigned yet.');
          return;
        }
        if (!activeLesson.meet_url) {
          showToast('Your teacher has not pasted the Google Meet link yet.');
          return;
        }
        try {
          var res = await apiFetch('/api/student/lessons/' + activeLesson.id + '/join/', { method: 'POST' });
          global.open(res.meet_url, '_blank', 'noopener');
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    var resForm = qs('#student-reschedule-form');
    if (resForm) {
      resForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        try {
          await apiFetch('/api/student/reschedule/', {
            method: 'POST',
            body: {
              date: qs('#stu-res-date').value,
              time: qs('#stu-res-time').value,
              reason: qs('#stu-res-reason').value.trim(),
            },
          });
          showToast('Schedule change request sent to your teacher!');
          qs('#stu-res-reason').value = '';
          loadDashboard();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    var msgForm = qs('#student-message-form');
    if (msgForm) {
      msgForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        var body = qs('#student-message-input').value.trim();
        if (!body) return;
        try {
          await apiFetch('/api/student/comments/', {
            method: 'POST',
            body: { body: body, recipient: 'teacher' },
          });
          qs('#student-message-input').value = '';
          showToast('Message sent!');
          loadDashboard();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    loadDashboard();
  }

  // ------------------------------------------------------------------------
  // Page: Student Class History
  // ------------------------------------------------------------------------
  function initClassHistoryPage() {
    apiFetch('/api/student/dashboard/').then(function (data) {
      var list = qs('#history-list') || qs('main');
      if (!list) return;
      var container = qs('#history-lessons-container') || qs('#class-history-list');
      if (container) {
        container.innerHTML = data.past_lessons.length ? data.past_lessons.map(function (l) {
          return '<article class="surface-card"><div class="summary-row"><strong>' + escapeHtml(l.topic) +
            '</strong><span class="badge badge-success">' + escapeHtml(l.attendance) + '</span></div>' +
            '<span style="font-size:12px;color:var(--on-surface-variant);">' + escapeHtml(l.date) + ' • ' + escapeHtml(l.time) + '</span>' +
            (l.homework ? '<p style="font-size:12px;margin-top:6px;">Homework: ' + escapeHtml(l.homework) + '</p>' : '') + '</article>';
        }).join('') : '<p class="body-muted">No completed classes recorded yet.</p>';
      }
    }).catch(function () {});
  }

  // ------------------------------------------------------------------------
  // Page: Teacher Classes (Paste Google Meet Link + Reschedules + 30m Notifs)
  // ------------------------------------------------------------------------
  function initTeacherClassesPage() {
    initNotifications('#teacher-notif-btn', '#teacher-notif-badge', '#teacher-notif-popover', '#teacher-notif-list', '#close-teacher-notif-btn');
    var selectedLessonId = null;

    async function loadTeacher() {
      try {
        var data = await apiFetch('/api/teacher/dashboard/');
        var headerTitle = qs('.app-header__title');
        if (headerTitle && data.user) headerTitle.textContent = 'Teacher Portal • ' + data.user.full_name;

        var countEl = qs('#teacher-sessions-count');
        if (countEl) countEl.textContent = data.upcoming_lessons.length + ' sessions';

        var list = qs('#teacher-sessions-list');
        if (list) {
          if (!data.upcoming_lessons.length) {
            list.innerHTML = '<div class="surface-card"><p class="body-muted">No upcoming classes assigned yet.</p></div>';
          } else {
            selectedLessonId = selectedLessonId || data.upcoming_lessons[0].id;
            list.innerHTML = data.upcoming_lessons.map(function (s) {
              var roster = s.students.map(function (st) { return escapeHtml(st.name); }).join(', ') || 'No students yet';
              return (
                '<article class="surface-card stack-sm">' +
                '<div class="summary-row"><div><strong class="headline-sm">' + escapeHtml(s.group_name) + '</strong>' +
                '<div style="font-size:12px;color:var(--on-surface-variant);">' + escapeHtml(s.starts_at) + ' • ' + escapeHtml(s.mode) + '</div></div>' +
                '<span class="badge badge-primary">' + escapeHtml(s.course) + '</span></div>' +
                '<div style="font-size:12px;"><strong>Students:</strong> ' + roster + '</div>' +
                '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
                '<input type="url" class="input-control input-control--mono meet-link-input" data-lesson-id="' + s.id + '" value="' + escapeHtml(s.meet_url) + '" placeholder="Paste Google Meet link (https://meet.google.com/...)" style="flex:1;min-width:220px;" />' +
                '<button type="button" class="btn btn-primary btn-sm save-meet-btn" data-lesson-id="' + s.id + '">Save Meet Link</button>' +
                (s.meet_url ? '<a href="' + escapeHtml(s.meet_url) + '" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Open Meet</a>' : '') +
                '<button type="button" class="btn btn-secondary btn-sm select-reschedule-btn" data-lesson-id="' + s.id + '" data-label="' + escapeHtml(s.group_name + ' (' + s.starts_at + ')') + '">Reschedule</button>' +
                '</div></article>'
              );
            }).join('');

            qsa('.save-meet-btn', list).forEach(function (btn) {
              btn.addEventListener('click', async function () {
                var lid = btn.getAttribute('data-lesson-id');
                var inp = qs('.meet-link-input[data-lesson-id="' + lid + '"]', list);
                try {
                  await apiFetch('/api/teacher/lessons/' + lid + '/meet-link/', {
                    method: 'POST',
                    body: { meet_url: inp ? inp.value.trim() : '' },
                  });
                  showToast('Google Meet link saved & shared with students!');
                  loadTeacher();
                } catch (err) {
                  showToast(err.message);
                }
              });
            });

            qsa('.select-reschedule-btn', list).forEach(function (btn) {
              btn.addEventListener('click', function () {
                selectedLessonId = btn.getAttribute('data-lesson-id');
                var lbl = qs('#reschedule-target-label');
                if (lbl) lbl.textContent = btn.getAttribute('data-label');
              });
            });
          }
        }

        var resList = qs('#teacher-reschedules-list');
        if (resList) {
          resList.innerHTML = data.reschedules.length ? data.reschedules.map(function (r) {
            return '<div class="surface-card surface-card--low" style="padding:10px;"><strong style="font-size:12px;">' +
              escapeHtml(r.group_name) + ' • ' + escapeHtml(r.old_time) + ' → ' + escapeHtml(r.new_time) +
              '</strong><span style="font-size:12px;color:var(--on-surface-variant);">By ' + escapeHtml(r.requested_by) + ': ' + escapeHtml(r.reason) + '</span></div>';
          }).join('') : '<p class="body-muted" style="font-size:12px;">No reschedule requests.</p>';
        }
      } catch (err) {
        showToast(err.message);
      }
    }

    var resForm = qs('#teacher-reschedule-form');
    if (resForm) {
      resForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        if (!selectedLessonId) {
          showToast('Select a session first.');
          return;
        }
        try {
          await apiFetch('/api/teacher/lessons/' + selectedLessonId + '/reschedule/', {
            method: 'POST',
            body: {
              date: qs('#reschedule-date').value,
              time: qs('#reschedule-time').value,
              reason: qs('#reschedule-reason').value.trim(),
            },
          });
          showToast('Session rescheduled and students notified!');
          loadTeacher();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    loadTeacher();
  }

  // ------------------------------------------------------------------------
  // Page: Teacher Lesson Plans (Custom + Admin Templates)
  // ------------------------------------------------------------------------
  function initTeacherLessonPlansPage() {
    async function loadPlans() {
      try {
        var data = await apiFetch('/api/teacher/lesson-plans/');
        var groupOptions = data.groups.map(function (g) {
          return '<option value="' + g.id + '">' + escapeHtml(g.name) + ' (' + escapeHtml(g.mode) + ')</option>';
        }).join('');
        if (qs('#tpl-group-select')) qs('#tpl-group-select').innerHTML = groupOptions || '<option value="">No assigned groups</option>';
        if (qs('#custom-lp-group')) qs('#custom-lp-group').innerHTML = groupOptions || '<option value="">No assigned groups</option>';

        var tplList = qs('#teacher-admin-templates-list');
        if (tplList) {
          tplList.innerHTML = data.templates.length ? data.templates.map(function (t) {
            return (
              '<div class="surface-card surface-card--low stack-xs">' +
              '<div class="summary-row"><strong>' + escapeHtml(t.title) + '</strong>' +
              '<button type="button" class="btn btn-primary btn-sm use-template-btn" data-tpl-id="' + t.id + '">Use Template</button></div>' +
              '<p style="font-size:12px;"><strong>Objectives:</strong> ' + escapeHtml(t.objectives) + '</p>' +
              '<p style="font-size:12px;color:var(--on-surface-variant);"><strong>Activities:</strong> ' + escapeHtml(t.activities) + '</p>' +
              '</div>'
            );
          }).join('') : '<p class="body-muted">No admin templates available yet.</p>';

          qsa('.use-template-btn', tplList).forEach(function (btn) {
            btn.addEventListener('click', async function () {
              var gid = qs('#tpl-group-select') ? qs('#tpl-group-select').value : '';
              var dt = qs('#tpl-date-input') ? qs('#tpl-date-input').value : '';
              if (!gid) {
                showToast('Please select a target class first.');
                return;
              }
              try {
                await apiFetch('/api/teacher/lesson-plans/', {
                  method: 'POST',
                  body: {
                    mode: 'template',
                    template_id: btn.getAttribute('data-tpl-id'),
                    class_group_id: gid,
                    scheduled_date: dt,
                  },
                });
                showToast('Admin template applied to your class!');
                loadPlans();
              } catch (err) {
                showToast(err.message);
              }
            });
          });
        }

        var myList = qs('#teacher-my-plans-list');
        if (myList) {
          myList.innerHTML = data.my_plans.length ? data.my_plans.map(function (p) {
            var badgeCls = p.status === 'approved' ? 'badge-success' : p.status === 'revision_requested' ? 'badge-error' : 'badge-warning';
            return (
              '<div class="surface-card surface-card--low stack-xs">' +
              '<div class="summary-row"><strong>' + escapeHtml(p.title) + '</strong>' +
              '<span class="badge ' + badgeCls + '">' + escapeHtml(p.status.replace('_', ' ')) + '</span></div>' +
              '<span style="font-size:12px;color:var(--on-surface-variant);">' + escapeHtml(p.class_group) + (p.scheduled_date ? (' • ' + p.scheduled_date) : '') + '</span>' +
              '<p style="font-size:12px;">' + escapeHtml(p.objectives) + '</p>' +
              (p.admin_notes ? '<p style="font-size:12px;color:var(--error);">Admin note: ' + escapeHtml(p.admin_notes) + '</p>' : '') +
              '</div>'
            );
          }).join('') : '<p class="body-muted">You have not created any lesson plans yet.</p>';
        }
      } catch (err) {
        showToast(err.message);
      }
    }

    var form = qs('#teacher-custom-lp-form');
    if (form) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        try {
          await apiFetch('/api/teacher/lesson-plans/', {
            method: 'POST',
            body: {
              mode: 'custom',
              class_group_id: qs('#custom-lp-group').value,
              title: qs('#custom-lp-title').value.trim(),
              scheduled_date: qs('#custom-lp-date').value,
              objectives: qs('#custom-lp-objectives').value.trim(),
              activities: qs('#custom-lp-activities').value.trim(),
              homework: qs('#custom-lp-homework').value.trim(),
            },
          });
          showToast('Custom lesson plan submitted for Admin approval!');
          form.reset();
          loadPlans();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    loadPlans();
  }

  // ------------------------------------------------------------------------
  // Page: Teacher Students / Reports / Comments
  // ------------------------------------------------------------------------
  function initTeacherStudentsPage() {
    apiFetch('/api/teacher/dashboard/').then(function (data) {
      var list = qs('#teacher-students-list') || qs('#assigned-students-list');
      if (!list) return;
      list.innerHTML = data.groups.length ? data.groups.map(function (g) {
        var stRows = g.students.map(function (s) {
          return '<li>' + escapeHtml(s.name) + ' (' + escapeHtml(s.email) + ')</li>';
        }).join('') || '<li>No students assigned yet</li>';
        return '<article class="surface-card stack-xs"><div class="summary-row"><strong>' + escapeHtml(g.name) +
          '</strong><span class="badge badge-primary">' + escapeHtml(g.mode) + '</span></div>' +
          '<span style="font-size:12px;color:var(--on-surface-variant);">' + escapeHtml(g.recurrence_days.toUpperCase()) + ' • ' + escapeHtml(g.recurrence_time) + '</span>' +
          '<ul style="padding-left:18px;font-size:13px;">' + stRows + '</ul></article>';
      }).join('') : '<p class="body-muted">No assigned groups yet.</p>';
    }).catch(function () {});
  }

  function initTeacherReportsPage() {
    apiFetch('/api/teacher/dashboard/').then(function (data) {
      var sel = qs('#report-session-select') || qs('select');
      if (sel && data.upcoming_lessons.length) {
        sel.innerHTML = data.upcoming_lessons.map(function (l) {
          return '<option value="' + l.id + '">' + escapeHtml(l.group_name + ' • ' + l.starts_at) + '</option>';
        }).join('');
      }
      var form = qs('#teacher-report-form') || qs('form');
      if (form) {
        form.addEventListener('submit', async function (e) {
          e.preventDefault();
          var lid = sel ? sel.value : '';
          if (!lid) return;
          var topic = (qs('#report-topic-input') || qs('input[type="text"]')).value.trim();
          var hw = (qs('#report-homework-input') || { value: '' }).value.trim();
          var notes = (qs('#report-notes-input') || qs('textarea') || { value: '' }).value.trim();
          try {
            await apiFetch('/api/teacher/lessons/' + lid + '/report/', {
              method: 'POST',
              body: { topic_covered: topic, homework: hw, notes: notes },
            });
            showToast('Session report saved!');
          } catch (err) {
            showToast(err.message);
          }
        });
      }
    }).catch(function () {});
  }

  function initTeacherCommentsPage() {
    apiFetch('/api/teacher/dashboard/').then(function (data) {
      var list = qs('#teacher-comments-list');
      if (!list) return;
      list.innerHTML = data.comments.length ? data.comments.map(function (c) {
        return '<article class="surface-card stack-xs"><div class="summary-row"><strong>' + escapeHtml(c.author) +
          '</strong><span class="badge badge-neutral">' + escapeHtml(c.status) + '</span></div>' +
          '<p style="font-size:13px;">' + escapeHtml(c.body) + '</p>' +
          (c.reply ? '<p style="font-size:12px;color:var(--primary);">Reply: ' + escapeHtml(c.reply) + '</p>' : '') +
          '</article>';
      }).join('') : '<p class="body-muted">No comments yet.</p>';
    }).catch(function () {});
  }

  // ------------------------------------------------------------------------
  // Admin Pages
  // ------------------------------------------------------------------------
  function syncAdminBadges(badges) {
    if (!badges) return;
    if (qs('#admin-badge-approvals')) qs('#admin-badge-approvals').textContent = String(badges.approvals);
    if (qs('#admin-badge-lesson-plans')) qs('#admin-badge-lesson-plans').textContent = String(badges.lesson_plans);
    if (qs('#admin-badge-payments')) qs('#admin-badge-payments').textContent = String(badges.payments);
    if (qs('#admin-badge-inbox')) qs('#admin-badge-inbox').textContent = String(badges.inbox);
  }

  function initAdminDashboardPage() {
    apiFetch('/api/admin/overview/').then(function (data) {
      syncAdminBadges(data.badges);
      if (qs('#kpi-approvals-count')) qs('#kpi-approvals-count').textContent = String(data.badges.approvals);
      var tbody = qs('#admin-sessions-tbody') || qs('#admin-live-tbody');
      if (tbody && data.kpis && data.kpis.upcoming_lessons) {
        tbody.innerHTML = data.kpis.upcoming_lessons.map(function (l) {
          return '<tr><td><strong>' + escapeHtml(l.group_name) + '</strong></td><td>' + escapeHtml(l.teacher_name) +
            '</td><td>' + escapeHtml(l.starts_at) + '</td><td>' + (l.meet_url ? escapeHtml(l.meet_url) : 'Pending') + '</td></tr>';
        }).join('') || '<tr><td colspan="4">No upcoming classes scheduled.</td></tr>';
      }
    }).catch(function () {});
  }

  // ------------------------------------------------------------------------
  // Admin: Users & Manage User (Tabs: USERS / MANAGE USER)
  // ------------------------------------------------------------------------
  function initAdminUsersPage() {
    apiFetch('/api/admin/overview/').then(function (d) { syncAdminBadges(d.badges); }).catch(function () {});

    var tabs = qsa('[data-users-tab]');
    var panelUsers = qs('#tab-panel-users');
    var panelManage = qs('#tab-panel-manage');
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        var mode = tab.getAttribute('data-users-tab');
        tabs.forEach(function (t) {
          var active = t === tab;
          t.classList.toggle('is-active', active);
          t.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        if (panelUsers) panelUsers.hidden = mode !== 'users';
        if (panelManage) panelManage.hidden = mode !== 'manage';
      });
    });

    var editModal = qs('#edit-user-modal');
    var closeEdit = qs('#close-edit-user-modal');
    if (closeEdit && editModal) {
      closeEdit.addEventListener('click', function () { editModal.hidden = true; });
    }

    var newEmpSel = qs('#new-teacher-emp-type');
    var rateWrap = qs('#new-teacher-rate-wrap');
    var salWrap = qs('#new-teacher-salary-wrap');
    if (newEmpSel && rateWrap && salWrap) {
      newEmpSel.addEventListener('change', function () {
        var isSal = newEmpSel.value === 'salaried';
        rateWrap.hidden = isSal;
        salWrap.hidden = !isSal;
      });
    }

    async function loadUsers() {
      try {
        var data = await apiFetch('/api/admin/users/');
        if (qs('#users-admins-tbody')) {
          qs('#users-admins-tbody').innerHTML = data.admins.map(function (a) {
            return '<tr><td><strong>' + escapeHtml(a.full_name) + '</strong></td><td>' + escapeHtml(a.email) +
              '</td><td class="price-mono">' + escapeHtml(a.phone || '—') + '</td><td><span class="badge ' +
              (a.is_active ? 'badge-success' : 'badge-error') + '">' + (a.is_active ? 'Active' : 'Inactive') + '</span></td></tr>';
          }).join('') || '<tr><td colspan="4">No admins.</td></tr>';
        }
        if (qs('#users-teachers-tbody')) {
          qs('#users-teachers-tbody').innerHTML = data.teachers.map(function (t) {
            var comp = t.employment_type === 'salaried'
              ? ('Salaried: ' + escapeHtml(t.fixed_salary) + ' ETB/mo')
              : ('Part-time: ' + escapeHtml(t.rate_per_lesson) + ' ETB/class');
            return '<tr><td><strong>' + escapeHtml(t.full_name) + '</strong></td><td>' + escapeHtml(t.email) +
              '</td><td class="price-mono">' + escapeHtml(t.phone || '—') + '</td><td>' + comp + '</td><td><span class="badge ' +
              (t.is_active ? 'badge-success' : 'badge-error') + '">' + (t.is_active ? 'Active' : 'Inactive') + '</span></td></tr>';
          }).join('') || '<tr><td colspan="5">No teachers.</td></tr>';
        }
        if (qs('#users-students-tbody')) {
          qs('#users-students-tbody').innerHTML = data.students.map(function (s) {
            return '<tr><td><strong>' + escapeHtml(s.full_name) + '</strong></td><td>' + escapeHtml(s.email) +
              '</td><td class="price-mono">' + escapeHtml(s.phone || '—') + '</td><td>' + escapeHtml(s.assigned_teacher) +
              ' • ' + escapeHtml(s.group_name) + '</td><td><span class="badge ' +
              (s.is_active ? 'badge-success' : 'badge-error') + '">' + (s.is_active ? 'Active' : 'Inactive') + '</span></td></tr>';
          }).join('') || '<tr><td colspan="5">No students.</td></tr>';
        }

        var allUsers = []
          .concat(data.admins.map(function (u) { return Object.assign({ role: 'admin', comp: '—' }, u); }))
          .concat(data.teachers.map(function (u) {
            var comp = u.employment_type === 'salaried' ? (u.fixed_salary + ' ETB/mo') : (u.rate_per_lesson + ' ETB/class');
            return Object.assign({ role: 'teacher', comp: comp }, u);
          }))
          .concat(data.students.map(function (u) { return Object.assign({ role: 'student', comp: '—' }, u); }));

        var manageBody = qs('#manage-users-tbody');
        if (manageBody) {
          manageBody.innerHTML = allUsers.map(function (u) {
            return '<tr><td><span class="badge badge-neutral">' + escapeHtml(u.role.toUpperCase()) + '</span></td>' +
              '<td><strong>' + escapeHtml(u.full_name) + '</strong></td><td>' + escapeHtml(u.email) + '</td>' +
              '<td class="price-mono">' + escapeHtml(u.phone || '—') + '</td><td>' + escapeHtml(u.comp) + '</td>' +
              '<td style="display:flex;gap:6px;">' +
              '<button type="button" class="btn btn-secondary btn-sm edit-usr-btn" data-id="' + u.id + '" data-role="' + u.role + '">Edit</button>' +
              '<button type="button" class="btn btn-danger-outline btn-sm del-usr-btn" data-id="' + u.id + '" data-name="' + escapeHtml(u.full_name) + '">Delete</button>' +
              '</td></tr>';
          }).join('');

          qsa('.edit-usr-btn', manageBody).forEach(function (btn) {
            btn.addEventListener('click', function () {
              var uid = parseInt(btn.getAttribute('data-id'), 10);
              var found = allUsers.find(function (x) { return x.id === uid; });
              if (!found || !editModal) return;
              qs('#edit-user-id').value = found.id;
              qs('#edit-user-role').value = found.role;
              qs('#edit-user-name').value = found.full_name;
              qs('#edit-user-email').value = found.email;
              qs('#edit-user-phone').value = found.phone || '';
              var tFields = qs('#edit-teacher-fields');
              if (tFields) {
                tFields.hidden = found.role !== 'teacher';
                if (found.role === 'teacher') {
                  qs('#edit-user-emp-type').value = found.employment_type || 'part_time';
                  qs('#edit-user-rate').value = found.rate_per_lesson || '0';
                  qs('#edit-user-salary').value = found.fixed_salary || '0';
                }
              }
              editModal.hidden = false;
            });
          });

          qsa('.del-usr-btn', manageBody).forEach(function (btn) {
            btn.addEventListener('click', async function () {
              var name = btn.getAttribute('data-name');
              if (!global.confirm('Delete or deactivate user ' + name + '?')) return;
              try {
                var r = await apiFetch('/api/admin/users/' + btn.getAttribute('data-id') + '/delete/', { method: 'POST' });
                showToast(r.deleted ? 'User deleted.' : 'User has existing records and was deactivated.');
                loadUsers();
              } catch (err) {
                showToast(err.message);
              }
            });
          });
        }
      } catch (err) {
        showToast(err.message);
      }
    }

    var editForm = qs('#edit-user-form');
    if (editForm) {
      editForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        var uid = qs('#edit-user-id').value;
        var role = qs('#edit-user-role').value;
        var body = {
          full_name: qs('#edit-user-name').value.trim(),
          email: qs('#edit-user-email').value.trim(),
          phone: qs('#edit-user-phone').value.trim(),
        };
        if (role === 'teacher') {
          body.employment_type = qs('#edit-user-emp-type').value;
          body.rate_per_lesson = qs('#edit-user-rate').value;
          body.fixed_salary = qs('#edit-user-salary').value;
        }
        try {
          await apiFetch('/api/admin/users/' + uid + '/update/', { method: 'POST', body: body });
          showToast('User updated!');
          if (editModal) editModal.hidden = true;
          loadUsers();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    var addTeacherForm = qs('#admin-add-teacher-form');
    if (addTeacherForm) {
      addTeacherForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        var empType = newEmpSel ? newEmpSel.value : 'part_time';
        try {
          await apiFetch('/api/admin/teachers/', {
            method: 'POST',
            body: {
              full_name: qs('#new-teacher-name').value.trim(),
              email: qs('#new-teacher-email').value.trim(),
              phone: qs('#new-teacher-phone').value.trim(),
              employment_type: empType,
              rate_per_lesson: qs('#new-teacher-rate') ? qs('#new-teacher-rate').value : 0,
              fixed_salary: qs('#new-teacher-salary') ? qs('#new-teacher-salary').value : 0,
              password: qs('#new-teacher-password').value,
            },
          });
          showToast('Teacher added!');
          addTeacherForm.reset();
          loadUsers();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    var signupStuForm = qs('#admin-signup-student-form');
    if (signupStuForm) {
      signupStuForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        try {
          await apiFetch('/api/admin/students/', {
            method: 'POST',
            body: {
              full_name: qs('#admin-stu-name').value.trim(),
              email: qs('#admin-stu-email').value.trim(),
              phone: qs('#admin-stu-phone').value.trim(),
              mode: qs('#admin-stu-mode').value,
              password: qs('#admin-stu-password').value,
            },
          });
          showToast('Student added!');
          signupStuForm.reset();
          loadUsers();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    var addAdminForm = qs('#admin-add-admin-form');
    if (addAdminForm) {
      addAdminForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        try {
          await apiFetch('/api/admin/admins/', {
            method: 'POST',
            body: {
              full_name: qs('#new-admin-name').value.trim(),
              email: qs('#new-admin-email').value.trim(),
              phone: qs('#new-admin-phone').value.trim(),
              password: qs('#new-admin-password').value,
            },
          });
          showToast('Admin added!');
          addAdminForm.reset();
          loadUsers();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    loadUsers();
  }

  // ------------------------------------------------------------------------
  // Admin: Appointments & Custom Schedules
  // ------------------------------------------------------------------------
  function initAdminAppointmentsPage() {
    apiFetch('/api/admin/overview/').then(function (d) { syncAdminBadges(d.badges); }).catch(function () {});

    async function loadAppointmentsData() {
      try {
        var tData = await apiFetch('/api/admin/teachers/');
        var sData = await apiFetch('/api/admin/students/');
        var aData = await apiFetch('/api/admin/appointments/');

        var tSel = qs('#assign-teacher-select');
        if (tSel) {
          tSel.innerHTML = tData.teachers.map(function (t) {
            return '<option value="' + t.id + '">' + escapeHtml(t.full_name) + ' (' + t.active_groups_count + ' active • ' + t.availability + ')</option>';
          }).join('') || '<option value="">No teachers yet</option>';
        }
        var sSel = qs('#assign-student-select');
        if (sSel) {
          sSel.innerHTML = sData.students.map(function (s) {
            var tag = s.is_assigned ? 'Assigned' : ('Unassigned • ' + s.requested_mode);
            return '<option value="' + s.id + '">' + escapeHtml(s.full_name) + ' (' + tag + ')</option>';
          }).join('') || '<option value="">No students yet</option>';
        }
        var tbody = qs('#admin-appointments-tbody');
        if (tbody) {
          tbody.innerHTML = aData.appointments.map(function (a) {
            return '<tr><td><strong>' + escapeHtml(a.name) + '</strong><br><span style="font-size:11px;">' + escapeHtml(a.mode) + '</span></td>' +
              '<td>' + escapeHtml(a.teacher_name) + '</td>' +
              '<td class="price-mono" style="font-size:12px;">' + escapeHtml(a.schedule_summary) + '</td>' +
              '<td class="price-mono">' + a.enrolled_count + ' / ' + a.capacity + '</td></tr>';
          }).join('') || '<tr><td colspan="4">No appointments created yet.</td></tr>';
        }
      } catch (err) {
        showToast(err.message);
      }
    }

    var modeSel = qs('#assign-mode-select');
    var limitWrap = qs('#assign-group-limit-wrap');
    if (modeSel && limitWrap) {
      modeSel.addEventListener('change', function () { limitWrap.hidden = modeSel.value === 'private'; });
      limitWrap.hidden = modeSel.value === 'private';
    }

    var assignForm = qs('#admin-assign-student-form');
    if (assignForm) {
      var startInput = qs('#assign-start-date');
      if (startInput && !startInput.value) startInput.value = new Date().toISOString().slice(0, 10);
      assignForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        var conflictBox = qs('#assign-conflict-box');
        if (conflictBox) conflictBox.hidden = true;

        var slots = {};
        qsa('.sched-day-cb:checked').forEach(function (cb) {
          var day = cb.value;
          var timeInp = qs('.sched-day-time[data-day="' + day + '"]');
          if (timeInp && timeInp.value) slots[day] = timeInp.value;
        });
        if (!Object.keys(slots).length) {
          showToast('Please select at least one day and time.');
          return;
        }

        try {
          var res = await fetch('/api/admin/assign/', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCookie('csrftoken') },
            body: JSON.stringify({
              student_id: qs('#assign-student-select').value,
              teacher_id: qs('#assign-teacher-select').value,
              mode: qs('#assign-mode-select').value,
              capacity: qs('#assign-group-limit') ? qs('#assign-group-limit').value : 6,
              group_name: qs('#assign-group-name').value.trim(),
              start_date: qs('#assign-start-date').value,
              schedule_slots: slots,
              lesson_count: qs('#assign-lesson-count').value,
            }),
          });
          var data = await res.json().catch(function () { return {}; });
          if (res.status === 409 && conflictBox) {
            var html = '<strong>' + escapeHtml(data.error || 'Teacher unavailable') + '</strong><ul style="margin:6px 0 0 16px;font-size:12px;">';
            (data.conflicts || []).forEach(function (c) {
              html += '<li>' + escapeHtml(c.reason) + ' ';
              var sugs = (data.suggestions && data.suggestions[c.day]) || [];
              if (sugs.length) {
                html += 'Suggested: ' + sugs.map(function (t) {
                  return '<button type="button" class="btn btn-secondary btn-sm apply-sugg-btn" data-day="' + escapeHtml(c.day) + '" data-time="' + escapeHtml(t) + '" style="padding:2px 8px;font-size:11px;margin:2px;">' + escapeHtml(t) + '</button>';
                }).join(' ');
              }
              html += '</li>';
            });
            html += '</ul>';
            conflictBox.innerHTML = html;
            conflictBox.hidden = false;
            qsa('.apply-sugg-btn', conflictBox).forEach(function (btn) {
              btn.addEventListener('click', function () {
                var d = btn.getAttribute('data-day');
                var t = btn.getAttribute('data-time');
                var inp = qs('.sched-day-time[data-day="' + d + '"]');
                if (inp) inp.value = t;
                showToast('Applied suggested time ' + t + ' for ' + d.toUpperCase());
              });
            });
            return;
          }
          if (!res.ok) throw new Error(data.error || 'Assignment failed');
          showToast('Assigned! Generated ' + data.lessons_created + ' recurring lessons (limit: ' + data.capacity + ').');
          loadAppointmentsData();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    loadAppointmentsData();
  }

  function initAdminGroupsPage() {
    apiFetch('/api/admin/overview/').then(function (d) { syncAdminBadges(d.badges); }).catch(function () {});

    async function loadGroupsData() {
      try {
        var tData = await apiFetch('/api/admin/teachers/');
        var sData = await apiFetch('/api/admin/students/');

        var tSel = qs('#assign-teacher-select');
        if (tSel) {
          tSel.innerHTML = tData.teachers.map(function (t) {
            return '<option value="' + t.id + '">' + escapeHtml(t.full_name) + ' (' + t.active_groups_count + ' active • ' + t.availability + ')</option>';
          }).join('') || '<option value="">No teachers added yet</option>';
        }

        var sSel = qs('#assign-student-select');
        if (sSel) {
          sSel.innerHTML = sData.students.map(function (s) {
            var tag = s.is_assigned ? 'Assigned' : ('Unassigned • ' + s.requested_mode);
            return '<option value="' + s.id + '">' + escapeHtml(s.full_name) + ' (' + tag + ')</option>';
          }).join('') || '<option value="">No students registered yet</option>';
        }

        var tCount = qs('#admin-teachers-count');
        if (tCount) tCount.textContent = tData.teachers.length + ' teachers';
        var tList = qs('#admin-teachers-list');
        if (tList) {
          tList.innerHTML = tData.teachers.map(function (t) {
            var isSal = t.employment_type === 'salaried';
            var val = isSal ? t.fixed_salary : t.rate_per_lesson;
            return (
              '<article class="surface-card stack-xs">' +
              '<div class="summary-row"><strong>' + escapeHtml(t.full_name) + '</strong>' +
              '<span class="badge ' + (isSal ? 'badge-primary' : 'badge-neutral') + '">' + (isSal ? 'Salaried' : 'Part-time') + '</span></div>' +
              '<span style="font-size:12px;color:var(--on-surface-variant);">' + escapeHtml(t.email) + ' • ' + escapeHtml(t.phone) + '</span>' +
              '<span style="font-size:12px;">Active classes: ' + t.active_groups_count + ' (' + escapeHtml(t.availability) + ')</span>' +
              '<div style="display:flex;gap:6px;align-items:center;margin-top:4px;flex-wrap:wrap;">' +
              '<select class="input-control teacher-emp-select" data-id="' + t.id + '" style="max-width:130px;padding:6px 8px;font-size:12px;">' +
              '<option value="part_time"' + (isSal ? '' : ' selected') + '>Part-time</option>' +
              '<option value="salaried"' + (isSal ? ' selected' : '') + '>Salaried</option></select>' +
              '<input type="number" min="0" step="50" class="input-control input-control--mono teacher-rate-input" data-id="' + t.id + '" value="' + escapeHtml(val) + '" style="max-width:110px;padding:6px 8px;font-size:12px;" />' +
              '<button type="button" class="btn btn-secondary btn-sm save-teacher-rate-btn" data-id="' + t.id + '">Save</button>' +
              '</div></article>'
            );
          }).join('');

          qsa('.save-teacher-rate-btn', tList).forEach(function (btn) {
            btn.addEventListener('click', async function () {
              var tid = btn.getAttribute('data-id');
              var empSel = qs('.teacher-emp-select[data-id="' + tid + '"]', tList);
              var inp = qs('.teacher-rate-input[data-id="' + tid + '"]', tList);
              var empType = empSel ? empSel.value : 'part_time';
              var amt = inp ? inp.value : 0;
              try {
                await apiFetch('/api/admin/teachers/' + tid + '/rate/', {
                  method: 'POST',
                  body: {
                    employment_type: empType,
                    rate_per_lesson: empType === 'part_time' ? amt : 0,
                    fixed_salary: empType === 'salaried' ? amt : 0,
                  },
                });
                showToast('Teacher compensation updated!');
                loadGroupsData();
              } catch (err) {
                showToast(err.message);
              }
            });
          });
        }

        var rCount = qs('#admin-registry-count');
        if (rCount) rCount.textContent = sData.students.length + ' students';
        var tbody = qs('#admin-students-registry-tbody');
        if (tbody) {
          tbody.innerHTML = sData.students.map(function (s) {
            return (
              '<tr><td><strong>' + escapeHtml(s.full_name) + '</strong><br><span style="font-size:11px;color:var(--on-surface-variant);">' + escapeHtml(s.email) + '</span></td>' +
              '<td>' + escapeHtml(s.requested_mode) + '</td>' +
              '<td>' + escapeHtml(s.assigned_teacher) + '</td>' +
              '<td>' + escapeHtml(s.group_name) + '</td>' +
              '<td><span class="badge ' + (s.is_assigned ? 'badge-success' : 'badge-warning') + '">' + (s.is_assigned ? 'Assigned' : 'Pending Placement') + '</span></td></tr>'
            );
          }).join('');
        }
      } catch (err) {
        showToast(err.message);
      }
    }

    var newEmpSel = qs('#new-teacher-emp-type');
    var rateWrap = qs('#new-teacher-rate-wrap');
    var salWrap = qs('#new-teacher-salary-wrap');
    if (newEmpSel && rateWrap && salWrap) {
      newEmpSel.addEventListener('change', function () {
        var isSal = newEmpSel.value === 'salaried';
        rateWrap.hidden = isSal;
        salWrap.hidden = !isSal;
      });
    }

    var addTeacherForm = qs('#admin-add-teacher-form');
    if (addTeacherForm) {
      addTeacherForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        var empType = newEmpSel ? newEmpSel.value : 'part_time';
        try {
          await apiFetch('/api/admin/teachers/', {
            method: 'POST',
            body: {
              full_name: qs('#new-teacher-name').value.trim(),
              email: qs('#new-teacher-email').value.trim(),
              phone: qs('#new-teacher-phone').value.trim(),
              employment_type: empType,
              rate_per_lesson: qs('#new-teacher-rate') ? qs('#new-teacher-rate').value : 0,
              fixed_salary: qs('#new-teacher-salary') ? qs('#new-teacher-salary').value : 0,
              password: qs('#new-teacher-password').value,
            },
          });
          showToast('Teacher account created!');
          addTeacherForm.reset();
          loadGroupsData();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    var addAdminForm = qs('#admin-add-admin-form');
    if (addAdminForm) {
      addAdminForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        try {
          await apiFetch('/api/admin/admins/', {
            method: 'POST',
            body: {
              full_name: qs('#new-admin-name').value.trim(),
              email: qs('#new-admin-email').value.trim(),
              phone: qs('#new-admin-phone').value.trim(),
              password: qs('#new-admin-password').value,
            },
          });
          showToast('New Admin account created!');
          addAdminForm.reset();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    var signupStuForm = qs('#admin-signup-student-form');
    if (signupStuForm) {
      signupStuForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        try {
          await apiFetch('/api/admin/students/', {
            method: 'POST',
            body: {
              full_name: qs('#admin-stu-name').value.trim(),
              email: qs('#admin-stu-email').value.trim(),
              phone: qs('#admin-stu-phone').value.trim(),
              mode: qs('#admin-stu-mode').value,
              password: qs('#admin-stu-password').value,
            },
          });
          showToast('Student account created by Admin!');
          signupStuForm.reset();
          loadGroupsData();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    var modeSel = qs('#assign-mode-select');
    var limitWrap = qs('#assign-group-limit-wrap');
    if (modeSel && limitWrap) {
      modeSel.addEventListener('change', function () {
        limitWrap.hidden = modeSel.value === 'private';
      });
      limitWrap.hidden = modeSel.value === 'private';
    }

    var assignForm = qs('#admin-assign-student-form');
    if (assignForm) {
      var startInput = qs('#assign-start-date');
      if (startInput && !startInput.value) {
        startInput.value = new Date().toISOString().slice(0, 10);
      }
      assignForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        var conflictBox = qs('#assign-conflict-box');
        if (conflictBox) conflictBox.hidden = true;

        var slots = {};
        qsa('.sched-day-cb:checked').forEach(function (cb) {
          var day = cb.value;
          var timeInp = qs('.sched-day-time[data-day="' + day + '"]');
          if (timeInp && timeInp.value) {
            slots[day] = timeInp.value;
          }
        });
        if (!Object.keys(slots).length) {
          showToast('Please select at least one day and time.');
          return;
        }

        try {
          var res = await fetch('/api/admin/assign/', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'Content-Type': 'application/json',
              'X-CSRFToken': getCookie('csrftoken'),
            },
            body: JSON.stringify({
              student_id: qs('#assign-student-select').value,
              teacher_id: qs('#assign-teacher-select').value,
              mode: qs('#assign-mode-select').value,
              capacity: qs('#assign-group-limit') ? qs('#assign-group-limit').value : 6,
              group_name: qs('#assign-group-name').value.trim(),
              start_date: qs('#assign-start-date').value,
              schedule_slots: slots,
              lesson_count: qs('#assign-lesson-count').value,
            }),
          });
          var data = await res.json().catch(function () { return {}; });
          if (res.status === 409 && conflictBox) {
            var html = '<strong>' + escapeHtml(data.error || 'Teacher unavailable') + '</strong><ul style="margin:6px 0 0 16px;font-size:12px;">';
            (data.conflicts || []).forEach(function (c) {
              html += '<li>' + escapeHtml(c.reason) + ' ';
              var sugs = (data.suggestions && data.suggestions[c.day]) || [];
              if (sugs.length) {
                html += 'Suggested: ' + sugs.map(function (t) {
                  return '<button type="button" class="btn btn-secondary btn-sm apply-sugg-btn" data-day="' + escapeHtml(c.day) + '" data-time="' + escapeHtml(t) + '" style="padding:2px 8px;font-size:11px;margin:2px;">' + escapeHtml(t) + '</button>';
                }).join(' ');
              }
              html += '</li>';
            });
            html += '</ul>';
            conflictBox.innerHTML = html;
            conflictBox.hidden = false;
            qsa('.apply-sugg-btn', conflictBox).forEach(function (btn) {
              btn.addEventListener('click', function () {
                var d = btn.getAttribute('data-day');
                var t = btn.getAttribute('data-time');
                var inp = qs('.sched-day-time[data-day="' + d + '"]');
                if (inp) inp.value = t;
                showToast('Applied suggested time ' + t + ' for ' + d.toUpperCase());
              });
            });
            return;
          }
          if (!res.ok) {
            throw new Error(data.error || 'Assignment failed');
          }
          showToast('Assigned! Generated ' + data.lessons_created + ' recurring lessons (limit: ' + data.capacity + ').');
          loadGroupsData();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    loadGroupsData();
  }

  function initAdminPaymentsPage() {
    apiFetch('/api/admin/overview/').then(function (d) { syncAdminBadges(d.badges); }).catch(function () {});

    async function loadSalaryReminder() {
      try {
        var r = await apiFetch('/api/admin/salary-reminder/');
        if (qs('#salary-reminder-date') && r.reminder_date) qs('#salary-reminder-date').value = r.reminder_date;
        if (qs('#salary-reminder-note') && r.note) qs('#salary-reminder-note').value = r.note;
        var banner = qs('#salary-reminder-banner');
        if (banner) {
          if (r.is_due) {
            banner.textContent = 'Salary Reminder Due (' + r.reminder_date + '): Teacher salary payouts are due' +
              (r.note ? (' — ' + r.note) : '') + '. Pending payouts: ' + r.pending_payouts + '.';
            banner.hidden = false;
          } else {
            banner.hidden = true;
          }
        }
      } catch (e) {}
    }

    var remForm = qs('#salary-reminder-form');
    if (remForm) {
      remForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        try {
          await apiFetch('/api/admin/salary-reminder/', {
            method: 'POST',
            body: {
              reminder_date: qs('#salary-reminder-date').value,
              note: qs('#salary-reminder-note').value.trim(),
            },
          });
          showToast('Salary reminder date saved!');
          loadSalaryReminder();
        } catch (err) {
          showToast(err.message);
        }
      });
    }
    loadSalaryReminder();

    apiFetch('/api/pricing/').then(function (p) {
      if (qs('#admin-price-group')) qs('#admin-price-group').value = p.group_monthly_price;
      if (qs('#admin-price-private')) qs('#admin-price-private').value = p.private_monthly_price;
    }).catch(function () {});

    var pricingForm = qs('#admin-pricing-form');
    if (pricingForm) {
      pricingForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        try {
          await apiFetch('/api/admin/pricing/', {
            method: 'POST',
            body: {
              group_monthly_price: qs('#admin-price-group').value,
              private_monthly_price: qs('#admin-price-private').value,
            },
          });
          showToast('Monthly tuition amounts updated!');
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    async function previewPayout() {
      var tid = qs('#payout-teacher-select') ? qs('#payout-teacher-select').value : '';
      var ps = qs('#payout-start') ? qs('#payout-start').value : '';
      var pe = qs('#payout-end') ? qs('#payout-end').value : '';
      var info = qs('#payout-breakdown');
      if (!tid || !ps || !pe) return;
      try {
        var res = await apiFetch('/api/admin/payouts/preview/?teacher_id=' + encodeURIComponent(tid) + '&period_start=' + encodeURIComponent(ps) + '&period_end=' + encodeURIComponent(pe));
        if (qs('#payout-amount')) qs('#payout-amount').value = res.total_amount;
        if (info) info.textContent = res.breakdown;
      } catch (e) {
        if (info) info.textContent = '';
      }
    }

    apiFetch('/api/admin/teachers/').then(function (tData) {
      var sel = qs('#payout-teacher-select');
      if (sel) {
        sel.innerHTML = tData.teachers.map(function (t) {
          var label = t.employment_type === 'salaried'
            ? ('Salaried: ' + t.fixed_salary + ' ETB/mo')
            : ('Part-time: ' + t.rate_per_lesson + ' ETB/class');
          return '<option value="' + t.id + '">' + escapeHtml(t.full_name) + ' (' + escapeHtml(label) + ')</option>';
        }).join('') || '<option value="">No teachers yet</option>';
        sel.addEventListener('change', previewPayout);
      }
      var today = new Date();
      var startDefault = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().slice(0, 10);
      var endDefault = today.toISOString().slice(0, 10);
      if (qs('#payout-start') && !qs('#payout-start').value) qs('#payout-start').value = startDefault;
      if (qs('#payout-end') && !qs('#payout-end').value) qs('#payout-end').value = endDefault;
      if (qs('#payout-start')) qs('#payout-start').addEventListener('change', previewPayout);
      if (qs('#payout-end')) qs('#payout-end').addEventListener('change', previewPayout);
      previewPayout();
    }).catch(function () {});

    async function loadPayouts() {
      try {
        var data = await apiFetch('/api/admin/payouts/');
        var tbody = qs('#admin-payouts-tbody');
        if (!tbody) return;
        tbody.innerHTML = data.payouts.length ? data.payouts.map(function (p) {
          var act = p.status === 'pending'
            ? '<button type="button" class="btn btn-primary btn-sm pay-salary-btn" data-id="' + p.id + '">Mark Paid</button>'
            : '<span class="badge badge-success">PAID</span>';
          return '<tr><td><strong>' + escapeHtml(p.teacher_name) + '</strong></td>' +
            '<td class="price-mono">' + escapeHtml(p.period_start) + ' → ' + escapeHtml(p.period_end) + '</td>' +
            '<td style="text-align:right;" class="price-mono">' + escapeHtml(p.total_amount) + '</td>' +
            '<td>' + act + '</td></tr>';
        }).join('') : '<tr><td colspan="4">No teacher salary payouts recorded yet.</td></tr>';

        qsa('.pay-salary-btn', tbody).forEach(function (btn) {
          btn.addEventListener('click', async function () {
            try {
              await apiFetch('/api/admin/payouts/' + btn.getAttribute('data-id') + '/pay/', { method: 'POST' });
              showToast('Teacher salary marked Paid!');
              loadPayouts();
            } catch (err) {
              showToast(err.message);
            }
          });
        });
      } catch (err) {
        showToast(err.message);
      }
    }

    var payoutForm = qs('#admin-payout-form');
    if (payoutForm) {
      payoutForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        try {
          await apiFetch('/api/admin/payouts/', {
            method: 'POST',
            body: {
              teacher_id: qs('#payout-teacher-select').value,
              total_amount: qs('#payout-amount').value,
              period_start: qs('#payout-start').value,
              period_end: qs('#payout-end').value,
            },
          });
          showToast('Teacher salary payout created!');
          payoutForm.reset();
          loadPayouts();
        } catch (err) {
          showToast(err.message);
        }
      });
    }
    loadPayouts();

    var modal = qs('#screenshot-modal');
    var modalImg = qs('#screenshot-preview-img');
    var closeBtn = qs('#close-screenshot-modal');
    if (closeBtn && modal) {
      closeBtn.addEventListener('click', function () { modal.hidden = true; });
    }

    async function loadPayments() {
      try {
        var data = await apiFetch('/api/admin/payments/');
        var tbody = qs('#admin-payments-tbody');
        if (!tbody) return;
        tbody.innerHTML = data.payments.length ? data.payments.map(function (p) {
          var badgeCls = p.status === 'verified' ? 'badge-success' : p.status === 'rejected' ? 'badge-error' : 'badge-warning';
          var actions = p.status === 'pending'
            ? '<button type="button" class="btn btn-primary btn-sm pay-act-btn" data-id="' + p.id + '" data-act="verify">Verify</button> ' +
              '<button type="button" class="btn btn-danger-outline btn-sm pay-act-btn" data-id="' + p.id + '" data-act="reject">Reject</button>'
            : '<span class="badge ' + badgeCls + '">' + escapeHtml(p.status.toUpperCase()) + '</span>';
          return (
            '<tr><td><strong>' + escapeHtml(p.student_name) + '</strong><br><span style="font-size:11px;">' + escapeHtml(p.student_email) + '</span></td>' +
            '<td>' + escapeHtml(p.method) + '<br><span style="font-size:11px;">' + escapeHtml(p.created_at) + '</span></td>' +
            '<td class="price-mono">' + escapeHtml(p.reference) + '</td>' +
            '<td>' + (p.screenshot_url ? '<button type="button" class="btn btn-secondary btn-sm view-shot-btn" data-url="' + escapeHtml(p.screenshot_url) + '">View Screenshot</button>' : 'None') + '</td>' +
            '<td style="text-align:right;" class="price-mono">' + escapeHtml(p.amount) + '</td>' +
            '<td>' + actions + '</td></tr>'
          );
        }).join('') : '<tr><td colspan="6">No payments submitted yet.</td></tr>';

        qsa('.view-shot-btn', tbody).forEach(function (btn) {
          btn.addEventListener('click', function () {
            if (modal && modalImg) {
              modalImg.src = btn.getAttribute('data-url');
              modal.hidden = false;
            }
          });
        });

        qsa('.pay-act-btn', tbody).forEach(function (btn) {
          btn.addEventListener('click', async function () {
            try {
              await apiFetch('/api/admin/payments/' + btn.getAttribute('data-id') + '/action/', {
                method: 'POST',
                body: { action: btn.getAttribute('data-act') },
              });
              showToast('Payment updated!');
              loadPayments();
            } catch (err) {
              showToast(err.message);
            }
          });
        });
      } catch (err) {
        showToast(err.message);
      }
    }

    loadPayments();
  }

  function initAdminLessonPlansPage() {
    apiFetch('/api/admin/overview/').then(function (d) { syncAdminBadges(d.badges); }).catch(function () {});
    var currentFilter = 'all';

    async function loadPlans() {
      try {
        var data = await apiFetch('/api/admin/lesson-plans/');
        var list = qs('#admin-lesson-plans-list');
        if (!list) return;
        var filtered = data.plans.filter(function (p) {
          return currentFilter === 'all' || p.status === currentFilter;
        });
        list.innerHTML = filtered.length ? filtered.map(function (p) {
          var badgeCls = p.status === 'approved' ? 'badge-success' : p.status === 'revision_requested' ? 'badge-error' : 'badge-warning';
          var actBtns = (!p.is_template && p.status === 'pending')
            ? '<div style="display:flex;gap:8px;margin-top:8px;">' +
              '<button type="button" class="btn btn-primary btn-sm lp-act-btn" data-id="' + p.id + '" data-act="approve">Approve Plan</button>' +
              '<button type="button" class="btn btn-danger-outline btn-sm lp-act-btn" data-id="' + p.id + '" data-act="revise">Request Revision</button></div>'
            : '';
          return (
            '<article class="surface-card stack-xs">' +
            '<div class="summary-row"><strong>' + escapeHtml(p.title) + '</strong>' +
            '<span class="badge ' + badgeCls + '">' + escapeHtml(p.status.replace('_', ' ')) + '</span></div>' +
            '<span style="font-size:12px;color:var(--on-surface-variant);">By ' + escapeHtml(p.created_by) + ' • ' + escapeHtml(p.class_group) + '</span>' +
            '<p style="font-size:12px;"><strong>Objectives:</strong> ' + escapeHtml(p.objectives) + '</p>' +
            '<p style="font-size:12px;color:var(--on-surface-variant);"><strong>Activities:</strong> ' + escapeHtml(p.activities) + '</p>' +
            actBtns + '</article>'
          );
        }).join('') : '<p class="body-muted">No lesson plans match this filter.</p>';

        qsa('.lp-act-btn', list).forEach(function (btn) {
          btn.addEventListener('click', async function () {
            var act = btn.getAttribute('data-act');
            var notes = act === 'revise' ? (global.prompt('Revision feedback for teacher:') || '') : '';
            try {
              await apiFetch('/api/admin/lesson-plans/' + btn.getAttribute('data-id') + '/action/', {
                method: 'POST',
                body: { action: act, admin_notes: notes },
              });
              showToast('Lesson plan updated!');
              loadPlans();
            } catch (err) {
              showToast(err.message);
            }
          });
        });
      } catch (err) {
        showToast(err.message);
      }
    }

    qsa('[data-lp-filter]').forEach(function (tab) {
      tab.addEventListener('click', function () {
        currentFilter = tab.getAttribute('data-lp-filter');
        qsa('[data-lp-filter]').forEach(function (t) { t.classList.toggle('is-active', t === tab); });
        loadPlans();
      });
    });

    var form = qs('#admin-lesson-plan-form');
    if (form) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        try {
          await apiFetch('/api/admin/lesson-plans/', {
            method: 'POST',
            body: {
              title: qs('#admin-lp-unit').value.trim(),
              objectives: qs('#admin-lp-objectives').value.trim(),
              activities: qs('#admin-lp-activities').value.trim(),
              homework: qs('#admin-lp-homework').value.trim(),
            },
          });
          showToast('Official Admin template published!');
          form.reset();
          loadPlans();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    loadPlans();
  }

  function initAdminApprovalsPage() {
    apiFetch('/api/admin/overview/').then(function (d) { syncAdminBadges(d.badges); }).catch(function () {});
    async function loadReqs() {
      try {
        var data = await apiFetch('/api/admin/approvals/');
        var list = qs('#admin-approvals-list');
        if (!list) return;
        list.innerHTML = data.requests.length ? data.requests.map(function (r) {
          return '<article class="surface-card stack-xs"><div class="summary-row"><strong>' + escapeHtml(r.student_name) +
            ' (' + escapeHtml(r.requested_mode) + ')</strong><span class="badge badge-warning">' + escapeHtml(r.status) + '</span></div>' +
            '<span style="font-size:12px;">' + escapeHtml(r.reason) + ' • ' + escapeHtml(r.created_at) + '</span>' +
            '<a href="/portal-admin/groups/" class="btn btn-primary btn-sm" style="align-self:flex-start;">Assign Schedule &amp; Teacher →</a></article>';
        }).join('') : '<p class="body-muted">No pending requests.</p>';
      } catch (err) {
        showToast(err.message);
      }
    }
    loadReqs();
  }

  function initAdminInboxPage() {
    apiFetch('/api/admin/overview/').then(function (d) { syncAdminBadges(d.badges); }).catch(function () {});
    apiFetch('/api/admin/inbox/').then(function (data) {
      var list = qs('#admin-inbox-list');
      if (!list) return;
      list.innerHTML = data.comments.length ? data.comments.map(function (c) {
        return '<article class="surface-card stack-xs"><div class="summary-row"><strong>' + escapeHtml(c.author) +
          ' → ' + escapeHtml(c.teacher) + '</strong><span class="badge badge-neutral">' + escapeHtml(c.status) + '</span></div>' +
          '<p style="font-size:13px;">' + escapeHtml(c.body) + '</p></article>';
      }).join('') : '<p class="body-muted">Inbox is empty.</p>';
    }).catch(function () {});
  }

  document.addEventListener('DOMContentLoaded', function () {
    bindGlobalControls();
    var page = document.body.getAttribute('data-page');
    switch (page) {
      case 'login': initLoginPage(); break;
      case 'change-password': initChangePasswordPage(); break;
      case 'enrollment': initEnrollmentPage(); break;
      case 'student-home': initStudentHomePage(); break;
      case 'class-history': initClassHistoryPage(); break;
      case 'teacher-classes': initTeacherClassesPage(); break;
      case 'teacher-lesson-plans': initTeacherLessonPlansPage(); break;
      case 'teacher-students': initTeacherStudentsPage(); break;
      case 'teacher-reports': initTeacherReportsPage(); break;
      case 'teacher-comments': initTeacherCommentsPage(); break;
      case 'admin-dashboard': initAdminDashboardPage(); break;
      case 'admin-users': initAdminUsersPage(); break;
      case 'admin-appointments': initAdminAppointmentsPage(); break;
      case 'admin-groups': initAdminAppointmentsPage(); break;
      case 'admin-payments': initAdminPaymentsPage(); break;
      case 'admin-lesson-plans': initAdminLessonPlansPage(); break;
      case 'admin-approvals': initAdminApprovalsPage(); break;
      case 'admin-inbox': initAdminInboxPage(); break;
    }
  });
})(window);
