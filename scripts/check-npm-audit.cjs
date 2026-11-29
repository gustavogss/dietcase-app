const fs = require('node:fs');

const reportPath = process.argv[2] ?? 'npm-audit.json';
const threshold = process.env.AUDIT_BLOCK_LEVEL ?? 'high';
const severities = ['critical', 'high', 'moderate', 'low', 'info'];
const thresholdIndex = severities.indexOf(threshold);

if (thresholdIndex < 0) {
  throw new Error(
    `AUDIT_BLOCK_LEVEL must be one of: ${severities.join(', ')}.`,
  );
}

let report;

try {
  report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
} catch (error) {
  throw new Error(`Could not read a valid npm audit report at ${reportPath}.`, {
    cause: error,
  });
}

if (report.error || !report.metadata?.vulnerabilities) {
  throw new Error(
    `npm audit did not return vulnerability metadata: ${JSON.stringify(report.error ?? report)}`,
  );
}

const counts = report.metadata.vulnerabilities;
const blockedCount = severities
  .slice(0, thresholdIndex + 1)
  .reduce((total, severity) => total + (counts[severity] ?? 0), 0);
const summary = [
  '### npm audit',
  '',
  `Blocking threshold: **${threshold}**`,
  '',
  '| Critical | High | Moderate | Low | Info | Total |',
  '| ---: | ---: | ---: | ---: | ---: | ---: |',
  `| ${counts.critical ?? 0} | ${counts.high ?? 0} | ${counts.moderate ?? 0} | ${counts.low ?? 0} | ${counts.info ?? 0} | ${counts.total ?? 0} |`,
  '',
].join('\n');

console.log(summary);

if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
}

if (blockedCount > 0) {
  console.error(
    `${blockedCount} vulnerability(ies) meet or exceed the configured blocking threshold.`,
  );
  process.exitCode = 1;
}
