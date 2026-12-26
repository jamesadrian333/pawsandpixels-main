<?php $currentPage = 'pets'; ?>
<!DOCTYPE html>
<html lang="en" data-bs-theme="dark">
<head>
  <base href="/pawsandpixels/"> <!-- must come first so the CSS/JS paths below resolve from the site root -->
  <?php include __DIR__ . '/../../shared/ui/head.php'; ?>
  <title>My Pets - <?php echo settingHtml('siteName'); ?></title>

  <!-- Toastify JS -->
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/toastify-js@1.12.0/src/toastify.min.css">
  <script src="https://cdn.jsdelivr.net/npm/toastify-js@1.12.0"></script>

  <!-- QR Code Library -->
  <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>

  <link rel="stylesheet" href="<?php echo asset('src/pages/pets/ui/pets.css'); ?>">
</head>

<body>
  <?php include __DIR__ . '/../../widgets/navbar/ui/navbar.php'; ?>

  <div class="page-content">
  <!-- Page Header -->
  <div class="page-header">
    <div class="container">
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div>
          <h1 class="fw-bold mb-0" style="font-size:clamp(1.3rem,4vw,2rem)">My Pets</h1>
          <p class="text-muted mb-0 d-none d-sm-block">Manage your pets and their trackers</p>
        </div>
        <a href="add-pet.php" class="btn btn-add-pet">
          <i class="bi bi-plus-circle"></i> <span class="d-none d-sm-inline">Add </span>Pet
        </a>
      </div>
    </div>
  </div>

  <!-- Content -->
  <div class="container content-wrapper pb-4">
    <!-- Pets Grid -->
    <div id="pets-container" class="row g-4">
      <!-- Loading state -->
      <div class="col-12 text-center py-5">
        <div class="spinner-border text-primary" role="status">
          <span class="visually-hidden">Loading…</span>
        </div>
        <p class="text-muted mt-2">Loading your pets…</p>
      </div>
    </div>
  </div>

  <!-- Pet Details Modal (Profile details + Vaccination Records tabs) -->
  <div class="modal fade" id="petDetailsModal" tabindex="-1" aria-labelledby="modalPetName">
    <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable">
      <div class="modal-content pd-modal">
        <div class="modal-header">
          <h5 class="modal-title" id="modalPetName">Pet details</h5>
          <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Close"></button>
        </div>
        <div class="modal-body p-0">
          <div class="pd-hero" id="pd-hero"></div>

          <ul class="nav pd-tabs" role="tablist">
            <li class="nav-item" role="presentation">
              <button class="nav-link active" data-bs-toggle="tab" data-bs-target="#pd-profile" type="button" role="tab">
                <i class="bi bi-person-vcard"></i> Profile details
              </button>
            </li>
            <li class="nav-item" role="presentation">
              <button class="nav-link" data-bs-toggle="tab" data-bs-target="#pd-vaccines" type="button" role="tab">
                <i class="bi bi-capsule"></i> Vaccination records <span class="pd-count" id="vax-count">0</span>
              </button>
            </li>
          </ul>

          <div class="tab-content">
            <div class="tab-pane fade show active" id="pd-profile" role="tabpanel">
              <div id="modalPetDetails"></div>
            </div>

            <div class="tab-pane fade" id="pd-vaccines" role="tabpanel">
              <div class="vax-wrap">
                <div class="vax-summary">
                  <div id="vax-chips"></div>
                  <button type="button" class="btn btn-sm vax-add-btn" id="vax-add-toggle">
                    <i class="bi bi-plus-lg"></i> Add vaccination
                  </button>
                </div>

                <!-- Add form (hidden until "Add Vaccination") -->
                <form id="vax-form" class="vax-form d-none" novalidate>
                  <label class="vax-label" for="vax-name">Vaccine</label>
                  <input type="text" id="vax-name" class="form-control vax-input" maxlength="120"
                         list="vax-suggestions" placeholder="e.g., Anti-Rabies, DHPP Booster" required>
                  <datalist id="vax-suggestions">
                    <?php foreach (setting('vaccineSuggestions') as $vaccine): ?>
                    <option value="<?php echo htmlspecialchars($vaccine); ?>">
                    <?php endforeach; ?>
                  </datalist>
                  <div class="row g-2 mt-1">
                    <div class="col-6">
                      <label class="vax-label" for="vax-given">Date given</label>
                      <input type="date" id="vax-given" class="form-control vax-input" required>
                    </div>
                    <div class="col-6">
                      <label class="vax-label" for="vax-due">Next due <span class="vax-optional">(optional)</span></label>
                      <input type="date" id="vax-due" class="form-control vax-input">
                    </div>
                  </div>
                  <div class="d-flex gap-2 justify-content-end mt-3">
                    <button type="button" class="btn btn-sm pd-btn-slate" id="vax-cancel">Cancel</button>
                    <button type="submit" class="btn btn-sm vax-add-btn" id="vax-save"><i class="bi bi-check-lg"></i> Save</button>
                  </div>
                </form>

                <div id="vax-list"></div>
              </div>
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-sm pd-btn-slate me-auto" data-bs-dismiss="modal">Close</button>
          <button type="button" class="btn btn-sm btn-primary" id="editPetBtn">
            <i class="bi bi-pencil-square"></i> Edit
          </button>
          <button type="button" class="btn btn-sm pd-btn-danger" id="deletePetBtn">
            <i class="bi bi-trash"></i> Delete
          </button>
          <button type="button" class="btn btn-sm btn-secondary" id="downloadQRBtn">
            <i class="bi bi-download"></i> Download QR
          </button>
        </div>

        <!-- Delete vaccination record: confirm pop-up, drawn inside this modal -->
        <div class="vax-confirm d-none" id="vax-confirm" role="alertdialog" aria-modal="true" aria-labelledby="vax-confirm-title">
          <div class="vax-confirm-box">
            <div class="vax-confirm-head" id="vax-confirm-title">Delete vaccination record</div>
            <div class="vax-confirm-body">
              <p class="mb-2">Are you sure you want to delete <strong id="vax-confirm-name"></strong>?</p>
              <p class="mb-0 vax-confirm-note">This cannot be undone.</p>
            </div>
            <div class="vax-confirm-actions">
              <button type="button" class="btn btn-sm pd-btn-slate" id="vax-confirm-cancel">Cancel</button>
              <button type="button" class="btn btn-sm btn-danger" id="vax-confirm-delete"><i class="bi bi-trash"></i> Delete</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- Auth & API Modules -->
  <script src="<?php echo asset('src/shared/auth/auth.js'); ?>"></script>
  <script src="<?php echo asset('src/shared/api/api.js'); ?>"></script>

  <script src="<?php echo asset('src/entities/pet/lib/pet-type.js'); ?>"></script>
  <script src="<?php echo asset('src/pages/pets/model/pets.js'); ?>"></script>
  </div><!-- /page-content -->
</body>
</html>
