# PAWS and Pixels - Database Schema Documentation

## Overview
This database is designed for the PAWS and Pixels pet GPS tracking application using MySQL.

## Tables

### 1. **users** Table
Stores user account information.

| Column | Type | Description | Constraints |
|--------|------|-------------|-------------|
| id | INT | Primary key | AUTO_INCREMENT |
| email | VARCHAR(255) | User email | UNIQUE, NOT NULL |
| password | VARCHAR(255) | Hashed password | NOT NULL |
| firstName | VARCHAR(100) | First name | NOT NULL |
| lastName | VARCHAR(100) | Last name | NOT NULL |
| phone | VARCHAR(20) | Phone number | NULL |
| isActive | TINYINT(1) | Account status | DEFAULT 1 |
| createdAt | TIMESTAMP | Creation time | DEFAULT CURRENT_TIMESTAMP |
| updatedAt | TIMESTAMP | Last update | ON UPDATE CURRENT_TIMESTAMP |

**Indexes:**
- `idx_email` - Fast email lookups for login
- `idx_isActive` - Filter active users

---

### 2. **pets** Table
Stores pet information linked to users.

| Column | Type | Description | Constraints |
|--------|------|-------------|-------------|
| id | INT | Primary key | AUTO_INCREMENT |
| name | VARCHAR(100) | Pet name | NOT NULL |
| type | VARCHAR(50) | Animal type (dog, cat) | NOT NULL |
| breed | VARCHAR(100) | Breed information | NULL |
| age | INT | Pet age in years | NULL |
| trackerId | VARCHAR(50) | Tractive tracker ID | UNIQUE, NOT NULL |
| photo | VARCHAR(255) | Not used (see imageUrl) | NULL |
| gender | VARCHAR(20) | Male or Female | NULL |
| dateOfBirth | DATE | Date of birth | NULL |
| color | VARCHAR(100) | Color/markings | NULL |
| weight | DECIMAL(5,2) | Weight in kg | NULL |
| medicalNotes | TEXT | Medical notes | NULL |
| isMicrochipped | TINYINT(1) | Has a microchip | DEFAULT 0 |
| microchipNumber | VARCHAR(50) | Microchip number | NULL |
| imageUrl | VARCHAR(255) | Uploaded photo path | NULL |
| isActive | TINYINT(1) | Active status | DEFAULT 1 |
| ownerId | INT | Foreign key to users | NOT NULL |
| createdAt | TIMESTAMP | Creation time | DEFAULT CURRENT_TIMESTAMP |
| updatedAt | TIMESTAMP | Last update | ON UPDATE CURRENT_TIMESTAMP |

**Foreign Keys:**
- `ownerId` → `users.id` (CASCADE on DELETE/UPDATE)

**Indexes:**
- `idx_trackerId` - Fast tracker lookups
- `idx_ownerId` - Fast owner queries
- `idx_isActive` - Filter active pets

---

### 3. **app_settings** Table
Settings changed in Admin Panel → Settings. Created automatically on the first save. A setting that still has its
default (from `config/settings.json`) has no row.

| Column | Type | Description | Constraints |
|--------|------|-------------|-------------|
| settingKey | VARCHAR(60) | Setting name, e.g. `maxZonesPerUser` | PRIMARY KEY |
| value | TEXT | The value as JSON. `tractiveLogin` holds the email and the encrypted password | NOT NULL |
| updatedAt | DATETIME | Last change | DEFAULT CURRENT_TIMESTAMP |

### 4. **user_preferences** Table
A pet owner's choices from the Account page. Created automatically. No row means the site's defaults.

| Column | Type | Description | Constraints |
|--------|------|-------------|-------------|
| userId | INT | The owner (`users.id`) | PRIMARY KEY |
| weakSignalAlerts | TINYINT | Tell the owner about a weak GPS signal | DEFAULT 1 |
| vaccineReminders | TINYINT | Send vaccine reminders | DEFAULT 1 |
| vaccineReminderDays | INT | Days before the due date; NULL = the site's number | NULL |

---

## Relationships

```
users (1) ----< (many) pets
  └─ One user can have multiple pets
  └─ Each pet belongs to one user
  └─ CASCADE delete: When user is deleted, all their pets are deleted
```

---

## Setup Instructions

### Method 1: Using phpMyAdmin
1. Open phpMyAdmin: `http://localhost/phpmyadmin`
2. Click "Import" tab
3. Choose `schema.sql` file
4. Click "Go"

### Method 2: Using MySQL Command Line
```bash
mysql -u root -p < schema.sql
```

### Method 3: Using TypeORM (Automatic)
The NestJS API will automatically create tables when you start the server:
```bash
cd api
npm run start:dev
```

---

## Sample Queries

### Get all pets for a user
```sql
SELECT * FROM pets WHERE ownerId = 1;
```

### Get user with all pets (JOIN)
```sql
SELECT
  u.id, u.email, u.firstName, u.lastName,
  p.id as pet_id, p.name, p.type, p.breed, p.trackerId
FROM users u
LEFT JOIN pets p ON u.id = p.ownerId
WHERE u.id = 1;
```

### Find pet by tracker ID
```sql
SELECT p.*, u.firstName, u.lastName, u.email
FROM pets p
JOIN users u ON p.ownerId = u.id
WHERE p.trackerId = 'OIISRLCX';
```

### Count pets by owner
```sql
SELECT
  u.id, u.firstName, u.lastName,
  COUNT(p.id) as pet_count
FROM users u
LEFT JOIN pets p ON u.id = p.ownerId
GROUP BY u.id;
```

---

## Security Notes

- Passwords are hashed using bcrypt with 10 salt rounds
- Email is unique to prevent duplicate accounts
- Tracker IDs are unique to prevent conflicts
- CASCADE delete ensures data integrity
- Indexes optimize query performance

---

## Future Enhancements (Optional)

You might want to add these tables later:

### location_history
Store GPS tracking history:
```sql
CREATE TABLE location_history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  petId INT NOT NULL,
  latitude DECIMAL(10, 8) NOT NULL,
  longitude DECIMAL(11, 8) NOT NULL,
  altitude DECIMAL(8, 2),
  accuracy DECIMAL(6, 2),
  timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (petId) REFERENCES pets(id) ON DELETE CASCADE
);
```

### alerts
Store tracking alerts (geofence violations, low battery):
```sql
CREATE TABLE alerts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  petId INT NOT NULL,
  alertType VARCHAR(50) NOT NULL,
  message TEXT,
  isRead TINYINT(1) DEFAULT 0,
  createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (petId) REFERENCES pets(id) ON DELETE CASCADE
);
```
