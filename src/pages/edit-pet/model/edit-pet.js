  let petId = null;
  let hasPhoto = false;   // the pet already has a saved photo

  $(document).ready(function() {
    UnsavedGuard.watch('#edit-pet-form', "You haven't finished editing your pet details.");
    Auth.checkAuth();

    // Extract pet ID from URL (support for both ?id= and /edit-pet/{id} routing)
    const urlParts = window.location.pathname.split('/').filter(p => p !== '');
    petId = urlParts[urlParts.length - 1]; // From clean URL /edit-pet/4
    
    // Fallback if accessed via query string ?id=
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.has('id')) {
        petId = urlParams.get('id');
    }

    if (!petId || isNaN(petId)) {
        showToast('Invalid Pet ID', 'error');
        setTimeout(() => window.location.href = 'pets.php', 1500);
        return;
    }

    loadPetData();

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
          borderRadius: "8px",
          fontWeight: "500",
        }
      }).showToast();
    }

    async function loadPetData() {
      try {
        const result = await API.get(`/pets/${petId}`);
        if (result.status === 200) {
          const pet = result.data;
          
          // Populate form
          $('#pet-name').val(pet.name);
          $('#pet-type').val(pet.type);
          $('#pet-breed').val(pet.breed);
          $('#pet-gender').val(pet.gender);
          $('#pet-dob').val(pet.dateOfBirth);
          $('#pet-color').val(pet.color);
          $('#pet-weight').val(pet.weight);
          $('#tracker-id').val(pet.trackerId);
          $('#pet-notes').val(pet.medicalNotes);
          
          if (pet.isMicrochipped == 1) {
            $('#is-microchipped').prop('checked', true);
            $('#microchip-number-container').show();
            $('#microchip-number').val(pet.microchipNumber);
          }

          hasPhoto = !!pet.imageUrl;
          if (hasPhoto) {
            $('#image-preview').attr('src', pet.imageUrl).removeClass('d-none');
            $('#image-placeholder').addClass('d-none');
          } else {
            $('#image-preview').addClass('d-none');
            $('#image-placeholder').removeClass('d-none');
          }

          $('#loading').fadeOut();
        } else {
          showToast('Pet not found', 'error');
          setTimeout(() => window.location.href = 'pets.php', 1500);
        }
      } catch (error) {
        console.error('Error loading pet:', error);
        showToast('Failed to load pet data', 'error');
        $('#loading').fadeOut();
      }
    }

    // Image preview
    $('#pet-image').on('change', function(e) {
      const file = e.target.files[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = function(e) {
          $('#image-preview').attr('src', e.target.result).removeClass('d-none');
          $('#image-placeholder').addClass('d-none');
        };
        reader.readAsDataURL(file);
      }
    });

    // Toggle microchip number field
    $('#is-microchipped').on('change', function() {
      if ($(this).is(':checked')) {
        $('#microchip-number-container').slideDown();
      } else {
        $('#microchip-number-container').slideUp();
        $('#microchip-number').val('');
      }
    });

    // Form submission
    $('#edit-pet-form').on('submit', async function(e) {
      e.preventDefault();

      // Checked here because the file box is hidden, so the browser can't show its own "required" message
      const photoFile = $('#pet-image')[0].files[0];
      if (!photoFile && !hasPhoto) {
        showToast('Please add a photo of your pet', 'error');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const petData = {
        name: $('#pet-name').val().trim(),
        type: $('#pet-type').val(),
        breed: $('#pet-breed').val().trim() || null,
        gender: $('#pet-gender').val() || null,
        dateOfBirth: $('#pet-dob').val() || null,
        color: $('#pet-color').val().trim() || null,
        weight: $('#pet-weight').val() ? parseFloat($('#pet-weight').val()) : null,
        trackerId: $('#tracker-id').val().trim(),
        medicalNotes: $('#pet-notes').val().trim() || null,
        isMicrochipped: $('#is-microchipped').is(':checked'),
        microchipNumber: $('#is-microchipped').is(':checked') ? $('#microchip-number').val().trim() : null
      };

      const submitBtn = $(this).find('button[type="submit"]');

      // Upload the new photo first (if one was chosen), then save its link with the pet
      if (photoFile) {
        submitBtn.prop('disabled', true).html('<span class="spinner-border spinner-border-sm me-2"></span>Uploading photo...');
        try {
          petData.imageUrl = await PetPhoto.upload(photoFile);
        } catch (err) {
          showToast(`Photo upload failed: ${err.message}`, 'error');
          submitBtn.prop('disabled', false).html('<i class="bi bi-save"></i> Save Changes');
          return;
        }
      }
      submitBtn.prop('disabled', true).html('<span class="spinner-border spinner-border-sm me-2"></span>Saving...');

      try {
        const result = await API.put(`/pets/${petId}`, petData);

        if (result.status === 200) {
          showToast('Pet updated successfully!', 'success');
          UnsavedGuard.markSaved();
          setTimeout(() => {
            window.location.href = 'pets.php';
          }, 1500);
        } else {
          showToast(result.message || 'Failed to update pet', 'error');
          submitBtn.prop('disabled', false).html('<i class="bi bi-save"></i> Save Changes');
        }
      } catch (error) {
        console.error('Error updating pet:', error);
        showToast('Network error. Please try again.', 'error');
        submitBtn.prop('disabled', false).html('<i class="bi bi-save"></i> Save Changes');
      }
    });
  });
