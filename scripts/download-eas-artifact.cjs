const fs = require('node:fs');
const path = require('node:path');
const { Buffer } = require('node:buffer');
const { pipeline } = require('node:stream/promises');
const { Readable } = require('node:stream');

async function main() {
  const [responsePath, destinationPath, extension] = process.argv.slice(2);

  if (!responsePath || !destinationPath || !['apk', 'aab'].includes(extension)) {
    throw new Error(
      'Usage: node scripts/download-eas-artifact.cjs <response.json> <destination> <apk|aab>',
    );
  }

  const response = JSON.parse(fs.readFileSync(responsePath, 'utf8'));
  const builds = Array.isArray(response) ? response : [response];
  const build = builds.find(
    (candidate) =>
      candidate.platform === 'ANDROID' &&
      candidate.status === 'FINISHED' &&
      candidate.artifacts?.applicationArchiveUrl,
  );

  if (!build) {
    throw new Error('EAS did not return a finished Android build artifact.');
  }

  const artifactUrl = new URL(build.artifacts.applicationArchiveUrl);

  if (artifactUrl.protocol !== 'https:') {
    throw new Error('EAS returned an artifact URL that is not HTTPS.');
  }

  const artifactResponse = await fetch(artifactUrl);

  if (!artifactResponse.ok || !artifactResponse.body) {
    throw new Error(
      `Could not download the EAS artifact (HTTP ${artifactResponse.status}).`,
    );
  }

  fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
  await pipeline(
    Readable.fromWeb(artifactResponse.body),
    fs.createWriteStream(destinationPath, { flags: 'wx' }),
  );

  const { size } = fs.statSync(destinationPath);

  if (size === 0) {
    throw new Error('The downloaded EAS artifact is empty.');
  }

  const file = fs.openSync(destinationPath, 'r');
  const signature = Buffer.alloc(2);
  fs.readSync(file, signature, 0, signature.length, 0);
  fs.closeSync(file);

  if (signature.toString('ascii') !== 'PK') {
    throw new Error(`The downloaded artifact is not a valid Android ${extension} archive.`);
  }

  const summary = `### Android build artifact\n\n- Build ID: \`${build.id}\`\n- Profile: \`${build.buildProfile ?? 'unknown'}\`\n- File: \`${path.basename(destinationPath)}\`\n- Size: ${size} bytes\n`;

  console.log(
    `Downloaded Android ${extension} artifact for EAS build ${build.id} (${size} bytes).`,
  );

  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
