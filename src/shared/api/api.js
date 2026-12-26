/**
 * API Module
 * Centralized API configuration and helper functions
 */

const API = {
  BASE_URL: window.location.origin + '/pawsandpixels/api',

  /**
   * Make an API request (auth disabled)
   * @param {string} endpoint - API endpoint (e.g., '/pets', '/user-auth/profile')
   * @param {object} options - Fetch options (method, body, etc.)
   * @returns {Promise<object>} API response
   */
  async request(endpoint, options = {}) {
    const url = `${this.BASE_URL}${endpoint}`;

    const token = (typeof Auth !== 'undefined') ? Auth.getToken() : null;
    const defaultOptions = {
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': 'Bearer ' + token } : {})
      },
      ...options
    };

    try {
      const response = await fetch(url, defaultOptions);
      const json = await response.json();
      // Login no longer valid (e.g. logged in before this update) -> back to the login page
      if (response.status === 401 && json && json.loginRequired && typeof Auth !== 'undefined') {
        alert(json.message || 'Please log in again.');
        Auth.logout();
      }
      return json;
    } catch (error) {
      console.error('API request failed:', error);
      throw error;
    }
  },

  /**
   * GET request
   */
  async get(endpoint) {
    return this.request(endpoint, { method: 'GET' });
  },

  /**
   * POST request
   */
  async post(endpoint, data) {
    return this.request(endpoint, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  /**
   * PUT request
   */
  async put(endpoint, data) {
    return this.request(endpoint, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },

  /**
   * PATCH request
   */
  async patch(endpoint, data) {
    return this.request(endpoint, {
      method: 'PATCH',
      body: JSON.stringify(data)
    });
  },

  /**
   * DELETE request
   */
  async delete(endpoint) {
    return this.request(endpoint, { method: 'DELETE' });
  },

  /**
   * Check API response and return data or null
   * @param {object} result - API response
   * @returns {object|null} Response data or null
   */
  checkResponse(result) {
    if (!result) return null;
    if (result.status === 200 || result.status === 201) {
      return result.data;
    }
    return null;
  }
};

// Export for use in modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = API;
}
