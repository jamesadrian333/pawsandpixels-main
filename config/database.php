<?php
/**
 * Database Configuration
 * Handles MySQL database connection
 */

class Database {
  private $host = "localhost";
  private $db_name = "pawsandpixels_db";
  private $username = "root";
  private $password = "";
  private $conn = null;

  /**
   * Get database connection
   * @return PDO|null Database connection or null on failure
   */
  public function getConnection() {
    try {
      $this->conn = new PDO(
        "mysql:host=" . $this->host . ";dbname=" . $this->db_name,
        $this->username,
        $this->password,
        array(
          PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
          PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
          PDO::MYSQL_ATTR_INIT_COMMAND => "SET NAMES utf8"
        )
      );
    } catch(PDOException $e) {
      error_log("Connection error: " . $e->getMessage());
      return null;
    }

    return $this->conn;
  }

  /**
   * Close database connection
   */
  public function closeConnection() {
    $this->conn = null;
  }
}
