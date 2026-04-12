const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Transform } = require('stream');

const ALGORITHM = 'aes-256-ctr';
// In a real app, do NOT hardcode. Use env variables or a user-provided password.
const ENCRYPTION_KEY = crypto.scryptSync('secure-vault-password', 'salt', 32);

// Helper to add a 32-bit unsigned integer to a 16-byte buffer (Big Endian)
function incrementIV(iv, amount) {
    const newIV = Buffer.from(iv);
    // Add 'amount' to the last 4 bytes of the IV (assuming amount < 2^32, which is 64GB of video)
    let carry = amount;
    for (let i = 15; i >= 0 && carry > 0; i--) {
        const sum = newIV[i] + carry;
        newIV[i] = sum & 0xff;
        carry = sum >>> 8;
    }
    return newIV;
}

/**
 * Encrypts a file on disk. Generates a random 16-byte IV and prepends it to the output file.
 */
function encryptFile(inputPath, outputPath) {
    return new Promise((resolve, reject) => {
        const iv = crypto.randomBytes(16);
        const cipher = crypto.createCipheriv(ALGORITHM, ENCRYPTION_KEY, iv);

        const input = fs.createReadStream(inputPath);
        const output = fs.createWriteStream(outputPath);

        // Write IV as the first 16 bytes
        output.write(iv);

        input.pipe(cipher).pipe(output);

        output.on('finish', () => resolve());
        output.on('error', reject);
        input.on('error', reject);
    });
}

/**
 * A Transform stream that drops the first N bytes. 
 * Used to trim the excess when we seek to a non-block-aligned offset.
 */
class DropBytesStream extends Transform {
    constructor(bytesToDrop) {
        super();
        this.bytesToDrop = bytesToDrop;
    }

    _transform(chunk, encoding, callback) {
        if (this.bytesToDrop > 0) {
            if (chunk.length <= this.bytesToDrop) {
                // Drop whole chunk
                this.bytesToDrop -= chunk.length;
                callback();
            } else {
                // Drop partial chunk, push the rest
                const slice = chunk.slice(this.bytesToDrop);
                this.bytesToDrop = 0;
                this.push(slice);
                callback();
            }
        } else {
            this.push(chunk);
            callback();
        }
    }
}

/**
 * Returns a readable stream of the decrypted video, starting from `start` byte to `end` byte (inclusive).
 * videoStart and videoEnd refer to the unencrypted video byte indices.
 */
function getDecryptedStream(encryptedFilePath, videoStart, videoEnd) {
    // 1. Read the prepended IV (first 16 bytes)
    const fd = fs.openSync(encryptedFilePath, 'r');
    const iv = Buffer.alloc(16);
    fs.readSync(fd, iv, 0, 16, 0);

    // 2. Calculate offsets
    const BLOCK_SIZE = 16;
    const blockIndex = Math.floor(videoStart / BLOCK_SIZE);
    const blockOffset = videoStart % BLOCK_SIZE;

    // The exact file byte to start reading from (account for 16-byte IV)
    const fileStart = 16 + (blockIndex * BLOCK_SIZE);

    // The exact file byte to stop reading from (if videoEnd is provided)
    // videoEnd is inclusive, so we need to read up to the end of the block containing videoEnd.
    // If videoEnd is undefined, we read to the end of the file.
    let fileEnd;
    if (videoEnd !== undefined) {
        const endBlockIndex = Math.floor(videoEnd / BLOCK_SIZE);
        fileEnd = 16 + ((endBlockIndex + 1) * BLOCK_SIZE) - 1;
    }

    // 3. Increment the IV for the starting block
    const startingIV = incrementIV(iv, blockIndex);

    // 4. Create read stream and decipher
    const readStreamOptions = { start: fileStart, fd };
    if (fileEnd !== undefined) {
        readStreamOptions.end = fileEnd;
    } else {
        // If no end provided, we must not close the fd prematurely, readStream handles it.
    }

    const readStream = fs.createReadStream(null, readStreamOptions);
    const decipher = crypto.createDecipheriv(ALGORITHM, ENCRYPTION_KEY, startingIV);

    // 5. Pipe and drop the leading offset bytes (since we align to 16-byte blocks)
    const dropStream = new DropBytesStream(blockOffset);

    // Explicitly destroy the file descriptor and decipher if the output stream is killed
    dropStream.on('close', () => {
        if (!readStream.destroyed) readStream.destroy();
        if (!decipher.destroyed) decipher.destroy();
    });

    return readStream.pipe(decipher).pipe(dropStream);
}

// Used for small payloads like thumbnails
function encryptBuffer(buffer) {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(ALGORITHM, ENCRYPTION_KEY, iv);
    return Buffer.concat([iv, cipher.update(buffer), cipher.final()]);
}

function decryptBuffer(encryptedBuffer) {
    const iv = encryptedBuffer.slice(0, 16);
    const data = encryptedBuffer.slice(16);
    const decipher = crypto.createDecipheriv(ALGORITHM, ENCRYPTION_KEY, iv);
    return Buffer.concat([decipher.update(data), decipher.final()]);
}

module.exports = {
    encryptFile,
    getDecryptedStream,
    encryptBuffer,
    decryptBuffer
};
