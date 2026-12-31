  $(document).ready(function() {
    UnsavedGuard.watch('#add-pet-form', "You haven't finished adding your pet.");
    Auth.checkAuth();

    // Show toast notifications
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
    $('#add-pet-form').on('submit', async function(e) {
      e.preventDefault();

      // Validate required fields
      const name = $('#pet-name').val().trim();
      const type = $('#pet-type').val();
      const trackerId = $('#tracker-id').val().trim();

      if (!name || !type || !trackerId) {
        showToast('Please fill in all required fields', 'error');
        return;
      }

      // Checked here because the file box is hidden, so the browser can't show its own "required" message
      const photoFile = $('#pet-image')[0].files[0];
      if (!photoFile) {
        showToast('Please add a photo of your pet', 'error');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      // Prepare pet data
      const petData = {
        name: name,
        type: type,
        breed: $('#pet-breed').val().trim() || null,
        gender: $('#pet-gender').val() || null,
        dateOfBirth: $('#pet-dob').val() || null,
        color: $('#pet-color').val().trim() || null,
        weight: $('#pet-weight').val() ? parseFloat($('#pet-weight').val()) : null,
        trackerId: trackerId,
        medicalNotes: $('#pet-notes').val().trim() || null,
        isMicrochipped: $('#is-microchipped').is(':checked'),
        microchipNumber: $('#is-microchipped').is(':checked') ? $('#microchip-number').val().trim() : null
      };

      // Disable submit button
      const submitBtn = $(this).find('button[type="submit"]');

      // Upload the photo first, then save its link with the pet
      submitBtn.prop('disabled', true).html('<span class="spinner-border spinner-border-sm me-2"></span>Uploading photo...');
      try {
        petData.imageUrl = await PetPhoto.upload(photoFile);
      } catch (err) {
        showToast(`Photo upload failed: ${err.message}`, 'error');
        submitBtn.prop('disabled', false).html('<i class="bi bi-check-circle"></i> Add Pet');
        return;
      }
      submitBtn.prop('disabled', true).html('<span class="spinner-border spinner-border-sm me-2"></span>Adding Pet...');

      try {
        const result = await API.post('/pets', petData);

        if (result.status === 201) {
          showToast('Pet added successfully!', 'success');
          UnsavedGuard.markSaved();

          // Redirect to pets page after 1.5 seconds
          setTimeout(() => {
            window.location.href = 'pets.php';
          }, 1500);
        } else {
          showToast(result.message || 'Failed to add pet', 'error');
          submitBtn.prop('disabled', false).html('<i class="bi bi-check-circle"></i> Add Pet');
        }
      } catch (error) {
        console.error('Error adding pet:', error);
        showToast('Network error. Please try again.', 'error');
        submitBtn.prop('disabled', false).html('<i class="bi bi-check-circle"></i> Add Pet');
      }
    });
  });
