
  function showAlert(message, type) {
    const box = document.getElementById('alert-box');
    box.className = 'alert alert-' + type;
    box.textContent = message;
  }

  async function post(action, body) {
    const res = await fetch('api/user-auth.php?action=' + action, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    return res.json();
  }

  const form = document.getElementById(RESET_TOKEN ? 'reset-form' : 'forgot-form');
  const btn  = document.getElementById('submit-btn');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    let body;
    if (RESET_TOKEN) {
      const pw = document.getElementById('password').value;
      if (pw.length < APP_CONFIG.userPasswordMin) return showAlert(`Password must be at least ${APP_CONFIG.userPasswordMin} characters.`, 'warning');
      if (pw !== document.getElementById('confirm').value) return showAlert('Passwords do not match.', 'warning');
      body = { token: RESET_TOKEN, password: pw };
    } else {
      const email = document.getElementById('email').value.trim();
      if (!email) return showAlert('Please enter your email.', 'warning');
      body = { email };
    }

    btn.disabled = true;
    try {
      const r = await post(RESET_TOKEN ? 'reset' : 'forgot', body);
      if (r.status !== 200) { showAlert(r.message || 'Something went wrong.', 'danger'); btn.disabled = false; return; }

      if (RESET_TOKEN) {
        showAlert(r.message + ' Redirecting to log in…', 'success');
        setTimeout(() => { window.location.href = 'login.php'; }, 1800);
      } else {
        showAlert(r.message, 'success');
        // Only sent when email isn't set up yet and you're on this PC (demo helper)
        if (r.devLink) {
          const box = document.getElementById('alert-box');
          box.append(document.createElement('br'), 'Email is not set up yet, so here is your link: ');
          const a = document.createElement('a');
          a.href = r.devLink; a.textContent = 'Open reset link';
          box.append(a);
        }
      }
    } catch (err) {
      showAlert('Network error. Please check your connection.', 'danger');
      btn.disabled = false;
    }
  });
