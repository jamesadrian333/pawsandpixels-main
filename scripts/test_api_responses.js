const https = require('https');
require('dotenv').config();

const TRACTIVE_CLIENT_ID = '5728aa1fc9077f7c32000186';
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
                    resolve({ statusCode: res.statusCode, data: data });
                }
            });
        });
        req.on('error', reject);
        if (body) req.write(body);
        req.end();
    });
}

async function testEndpoints() {
    const email = process.env.TRACTIVE_EMAIL;
    const password = process.env.TRACTIVE_PASSWORD;

    const body = JSON.stringify({
        platform_email: email,
        platform_token: password,
        grant_type: 'tractive'
    });

    const authRes = await apiRequest({
        hostname: TRACTIVE_BASE,
        path: '/3/auth/token',
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(body),
            'X-Tractive-Client': TRACTIVE_CLIENT_ID
        }
    }, body);

    const token = authRes.data.access_token;
    const userId = authRes.data.user_id || authRes.data.userid;

    console.log('User ID:', userId);

    const trackersRes = await apiRequest({
        hostname: TRACTIVE_BASE,
        path: `/4/user/${userId}/trackers`,
        method: 'GET',
        headers: { 'Authorization': `Bearer ${token}`, 'X-Tractive-Client': TRACTIVE_CLIENT_ID }
    });

    if (!trackersRes.data || trackersRes.data.length === 0) {
        console.log('No trackers found');
        return;
    }

    const trackerId = trackersRes.data[0]._id;
    console.log('Tracker ID:', trackerId);

    // Test device_hw_report
    const hwRes = await apiRequest({
        hostname: TRACTIVE_BASE,
        path: `/4/device_hw_report/${trackerId}`,
        method: 'GET',
        headers: { 'Authorization': `Bearer ${token}`, 'X-Tractive-Client': TRACTIVE_CLIENT_ID }
    });
    console.log('\n--- HW Report ---');
    console.log(JSON.stringify(hwRes.data, null, 2));

    // Test device_pos_report
    const posRes = await apiRequest({
        hostname: TRACTIVE_BASE,
        path: `/4/device_pos_report/${trackerId}`,
        method: 'GET',
        headers: { 'Authorization': `Bearer ${token}`, 'X-Tractive-Client': TRACTIVE_CLIENT_ID }
    });
    console.log('\n--- Pos Report ---');
    console.log(JSON.stringify(posRes.data, null, 2));

    // Test tracker info
    const infoRes = await apiRequest({
        hostname: TRACTIVE_BASE,
        path: `/4/tracker/${trackerId}`,
        method: 'GET',
        headers: { 'Authorization': `Bearer ${token}`, 'X-Tractive-Client': TRACTIVE_CLIENT_ID }
    });
    console.log('\n--- Tracker Info ---');
    console.log(JSON.stringify(infoRes.data, null, 2));
}

testEndpoints().catch(console.error);
