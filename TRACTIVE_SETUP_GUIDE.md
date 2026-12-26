# 🐾 Tractive Device Setup & API Documentation Guide

Complete guide for connecting your Tractive GPS device and using the API documentation.

---

## 📋 Table of Contents

1. [Overview](#overview)
2. [Connecting Your Tractive Device](#connecting-your-tractive-device)
3. [Accessing API Documentation (Swagger)](#accessing-api-documentation-swagger)
4. [Authentication Methods](#authentication-methods)
5. [API Endpoints](#api-endpoints)
6. [Testing the Connection](#testing-the-connection)
7. [Troubleshooting](#troubleshooting)

---

## Overview

Your PAWS and Pixels application integrates with Tractive GPS devices through their official API. This guide will help you:

- ✅ Connect your Tractive account
- ✅ Access interactive API documentation
- ✅ Test API endpoints
- ✅ Understand authentication flow

---

## 🔌 Connecting Your Tractive Device

### Method 1: Admin Panel (Recommended)

1. Add a `SETTINGS_KEY` to `.env` (see `.env.example`) and start the tracker server (`npm run start`).
2. Open `http://localhost/pawsandpixels/admin`, log in and choose **Settings**.
3. Under **Tractive account**, enter the Tractive email and password and your own admin password, then **Test and save**.

The login is tried at Tractive first. It is saved, encrypted, only if Tractive accepts it, and is used right away.

### Method 2: Using Environment File (.env)

For automated authentication without entering credentials each time:

1. **Copy the example file:**
   ```bash
   cp .env.example .env
   ```

2. **Edit `.env` file:**
   ```env
   TRACTIVE_EMAIL=your-email@example.com
   TRACTIVE_PASSWORD=your-password-here
   ```

3. **The API will auto-authenticate** when needed

⚠️ **Security Note:** Never commit `.env` to version control. It's already in `.gitignore`.

---

## 📚 Accessing API Documentation (Swagger)

### Access Swagger UI

**URL:** `http://localhost/pawsandpixels/api-docs`

Or navigate via:
- Open the address above directly

### What is Swagger?

Swagger provides **interactive API documentation** where you can:
- 📖 View all available endpoints
- 🧪 Test API calls directly from the browser
- 📋 See request/response examples
- 🔑 Understand authentication requirements

### Using Swagger UI

1. **Browse Endpoints**
   - Endpoints are organized by category (Accounts, Pets, Vaccinations, Geofences, Tracker, QR scans, Push notifications, Admin)
   - Click any endpoint to expand details

2. **Try It Out**
   - Click "Try it out" button
   - Fill in parameters
   - Click "Execute"
   - View the response

3. **Authorize Requests**
   - Click the "Authorize" button (🔒 icon)
   - Run **Log in** (or **Admin log in**) and copy the token from the reply
   - Paste it into BearerAuth (or AdminToken for the Admin endpoints)
   - This authenticates all subsequent requests

---

## 🔐 Authentication Methods

### User Authentication (JWT)

For **Pet Management APIs** (`/api/pets.php`):

1. Login through your app
2. JWT token stored in localStorage/sessionStorage
3. Token automatically included in API requests

### Tractive Login

Only `server.js` talks to Tractive. It uses the login saved in Admin Panel → Settings, or the one in `.env` if none is saved.
Pages get positions through the live connection and send tracker commands through `/api/tracker.php`.

---

## 🛠️ API Endpoints

### Pet Management Endpoints

#### 1. **Get All Pets**
```
GET /api/pets.php
Authorization: Bearer <your-jwt-token>
```

#### 2. **Create Pet**
```
POST /api/pets.php
Authorization: Bearer <your-jwt-token>

{
  "name": "Max",
  "type": "Dog",
  "trackerId": "OIISRLCX"
}
```

#### 3. **Update Pet**
```
PATCH /api/pets.php/{id}
Authorization: Bearer <your-jwt-token>
```

#### 4. **Delete Pet**
```
DELETE /api/pets.php/{id}
Authorization: Bearer <your-jwt-token>
```

---

## 🧪 Testing the Connection

### Test 1: Check the tracker

Open `server_debug.log`. After a start or a saved login it shows `Authenticated` and `Found 1 tracker(s)` with the tracker ID.

### Test 2: Add a Pet

```bash
curl -X POST http://localhost/pawsandpixels/api/pets.php \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Buddy",
    "type": "Dog",
    "trackerId": "OIISRLCX"
  }'
```

---

## ❗ Troubleshooting

### Problem: "Authentication failed" when connecting Tractive

**Solutions:**
1. ✅ Verify your Tractive email and password are correct
2. ✅ Try logging into https://my.tractive.com with same credentials
3. ✅ Check if your Tractive account is active
4. ✅ Ensure you have GPS trackers registered

### Problem: "No trackers found"

**Solutions:**
1. ✅ Log into https://my.tractive.com
2. ✅ Verify your GPS devices are registered
3. ✅ Make sure devices are activated

### Problem: Swagger page shows "Failed to fetch"

**Solutions:**
1. ✅ Ensure Apache is running in XAMPP
2. ✅ Check URL is correct: `http://localhost/pawsandpixels/api-docs`
3. ✅ Verify API endpoint is accessible: `http://localhost/pawsandpixels/api/swagger.php`

### Problem: "Connection refused" errors

**Solutions:**
1. ✅ Start Apache in XAMPP Control Panel
2. ✅ Verify `.htaccess` allows API directory access
3. ✅ Check browser console for CORS errors

### Problem: Can't add pets - "Authentication required"

**Solutions:**
1. ✅ Make sure you're logged in to the app
2. ✅ Check if JWT token exists in localStorage
3. ✅ Try logging out and back in
4. ✅ Open browser console → Application → Local Storage → Check for `authToken`

---

## 🔗 Quick Links

- **Tractive login:** http://localhost/pawsandpixels/admin (Settings)
- **API Documentation:** http://localhost/pawsandpixels/api-docs
- **Add Pet:** http://localhost/pawsandpixels/add-pet
- **Dashboard:** http://localhost/pawsandpixels/dashboard
- **Tractive My Account:** https://my.tractive.com

---

## 📞 Support

If you encounter issues:

1. Check browser console for errors (F12 → Console)
2. Check Apache error logs in XAMPP
3. Verify database is running
4. Review this guide carefully

---

## 🎯 Next Steps

After successful setup:

1. ✅ Add your pets with their Tracker IDs
2. ✅ Test live GPS tracking
3. ✅ Set up geofences
4. ✅ Explore the dashboard

Happy tracking! 🐾
