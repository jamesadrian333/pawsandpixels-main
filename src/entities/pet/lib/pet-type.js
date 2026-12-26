/**
 * Icon for a pet type, from Admin Panel → Settings → Pet types.
 *   petTypeIcon('Dog')  -> '🐶'      (🐾 for a type that isn't listed)
 */
function petTypeIcon(type) {
  const wanted = String(type || '').toLowerCase();
  const found = APP_CONFIG.petTypes.find(t => t.name.toLowerCase() === wanted);
  return found ? found.icon : '🐾';
}
