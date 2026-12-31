<?php $currentPage = 'pets'; ?>
<!DOCTYPE html>
<html lang="en" data-bs-theme="dark">
<head>
  <base href="/pawsandpixels/"> <!-- must come first so the CSS/JS paths below resolve from the site root -->
  <?php include __DIR__ . '/../../shared/ui/head.php'; ?>
  <title>Edit Pet - <?php echo settingHtml('siteName'); ?></title>

  <!-- Toastify JS -->
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/toastify-js@1.12.0/src/toastify.min.css">
  <script src="https://cdn.jsdelivr.net/npm/toastify-js@1.12.0"></script>

  <link rel="stylesheet" href="<?php echo asset('src/pages/edit-pet/ui/edit-pet.css'); ?>">
</head>

<body>
  <?php include __DIR__ . '/../../widgets/navbar/ui/navbar.php'; ?>

  <div class="form-page-header">
    <div class="container" style="max-width: 600px;">
      <div class="d-flex justify-content-between align-items-center gap-2">
        <div>
          <h1 class="fw-bold">Edit pet</h1>
          <p class="text-muted mb-0 d-none d-sm-block">Update your pet's information</p>
        </div>
        <a href="pets.php" class="btn btn-back-pets"><i class="bi bi-arrow-left"></i> <span class="d-none d-sm-inline">My </span>Pets</a>
      </div>
    </div>
  </div>

  <div class="container form-container">
    <div id="loading" class="loading-overlay">
      <div class="spinner-border text-primary"></div>
    </div>


    <div class="form-section position-relative">
      <form id="edit-pet-form">
        <!-- Pet Image -->
        <div class="text-center mb-4">
          <label for="pet-image" class="form-label d-block">Pet Photo <span class="required">*</span></label>
          <div id="image-placeholder" class="pet-image-placeholder d-none">
            <i class="bi bi-camera-fill"></i>
          </div>
          <img id="image-preview" class="pet-image-preview" src="" alt="Pet Preview">
          <input type="file" class="form-control d-none" id="pet-image" accept="image/*">
          <button type="button" class="btn btn-outline-primary btn-sm mt-2" onclick="$('#pet-image').click()">
            <i class="bi bi-upload"></i> Change Photo
          </button>
        </div>

        <!-- Pet Information -->
        <h3>Pet information</h3>

        <div class="mb-3">
          <label for="pet-name" class="form-label">Pet Name <span class="required">*</span></label>
          <input type="text" class="form-control" id="pet-name" required placeholder="e.g., Max, Bella, Luna">
        </div>

        <div class="row mb-3">
          <div class="col-md-6">
            <label for="pet-type" class="form-label">Type <span class="required">*</span></label>
            <select class="form-select" id="pet-type" required>
              <option value="">Select Type</option>
              <?php foreach (setting('petTypes') as $type): ?>
              <option value="<?php echo htmlspecialchars($type['name']); ?>"><?php echo htmlspecialchars($type['icon'] . ' ' . $type['name']); ?></option>
              <?php endforeach; ?>
            </select>
          </div>

          <div class="col-md-6">
            <label for="pet-breed" class="form-label">Breed <span class="required">*</span></label>
            <input type="text" class="form-control" id="pet-breed" required placeholder="e.g., Golden Retriever">
          </div>
        </div>

        <div class="row mb-3">
          <div class="col-md-6">
            <label for="pet-gender" class="form-label">Gender <span class="required">*</span></label>
            <select class="form-select" id="pet-gender" required>
              <option value="">Select Gender</option>
              <?php foreach (setting('petGenders') as $gender): ?>
              <option><?php echo htmlspecialchars($gender); ?></option>
              <?php endforeach; ?>
            </select>
          </div>

          <div class="col-md-6">
            <label for="pet-dob" class="form-label">Date of Birth <span class="required">*</span></label>
            <input type="date" class="form-control" id="pet-dob" required max="<?php echo date('Y-m-d'); ?>">
          </div>
        </div>

        <div class="row mb-3">
          <div class="col-md-6">
            <label for="pet-color" class="form-label">Color <span class="required">*</span></label>
            <input type="text" class="form-control" id="pet-color" required placeholder="e.g., Brown, Black & White">
          </div>

          <div class="col-md-6">
            <label for="pet-weight" class="form-label">Weight (kg) <span class="required">*</span></label>
            <input type="number" class="form-control" id="pet-weight" required step="0.1" placeholder="e.g., 25.5">
          </div>
        </div>

        <!-- Tracker Information -->
        <h3 class="mt-4">Tracker</h3>

        <div class="mb-3">
          <label for="tracker-id" class="form-label">Tracker ID <span class="required">*</span></label>
          <input type="text" class="form-control" id="tracker-id" required placeholder="e.g., ABCD1234">
          <small class="text-muted">Enter the unique ID of your Tractive GPS tracker</small>
        </div>

        <!-- Additional Information -->
        <h3 class="mt-4">Care notes</h3>

        <div class="mb-3">
          <label for="pet-notes" class="form-label">Medical Notes / Special Care <span class="required">*</span></label>
          <textarea class="form-control" id="pet-notes" required rows="3" placeholder="Any medical conditions, allergies, or special care instructions..."></textarea>
        </div>

        <div class="form-check mb-3">
          <input class="form-check-input" type="checkbox" id="is-microchipped">
          <label class="form-check-label" for="is-microchipped">
            Pet is microchipped
          </label>
        </div>

        <div class="mb-3" id="microchip-number-container" style="display: none;">
          <label for="microchip-number" class="form-label">Microchip Number</label>
          <input type="text" class="form-control" id="microchip-number" placeholder="e.g., 123456789012345">
        </div>

        <!-- Submit Buttons -->
        <div class="d-grid gap-2 mt-4">
          <button type="submit" class="btn btn-submit">
            <i class="bi bi-save"></i> Save Changes
          </button>
          <a href="pets.php" class="btn btn-outline-secondary">
            <i class="bi bi-x-circle"></i> Cancel
          </a>
        </div>
      </form>
    </div>
  </div>

  <!-- Auth & API Modules -->
  <script src="<?php echo asset('src/shared/auth/auth.js'); ?>"></script>
  <script src="<?php echo asset('src/shared/api/api.js'); ?>"></script>
  <script src="<?php echo asset('src/features/upload-pet-photo/api/pet-photo.js'); ?>"></script>
  <script src="<?php echo asset('src/shared/ui/unsaved-guard.js'); ?>"></script>

  <script src="<?php echo asset('src/pages/edit-pet/model/edit-pet.js'); ?>"></script>
</body>
</html>
