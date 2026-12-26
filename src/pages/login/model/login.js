  function showAlert(message, type = 'danger') {
    $('#alert-box')
      .removeClass('d-none alert-danger alert-success alert-warning alert-info')
      .addClass('alert-' + type)
      .text(message);
    if (type === 'success') {
      setTimeout(() => $('#alert-box').addClass('d-none'), 5000);
    }
  }

  // Save the login and go to Home (localStorage so every tab stays logged in)
  function finishLogin(result) {
    localStorage.setItem('authToken', result.data.token);
    localStorage.setItem('user', JSON.stringify(result.data.user));
    showAlert('Login successful! Redirecting...', 'success');
    setTimeout(() => { window.location.href = 'home.php'; }, 800);
  }

  $(document).ready(function () {
    // Already logged in? Go home
    const stored = localStorage.getItem('authToken') || sessionStorage.getItem('authToken');
    if (stored) {
      window.location.href = 'home.php';
      return;
    }

    $('#login-form').on('submit', async function (e) {
      e.preventDefault();

      const email    = $('#email').val().trim();
      const password = $('#password').val();

      if (!email || !password) {
        showAlert('Please enter both email and password.', 'warning');
        return;
      }

      const btn = $('#login-btn');
      btn.prop('disabled', true)
         .html('<span class="spinner-border spinner-border-sm me-2"></span>Logging in...');

      try {
        const response = await fetch('api/user-auth.php?action=login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password, remember: $('#remember').is(':checked') })
        });

        const result = await response.json();

        if (result.status === 200) {
          finishLogin(result);
        } else if (result.code === 'unverified') {
          showAlert(result.message + ' ', 'warning');
          const link = $('<a href="#" class="fw-semibold">Resend verification email</a>').on('click', async function (ev) {
            ev.preventDefault();
            $(this).replaceWith('Sending…');
            const r = await fetch('api/user-auth.php?action=resend-verification', {
              method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email })
            }).then(res => res.json()).catch(() => ({ message: 'Network error. Please try again.' }));
            showAlert(r.message, r.status === 200 ? 'info' : 'danger');
          });
          $('#alert-box').append(link);
          btn.prop('disabled', false).text('Log in');
        } else {
          showAlert(result.message || 'Invalid email or password.', 'danger');
          btn.prop('disabled', false).text('Log in');
        }
      } catch (err) {
        showAlert('Network error. Please check your connection.', 'danger');
        btn.prop('disabled', false).text('Log in');
        console.error('Login error:', err);
      }
    });
  });

  function togglePassword() {
    const input  = document.getElementById('password');
    const toggle = document.getElementById('pwd-toggle');
    if (input.type === 'password') {
      input.type = 'text';
      toggle.textContent = 'Hide'; toggle.setAttribute('aria-label', 'Hide password');
    } else {
      input.type = 'password';
      toggle.textContent = 'Show'; toggle.setAttribute('aria-label', 'Show password');
    }
  }
