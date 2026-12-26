  Auth.checkAuth();

  function toast(text, ok = true) {
    Toastify({ text, duration: APP_CONFIG.toastSeconds * 1000, gravity: 'top', position: 'right',
      style: { background: ok ? 'var(--ok-solid)' : 'var(--bad-solid)' } }).showToast();
  }

  // Same phone rule as sign-up and the server: optional +, then 7 to 15 digits (spaces and dashes allowed)
  function validPhone(p) {
    const digits = p.replace(/\D/g, '').length;
    return /^\+?[0-9 -]+$/.test(p) && digits >= 7 && digits <= 15;
  }

  async function loadProfile() {
    try {
      const r = await API.get('/user-auth.php?action=profile');
      if (r.status !== 200) throw new Error(r.message);
      const u = r.data;
      $('#firstName').val(u.firstName); $('#lastName').val(u.lastName);
      $('#email').val(u.email); $('#phone').val(u.phone || '');
      if (u.createdAt) $('#member-since').text('Member since ' + new Date(String(u.createdAt).replace(' ', 'T')).toLocaleDateString([], { year: 'numeric', month: 'long' }));
    } catch (e) {
      toast('Could not load your details. Please reload.', false);
    }
  }

  $('#profile-form').on('submit', async function (e) {
    e.preventDefault();
    const body = { firstName: $('#firstName').val().trim(), lastName: $('#lastName').val().trim(), phone: $('#phone').val().trim() };
    if (!body.firstName || !body.lastName) return toast('Please enter your first and last name.', false);
    if (!validPhone(body.phone)) return toast('Please enter a valid phone number, e.g. +63 912 345 6789.', false);

    const btn = $('#profile-btn').prop('disabled', true).text('Saving…');
    try {
      const r = await API.put('/user-auth.php?action=profile', body);
      if (r.status !== 200) throw new Error(r.message || 'Could not save');
      // Keep the saved login in step, so the navbar name and other pages use the new details
      localStorage.setItem('user', JSON.stringify({ ...Auth.getUser(), ...r.data }));
      $('#user-name').text(r.data.firstName + ' ' + r.data.lastName);
      toast(r.message);
    } catch (err) {
      toast(err.message, false);
    } finally {
      btn.prop('disabled', false).text('Save details');
    }
  });

  async function loadPreferences() {
    try {
      const r = await API.get('/preferences.php');
      if (r.status !== 200) throw new Error(r.message);
      const p = r.data;
      $('#pref-signal').prop('checked', p.weakSignalAlerts);
      $('#pref-vaccine').prop('checked', p.vaccineReminders);
      $('#pref-days').val(p.vaccineReminderDays ?? '').attr('placeholder', p.siteReminderDays);
      $('#pref-days-site').text(p.siteReminderDays === 1 ? '1 day' : p.siteReminderDays + ' days');
      $('#prefs-btn').prop('disabled', false);   // stays off if loading failed, so real choices aren't overwritten
    } catch (e) {
      toast('Could not load your alert preferences. Please reload.', false);
    }
  }

  $('#prefs-form').on('submit', async function (e) {
    e.preventDefault();
    const btn = $('#prefs-btn').prop('disabled', true).text('Saving…');
    try {
      const r = await API.put('/preferences.php', {
        weakSignalAlerts: $('#pref-signal').prop('checked'),
        vaccineReminders: $('#pref-vaccine').prop('checked'),
        vaccineReminderDays: $('#pref-days').val()
      });
      if (r.status !== 200) throw new Error(r.message || 'Could not save');
      toast(r.message);
    } catch (err) {
      toast(err.message, false);
    } finally {
      btn.prop('disabled', false).text('Save preferences');
    }
  });

  $('#password-form').on('submit', async function (e) {
    e.preventDefault();
    const current = $('#currentPassword').val(), next = $('#newPassword').val();
    if (!current) return toast('Please enter your current password.', false);
    if (next.length < APP_CONFIG.userPasswordMin) return toast(`The new password must be at least ${APP_CONFIG.userPasswordMin} characters.`, false);
    if (next !== $('#confirmPassword').val()) return toast('The new passwords do not match.', false);

    const btn = $('#password-btn').prop('disabled', true).text('Changing…');
    try {
      const r = await API.post('/user-auth.php?action=change-password', { currentPassword: current, newPassword: next });
      if (r.status !== 200) throw new Error(r.message || 'Could not change the password');
      this.reset();
      toast(r.message);
    } catch (err) {
      toast(err.message, false);
    } finally {
      btn.prop('disabled', false).text('Change password');
    }
  });

  loadProfile();
  loadPreferences();
