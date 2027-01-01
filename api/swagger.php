<?php
/**
 * OpenAPI 3.0 description of every API endpoint, shown by the Swagger viewer at /api-docs.
 * When an endpoint is added or changed in api/, update its entry under "paths" below.
 *
 * Several files choose what to do from ?action=..., so those entries have the action in their path.
 * Limits come from setting(), so the page always shows the current ones.
 */

header('Content-Type: application/json');
require_once __DIR__ . '/settings-helper.php';

// ── Short builders, so each endpoint below stays a few lines ──────────────────

/** Properties from example values: the type is taken from the example. A ready-made schema (array with 'type' or '$ref') is kept. */
function props($examples) {
  $out = [];
  foreach ($examples as $name => $v) {
    if (is_array($v))      $out[$name] = $v;
    elseif (is_bool($v))   $out[$name] = ['type' => 'boolean', 'example' => $v];
    elseif (is_int($v))    $out[$name] = ['type' => 'integer', 'example' => $v];
    elseif (is_float($v))  $out[$name] = ['type' => 'number',  'example' => $v];
    else                   $out[$name] = ['type' => 'string',  'example' => $v];
  }
  return $out;
}

function obj($examples, $required = []) {
  return ['type' => 'object', 'properties' => props($examples)] + ($required ? ['required' => $required] : []);
}

function ref($schema)    { return ['$ref' => "#/components/schemas/$schema"]; }
function listOf($schema) { return ['type' => 'array', 'items' => $schema]; }

/** JSON request body. $required: fields that must be sent. */
function body($examples, $required = []) {
  return ['required' => true, 'content' => ['application/json' => ['schema' => obj($examples, $required)]]];
}

function param($in, $name, $description, $schema = ['type' => 'integer'], $required = true) {
  return ['in' => $in, 'name' => $name, 'description' => $description, 'required' => $required, 'schema' => $schema];
}

/**
 * One endpoint.
 * $auth:   'user' (Bearer token), 'admin' (X-Admin-Token) or null (public)
 * $ok:     fields of the successful reply, besides "status"
 * $errors: code => when it happens (401 for a missing login is added by itself)
 * $more:   'params', 'body', 'description', 'code' (success code, default 200)
 */
function endpoint($tag, $summary, $auth, $ok, $errors = [], $more = []) {
  $code      = $more['code'] ?? 200;
  $isTracker = $tag === 'Tracker';   // tracker.php passes on server.js replies: { ok, error } instead of { status, message }
  $responses = [$code => ['description' => 'Success', 'content' => ['application/json' => ['schema' => obj(($isTracker ? [] : ['status' => $code]) + $ok)]]]];
  if ($auth) $errors += [401 => 'Not logged in, or the login has expired'];
  ksort($errors);
  foreach ($errors as $c => $when) {
    $responses[$c] = ['description' => $when, 'content' => ['application/json' => ['schema' => ref($isTracker && $c !== 401 ? 'TrackerError' : 'Error')]]];
  }
  $op = ['tags' => [$tag], 'summary' => $summary, 'responses' => $responses,
         'security' => $auth ? [[$auth === 'admin' ? 'AdminToken' : 'BearerAuth' => []]] : []];
  if (isset($more['description'])) $op['description'] = $more['description'];
  if (isset($more['params']))      $op['parameters']  = $more['params'];
  if (isset($more['body']))        $op['requestBody'] = $more['body'];
  return $op;
}

// ── Values used in several places ─────────────────────────────────────────────

$passwordMin      = setting('userPasswordMin');
$adminPasswordMin = setting('adminPasswordMin');
$date             = ['type' => 'string', 'format' => 'date', 'example' => '2026-01-15'];
$optionalDate     = $date + ['nullable' => true];
$password         = ['type' => 'string', 'format' => 'password', 'minLength' => $passwordMin];
$anyPassword      = ['type' => 'string', 'format' => 'password'];
$message          = ['message' => 'Saved'];
$loginReply       = ['success' => true, 'message' => 'Login successful',
                     'data' => obj(['token' => '64-character token', 'user' => ref('User')])];

$petFields = [
  'name'            => 'Max',
  'type'            => ['type' => 'string', 'enum' => petTypeNames()],
  'breed'           => 'Golden Retriever',
  'trackerId'       => ['type' => 'string', 'example' => 'ABCD1234', 'description' => 'Must be unique'],
  'gender'          => ['type' => 'string', 'enum' => setting('petGenders')],
  'dateOfBirth'     => $date,
  'color'           => 'Golden',
  'weight'          => ['type' => 'number', 'example' => 25.5, 'description' => 'kg'],
  'medicalNotes'    => 'None',
  'isMicrochipped'  => false,
  'microchipNumber' => ['type' => 'string', 'nullable' => true],
  'imageUrl'        => ['type' => 'string', 'example' => '/pawsandpixels/uploads/pets/pet_1.jpg', 'description' => 'The pet photo, from /upload-pet-image.php'],
];
$petRequired = ['name', 'type', 'breed', 'trackerId', 'gender', 'dateOfBirth', 'color', 'weight', 'medicalNotes', 'imageUrl'];

