-- ============================================
-- Geofence and Alerts Tables
-- ============================================

USE pawsandpixels_db;

-- ============================================
-- Geofences Table
-- ============================================
CREATE TABLE IF NOT EXISTS geofences (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  petId INT NOT NULL,
  userId INT NOT NULL,
  shape VARCHAR(20) NOT NULL DEFAULT 'circle' COMMENT 'circle or polygon',
  centerLat DECIMAL(10, 8) NULL COMMENT 'Center latitude for circle',
  centerLng DECIMAL(11, 8) NULL COMMENT 'Center longitude for circle',
  radius INT NULL COMMENT 'Radius in meters for circle',
  coordinates JSON NULL COMMENT 'Array of lat/lng for polygon',
  isActive TINYINT(1) DEFAULT 1,
  alertOnExit TINYINT(1) DEFAULT 1,
  alertOnEntry TINYINT(1) DEFAULT 0,
  createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (petId) REFERENCES pets(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_petId (petId),
  INDEX idx_userId (userId),
  INDEX idx_isActive (isActive)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- Geofence Alerts Table
-- ============================================
CREATE TABLE IF NOT EXISTS geofence_alerts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  geofenceId INT NOT NULL,
  petId INT NOT NULL,
  userId INT NOT NULL,
  alertType VARCHAR(20) NOT NULL COMMENT 'exit or entry',
  latitude DECIMAL(10, 8) NOT NULL,
  longitude DECIMAL(11, 8) NOT NULL,
  message TEXT,
  isRead TINYINT(1) DEFAULT 0,
  createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (geofenceId) REFERENCES geofences(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (petId) REFERENCES pets(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_geofenceId (geofenceId),
  INDEX idx_petId (petId),
  INDEX idx_userId (userId),
  INDEX idx_isRead (isRead),
  INDEX idx_createdAt (createdAt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- Location History Table
-- ============================================
CREATE TABLE IF NOT EXISTS location_history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  petId INT NOT NULL,
  latitude DECIMAL(10, 8) NOT NULL,
  longitude DECIMAL(11, 8) NOT NULL,
  altitude DECIMAL(8, 2),
  accuracy DECIMAL(6, 2),
  batteryLevel INT,
  timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (petId) REFERENCES pets(id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_petId (petId),
  INDEX idx_timestamp (timestamp)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- Sample Data
-- ============================================

-- Insert sample geofences (circular)
INSERT INTO geofences (name, petId, userId, shape, centerLat, centerLng, radius, alertOnExit, alertOnEntry) VALUES
('Home Safe Zone', 1, 1, 'circle', 14.5995, 120.9842, 500, 1, 0),
('Park Area', 1, 1, 'circle', 14.6020, 120.9900, 300, 1, 0);

-- Insert sample polygon geofence
INSERT INTO geofences (name, petId, userId, shape, coordinates, alertOnExit, alertOnEntry) VALUES
('Backyard', 2, 1, 'polygon',
'[{"lat": 14.5990, "lng": 120.9840}, {"lat": 14.5995, "lng": 120.9840}, {"lat": 14.5995, "lng": 120.9845}, {"lat": 14.5990, "lng": 120.9845}]',
1, 0);

-- ============================================
-- Useful Queries
-- ============================================

-- Get all geofences for a pet
-- SELECT * FROM geofences WHERE petId = 1 AND isActive = 1;

-- Get all geofences for a user
-- SELECT g.*, p.name as pet_name
-- FROM geofences g
-- JOIN pets p ON g.petId = p.id
-- WHERE g.userId = 1 AND g.isActive = 1;

-- Get unread alerts for a user
-- SELECT ga.*, g.name as geofence_name, p.name as pet_name
-- FROM geofence_alerts ga
-- JOIN geofences g ON ga.geofenceId = g.id
-- JOIN pets p ON ga.petId = p.id
-- WHERE ga.userId = 1 AND ga.isRead = 0
-- ORDER BY ga.createdAt DESC;

-- Get location history for a pet (last 24 hours)
-- SELECT * FROM location_history
-- WHERE petId = 1 AND timestamp >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
-- ORDER BY timestamp DESC;
