const path = require('node:path');
const fs = require('node:fs');
const child_process = require('node:child_process');

const REDIST_BASE_URL = 'https://raw.githubusercontent.com/Noxime/steamworks-rs/master/steamworks-sys/lib/steam/redistributable_bin';
const REDIST_FILES = [
    'steam_api.dll',
    'steam_api.lib',
    'linux32/libsteam_api.so',
    'linux64/libsteam_api.so',
    'osx/libsteam_api.dylib',
    'win64/steam_api64.dll',
    'win64/steam_api64.lib'
];

const targets = {
    ['x86_64-pc-windows-msvc']: {
        folder: 'win64',
        files: ['steam_api64.dll', 'steam_api64.lib'],
        platform: 'win32',
        arch: 'x64'
    },
    ['x86_64-unknown-linux-gnu']: {
        folder: 'linux64',
        files: ['libsteam_api.so'],
        platform: 'linux',
        arch: 'x64'
    },
    ['x86_64-apple-darwin']: {
        folder: 'osx',
        files: ['libsteam_api.dylib'],
        platform: 'darwin',
        arch: 'x64'
    },
    ['aarch64-apple-darwin']: {
        folder: 'osx',
        files: ['libsteam_api.dylib'],
        platform: 'darwin',
        arch: 'arm64'
    }
}

const target = targets[process.argv.at(-1)] || Object.values(targets).find(t => t.platform === process.platform && t.arch === process.arch)

async function downloadRedistributable(file) {
    const destination = path.join(__dirname, 'sdk/redistributable_bin', file);
    const source = `${REDIST_BASE_URL}/${file}`;
    const hasCachedFile = fs.existsSync(destination);

    try {
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        const response = await fetch(source);
        if (!response.ok) {
            throw new Error(`Failed to download ${source}: ${response.status} ${response.statusText}`);
        }

        const contents = Buffer.from(await response.arrayBuffer());
        fs.writeFileSync(destination, contents);
    } catch (error) {
        if (!hasCachedFile) {
            throw error;
        }
    }
}

async function main() {
    await Promise.all(REDIST_FILES.map(downloadRedistributable));

    const dist = path.join(__dirname, 'dist', target.folder)
    const redist = path.join(__dirname, 'sdk/redistributable_bin', target.folder)
    target.files.forEach(file => {
        const [source, dest] = [path.join(redist, file), path.join(dist, file)]
        try { fs.mkdirSync(path.dirname(dest), { recursive: true }) } catch { }
        fs.copyFileSync(source, dest)
    })

    const relative = path.relative(process.cwd(), dist)
    const params = [
        'build',
        '--platform',
        '--no-dts-header',
        '--no-js',
        '--no-const-enum',
        '--dts', '../../client.d.ts',
        '--output-dir', relative,
        process.argv.slice(2).join(' ')
    ]

    await new Promise((resolve, reject) => {
        child_process.spawn('napi', params, { stdio: 'inherit', shell: true })
            .on('exit', err => {
                if (err) {
                    reject(err);
                    return;
                }

                resolve();
            })
            .on('error', reject);
    });
}

main().catch(error => {
    console.error(error);
    process.exit(1);
});