$zoneFields = [
  'name'         => 'Home',
  'petId'        => 1,
  'shape'        => ['type' => 'string', 'enum' => ['circle', 'polygon'], 'default' => 'circle'],
  'centerLat'    => ['type' => 'number', 'nullable' => true, 'example' => setting('mapLat'), 'description' => 'Circle only'],
  'centerLng'    => ['type' => 'number', 'nullable' => true, 'example' => setting('mapLng'), 'description' => 'Circle only'],
  'radius'       => ['type' => 'integer', 'nullable' => true, 'example' => 50, 'description' => 'Meters, circle only'],
  'coordinates'  => listOf(obj(['lat' => 14.5995, 'lng' => 120.9842])) + ['nullable' => true, 'description' => 'Corners, polygon only'],
  'alertOnExit'  => true,
  'alertOnEntry' => false,
];

$petId   = param('path', 'id', 'Pet ID');
$zoneId  = param('path', 'id', 'Geofence ID');
$adminId = function ($what) { return [param('query', 'id', "$what ID")]; };
$readParam = [param('query', 'read', 'One ID, or "all"', ['type' => 'string', 'example' => 'all'])];

// ── Endpoints ─────────────────────────────────────────────────────────────────

$paths = [

  // Accounts
  '/user-auth.php?action=register' => ['post' => endpoint('Accounts', 'Sign up', null,
    ['success' => true, 'message' => 'Account created.', 'data' => obj(['userId' => 1, 'email' => 'you@example.com', 'firstName' => 'Juan', 'lastName' => 'Dela Cruz'])],
    [400 => 'A field is missing or not valid', 409 => 'Email already registered'],
    ['code' => 201, 'description' => 'Emails a verification link. The account can log in after the link is opened.',
     'body' => body(['firstName' => 'Juan', 'lastName' => 'Dela Cruz', 'email' => 'you@example.com', 'phone' => '+63 912 345 6789', 'password' => $password],
                    ['firstName', 'lastName', 'email', 'phone', 'password'])])],

  '/user-auth.php?action=login' => ['post' => endpoint('Accounts', 'Log in', null, $loginReply,
    [400 => 'Email or password missing', 401 => 'Wrong email or password', 403 => 'Account disabled, or email not verified (code "unverified")', 429 => 'Too many wrong tries'],
    ['description' => 'Copy `data.token` from the reply into **Authorize → BearerAuth** to use the endpoints that need a login.',
     'body' => body(['email' => 'you@example.com', 'password' => $anyPassword,
                     'remember' => ['type' => 'boolean', 'description' => 'true: ' . countText(setting('sessionDaysRemember'), 'day') . ', false: ' . countText(setting('sessionDaysShort'), 'day')]],
                    ['email', 'password'])])],

  '/user-auth.php?action=google' => ['post' => endpoint('Accounts', 'Log in with Google', null, $loginReply,
    [400 => 'Credential missing', 401 => 'Google did not accept it', 403 => 'Account disabled', 502 => 'Google could not be reached', 503 => 'Google sign-in is not set up'],
    ['description' => 'Creates the account if the email is new.', 'body' => body(['credential' => 'Google ID token'], ['credential'])])],

  '/user-auth.php?action=logout' => ['post' => endpoint('Accounts', 'Log out', 'user', ['success' => true, 'message' => 'Logged out'])],

  '/user-auth.php?action=verify' => ['post' => endpoint('Accounts', 'Verify email', null, ['success' => true] + $message,
    [400 => 'Link not valid, expired or already used'], ['body' => body(['token' => 'Token from the emailed link'], ['token'])])],

  '/user-auth.php?action=resend-verification' => ['post' => endpoint('Accounts', 'Send a new verification link', null, ['success' => true] + $message,
    [400 => 'Email not valid'], ['description' => 'Same reply whether or not the account exists.', 'body' => body(['email' => 'you@example.com'], ['email'])])],

  '/user-auth.php?action=forgot' => ['post' => endpoint('Accounts', 'Email a password reset link', null, ['success' => true] + $message,
    [400 => 'Email not valid'], ['description' => 'Same reply whether or not the account exists.', 'body' => body(['email' => 'you@example.com'], ['email'])])],

  '/user-auth.php?action=reset' => ['post' => endpoint('Accounts', 'Set a new password with a reset link', null, ['success' => true] + $message,
    [400 => 'Link not valid or expired, or password too short'],
    ['description' => 'Signs the user out everywhere.', 'body' => body(['token' => 'Token from the emailed link', 'password' => $password], ['token', 'password'])])],

  '/user-auth.php?action=profile' => [
    'get' => endpoint('Accounts', 'Your details', 'user', ['success' => true, 'message' => 'OK', 'data' => ref('User')]),
    'put' => endpoint('Accounts', 'Change your name or phone', 'user', ['success' => true, 'message' => 'Your details have been saved.', 'data' => ref('User')],
      [400 => 'Name or phone not valid'],
      ['body' => body(['firstName' => 'Juan', 'lastName' => 'Dela Cruz', 'phone' => '+63 912 345 6789'], ['firstName', 'lastName', 'phone'])]),
  ],

  '/user-auth.php?action=change-password' => ['post' => endpoint('Accounts', 'Change your password', 'user', ['success' => true] + $message,
    [400 => 'Current password wrong, or new one too short or the same'],
    ['description' => 'Signs out your other devices.', 'body' => body(['currentPassword' => $anyPassword, 'newPassword' => $password], ['currentPassword', 'newPassword'])])],

  '/preferences.php' => [
    'get' => endpoint('Accounts', 'Your alert preferences', 'user',
      ['data' => obj(['weakSignalAlerts' => true, 'vaccineReminders' => true, 'vaccineReminderDays' => ['type' => 'integer', 'nullable' => true], 'siteReminderDays' => setting('vaccineReminderDays')])]),
    'put' => endpoint('Accounts', 'Save your alert preferences', 'user', $message, [400 => 'Days not valid'],
      ['description' => 'Send all of them: a switch left out is saved as off.',
       'body' => body(['weakSignalAlerts' => true, 'vaccineReminders' => true,
                       'vaccineReminderDays' => ['type' => 'integer', 'nullable' => true, 'description' => "null = the site's number"]])]),
  ],

  // Pets
  '/pets' => [
    'get'  => endpoint('Pets', 'List your pets', 'user', ['data' => listOf(ref('Pet'))]),
    'post' => endpoint('Pets', 'Add a pet', 'user', ['message' => 'Pet created successfully', 'data' => ref('Pet')],
      [400 => 'A field is missing or not valid, or the tracker ID is in use'], ['code' => 201, 'body' => body($petFields, $petRequired)]),
  ],
  '/pets/{id}' => [
    'get'    => endpoint('Pets', 'One of your pets', 'user', ['data' => ref('Pet')], [404 => 'Pet not found'], ['params' => [$petId]]),
    'put'    => endpoint('Pets', 'Edit a pet', 'user', ['message' => 'Pet updated successfully', 'data' => ref('Pet')],
      [400 => 'A field is not valid, or nothing to update', 404 => 'Pet not found'],
      ['description' => 'Send only the fields to change. PATCH does the same.', 'params' => [$petId],
       'body' => body($petFields + ['showOwnerPhone' => ['type' => 'boolean', 'description' => 'Show your phone number on the public QR page']])]),
    'delete' => endpoint('Pets', 'Delete a pet', 'user', ['message' => 'Pet deleted successfully'], [404 => 'Pet not found'],
      ['description' => 'Hides the pet (`isActive = 0`); its data is kept.', 'params' => [$petId]]),
  ],
  '/upload-pet-image.php' => ['post' => endpoint('Pets', 'Upload a pet photo', 'user', ['data' => obj(['imageUrl' => '/pawsandpixels/uploads/pets/pet_1.jpg'])],
    [400 => 'No image, wrong file type or too large'],
    ['description' => 'JPG, PNG, GIF or WebP, up to ' . setting('photoMaxMb') . ' MB. Then save the returned `imageUrl` on the pet.',
     'body' => ['required' => true, 'content' => ['multipart/form-data' => ['schema' => obj(['image' => ['type' => 'string', 'format' => 'binary']], ['image'])]]]])],

  // Vaccinations
  '/vaccinations.php' => [
    'get' => endpoint('Vaccinations', "A pet's vaccinations", 'user', ['data' => listOf(ref('Vaccination'))], [404 => 'Pet not found'],
      ['params' => [param('query', 'petId', 'Pet ID')]]),
    'post' => endpoint('Vaccinations', 'Add a vaccination', 'user', ['message' => 'Vaccination added', 'data' => obj(['id' => 1])],
      [400 => 'Name or dates not valid', 404 => 'Pet not found'],
      ['code' => 201, 'body' => body(['petId' => 1, 'name' => 'Anti-Rabies', 'dateGiven' => $date, 'nextDue' => ['example' => '2027-01-15'] + $optionalDate], ['petId', 'name', 'dateGiven'])]),
    'patch' => endpoint('Vaccinations', 'Edit a vaccination', 'user', ['message' => 'Vaccination updated'], [400 => 'Name or dates not valid, or nothing to update', 404 => 'Record not found'],
      ['description' => 'Send only the fields to change.', 'params' => [param('query', 'id', 'Vaccination ID')],
       'body' => body(['name' => 'Anti-Rabies', 'dateGiven' => $date, 'nextDue' => ['description' => 'null = none', 'example' => '2027-01-15'] + $optionalDate])]),
    'delete' => endpoint('Vaccinations', 'Delete a vaccination', 'user', ['message' => 'Vaccination deleted'], [404 => 'Record not found'],
      ['params' => [param('query', 'id', 'Vaccination ID')]]),
  ],
  '/vaccinations.php?dueSoon=1' => ['get' => endpoint('Vaccinations', 'Vaccinations due soon, all your pets', 'user',
    ['data' => listOf(obj(['id' => 1, 'petId' => 1, 'petName' => 'Max', 'name' => 'Anti-Rabies', 'nextDue' => $date, 'daysLeft' => 3, 'at' => 1767225600]))], [],
    ['description' => 'Uses your reminder days. Empty if you turned vaccine reminders off.'])],

  // Geofences
  '/geofence' => [
    'get' => endpoint('Geofences', 'List your safe zones', 'user', ['data' => listOf(ref('Geofence')), 'limit' => setting('maxZonesPerUser')], [],
      ['params' => [param('query', 'petId', "Only this pet's zones", ['type' => 'integer'], false)]]),
    'post' => endpoint('Geofences', 'Add a safe zone', 'user', ['message' => 'Geofence created', 'data' => obj(['id' => '1'])],
      [400 => 'Name or pet missing', 403 => 'Not your pet', 409 => 'You already have ' . countText(setting('maxZonesPerUser'), 'safe zone')],
      ['code' => 201, 'body' => body($zoneFields, ['name', 'petId'])]),
  ],
  '/geofence/{id}' => [
    'get'    => endpoint('Geofences', 'One of your safe zones', 'user', ['data' => ref('Geofence')], [404 => 'Geofence not found'], ['params' => [$zoneId]]),
    'put'    => endpoint('Geofences', 'Edit a safe zone', 'user', ['message' => 'Geofence updated'],
      [400 => 'A field is not valid, or nothing to update', 404 => 'Geofence not found'],
      ['description' => 'Send only the fields to change. PATCH does the same. The zone stays on the same pet.', 'params' => [$zoneId],
       'body' => body(array_diff_key($zoneFields, ['petId' => 1]) + ['isActive' => ['type' => 'boolean', 'description' => 'false = no alerts from this zone']])]),
    'delete' => endpoint('Geofences', 'Delete a safe zone and its alerts', 'user', ['message' => 'Geofence deleted'], [404 => 'Geofence not found'], ['params' => [$zoneId]]),
  ],
  '/geofence/alerts' => [
    'get'   => endpoint('Geofences', 'Your zone alerts', 'user', ['data' => listOf(ref('GeofenceAlert'))], [],
      ['params' => [param('query', 'unreadOnly', 'Only unread alerts', ['type' => 'boolean'], false)]]),
    'patch' => endpoint('Geofences', 'Mark alerts as read', 'user', ['updated' => 1], [400 => '"read" missing or not valid'], ['params' => $readParam]),
  ],

  // Tracker (forwarded to server.js)
  '/tracker.php?path=/tracker/{trackerId}/{feature}/{state}' => ['get' => endpoint('Tracker', 'Turn light, sound or LIVE on or off', 'user',
    ['ok' => true, 'trackerId' => 'ABCD1234', 'feature' => 'light', 'state' => 'on', 'result' => ['type' => 'object'],
     'liveState' => ['type' => 'string', 'enum' => ['off', 'pending', 'active']]],
    [400 => 'Path not valid', 403 => 'Tracker is not on one of your pets', 429 => 'Tractive is limiting requests', 503 => 'server.js is not running'],
    ['description' => '**Acts on the real tracker.** Needs server.js running.',
     'params' => [param('path', 'trackerId', 'Tracker ID', ['type' => 'string']),
                  param('path', 'feature', 'What to switch', ['type' => 'string', 'enum' => ['light', 'sound', 'live']]),
                  param('path', 'state', 'On or off', ['type' => 'string', 'enum' => ['on', 'off']])]])],

  '/tracker.php?path=/tracker/{trackerId}/status' => ['get' => endpoint('Tracker', 'GPS connection, current position and battery', 'user',
    ['ok' => true, 'trackerId' => 'ABCD1234',
     'tractiveConnected' => ['type' => 'boolean', 'description' => 'server.js is logged in to Tractive'],
     'trackerFound' => ['type' => 'boolean', 'description' => 'The tracker is on that Tractive account'],
     'rateLimited' => ['type' => 'boolean', 'description' => 'Paused because Tractive is limiting requests'],
     'lastCheckedAt' => ['type' => 'integer', 'nullable' => true, 'description' => 'Unix seconds'],
     'liveState' => ['type' => 'string', 'enum' => ['off', 'pending', 'active']],
     'battery' => ['type' => 'integer', 'nullable' => true, 'example' => 85, 'description' => 'Percent'],
     'location' => obj(['latlong' => listOf(['type' => 'number']) + ['example' => [14.5995, 120.9842]], 'altitude' => 20, 'pos_uncertainty' => 8,
                        'sensor_used' => 'GPS', 'time' => 1767225600]) + ['nullable' => true],
     'lastGood' => obj(['lat' => 14.5995, 'lng' => 120.9842, 'accuracy' => 8, 'time' => 1767225600]) + ['nullable' => true, 'description' => 'Newest position with good accuracy']],
    [403 => 'Tracker is not on one of your pets', 503 => 'server.js is not running, so there is no GPS connection'],
    ['description' => 'What server.js already knows; sends nothing to Tractive.', 'params' => [param('path', 'trackerId', 'Tracker ID', ['type' => 'string'])]])],

  '/tracker.php?path=/tracker/{trackerId}/history' => ['get' => endpoint('Tracker', 'Route history', 'user',
    ['ok' => true, 'trackerId' => 'ABCD1234', 'from' => 1767225600, 'to' => 1767312000,
     'source' => ['type' => 'string', 'enum' => ['tractive', 'database'], 'description' => 'database = our saved copy, used when Tractive can\'t be read'],
     'points' => listOf(obj(['time' => 1767225600, 'lat' => 14.5995, 'lng' => 120.9842, 'speed' => ['type' => 'number', 'nullable' => true],
                             'accuracy' => ['type' => 'number', 'nullable' => true], 'sensor' => ['type' => 'string', 'nullable' => true]]))],
    [403 => 'Tracker is not on one of your pets', 429 => 'Tractive is limiting requests', 502 => 'Tractive could not be read', 503 => 'server.js is not running'],
    ['description' => 'The last 24 hours unless `from` and `to` are given. Read from Tractive, or from table `location_history` (kept ' . countText(setting('locationHistoryDays'), 'day') . ') when Tractive can\'t be read. Needs server.js running.',
     'params' => [param('path', 'trackerId', 'Tracker ID', ['type' => 'string']),
                  param('query', 'from', 'Start, Unix seconds', ['type' => 'integer'], false),
                  param('query', 'to', 'End, Unix seconds', ['type' => 'integer'], false)]])],

  // QR scans
  '/qr-scan.php' => [
    'post' => endpoint('QR scans', 'Tell the owner a pet was found', null, $message,
      [400 => 'No location or message, or a field is not valid', 404 => 'Pet not found', 429 => 'Too many messages this hour'],
      ['description' => '**Emails and notifies the real owner.** Send a location (`lat` and `lng`), a message, or both.',
       'body' => body(['petId' => 1, 'lat' => 14.5995, 'lng' => 120.9842, 'accuracy' => ['type' => 'integer', 'example' => 10, 'description' => 'Meters'],
                       'message' => ['type' => 'string', 'example' => 'Your dog is at the park.', 'maxLength' => setting('qrMessageMax')],
                       'finderName' => ['type' => 'string', 'maxLength' => 80], 'finderPhone' => ['type' => 'string']], ['petId'])]),
    'get' => endpoint('QR scans', "Scans of your pets' QR tags", 'user', ['data' => listOf(ref('QrScan'))], [],
      ['description' => 'The newest ' . setting('qrBellMax') . ' from the last ' . countText(setting('qrBellDays'), 'day') . '.']),
    'patch' => endpoint('QR scans', 'Mark scans as read', 'user', ['message' => 'Marked as read'], [], ['params' => $readParam]),
  ],

  // Push notifications
  '/push.php?action=vapid-key' => ['get' => endpoint('Push notifications', 'Public key for subscribing', null, ['publicKey' => 'VAPID public key'])],
  '/push.php?action=subscribe' => ['post' => endpoint('Push notifications', 'Turn on push for a browser', 'user', ['message' => 'Subscribed'], [400 => 'A field is missing'],
    ['description' => "The body is the browser's own PushSubscription.",
     'body' => body(['endpoint' => 'https://push.example.com/abc', 'keys' => obj(['p256dh' => 'key', 'auth' => 'key'], ['p256dh', 'auth'])], ['endpoint', 'keys'])])],
  '/push.php?action=unsubscribe' => ['post' => endpoint('Push notifications', 'Turn off push for a browser', 'user', ['message' => 'Unsubscribed'], [],
    ['body' => body(['endpoint' => 'https://push.example.com/abc'], ['endpoint'])])],

  // Admin
  '/admin.php?action=login' => ['post' => endpoint('Admin', 'Admin log in', null,
    ['token' => '64-character token', 'expires' => ['type' => 'string', 'format' => 'date-time'], 'name' => 'Admin'],
    [400 => 'Email or password missing', 401 => 'Wrong email or password', 429 => 'Too many wrong tries'],
    ['description' => 'Copy `token` from the reply into **Authorize → AdminToken** to use the other Admin endpoints.',
     'body' => body(['email' => 'admin@example.com', 'password' => $anyPassword], ['email', 'password'])])],
  '/admin.php?action=logout' => ['post' => endpoint('Admin', 'Admin log out', 'admin', ['message' => 'Signed out'])],
  '/admin.php?action=change-admin-password' => ['post' => endpoint('Admin', 'Change your own admin password', 'admin', $message,
    [400 => 'A field is missing or too short', 401 => 'Not logged in, or current password wrong'],
    ['description' => 'Ends all of your admin logins.',
     'body' => body(['currentPassword' => $anyPassword, 'newPassword' => ['minLength' => $adminPasswordMin] + $anyPassword], ['currentPassword', 'newPassword'])])],
  '/admin.php?action=stats' => ['get' => endpoint('Admin', 'Dashboard numbers', 'admin',
    ['data' => obj(['totalUsers' => 10, 'activeUsers' => 9, 'totalPets' => 12, 'activePets' => 11, 'totalGeofences' => 8, 'unreadAlerts' => 3])])],
  '/admin.php?action=system' => ['get' => endpoint('Admin', 'Server information', 'admin',
    ['data' => obj(['phpVersion' => '8.2.12', 'serverTime' => '2026-01-15 10:00:00', 'timezone' => 'Europe/Berlin', 'dbConnected' => true,
                    'dbVersion' => '10.4.32-MariaDB', 'serverSoft' => 'Apache', 'memoryUsage' => '2 MB', 'memoryPeak' => '2 MB'])])],

  '/admin.php?action=users' => [
    'get'   => endpoint('Admin', 'All users', 'admin', ['data' => listOf(['allOf' => [ref('User'), obj(['isActive' => true, 'petCount' => 2])]])]),
    'patch' => endpoint('Admin', 'Activate or deactivate a user', 'admin', ['message' => 'User deactivated', 'data' => obj(['isActive' => false])],
      [400 => 'User ID missing', 404 => 'User not found'], ['description' => 'Switches to the other state.', 'params' => $adminId('User')]),
  ],
  '/admin.php?action=user-detail' => ['get' => endpoint('Admin', 'One user and their pets', 'admin',
    ['data' => obj(['user' => ['allOf' => [ref('User'), obj(['isActive' => true])]],
                    'pets' => listOf(obj(['id' => 1, 'name' => 'Max', 'type' => 'Dog', 'breed' => 'Golden Retriever', 'trackerId' => 'ABCD1234', 'isActive' => true, 'createdAt' => '2026-01-15 10:00:00']))])],
    [400 => 'User ID missing', 404 => 'User not found'], ['params' => $adminId('User')])],
  '/admin.php?action=reset-password' => ['post' => endpoint('Admin', "Set a user's password", 'admin', $message, [400 => 'User ID missing or password too short', 404 => 'User not found'],
    ['description' => 'Signs the user out everywhere.', 'params' => $adminId('User'),
     'body' => body(['newPassword' => ['minLength' => $adminPasswordMin] + $anyPassword], ['newPassword'])])],
  '/admin.php?action=delete-user' => ['delete' => endpoint('Admin', 'Delete a user permanently', 'admin', $message,
    [400 => 'User ID or password missing', 401 => 'Not logged in, or password wrong', 404 => 'User not found'],
    ['description' => '**Cannot be undone.** Also deletes their pets, zones, alerts and vaccinations.', 'params' => $adminId('User'),
     'body' => body(['password' => ['description' => 'Your admin password'] + $anyPassword], ['password'])])],

  '/admin.php?action=pets' => [
    'get'    => endpoint('Admin', 'All pets', 'admin',
      ['data' => listOf(obj(['id' => 1, 'name' => 'Max', 'type' => 'Dog', 'breed' => 'Golden Retriever', 'trackerId' => 'ABCD1234', 'isActive' => true,
                             'createdAt' => '2026-01-15 10:00:00', 'email' => 'you@example.com', 'ownerName' => 'Juan Dela Cruz']))]),
    'delete' => endpoint('Admin', 'Delete a pet permanently', 'admin', $message, [400 => 'Pet ID missing', 404 => 'Pet not found'],
      ['description' => '**Cannot be undone.** Also deletes its zones, alerts and vaccinations.', 'params' => $adminId('Pet')]),
  ],
  '/admin.php?action=pet-detail' => ['get' => endpoint('Admin', 'One pet and its owner', 'admin',
    ['data' => obj(['id' => 1] + $petFields + ['isActive' => true, 'createdAt' => '2026-01-15 10:00:00', 'updatedAt' => '2026-01-15 10:00:00',
                    'owner' => obj(['id' => 1, 'firstName' => 'Juan', 'lastName' => 'Dela Cruz', 'email' => 'you@example.com', 'phone' => '+63 912 345 6789'])])],
    [400 => 'Pet ID missing', 404 => 'Pet not found'], ['params' => $adminId('Pet')])],

  '/admin.php?action=geofences' => ['get' => endpoint('Admin', 'All safe zones', 'admin',
    ['data' => listOf(obj(['id' => 1] + $zoneFields + ['isActive' => true, 'createdAt' => '2026-01-15 10:00:00', 'petName' => 'Max', 'petType' => 'Dog',
                           'userId' => 1, 'email' => 'you@example.com', 'ownerName' => 'Juan Dela Cruz']))])],
  '/admin.php?action=delete-geofence' => ['delete' => endpoint('Admin', 'Delete a safe zone', 'admin', ['message' => 'Geofence deleted'],
    [400 => 'Geofence ID missing', 404 => 'Geofence not found'], ['params' => $adminId('Geofence')])],

  '/admin.php?action=alert-logs' => ['get' => endpoint('Admin', 'Alert logs', 'admin',
    ['total' => 1, 'data' => listOf(obj(['id' => 1, 'alertType' => 'exit', 'petName' => 'Max', 'geofenceName' => 'Home', 'detail' => ['type' => 'string', 'nullable' => true],
                                         'ownerName' => 'Juan Dela Cruz', 'latitude' => '14.59950000', 'longitude' => '120.98420000', 'createdAt' => '2026-01-15 10:00:00']))],
    [], ['description' => 'The newest ' . setting('adminAlertLogMax') . '; `total` counts all of them.'])],
  '/admin.php?action=activity' => ['get' => endpoint('Admin', 'Admin activity', 'admin',
    ['data' => listOf(obj(['adminName' => 'Admin', 'action' => 'pet-deleted', 'detail' => 'Max', 'at' => ['type' => 'integer', 'example' => 1767225600, 'description' => 'Unix seconds']]))],
    [], ['description' => 'The newest ' . setting('adminActivityMax') . '.'])],

  '/admin.php?action=settings' => [
    'get'   => endpoint('Admin', 'All site settings', 'admin', ['data' => obj(['groups' => listOf(['type' => 'object']), 'tractive' => ['type' => 'object']])]),
    'patch' => endpoint('Admin', 'Change site settings', 'admin', $message, [400 => 'A value is not valid (see "errors"); nothing was saved'],
      ['description' => 'Keys are in `config/settings.json`. null puts a setting back to its default.',
       'body' => body(['values' => ['type' => 'object', 'additionalProperties' => true, 'example' => ['maxZonesPerUser' => setting('maxZonesPerUser')]]], ['values'])]),
  ],
  '/admin.php?action=tractive-login' => [
    'put'    => endpoint('Admin', 'Change the Tractive login', 'admin', $message,
      [400 => 'A field is missing, or Tractive did not accept it', 401 => 'Not logged in, or admin password wrong', 503 => 'server.js is not running'],
      ['description' => 'Tried at Tractive first, then saved encrypted.',
       'body' => body(['email' => 'tractive@example.com', 'password' => $anyPassword, 'adminPassword' => $anyPassword], ['email', 'password', 'adminPassword'])]),
    'delete' => endpoint('Admin', 'Go back to the Tractive login in .env', 'admin', $message, [401 => 'Not logged in, or admin password wrong'],
      ['body' => body(['adminPassword' => $anyPassword], ['adminPassword'])]),
  ],
];

