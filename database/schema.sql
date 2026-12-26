-- ============================================
-- Pet Tracker Database Schema
-- ============================================

-- Create database
CREATE DATABASE IF NOT EXISTS pawsandpixels_db;
USE pawsandpixels_db;

-- ============================================
-- Users Table
-- ============================================
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  firstName VARCHAR(100) NOT NULL,
  lastName VARCHAR(100) NOT NULL,
  phone VARCHAR(20) NULL,
  isActive TINYINT(1) DEFAULT 1,
  createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_email (email),
  INDEX idx_isActive (isActive)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- Pets Table
-- ============================================
CREATE TABLE IF NOT EXISTS pets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  type VARCHAR(50) NOT NULL COMMENT 'dog, cat, etc.',
  breed VARCHAR(100) NULL,
  age INT NULL,
  trackerId VARCHAR(50) NOT NULL UNIQUE,
  photo VARCHAR(255) NULL,
  gender VARCHAR(20) NULL,
  dateOfBirth DATE NULL,
  color VARCHAR(100) NULL,
  weight DECIMAL(5, 2) NULL COMMENT 'kg',
  medicalNotes TEXT NULL,
  isMicrochipped TINYINT(1) DEFAULT 0,
  microchipNumber VARCHAR(50) NULL,
  imageUrl VARCHAR(255) NULL COMMENT 'set by api/upload-pet-image.php',
  isActive TINYINT(1) DEFAULT 1,
  ownerId INT NOT NULL,
  createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (ownerId) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_trackerId (trackerId),
  INDEX idx_ownerId (ownerId),
  INDEX idx_isActive (isActive)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- Sample Data (Optional - for testing)
-- ============================================

-- Insert sample user (password is 'password123' hashed with bcrypt)
-- Note: You should create users through the registration endpoint
INSERT INTO users (email, password, firstName, lastName, phone) VALUES
('john.doe@example.com', '$2b$10$XqZ8J5xGZx9mKf3vL2nqyO9jYF3yZQJ4K7mH5pR6tN8wV1aD2cE3f', 'John', 'Doe', '+1234567890'),
('jane.smith@example.com', '$2b$10$XqZ8J5xGZx9mKf3vL2nqyO9jYF3yZQJ4K7mH5pR6tN8wV1aD2cE3f', 'Jane', 'Smith', '+0987654321');

-- Insert sample pets
INSERT INTO pets (name, type, breed, age, trackerId, ownerId) VALUES
('Max', 'dog', 'Golden Retriever', 3, 'OIISRLCX', 1),
('Bella', 'cat', 'Persian', 2, 'TRACK001', 1),
('Charlie', 'dog', 'Labrador', 5, 'TRACK002', 2);

-- ============================================
-- Useful Queries
-- ============================================

-- Get all pets for a specific user
-- SELECT * FROM pets WHERE ownerId = 1;

-- Get user with all their pets
-- SELECT u.*, p.id as pet_id, p.name as pet_name, p.type, p.breed, p.trackerId
-- FROM users u
-- LEFT JOIN pets p ON u.id = p.ownerId
-- WHERE u.id = 1;

-- Count pets by type
-- SELECT type, COUNT(*) as count FROM pets GROUP BY type;

-- Get active pets with owner information
-- SELECT p.*, u.firstName, u.lastName, u.email
-- FROM pets p
-- JOIN users u ON p.ownerId = u.id
-- WHERE p.isActive = 1 AND u.isActive = 1;
