/**
 * Authentication Module
 * Handles user authentication, session management, and user display
 */

const Auth = {
  /**
   * Get authentication token
   * @returns {string|null} The auth token
   */
  getToken() {
    return localStorage.getItem('authToken') || sessionStorage.getItem('authToken');
  },

  /**
   * Get current user data
   * @returns {object} User object
   */
  getUser() {
    return JSON.parse(localStorage.getItem('user') || sessionStorage.getItem('user') || '{}');
  },

  /**
   * Set authentication data
   * @param {string} token - JWT token
   * @param {object} user - User data
   * @param {boolean} remember - Whether to use localStorage (true) or sessionStorage (false)
   */
  setAuth(token, user, remember = false) {
    const storage = remember ? localStorage : sessionStorage;
    storage.setItem('authToken', token);
    storage.setItem('user', JSON.stringify(user));
  },

  /**
   * Check if user is authenticated
   * @returns {boolean} True if authenticated
   */
  isAuthenticated() {
    return !!this.getToken();
  },

  /**
   * Check authentication — redirects to login if no token found.
   * @param {string} redirectUrl - URL to redirect to if not authenticated
   */
  checkAuth(redirectUrl = 'login.php') {
    if (!this.isAuthenticated()) {
      window.location.href = redirectUrl;
      return false;
    }
    // Show user name in navbar
    const user = this.getUser();
    if (user && user.firstName) {
      const nameEl = document.getElementById('user-name');
      if (nameEl) nameEl.textContent = user.firstName + ' ' + (user.lastName || '');
    }
    return true;
  },

  /**
   * Logout user — clears all stored credentials and redirects to login.
   */
  logout() {
    const token = this.getToken();
    if (token) {
      // Tell the server to forget this login (keepalive lets it finish while the page changes)
      try {
        fetch(window.location.origin + '/pawsandpixels/api/user-auth.php?action=logout', {
          method: 'POST', keepalive: true, headers: { 'Authorization': 'Bearer ' + token }
        });
      } catch (_) {}
    }
    localStorage.removeItem('authToken');
    localStorage.removeItem('user');
    sessionStorage.removeItem('authToken');
    sessionStorage.removeItem('user');
    window.location.href = 'login.php';
  },

  /**
   * Get authorization header for API requests.
   * @returns {object} Headers object with Bearer token
   */
  getAuthHeaders() {
    const token = this.getToken();
    return {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': 'Bearer ' + token } : {})
    };
  }
};

// Global logout function for onclick handlers
function logout() {
  Auth.logout(true);
}

// Export for use in modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = Auth;
}
