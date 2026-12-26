  $(document).ready(function () {
    // Already logged in? Go straight to home
    if (localStorage.getItem('authToken') || sessionStorage.getItem('authToken')) {
      window.location.href = 'home.php';
      return;
    }

    // ── Password strength indicator ──
    const strengthColors = ['var(--bad)', 'var(--warn)', 'var(--warn)', 'var(--ok)'];
    const strengthLabels = ['Weak', 'Fair', 'Good', 'Strong'];

    $('#password').on('input', function () {
      const pw = $(this).val();
      const fill = $('#strength-fill');
      const label = $('#strength-label');

      if (!pw) { fill.css({ width: 0 }); label.text(''); return; }

      let score = 0;
      if (pw.length >= 6)  score++;
      if (pw.length >= 10) score++;
      if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
      if (/[0-9]/.test(pw)) score++;
      if (/[^A-Za-z0-9]/.test(pw)) score++;

      const level = Math.min(Math.floor(score / 1.3), 3);
      fill.css({ width: ((level + 1) / 4 * 100) + '%', background: strengthColors[level] });
      label.text(strengthLabels[level]).css('color', strengthColors[level]);
    });

    // ── Email check: format, plus a "Did you mean…?" for common misspelled domains ──
    // (the server also checks that the domain can receive email)
    const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    const DOMAIN_TYPOS = {
      'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gamil.com': 'gmail.com',
      'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com', 'gnail.com': 'gmail.com',
      'yahooo.com': 'yahoo.com', 'yaho.com': 'yahoo.com', 'yahoo.con': 'yahoo.com',
      'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmail.con': 'hotmail.com',
      'outlok.com': 'outlook.com', 'outlook.con': 'outlook.com', 'iclod.com': 'icloud.com', 'icloud.con': 'icloud.com'
    };

    function checkEmail() {
      const email = $('#email').val().trim();
      const hint = $('#email-hint').empty();
      $('#email').removeClass('is-invalid');
      if (!email) return false;
      if (!EMAIL_RE.test(email)) {
        $('#email').addClass('is-invalid');
        hint.text('Please enter a valid email address, like name@gmail.com.');
        return false;
      }
      const [user, domain] = [email.slice(0, email.lastIndexOf('@')), email.slice(email.lastIndexOf('@') + 1).toLowerCase()];
      if (DOMAIN_TYPOS[domain]) {
        const fixed = user + '@' + DOMAIN_TYPOS[domain];
        hint.append('Did you mean ', $('<a href="#">').text(fixed).on('click', e => {
          e.preventDefault(); $('#email').val(fixed); checkEmail();
        }), '?');
        return false;
      }
      return true;
    }
    $('#email').on('blur', checkEmail);

    // ── Alert helper ──
    function showAlert(message, type = 'danger') {
      $('#alert-box')
        .removeClass('d-none alert-danger alert-success alert-warning alert-info')
        .addClass('alert-' + type)
        .text(message);
      if (type !== 'danger') {
        setTimeout(() => $('#alert-box').addClass('d-none'), 5000);
      }
    }

    // ── Form submit ──
    $('#register-form').on('submit', async function (e) {
      e.preventDefault();

      const firstName       = $('#firstName').val().trim();
      const lastName        = $('#lastName').val().trim();
      const email           = $('#email').val().trim();
      const phone           = $('#phone').val().trim();
      const password        = $('#password').val();
      const confirmPassword = $('#confirmPassword').val();

      // Client-side validation
      if (!firstName || !lastName) {
        showAlert('Please enter your first and last name.', 'warning'); return;
      }
      if (!checkEmail()) {
        showAlert('Please enter a valid email address (see the note under the email box).', 'warning'); return;
      }
      // Same rule as the server: optional +, then 7 to 15 digits (spaces and dashes allowed)
      if (!/^\+?[0-9 -]+$/.test(phone) || phone.replace(/\D/g, '').length < 7 || phone.replace(/\D/g, '').length > 15) {
        showAlert('Please enter a valid phone number, e.g. +63 912 345 6789.', 'warning'); return;
      }
      if (password.length < APP_CONFIG.userPasswordMin) {
        showAlert(`Password must be at least ${APP_CONFIG.userPasswordMin} characters.`, 'warning'); return;
      }
      if (password !== confirmPassword) {
        showAlert('Passwords do not match.', 'warning'); return;
      }

      const btn = $('#register-btn');
      btn.prop('disabled', true)
         .html('<span class="spinner-border spinner-border-sm me-2"></span>Creating account...');

      try {
        // Step 1 — Register
        const regRes  = await fetch('api/user-auth.php?action=register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ firstName, lastName, email, phone, password })
        });
        const regData = await regRes.json();

        if (regData.status === 409) {
          showAlert('That email is already registered. Try logging in instead.', 'warning');
          btn.prop('disabled', false).text('Create Account');
          return;
        }
        if (regData.status !== 201) {
          showAlert(regData.message || 'Registration failed. Please try again.', 'danger');
          btn.prop('disabled', false).text('Create Account');
          return;
        }

        // Step 2 — No auto-login: the account works after the emailed link is opened
        $('#register-form, .divider, .divider + .text-center').addClass('d-none');
        $('#alert-box').addClass('d-none');
        $('#sent-to').text(email);
        $('#check-email').removeClass('d-none').data('email', email);
        showDevLink(regData.devLink);

      } catch (err) {
        showAlert('Network error. Please check your connection.', 'danger');
        btn.prop('disabled', false).text('Create Account');
        console.error('Register error:', err);
      }
    });
  });

  // Only sent when email isn't set up and you're on this PC (demo helper)
  function showDevLink(link) {
    if (!link) return;
    const p = $('<p class="small mt-2 mb-0">Email is not set up yet, so here is your link: </p>');
    p.append($('<a>').attr('href', link).text('Open verification link'));
    $('#check-email').append(p);
  }

  $(document).on('click', '#resend-btn', async function () {
    const btn = $(this).prop('disabled', true).text('Sending…');
    try {
      const r = await fetch('api/user-auth.php?action=resend-verification', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: $('#check-email').data('email') })
      }).then(res => res.json());
      btn.text(r.status === 200 ? 'Sent! Check your inbox' : (r.message || 'Could not send'));
      showDevLink(r.devLink);
    } catch (e) {
      btn.text('Network error');
    }
    setTimeout(() => btn.prop('disabled', false).text('Resend email'), APP_CONFIG.resendWaitSeconds * 1000);   // the server waits this long too
  });

  function togglePassword(fieldId, toggleId) {
    const input  = document.getElementById(fieldId);
    const toggle = document.getElementById(toggleId);
    if (input.type === 'password') {
      input.type = 'text';
      toggle.textContent = 'Hide'; toggle.setAttribute('aria-label', 'Hide password');
    } else {
      input.type = 'password';
      toggle.textContent = 'Show'; toggle.setAttribute('aria-label', 'Show password');
    }
  }
