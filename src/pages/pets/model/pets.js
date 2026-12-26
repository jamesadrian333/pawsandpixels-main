  let pets = [];
  let selectedPet = null;

  $(document).ready(function() {
    Auth.checkAuth();
    loadPets().then(() => {
      // Opened from a vaccine reminder in the alert bell
      const vaxPet = new URLSearchParams(location.search).get('vax');
      if (vaxPet && pets.some(p => p.id == vaxPet)) {
        showPetDetails(vaxPet);
        bootstrap.Tab.getOrCreateInstance(document.querySelector('[data-bs-target="#pd-vaccines"]')).show();
      }
    });
  });

  function showToast(message, type = 'success') {
    const colors = {
      success: 'var(--ok-solid)',
      error: 'var(--bad-solid)',
      warning: 'var(--warn-solid)',
    };

    Toastify({
      text: message,
      duration: APP_CONFIG.toastSeconds * 1000,
      gravity: "top",
      position: "right",
      stopOnFocus: true,
      style: {
        background: colors[type] || colors.success,
      }
    }).showToast();
  }

  async function loadPets() {
    try {
      const result = await API.get('/pets');

      if (result.status === 200) {
        pets = result.data || [];
        renderPets();
      } else {
        renderEmptyState();
      }
    } catch (error) {
      console.error('Failed to load pets:', error);
      showToast('Failed to load pets', 'error');
      renderEmptyState();
    }
  }

  function renderPets() {
    const container = $('#pets-container');

    if (pets.length === 0) {
      renderEmptyState();
      return;
    }

    let html = '';
    pets.forEach(rawPet => {
      const pet = Object.fromEntries(Object.entries(rawPet).map(([k, v]) => [k, v === null ? null : escHtml(v)]));   // safe for HTML
      const badgeClass = getBadgeClass(rawPet.type);
      const petIcon = petTypeIcon(rawPet.type);
      const age = pet.dateOfBirth ? calculateAge(pet.dateOfBirth) : 'Unknown';

      html += `
        <div class="col-12 col-sm-6 col-lg-4">
          <div class="card pet-card" onclick="showPetDetails(${pet.id})">
            ${pet.imageUrl ?
              `<img src="${pet.imageUrl}" class="pet-image" alt="${pet.name}">` :
              `<div class="pet-placeholder">${petIcon}</div>`
            }
            <div class="pet-card-body">
              <h3 class="pet-name">${pet.name}</h3>

              <div class="pet-info">
                <span class="pet-badge ${badgeClass}">${escHtml(petIcon)} ${pet.type}</span>
                ${pet.breed ? `<span class="pet-badge badge-other">${pet.breed}</span>` : ''}
                ${pet.gender ? `<span class="pet-badge badge-other">${pet.gender}</span>` : ''}
              </div>

              <div class="tracker-status">
                <span class="status-dot"></span>
                <small class="text-muted">
                  <strong>Tracker:</strong> ${pet.trackerId || 'Not assigned'}
                </small>
              </div>

              <div class="pet-details">
                ${pet.dateOfBirth ? `<div><i class="bi bi-cake2"></i> ${age}</div>` : ''}
                ${pet.weight ? `<div><i class="bi bi-heart-pulse"></i> ${pet.weight} kg</div>` : ''}
                ${pet.color ? `<div><i class="bi bi-palette"></i> ${pet.color}</div>` : ''}
              </div>
            </div>
          </div>
        </div>
      `;
    });

    container.html(html);
  }

  function renderEmptyState() {
    $('#pets-container').html(`
      <div class="col-12">
        <div class="empty-state">
          <i class="bi bi-heart"></i>
          <h3>No pets yet</h3>
          <p class="text-muted mb-4">Start by adding your first pet to track their location</p>
          <a href="add-pet.php" class="btn btn-add-pet">
            <i class="bi bi-plus-circle"></i> Add Your First Pet
          </a>
        </div>
      </div>
    `);
  }

  function getBadgeClass(type) {
    const classes = {
      'Dog': 'badge-dog',
      'Cat': 'badge-cat',
      'Bird': 'badge-bird',
      'Rabbit': 'badge-rabbit'
    };
    return classes[type] || 'badge-other';
  }

  function calculateAge(dateOfBirth) {
    const dob = new Date(dateOfBirth);
    const now = new Date();
    const years = now.getFullYear() - dob.getFullYear();
    const months = now.getMonth() - dob.getMonth();

    if (years === 0) {
      return `${months} months old`;
    } else if (months < 0) {
      return `${years - 1} years old`;
    } else {
      return `${years} years old`;
    }
  }

  function showPetDetails(petId) {
    selectedPet = pets.find(p => p.id == petId);
    if (!selectedPet) {
      console.error('Pet not found for ID:', petId);
      return;
    }

    $('#modalPetName').text(selectedPet.name);

    const age = selectedPet.dateOfBirth ? calculateAge(selectedPet.dateOfBirth) : 'Unknown';
    const petIcon = petTypeIcon(selectedPet.type);
    const p = Object.fromEntries(Object.entries(selectedPet).map(([k, v]) => [k, escHtml(v)]));   // safe for HTML

    // Header: photo, name, breed • gender
    $('#pd-hero').html(`
      <div class="pd-avatar-wrap tag-hang">
        ${selectedPet.imageUrl ? `<img src="${p.imageUrl}" class="pd-avatar" alt="${p.name}">`
                               : `<div class="pd-avatar">${petIcon}</div>`}
        ${selectedPet.trackerId ? `<span class="pd-badge" title="Tracker linked"><i class="bi bi-broadcast"></i></span>` : ''}
      </div>
      <div class="pd-name">${p.name}</div>
      <div class="pd-sub">${[p.breed, p.gender].filter(Boolean).join(', ')}</div>`);

    const row = (icon, label, value) => `<div class="pd-row"><span class="k"><i class="bi ${icon}"></i>${label}</span><span class="v">${value}</span></div>`;
    let detailsHtml = `
      ${row('bi-tag', 'Type', `${petIcon} ${p.type}`)}
      ${selectedPet.breed  ? row('bi-award', 'Breed', p.breed) : ''}
      ${selectedPet.gender ? row('bi-gender-ambiguous', 'Gender', p.gender) : ''}
      ${selectedPet.dateOfBirth ? row('bi-cake2', 'Age', age) : ''}
      ${selectedPet.color  ? row('bi-palette', 'Color', p.color) : ''}
      ${selectedPet.weight ? row('bi-heart-pulse', 'Weight', `${p.weight} kg`) : ''}
      ${row('bi-geo-alt', 'Tracker ID', selectedPet.trackerId ? `<span class="pd-chip-code">${p.trackerId}</span>` : 'Not assigned')}
      ${row('bi-cpu', 'Microchip', selectedPet.isMicrochipped == 1
          ? `<span class="pd-yes">${p.microchipNumber || 'Yes'}</span>` : 'No')}
      ${selectedPet.medicalNotes ? row('bi-clipboard-heart', 'Medical Notes', p.medicalNotes) : ''}

      <div class="qr-section">
        <h6>Pet Pass QR code</h6>
        <div id="qrcode"></div>
        <p class="small text-muted mt-2">Unique ID: <strong>PET-${selectedPet.id}</strong></p>
        <div class="form-check form-switch text-start d-inline-block mt-1">
          <input class="form-check-input" type="checkbox" role="switch" id="show-phone-toggle" ${selectedPet.showOwnerPhone == 1 ? 'checked' : ''}>
          <label class="form-check-label small" for="show-phone-toggle">Show my phone number to people who scan this QR code</label>
        </div>
        <p class="small text-muted mb-0">When on, finders get <strong>Call owner</strong> and <strong>Text owner</strong> buttons. Finders can always send you their location and a message.</p>
        ${Auth.getUser().phone ? '' : '<p class="small mb-0" style="color:var(--warn)">Your account has no phone number saved, so these buttons won\'t show.</p>'}
      </div>
    `;

    $('#modalPetDetails').html(detailsHtml);

    // Generate QR Code
    setTimeout(() => {
      const pathParts = window.location.pathname.split('/');
      pathParts.pop(); // Remove 'pets.php' or 'pets'
      const baseUrl = window.location.origin + pathParts.join('/') + '/';
      const publicUrl = baseUrl + 'pet/' + selectedPet.id;
      
      document.getElementById('qrcode').innerHTML = '';
      new QRCode(document.getElementById("qrcode"), {
        text: publicUrl,
        width: 128,
        height: 128,
        colorDark : "#000000",
        colorLight : "#ffffff",
        correctLevel : QRCode.CorrectLevel.H
      });
    }, 100);

    // Always open on Profile Details, with the add form closed, then load this pet's vaccinations
    bootstrap.Tab.getOrCreateInstance(document.querySelector('[data-bs-target="#pd-profile"]')).show();
    $('#vax-form').addClass('d-none');
    $('#vax-confirm').addClass('d-none');
    loadVaccinations();

    bootstrap.Modal.getOrCreateInstance(document.getElementById('petDetailsModal')).show();
  }

  function escHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  // QR page: show or hide the owner's phone number (saved per pet)
  $(document).on('change', '#show-phone-toggle', async function () {
    const box = this, on = box.checked;
    box.disabled = true;
    try {
      const r = await API.put(`/pets/${selectedPet.id}`, { showOwnerPhone: on ? 1 : 0 });
      if (r.status !== 200) throw new Error(r.message || 'Could not save');
      selectedPet.showOwnerPhone = on ? 1 : 0;
      showToast(on ? 'Your phone number now shows on the QR page' : 'Your phone number is hidden on the QR page', 'success');
    } catch (err) {
      box.checked = !on;
      showToast(err.message, 'error');
    } finally {
      box.disabled = false;
    }
  });

  // ═══════════════════════════════════════════════════════════════
  //  VACCINATION RECORDS
  // ═══════════════════════════════════════════════════════════════
  const todayStr = () => new Date().toLocaleDateString('en-CA');   // YYYY-MM-DD in local time
  const fmtDay = d => new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });

  // Up to Date / Due Soon (within APP_CONFIG.vaccineDueSoonDays) / Overdue (next due date passed); no next date = Up to Date
  function vaxStatus(v) {
    if (!v.nextDue) return 'ok';
    const days = (new Date(v.nextDue + 'T00:00:00') - new Date(todayStr() + 'T00:00:00')) / 86400000;
    if (days < 0) return 'over';
    if (days <= APP_CONFIG.vaccineDueSoonDays) return 'soon';
    return 'ok';
  }
  const VAX_LABEL = { ok: 'Up to Date', soon: 'Due Soon', over: 'Overdue' };

  async function loadVaccinations() {
    if (!selectedPet) return;
    const petId = selectedPet.id;
    $('#vax-list').html('<div class="vax-empty"><div class="spinner-border spinner-border-sm"></div> Loading…</div>');
    try {
      const r = await API.get(`/vaccinations.php?petId=${petId}`);
      if (!selectedPet || selectedPet.id !== petId) return;   // user opened another pet meanwhile
      if (r.status !== 200) throw new Error(r.message || 'Could not load vaccinations');
      renderVaccinations(r.data || []);
    } catch (e) {
      $('#vax-list').html(`<div class="vax-empty">${escHtml(e.message)}</div>`);
    }
  }

  function renderVaccinations(list) {
    if (window.AlertBell) window.AlertBell.refresh();   // a due date may have just changed
    $('#vax-count').text(list.length);
    const counts = { ok: 0, soon: 0, over: 0 };
    list.forEach(v => counts[vaxStatus(v)]++);
    $('#vax-chips').html(['ok', 'soon', 'over'].filter(s => counts[s])
      .map(s => `<span class="vax-chip ${s}">${counts[s]} ${VAX_LABEL[s]}</span>`).join('')
      || '<span class="vax-chip ok">No records yet</span>');

    if (!list.length) {
      $('#vax-list').html('<div class="vax-empty">No vaccinations recorded yet.<br>Use <strong>Add vaccination</strong> to keep track of shots and booster dates.</div>');
      return;
    }
    $('#vax-list').html(list.map(v => {
      const s = vaxStatus(v);
      return `
        <div class="vax-item">
          <div>
            <span class="vax-name">${escHtml(v.name)}</span><span class="vax-chip ${s}">${VAX_LABEL[s]}</span>
            <div class="vax-dates">
              <span><i class="bi bi-calendar-check"></i> Given: ${fmtDay(v.dateGiven)}</span>
              <span><i class="bi bi-clock"></i> Next Due: ${v.nextDue ? fmtDay(v.nextDue) : '—'}</span>
            </div>
            <form class="vax-edit-form d-none" id="vax-edit-${Number(v.id)}" novalidate
                  onsubmit="saveNextDue(event, ${Number(v.id)}, '${escHtml(v.dateGiven)}')">
              <label class="vax-label" for="vax-edit-due-${Number(v.id)}">Next due</label>
              <input type="date" id="vax-edit-due-${Number(v.id)}" class="form-control form-control-sm vax-input" value="${escHtml(v.nextDue || '')}">
              <div class="d-flex gap-2 mt-2">
                <button type="button" class="btn btn-sm pd-btn-slate" onclick="$('#vax-edit-${Number(v.id)}').addClass('d-none')">Cancel</button>
                <button type="submit" class="btn btn-sm vax-add-btn"><i class="bi bi-check-lg"></i> Save</button>
              </div>
            </form>
          </div>
          <div class="vax-actions">
            <button type="button" class="vax-edit-btn" title="Edit next due date" aria-label="Edit next due date" onclick="$('#vax-edit-${Number(v.id)}').toggleClass('d-none')">
              <i class="bi bi-pencil"></i>
            </button>
            <button type="button" class="vax-del" title="Delete this record" data-name="${escHtml(v.name)}" onclick="deleteVaccination(${Number(v.id)}, this.dataset.name)">
              <i class="bi bi-trash"></i>
            </button>
          </div>
        </div>`;
    }).join(''));
  }

  $('#vax-add-toggle').on('click', () => {
    $('#vax-form')[0].reset();
    $('#vax-given').attr('max', todayStr()).val(todayStr());
    $('#vax-form').removeClass('d-none');
    $('#vax-name').trigger('focus');
  });
  $('#vax-cancel').on('click', () => $('#vax-form').addClass('d-none'));

  $('#vax-form').on('submit', async function (e) {
    e.preventDefault();
    const body = {
      petId: selectedPet.id,
      name: $('#vax-name').val().trim(),
      dateGiven: $('#vax-given').val(),
      nextDue: $('#vax-due').val()
    };
    if (!body.name)      return showToast('Enter the vaccine name', 'warning');
    if (!body.dateGiven) return showToast('Pick the date it was given', 'warning');
    if (body.nextDue && body.nextDue <= body.dateGiven) return showToast('"Next due" must be after "Date given"', 'warning');

    const btn = $('#vax-save').prop('disabled', true);
    try {
      const r = await API.post('/vaccinations.php', body);
      if (r.status !== 201) throw new Error(r.message || 'Could not save');
      showToast(`${body.name} added`, 'success');
      $('#vax-form').addClass('d-none');
      loadVaccinations();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.prop('disabled', false);
    }
  });

  async function saveNextDue(e, id, dateGiven) {
    e.preventDefault();
    const nextDue = $(`#vax-edit-due-${id}`).val();
    if (nextDue && nextDue <= dateGiven) return showToast('"Next due" must be after "Date given"', 'warning');
    const btn = $(e.target).find('[type=submit]').prop('disabled', true);
    try {
      const r = await API.patch(`/vaccinations.php?id=${id}`, { nextDue });
      if (r.status !== 200) throw new Error(r.message || 'Could not save');
      showToast('Next due date updated', 'success');
      loadVaccinations();
    } catch (err) {
      showToast(err.message, 'error');
      btn.prop('disabled', false);
    }
  }

  let deleteVaxId = null;

  function deleteVaccination(id, name) {
    deleteVaxId = id;
    $('#vax-confirm-name').text(name);
    $('#vax-confirm').removeClass('d-none');
    $('#vax-confirm-cancel').trigger('focus');
  }

  $('#vax-confirm-cancel').on('click', () => $('#vax-confirm').addClass('d-none'));

  $('#vax-confirm-delete').on('click', async function () {
    const name = $('#vax-confirm-name').text();
    const btn = $(this).prop('disabled', true);
    try {
      const r = await API.delete(`/vaccinations.php?id=${deleteVaxId}`);
      if (r.status !== 200) throw new Error(r.message || 'Could not delete');
      $('#vax-confirm').addClass('d-none');
      showToast(`${name} record deleted`, 'success');
      loadVaccinations();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.prop('disabled', false);
    }
  });

  function downloadQRCode() {
    // Try to get the canvas element which qrcodejs uses
    const canvas = document.querySelector('#qrcode canvas');
    let dataUrl;

    if (canvas) {
      // Explicitly convert to PNG
      dataUrl = canvas.toDataURL("image/png");
    } else {
      // Fallback to img if canvas is not present
      const qrImage = document.querySelector('#qrcode img');
      if (qrImage && qrImage.src) {
        dataUrl = qrImage.src;
      }
    }

    if (!dataUrl) {
      showToast('QR code not ready yet', 'error');
      return;
    }
    
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `pet_${selectedPet.name || 'qr'}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  $('#downloadQRBtn').click(downloadQRCode);

  $('#editPetBtn').click(function() {
    if (selectedPet) {
      // Navigate to the clean edit URL
      window.location.href = `edit-pet/${selectedPet.id}`;
    }
  });

  $('#deletePetBtn').click(async function() {
    if (!selectedPet) return;

    if (!confirm(`Are you sure you want to delete ${selectedPet.name}?`)) return;

    try {
      const result = await API.delete(`/pets/${selectedPet.id}`);

      if (result.status === 200) {
        showToast(`${selectedPet.name} has been removed`, 'success');

        // Close modal
        const modal = bootstrap.Modal.getInstance(document.getElementById('petDetailsModal'));
        modal.hide();

        // Reload pets
        setTimeout(() => loadPets(), 500);
      } else {
        showToast(result.message || 'Failed to delete pet', 'error');
      }
    } catch (error) {
      console.error('Failed to delete pet:', error);
      showToast('Network error. Please try again.', 'error');
    }
  });