// ── How the GPS connection works (shown under Tracker) ────────────────────────
// Live positions use Socket.IO, which Swagger can't run, so they are described here.

$trackerGuide = <<<MD
**GPS tracker → Tractive's servers → server.js → this site.** server.js logs in to Tractive, reads the position on a timer, checks the safe zones and sends the result to open pages.

**Live events (Socket.IO, port 3002).** Connect with `auth: { token }`, using the token from *Log in*.

| Event | Direction | Data |
|---|---|---|
| `subscribe-tracker` | page → server | `{ trackerId }`: start receiving this tracker (must be on one of your pets) |
| `tracker-location` | server → page | `{ trackerId, location, hardware, lastGood }`: position and battery |
| `live-status` | server → page | `{ trackerId, state }`: off, pending or active |
| `geofence-alert` | server → page | The pet left or entered a safe zone |
| `signal-alert` | server → page | `{ type, petId, petName, accuracy, message, lastGood }`: weak or restored |
| `qr-scan` | server → page | `{ type, petId, petName, message, link }`: someone scanned the QR tag |
| `tracker-status` | server → page | `{ trackerId, state }`: `found`, `not-found` or `unavailable` (not logged in to Tractive) |
| `tracker-error` | server → page | `{ message }` |

**Internal server.js routes**, only answered on the server itself: `POST /settings/reload`, `POST /tractive/test`, `POST /qr-scan/{id}`.
MD;

