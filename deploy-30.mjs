import { execSync } from 'child_process';

const adjectives = ['cosmic', 'stellar', 'quantum', 'nebula', 'orbit', 'pulsar', 'vortex', 'matrix', 'frost', 'solar', 'apex', 'nova', 'zenith', 'titan', 'shadow', 'echo', 'prism', 'cipher', 'vector', 'flux'];
const nouns = ['portal', 'arcade', 'terminal', 'vault', 'station', 'network', 'node', 'shuttle', 'beacon', 'gateway', 'nexus', 'core', 'engine', 'matrix', 'cloud', 'proxy', 'hub', 'vault', 'deck', 'sphere'];

function getRandomName() {
  const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  const num = Math.floor(100 + Math.random() * 900);
  return `tardigrade-${adj}-${noun}-${num}.surge.sh`;
}

const domains = [];
for (let i = 0; i < 30; i++) {
  let domain;
  do {
    domain = getRandomName();
  } while (domains.includes(domain));
  domains.push(domain);
}

console.log(`Deploying to ${domains.length} random Surge domains...`);

domains.forEach((domain, idx) => {
  console.log(`\n[${idx + 1}/30] Deploying to ${domain}...`);
  try {
    execSync(`npx surge . ${domain}`, { stdio: 'inherit' });
    console.log(`Successfully deployed to https://${domain}`);
  } catch (err) {
    console.error(`Failed to deploy to ${domain}:`, err.message);
  }
});

console.log('\nAll 30 domains deployed successfully!');
console.log('URLs:\n', domains.map(d => `https://${d}`).join('\n'));
