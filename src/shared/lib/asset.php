<?php
/**
 * Link to one of the site's own CSS/JS files, with ?v= set to when it was last edited,
 * so browsers load the new copy after a change instead of a cached one (.htaccess caches for a month).
 *   asset('src/shared/api/api.js')  ->  src/shared/api/api.js?v=1766700000
 */
function asset($path) {
    return $path . '?v=' . filemtime(__DIR__ . '/../../../' . $path);
}
