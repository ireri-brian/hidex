const fs = require('fs');
const http = require('http');
const FormData = require('form-data'); // Wait, let's use standard node http or just write a basic fetch if using Node >= 18.
// Node 18 has native fetch!

async function testUpload() {
    // create a dummy file
    fs.writeFileSync('dummy.mp4', Buffer.from('dummy video content'));

    const form = new FormData();
    form.append('video', fs.createReadStream('dummy.mp4'));

    try {
        const response = await fetch('http://localhost:3000/api/upload', {
            method: 'POST',
            body: form
        });
        const text = await response.text();
        console.log('Status:', response.status);
        console.log('Response:', text);
    } catch (e) {
        console.error('Fetch error:', e);
    }
}
testUpload();
