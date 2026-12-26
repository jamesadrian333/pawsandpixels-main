# PAWS and Pixels - Routes Documentation

## Available Routes

### Public Routes (No Authentication Required)

| URL | File | Description |
|-----|------|-------------|
| `/tractive/` | index.php | Main dashboard (redirects to login if not authenticated) |
| `/tractive/login` | login.php | User login page |
| `/tractive/register` | register.php | User registration page |
| `/tractive/signup` | register.php | Alias for registration |

### Protected Routes (Authentication Required)

| URL | File | Description |
|-----|------|-------------|
| `/tractive/dashboard` | index.php | Main pet tracker dashboard |
| `/tractive/geofence` | geofence.php | Geofence manager |
| `/tractive/geofences` | geofence.php | Alias for geofence manager |

## Clean URLs

The `.htaccess` file enables clean URLs without `.php` extensions:

**Before:** `http://localhost/tractive/login.php`
**After:** `http://localhost/tractive/login`

**Before:** `http://localhost/tractive/register.php`
**After:** `http://localhost/tractive/register`

## API Endpoints

Backend API runs on **http://localhost:3002**

### Authentication
- `POST /user-auth/register` - Register new user
- `POST /user-auth/login` - User login
- `GET /user-auth/profile` - Get user profile (JWT required)

### Tractive API
- `GET /auth` - Authenticate with Tractive API
- `GET /location/:trackerId` - Get tracker location
- `GET /hardware/:trackerId` - Get tracker hardware info

### Geofencing
- `POST /geofence` - Create geofence
- `GET /geofence` - Get all user geofences
- `GET /geofence/pet/:petId` - Get geofences for specific pet
- `GET /geofence/:id` - Get single geofence
- `PATCH /geofence/:id` - Update geofence
- `DELETE /geofence/:id` - Delete geofence
- `GET /geofence/alerts` - Get all alerts
- `PATCH /geofence/alerts/:id/read` - Mark alert as read
- `PATCH /geofence/alerts/read-all` - Mark all alerts as read

### WebSocket Events
- **Connect:** `ws://localhost:3002`
- **Events:**
  - `tracker-location` - Real-time location updates
  - `geofence-alert` - Geofence violation alerts
  - `tracker-error` - Error messages

## Security Features

The `.htaccess` file includes:

1. **Hidden Files Protection** - Blocks access to `.env`, `.git`, etc.
2. **Security Headers** - XSS protection, clickjacking prevention
3. **Directory Listing Disabled** - Prevents browsing directories
4. **Compression Enabled** - Faster page loads
5. **Cache Control** - Optimized for static assets
6. **API/Database Protection** - Blocks direct access

## Development URLs

- **Frontend:** http://localhost/tractive/
- **API:** http://localhost:3002/
- **API Docs (Swagger):** http://localhost/pawsandpixels/api-docs
- **Database:** phpMyAdmin at http://localhost/phpmyadmin

## Notes

- All routes automatically redirect to `/login` if user is not authenticated
- JWT tokens are stored in localStorage/sessionStorage
- CORS is enabled on the API for cross-origin requests
- WebSocket connections use Socket.IO for real-time updates

## Optional: Enable HTTPS

To force HTTPS (for production), uncomment these lines in `.htaccess`:

```apache
RewriteCond %{HTTPS} off
RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
```

## Troubleshooting

**If routes don't work:**

1. Make sure `mod_rewrite` is enabled in Apache:
   - Open `xampp/apache/conf/httpd.conf`
   - Uncomment: `LoadModule rewrite_module modules/mod_rewrite.so`
   - Restart Apache

2. Check if `.htaccess` is allowed:
   - In `httpd.conf`, find `<Directory>` section
   - Set `AllowOverride All`

3. Restart Apache after changes
