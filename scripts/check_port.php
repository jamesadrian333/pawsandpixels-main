<?php
$host = '127.0.0.1';
$port = 3002;

$connection = @fsockopen($host, $port, $errno, $errstr, 2);

if (is_resource($connection)) {
    echo "SUCCESS: Port $port is OPEN\n";
    fclose($connection);
} else {
    echo "ERROR: Port $port is CLOSED ($errno: $errstr)\n";
}
?>