// ── The document ──────────────────────────────────────────────────────────────

$swagger = [
  'openapi' => '3.0.0',
  'info' => [
    'title' => setting('siteName') . ' API',
    'description' => "**Execute sends a real request**: adding, changing and deleting affect this site's own database.\n\n"
      . "To use endpoints with a lock: run **Log in** (Accounts, or Admin for the Admin ones), copy the token from the reply, then paste it into **Authorize**.",
    'version' => '1.0.0'
  ],
  // The api folder of the site this page was opened on (localhost, phone or the live site)
  'servers' => [['url' => str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME']))]],
  'tags' => array_map(function ($name) use ($trackerGuide) { return ['name' => $name] + ($name === 'Tracker' ? ['description' => $trackerGuide] : []); },
    ['Accounts', 'Pets', 'Vaccinations', 'Geofences', 'Tracker', 'QR scans', 'Push notifications', 'Admin']),
  'paths' => $paths,
  'components' => [
    'securitySchemes' => [
      'BearerAuth' => ['type' => 'http', 'scheme' => 'bearer', 'description' => 'data.token from "Log in"'],
      'AdminToken' => ['type' => 'apiKey', 'in' => 'header', 'name' => 'X-Admin-Token', 'description' => 'token from "Admin log in"'],
    ],
    'schemas' => [
      'Error' => obj(['status' => 400, 'message' => 'What went wrong']),
      'TrackerError' => obj(['ok' => false, 'error' => 'What went wrong']),
      'User'  => obj(['id' => 1, 'firstName' => 'Juan', 'lastName' => 'Dela Cruz', 'email' => 'you@example.com',
                      'phone' => ['type' => 'string', 'nullable' => true, 'example' => '+63 912 345 6789'], 'createdAt' => '2026-01-15 10:00:00']),
      'Pet'   => obj(['id' => 1] + $petFields + ['ownerId' => 1, 'isActive' => 1, 'createdAt' => '2026-01-15 10:00:00', 'updatedAt' => '2026-01-15 10:00:00']),
      'Vaccination' => obj(['id' => 1, 'petId' => 1, 'name' => 'Anti-Rabies', 'dateGiven' => $date, 'nextDue' => $optionalDate, 'createdAt' => '2026-01-15 10:00:00']),
      'Geofence' => obj(['id' => 1] + $zoneFields + ['userId' => 1, 'petName' => 'Max', 'isActive' => true, 'createdAt' => '2026-01-15 10:00:00']),
      'GeofenceAlert' => obj(['id' => 1, 'geofenceId' => 1, 'petId' => 1, 'userId' => 1, 'alertType' => ['type' => 'string', 'enum' => ['exit', 'entry']],
                              'latitude' => '14.59950000', 'longitude' => '120.98420000', 'message' => 'Max left Home', 'isRead' => false,
                              'createdAt' => '2026-01-15 10:00:00', 'at' => 1768442400, 'geofenceName' => 'Home', 'petName' => 'Max']),
      'QrScan' => obj(['id' => 1, 'petId' => 1, 'petName' => 'Max', 'latitude' => ['type' => 'string', 'nullable' => true], 'longitude' => ['type' => 'string', 'nullable' => true],
                       'accuracy' => ['type' => 'integer', 'nullable' => true], 'message' => 'Your dog is at the park.', 'finderName' => ['type' => 'string', 'nullable' => true],
                       'finderPhone' => ['type' => 'string', 'nullable' => true], 'isRead' => 0, 'at' => ['type' => 'integer', 'example' => 1767225600, 'description' => 'Unix seconds']]),
    ],
  ],
];

echo json_encode($swagger, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
