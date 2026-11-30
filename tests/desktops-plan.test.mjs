import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan } from '../src/desktops-sandbox.mjs';

const arch = {
  family: 'arch',
  isUbuntu: false,
  needsSudo: false,
  privileged: true,
  displayManager: 'sddm',
  distroName: 'Arch Linux',
  packageManager: 'pacman',
  installed: [],
  inUse: null,
};
const ubuntu = {
  ...arch,
  family: 'debian',
  isUbuntu: true,
  needsSudo: true,
  displayManager: 'gdm',
  distroName: 'Ubuntu 24.04',
  packageManager: 'apt',
};

test('arch plans use pacman and run as the sandbox user', () => {
  const plan = buildPlan({ selected: ['kde'], shell: '', defaultLogin: 'kde' }, arch);
  const commands = plan.steps.flatMap((step) => step.commands);
  assert.ok(commands.some((command) => command.includes('pacman -S --needed --noconfirm plasma-meta')));
  assert.ok(commands.every((command) => !command.startsWith('sudo')));
  assert.ok(commands.some((command) => command.includes('/etc/sddm.conf.d')));
});

test('debian plans refresh apt first and escalate whole scripts', () => {
  const plan = buildPlan({ selected: ['cosmic'], shell: '', defaultLogin: null }, ubuntu);
  const commands = plan.steps.flatMap((step) => step.commands);
  assert.equal(commands[0], 'sudo -n apt-get update -y');
  const script = commands.find((command) => command.includes('pop-os.list'));
  assert.ok(script.startsWith("sudo -n bash -lc '"));
  assert.ok(script.trimEnd().endsWith("'"));
  assert.ok(!/^sudo -n set -e/.test(script), 'only the first line would be escalated');
});

test('unknown ids never reach a command', () => {
  const plan = buildPlan({ selected: ['kde; rm -rf /', '../../etc', 'kde'], shell: 'nope' }, arch);
  assert.ok(plan.steps.every((step) => step.commands.every((command) => !command.includes('rm -rf'))));
  assert.ok(plan.steps.every((step) => !step.title.includes('nope')));
});

test('shell presets only apply to a ticked Hyprland', () => {
  const without = buildPlan({ selected: ['kde'], shell: 'caelestia' }, arch);
  assert.ok(!without.steps.some((step) => step.kind === 'shell'));
  const withHypr = buildPlan({ selected: ['hyprland'], shell: 'caelestia' }, arch);
  const shell = withHypr.steps.filter((step) => step.kind === 'shell');
  assert.equal(shell.length, 2);
  assert.ok(shell[1].commands[0].includes('caelestia-dots/shell'));
});
