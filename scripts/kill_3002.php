<?php
// scripts/kill_3002.php

if (PHP_OS_FAMILY === 'Windows') {
    $output = shell_exec('netstat -ano | findstr :3002');
    if ($output) {
        $lines = explode("\n", trim($output));
        foreach ($lines as $line) {
            $parts = preg_split('/\s+/', trim($line));
            $pid = end($parts);
            if (is_numeric($pid)) {
                echo "Killing PID: $pid\n";
                shell_exec("taskkill /F /PID $pid");
            }
        }
    } else {
        echo "No process found on port 3002\n";
    }
} else {
    echo "This script only supports Windows\n";
}
?>
