const https = require('https');
require('dotenv').config();

const TRACTIVE_CLIENT_ID = '625e533dc3c3b41c28a669f0';
const TRACTIVE_BASE = 'graph.tractive.com';

function apiRequest(options, body = null) {
    return new Promise((resolve, reject) => {
        const opts = { port: 443, ...options };
        const req = https.request(opts, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    resolve({ statusCode: res.statusCode, data: JSON.parse(data) });
                } catch (e) {
                    reject(new Error(`HTTP ${res.statusCode} - Non-JSON response`));
                }
            });
        });
        req.on('error', reject);
        if (body) req.write(body);
        req.end();
    });
}

async function testAuth() {
    const email = process.env.TRACTIVE_EMAIL;
    const password = process.env.TRACTIVE_PASSWORD;

    console.log(`Testing auth for: ${email}`);

    const body = JSON.stringify({
        platform_email: email,
        platform_token: password,
        grant_type: 'tractive'
    });

    try {
        const response = await apiRequest({
            hostname: TRACTIVE_BASE,
            path: '/4/auth/token',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json;charset=UTF-8',
                'Accept': 'application/json, text/plain, */*',
                'Content-Length': Buffer.byteLength(body),
                'X-Tractive-Client': TRACTIVE_CLIENT_ID
            }
        }, body);

        console.log('Status code:', response.statusCode);
        console.log('Response:', JSON.stringify(response.data, null, 2));
    } catch (err) {
        console.error('Error:', err.message);
    }
}

testAuth();
