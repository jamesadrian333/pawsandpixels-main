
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

  // Verify by sending the token from the page (not on page load by the server), so email
  // link scanners that only fetch the page don't use up the link
  if (VERIFY_TOKEN) {
    post('verify', { token: VERIFY_TOKEN }).then(r => {
      if (r.status === 200) {
        document.getElementById('title').textContent = 'Email verified';
        showAlert(r.message, 'success');
        document.getElementById('login-btn').classList.remove('d-none');
      } else {
        document.getElementById('title').textContent = 'Link not valid';
        showAlert(r.message || 'Something went wrong.', 'danger');
        document.getElementById('resend-form').classList.remove('d-none');
      }
    }).catch(() => showAlert('Network error. Please check your connection and reload.', 'danger'));
  }

  const btn = document.getElementById('submit-btn');
  document.getElementById('resend-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('email').value.trim();
    if (!email) return showAlert('Please enter your email.', 'warning');
    btn.disabled = true;
    try {
      const r = await post('resend-verification', { email });
      showAlert(r.message || 'Something went wrong.', r.status === 200 ? 'success' : 'danger');
      // Only sent when email isn't set up yet and you're on this PC (demo helper)
      if (r.devLink) {
        const box = document.getElementById('alert-box');
        box.append(document.createElement('br'), 'Email is not set up yet, so here is your link: ');
        const a = document.createElement('a');
        a.href = r.devLink; a.textContent = 'Open verification link';
        box.append(a);
      }
    } catch (err) {
      showAlert('Network error. Please check your connection.', 'danger');
    }
    setTimeout(() => { btn.disabled = false; }, APP_CONFIG.resendWaitSeconds * 1000);   // the server waits this long too
  });
